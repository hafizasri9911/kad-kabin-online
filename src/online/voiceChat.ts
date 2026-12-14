import {
  onChildAdded,
  onDisconnect,
  onValue,
  push,
  ref,
  remove,
  set,
  type Database,
} from 'firebase/database';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getIceServers } from './config';

export interface SignalMessage {
  from: string;
  fromJoinedAt?: number;
  toJoinedAt?: number;
  connId?: string;
  type: 'offer' | 'answer' | 'ice';
  payload: string;
  ts?: number;
}

export interface VoiceParticipant {
  muted?: boolean;
  joinedAt?: number;
}

interface EarlyIceItem {
  connId?: string;
  candidate: RTCIceCandidateInit;
  ts: number;
}

interface PeerRecord {
  connId: string;
  pc: RTCPeerConnection;
  peerJoinedAt: number | undefined;
  remoteDescSet: boolean;
  localDescSignalSent: boolean;
  makingOffer: boolean;
  offerSentAt: number;
  lastAttemptAt: number;
  timedOut: boolean;
  iceQueue: RTCIceCandidateInit[];
  outgoingIceQueue: RTCIceCandidateInit[];
  remoteStream: MediaStream;
  mediaEl: HTMLVideoElement | null;
  reconnectTimer: number | null;
  fallbackOfferTimer: number | null;
}

interface NavigatorAudioSession {
  type: string;
}

function getNavigatorAudioSession(): NavigatorAudioSession | null {
  if (typeof navigator === 'undefined') return null;
  return (
    (navigator as unknown as { audioSession?: NavigatorAudioSession }).audioSession ?? null
  );
}

function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMsg?: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      const err = new Error(timeoutMsg ?? 'Operasi tamat tempoh');
      err.name = 'TimeoutError';
      reject(err);
    }, ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function makeConnId(): string {
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export interface VoiceDiagnostics {
  connectedPeers: number;
  otherVoicePeers: number;
  hasFailedPeer: boolean;
}

export class VoiceMesh {
  private db: Database;
  private code: string;
  private uid: string;

  private localStream: MediaStream | null = null;
  private localMonitorStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;

  private peers = new Map<string, PeerRecord>();
  private participants: Record<string, VoiceParticipant> = {};
  private earlyRemoteIce = new Map<string, EarlyIceItem[]>();
  private retryCounts = new Map<string, number>();

  private joined = false;
  private muted = false;
  private noMic = false;
  private forceLoudspeaker: boolean = isMobileDevice();
  private selfJoinedAt = 0;
  private joinGeneration = 0;
  private recovering = false;
  private lastResumeAttemptAt = 0;

  private signalChain: Promise<void> = Promise.resolve();
  private unsubSignals: (() => void) | null = null;
  private unsubConnected: (() => void) | null = null;
  private speakingInterval: number | null = null;
  private watchdogInterval: number | null = null;
  private unlockListenerAttached = false;
  private detachLifecycleListeners: (() => void) | null = null;

  private onSpeakingChange: (ids: Set<string>) => void;
  private onNeedsTapChange: (needsTap: boolean) => void;
  private onDiagnosticsChange: (diag: VoiceDiagnostics) => void;
  private onError: (msg: string | null) => void;

  constructor(
    db: Database,
    code: string,
    uid: string,
    callbacks: {
      onSpeakingChange: (ids: Set<string>) => void;
      onNeedsTapChange: (needsTap: boolean) => void;
      onDiagnosticsChange: (diag: VoiceDiagnostics) => void;
      onError: (msg: string | null) => void;
    }
  ) {
    this.db = db;
    this.code = code;
    this.uid = uid;
    this.onSpeakingChange = callbacks.onSpeakingChange;
    this.onNeedsTapChange = callbacks.onNeedsTapChange;
    this.onDiagnosticsChange = callbacks.onDiagnosticsChange;
    this.onError = callbacks.onError;
  }

  getForceLoudspeaker(): boolean {
    return this.forceLoudspeaker;
  }

  private ensureAudioContextUnlocked(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      if (!this.audioCtx || this.audioCtx.state === 'closed') {
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  private setupLocalAnalyser(stream: MediaStream): void {
    try {
      this.localSource?.disconnect();
    } catch {
      // ignore
    }
    this.localSource = null;
    this.localAnalyser = null;

    if (this.localMonitorStream) {
      for (const track of this.localMonitorStream.getTracks()) {
        track.stop();
      }
      this.localMonitorStream = null;
    }

    const ctx = this.ensureAudioContextUnlocked();
    if (!ctx) return;

    try {
      this.localMonitorStream = stream.clone();
      this.localAnalyser = ctx.createAnalyser();
      this.localAnalyser.fftSize = 256;
      this.localSource = ctx.createMediaStreamSource(this.localMonitorStream);
      this.localSource.connect(this.localAnalyser);
    } catch {
      // Ignore analyser errors
    }
  }

  private applyAudioSessionForVoice(noMic: boolean): void {
    const session = getNavigatorAudioSession();
    if (!session) return;
    try {
      session.type = noMic ? 'playback' : 'play-and-record';
    } catch {
      // ignore unsupported session types
    }
  }

  private async acquireMicStream(): Promise<MediaStream | null> {
    if (typeof navigator.mediaDevices?.getUserMedia !== 'function') {
      return null;
    }
    try {
      return await withTimeout(
        navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        }),
        20000,
        'Permintaan mikrofon tamat tempoh'
      );
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'TimeoutError') {
        throw err;
      }
      // Fallback to unconstrained audio when hardware/browser rejects echo/AGC options
      return await withTimeout(
        navigator.mediaDevices.getUserMedia({ audio: true }),
        10000,
        'Permintaan mikrofon tamat tempoh'
      );
    }
  }

  private applyPreferredSpeakerSink(el: HTMLMediaElement): void {
    if (!('setSinkId' in el) || !navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        const outputs = devices.filter((d) => d.kind === 'audiooutput' && d.deviceId);
        const speaker = outputs.find(
          (d) =>
            /speaker|loud|pembesar|hands-free/i.test(d.label) &&
            !/earpiece|receiver/i.test(d.label)
        );
        if (speaker) {
          (
            el as HTMLMediaElement & { setSinkId: (id: string) => Promise<void> }
          )
            .setSinkId(speaker.deviceId)
            .catch(() => {});
        }
      })
      .catch(() => {});
  }

  private attachLifecycleListeners(): void {
    if (this.detachLifecycleListeners || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    const onReturnToForeground = () => {
      if (!this.joined) return;
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - this.lastResumeAttemptAt < 450) return;
      this.lastResumeAttemptAt = now;
      this.recoverAfterForeground().catch(() => {});
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        onReturnToForeground();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onReturnToForeground);
    window.addEventListener('focus', onReturnToForeground);

    this.detachLifecycleListeners = () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onReturnToForeground);
      window.removeEventListener('focus', onReturnToForeground);
    };
  }

  private attachConnectedWatcher(): void {
    if (this.unsubConnected) return;
    const connectedRef = ref(this.db, '.info/connected');
    this.unsubConnected = onValue(
      connectedRef,
      (snap) => {
        if (!this.joined || snap.val() !== true) return;
        const myPartRef = ref(this.db, `rooms/${this.code}/voice/participants/${this.uid}`);
        onDisconnect(myPartRef).remove().catch(() => {});
        // Re-announce presence if RTDB disconnected us while app was backgrounded (e.g. WhatsApp)
        if (!this.participants[this.uid] && this.selfJoinedAt > 0) {
          set(myPartRef, { muted: this.muted, joinedAt: this.selfJoinedAt }).catch(() => {});
        }
      },
      () => {}
    );
  }

  private async recoverAfterForeground(): Promise<void> {
    if (!this.joined || this.recovering) return;
    this.recovering = true;
    try {
      this.applyAudioSessionForVoice(this.noMic);
      this.ensureAudioContextUnlocked();

      // Verify local mic tracks didn't end while mobile OS suspended the tab for WhatsApp
      if (!this.noMic && typeof navigator.mediaDevices?.getUserMedia === 'function') {
        const tracks = this.localStream?.getAudioTracks() ?? [];
        const micDead = tracks.length === 0 || tracks.some((t) => t.readyState === 'ended');
        if (micDead) {
          for (const t of tracks) {
            try {
              t.stop();
            } catch {
              // ignore
            }
          }
          try {
            const newStream = await this.acquireMicStream();
            if (newStream && this.joined) {
              for (const t of newStream.getAudioTracks()) {
                t.enabled = !this.muted;
              }
              this.localStream = newStream;
              this.setupLocalAnalyser(newStream);
              const newTrack = newStream.getAudioTracks()[0];
              if (newTrack) {
                await Promise.all(
                  Array.from(this.peers.values()).map(async (record) => {
                    const sender = record.pc
                      .getSenders()
                      .find((s) => !s.track || s.track.kind === 'audio');
                    if (sender) {
                      await sender.replaceTrack(newTrack).catch(() => {});
                    }
                  })
                );
              }
            }
          } catch {
            // Keep existing session alive even if mic reacquire fails momentarily
          }
        }
      }

      if (!this.joined) return;

      const otherIds = Object.keys(this.participants).filter((id) => id !== this.uid);
      const missingPresence = !this.participants[this.uid];
      const anyPeerUnhealthy = otherIds.some((peerUid) => {
        const rec = this.peers.get(peerUid);
        return !rec || !this.isPeerConnected(rec);
      });

      if (missingPresence || anyPeerUnhealthy) {
        const freshJoinedAt = Math.max(Date.now(), this.selfJoinedAt + 1);
        this.selfJoinedAt = freshJoinedAt;
        const myPartRef = ref(this.db, `rooms/${this.code}/voice/participants/${this.uid}`);
        onDisconnect(myPartRef).remove().catch(() => {});
        await withTimeout(
          set(myPartRef, { muted: this.muted, joinedAt: freshJoinedAt }),
          3500
        ).catch(() => {});
        await this.reconnectAll();
      } else {
        await this.resumeAudio();
      }
    } finally {
      this.recovering = false;
    }
  }

  async join(): Promise<{ noMic: boolean }> {
    if (this.joined) return { noMic: this.noMic };
    this.onError(null);

    if (typeof window === 'undefined' || typeof RTCPeerConnection === 'undefined') {
      const msg = 'Pelayar tidak menyokong sembang suara';
      this.onError(msg);
      throw new Error(msg);
    }

    const myGen = ++this.joinGeneration;

    // Unlock WebAudio synchronously inside user gesture before any await
    this.ensureAudioContextUnlocked();

    const session = getNavigatorAudioSession();
    if (session) {
      try {
        session.type = 'auto';
      } catch {
        // ignore
      }
    }

    let stream: MediaStream | null = null;
    let noMic = false;

    if (typeof navigator.mediaDevices?.getUserMedia === 'function') {
      try {
        stream = await this.acquireMicStream();
      } catch {
        noMic = true;
      }
    } else {
      noMic = true;
    }

    // Abort cleanly if leave() was called while awaiting mic permission
    if (myGen !== this.joinGeneration) {
      if (stream) {
        for (const t of stream.getTracks()) t.stop();
      }
      return { noMic };
    }

    this.applyAudioSessionForVoice(noMic);

    this.localStream = stream;
    this.noMic = noMic;
    this.muted = noMic;

    if (noMic) {
      this.onError('Mod dengar sahaja (tiada mikrofon)');
    }

    if (stream) {
      this.setupLocalAnalyser(stream);
    }

    const myJoinedAt = Date.now();
    this.selfJoinedAt = myJoinedAt;
    this.retryCounts.clear();
    this.earlyRemoteIce.clear();

    const myInboxRef = ref(this.db, `rooms/${this.code}/voice/signals/${this.uid}`);
    await withTimeout(remove(myInboxRef), 1800).catch(() => {});

    if (myGen !== this.joinGeneration) {
      await this.leave();
      return { noMic };
    }

    this.signalChain = Promise.resolve();
    this.unsubSignals = onChildAdded(
      myInboxRef,
      (snap) => {
        const val = snap.val() as SignalMessage | null;
        remove(snap.ref).catch(() => {});
        if (val && val.from && val.from !== this.uid) {
          this.signalChain = this.signalChain
            .then(() => this.handleSignal(val))
            .catch(() => {});
        }
      },
      () => {}
    );

    // Mark joined only once signal listener is live, then announce in participants
    this.joined = true;
    this.attachLifecycleListeners();
    this.attachConnectedWatcher();

    const myPartRef = ref(this.db, `rooms/${this.code}/voice/participants/${this.uid}`);
    onDisconnect(myPartRef).remove().catch(() => {});
    try {
      await withTimeout(
        set(myPartRef, { muted: this.muted, joinedAt: myJoinedAt }),
        4500,
        'Gagal menyertai saluran suara bilik'
      );
    } catch (err) {
      await this.leave();
      const msg =
        err instanceof Error ? err.message : 'Gagal menulis status suara ke pelayan';
      this.onError(msg);
      throw err;
    }

    if (myGen !== this.joinGeneration) {
      await this.leave();
      return { noMic };
    }

    this.speakingInterval = window.setInterval(() => this.sampleSpeaking(), 200);
    this.watchdogInterval = window.setInterval(() => this.checkPeerHealth(), 2500);
    this.syncParticipants(this.participants);

    return { noMic };
  }

  private isPeerConnected(record: PeerRecord): boolean {
    const cs = record.pc.connectionState;
    const ics = record.pc.iceConnectionState;
    return cs === 'connected' || ics === 'connected' || ics === 'completed';
  }

  private isPeerFailed(record: PeerRecord): boolean {
    if (record.timedOut) return true;
    const cs = record.pc.connectionState;
    const ics = record.pc.iceConnectionState;
    return cs === 'failed' || ics === 'failed';
  }

  syncParticipants(nextParticipants: Record<string, VoiceParticipant>): void {
    this.participants = nextParticipants;
    if (!this.joined) {
      this.emitDiagnostics();
      return;
    }

    const activeIds = new Set(Object.keys(nextParticipants).filter((id) => id !== this.uid));

    // Close departed peers OR peers whose joinedAt genuinely changed after adoption
    for (const [peerUid, record] of this.peers.entries()) {
      const info = nextParticipants[peerUid];
      if (!activeIds.has(peerUid)) {
        this.retryCounts.delete(peerUid);
        this.earlyRemoteIce.delete(peerUid);
        this.closePeer(peerUid);
        continue;
      }
      if (info?.joinedAt !== undefined) {
        if (record.peerJoinedAt === undefined) {
          // Signal arrived slightly before participants listener -> adopt joinedAt cleanly
          record.peerJoinedAt = info.joinedAt;
        } else if (record.peerJoinedAt !== info.joinedAt) {
          this.retryCounts.delete(peerUid);
          this.earlyRemoteIce.delete(peerUid);
          this.closePeer(peerUid);
        }
      }
    }

    // Connect to new peers (smaller uid initiates immediately; larger uid waits 3.5s fallback)
    for (const peerUid of activeIds) {
      if (!this.peers.has(peerUid)) {
        const peerJoinedAt = nextParticipants[peerUid]?.joinedAt;
        if (this.uid < peerUid) {
          this.createOfferForPeer(peerUid, peerJoinedAt).catch(() => {});
        } else {
          const record = this.createPeerConnection(peerUid, peerJoinedAt);
          record.fallbackOfferTimer = window.setTimeout(() => {
            if (!this.joined || !this.participants[peerUid]) return;
            const cur = this.peers.get(peerUid);
            if (cur === record && !cur.remoteDescSet && !cur.makingOffer) {
              this.createOfferForPeer(peerUid, peerJoinedAt).catch(() => {});
            }
          }, 3500);
        }
      }
    }

    this.emitDiagnostics();
  }

  private checkPeerHealth(): void {
    if (!this.joined) return;
    const now = Date.now();
    let changed = false;

    for (const [peerUid, record] of this.peers.entries()) {
      if (!this.participants[peerUid]) continue;

      if (this.isPeerConnected(record)) {
        if (this.retryCounts.has(peerUid)) {
          this.retryCounts.delete(peerUid);
        }
        if (record.timedOut) {
          record.timedOut = false;
          changed = true;
        }
        continue;
      }

      if (record.timedOut || record.makingOffer) continue;

      const elapsed = now - record.lastAttemptAt;
      const isInitiator = this.uid < peerUid;
      const needsRetry = isInitiator
        ? (!record.remoteDescSet && elapsed >= 4500) || elapsed >= 8000
        : (!record.remoteDescSet && elapsed >= 4000) || elapsed >= 9500;

      if (!needsRetry) continue;

      const attempts = this.retryCounts.get(peerUid) ?? 0;
      if (attempts >= 4) {
        record.timedOut = true;
        changed = true;
        continue;
      }

      this.retryCounts.set(peerUid, attempts + 1);
      const latestJoinedAt = this.participants[peerUid]?.joinedAt ?? record.peerJoinedAt;
      this.createOfferForPeer(peerUid, latestJoinedAt).catch(() => {});
    }

    if (changed) {
      this.emitDiagnostics();
    }
  }

  async reconnectAll(): Promise<void> {
    if (!this.joined) return;
    this.retryCounts.clear();
    this.earlyRemoteIce.clear();
    this.ensureAudioContextUnlocked();
    this.applyAudioSessionForVoice(this.noMic);

    for (const [peerUid, record] of [...this.peers.entries()]) {
      record.timedOut = false;
      if (!this.isPeerConnected(record)) {
        this.closePeer(peerUid);
      }
    }

    for (const [peerUid, info] of Object.entries(this.participants)) {
      if (peerUid === this.uid) continue;
      if (!this.peers.has(peerUid)) {
        this.createOfferForPeer(peerUid, info?.joinedAt).catch(() => {});
      }
    }

    this.emitDiagnostics();
    await this.resumeAudio();
  }

  private emitDiagnostics(): void {
    const otherIds = Object.keys(this.participants).filter((id) => id !== this.uid);
    let connectedPeers = 0;
    let hasFailedPeer = false;

    for (const peerUid of otherIds) {
      const rec = this.peers.get(peerUid);
      if (!rec) continue;
      if (this.isPeerConnected(rec)) {
        connectedPeers += 1;
      } else if (this.isPeerFailed(rec)) {
        hasFailedPeer = true;
      }
    }

    this.onDiagnosticsChange({
      connectedPeers,
      otherVoicePeers: otherIds.length,
      hasFailedPeer,
    });
  }

  private createPeerConnection(
    peerUid: string,
    peerJoinedAt: number | undefined,
    connId: string = makeConnId()
  ): PeerRecord {
    const pc = new RTCPeerConnection({
      iceServers: getIceServers(),
      iceCandidatePoolSize: 6,
    });

    const record: PeerRecord = {
      connId,
      pc,
      peerJoinedAt,
      remoteDescSet: false,
      localDescSignalSent: false,
      makingOffer: false,
      offerSentAt: 0,
      lastAttemptAt: Date.now(),
      timedOut: false,
      iceQueue: [],
      outgoingIceQueue: [],
      remoteStream: new MediaStream(),
      mediaEl: null,
      reconnectTimer: null,
      fallbackOfferTimer: null,
    };

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream);
      }
    } else {
      // Listen-only peer still needs an audio recvonly transceiver so SDP negotiates incoming audio
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    pc.onicecandidate = (event) => {
      if (!event.candidate || this.peers.get(peerUid) !== record) return;
      const candInit = event.candidate.toJSON();
      if (!record.localDescSignalSent) {
        record.outgoingIceQueue.push(candInit);
        return;
      }
      this.sendSignal(peerUid, {
        from: this.uid,
        fromJoinedAt: this.selfJoinedAt || undefined,
        toJoinedAt: record.peerJoinedAt,
        connId: record.connId,
        type: 'ice',
        payload: JSON.stringify(candInit),
      }).catch(() => {});
    };

    pc.ontrack = (event) => {
      if (this.peers.get(peerUid) !== record) return;
      const incomingTrack = event.track;
      if (incomingTrack) {
        const existingTracks = record.remoteStream.getTracks();
        if (!existingTracks.some((t) => t.id === incomingTrack.id)) {
          record.remoteStream.addTrack(incomingTrack);
        }
        incomingTrack.onunmute = () => {
          this.emitDiagnostics();
          if (record.mediaEl && record.mediaEl.paused) {
            record.mediaEl.play().catch(() => {});
          }
        };
      }
      const stream = event.streams[0] ?? record.remoteStream;
      this.attachRemoteAudio(record, stream);
      this.emitDiagnostics();
    };

    const handleStateChange = () => {
      if (this.peers.get(peerUid) !== record) return;
      if (this.isPeerConnected(record)) {
        record.timedOut = false;
        this.retryCounts.delete(peerUid);
      }
      this.emitDiagnostics();

      if (
        (pc.connectionState === 'failed' || pc.iceConnectionState === 'failed') &&
        this.joined &&
        this.uid < peerUid
      ) {
        const attempts = this.retryCounts.get(peerUid) ?? 0;
        if (attempts >= 4) {
          record.timedOut = true;
          this.emitDiagnostics();
          return;
        }
        if (record.reconnectTimer !== null) {
          window.clearTimeout(record.reconnectTimer);
        }
        record.reconnectTimer = window.setTimeout(() => {
          if (!this.joined || !this.participants[peerUid]) return;
          this.retryCounts.set(peerUid, attempts + 1);
          const latestJoinedAt = this.participants[peerUid]?.joinedAt;
          this.closePeer(peerUid);
          this.createOfferForPeer(peerUid, latestJoinedAt).catch(() => {});
        }, 1800);
      }
    };

    pc.onconnectionstatechange = handleStateChange;
    pc.oniceconnectionstatechange = handleStateChange;
    pc.onsignalingstatechange = () => this.emitDiagnostics();

    this.peers.set(peerUid, record);
    return record;
  }

  private async flushOutgoingIce(peerUid: string, record: PeerRecord): Promise<void> {
    while (record.outgoingIceQueue.length > 0) {
      if (!this.joined || this.peers.get(peerUid) !== record) return;
      const cand = record.outgoingIceQueue.shift()!;
      await this.sendSignal(peerUid, {
        from: this.uid,
        fromJoinedAt: this.selfJoinedAt || undefined,
        toJoinedAt: record.peerJoinedAt,
        connId: record.connId,
        type: 'ice',
        payload: JSON.stringify(cand),
      }).catch(() => {});
    }
  }

  private attachRemoteAudio(record: PeerRecord, stream: MediaStream): void {
    // Never attach createMediaStreamSource() to remote stream;
    // off-screen <video playsinline> routes to loudspeaker reliably across mobile browsers.
    if (!record.mediaEl) {
      const video = document.createElement('video');
      video.autoplay = true;
      video.muted = false;
      try {
        video.volume = 1.0;
      } catch {
        // ignore read-only volume on iOS Safari
      }
      video.playsInline = true;
      video.setAttribute('playsinline', 'true');
      video.setAttribute('webkit-playsinline', 'true');
      video.style.position = 'fixed';
      video.style.width = '1px';
      video.style.height = '1px';
      video.style.opacity = '0';
      video.style.pointerEvents = 'none';
      video.style.left = '-9999px';
      document.body.appendChild(video);
      record.mediaEl = video;
      this.applyPreferredSpeakerSink(video);
    }

    const mediaEl = record.mediaEl;
    if (mediaEl.srcObject !== stream) {
      mediaEl.srcObject = stream;
    }

    mediaEl.play().catch(() => {
      this.onNeedsTapChange(true);
      this.attachAutoUnlockListener();
    });

    if (isMobileDevice()) {
      window.setTimeout(() => {
        if (!this.joined || record.mediaEl !== mediaEl) return;
        this.applyAudioSessionForVoice(this.noMic);
        this.applyPreferredSpeakerSink(mediaEl);
        if (mediaEl.paused) {
          mediaEl.play().catch(() => {});
        }
      }, 100);
    }
  }

  private attachAutoUnlockListener(): void {
    if (this.unlockListenerAttached || typeof window === 'undefined') return;
    this.unlockListenerAttached = true;

    const unlock = () => {
      this.unlockListenerAttached = false;
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('touchstart', unlock);
      this.resumeAudio().catch(() => {});
    };

    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('touchstart', unlock, { once: true });
  }

  private async createOfferForPeer(
    peerUid: string,
    peerJoinedAt: number | undefined
  ): Promise<void> {
    this.closePeer(peerUid);
    const record = this.createPeerConnection(peerUid, peerJoinedAt);
    record.makingOffer = true;
    record.lastAttemptAt = Date.now();
    try {
      const offer = await record.pc.createOffer();
      if (!this.joined || this.peers.get(peerUid) !== record) return;
      await record.pc.setLocalDescription(offer);
      record.offerSentAt = Date.now();
      await this.sendSignal(peerUid, {
        from: this.uid,
        fromJoinedAt: this.selfJoinedAt || undefined,
        toJoinedAt: record.peerJoinedAt,
        connId: record.connId,
        type: 'offer',
        payload: JSON.stringify(offer),
      });
      record.localDescSignalSent = true;
      await this.flushOutgoingIce(peerUid, record);
    } finally {
      record.makingOffer = false;
    }
  }

  private queueEarlyIce(peerUid: string, msg: SignalMessage, candidate: RTCIceCandidateInit): void {
    const now = Date.now();
    const list = (this.earlyRemoteIce.get(peerUid) ?? []).filter(
      (item) => now - item.ts < 15000
    );
    list.push({
      connId: msg.connId,
      candidate,
      ts: now,
    });
    if (list.length > 32) {
      list.splice(0, list.length - 32);
    }
    this.earlyRemoteIce.set(peerUid, list);
  }

  private async handleSignal(msg: SignalMessage): Promise<void> {
    if (!this.joined) return;
    if (msg.toJoinedAt !== undefined && this.selfJoinedAt > 0 && msg.toJoinedAt !== this.selfJoinedAt) {
      return;
    }
    if (msg.ts !== undefined && this.selfJoinedAt > 0 && msg.ts < this.selfJoinedAt - 4000) {
      return;
    }

    const peerUid = msg.from;
    const effectiveJoinedAt = msg.fromJoinedAt ?? this.participants[peerUid]?.joinedAt;

    if (msg.type === 'offer') {
      const existing = this.peers.get(peerUid);
      const polite = this.uid > peerUid;
      const offerCollision = Boolean(
        existing && (existing.makingOffer || existing.pc.signalingState !== 'stable')
      );

      // Impolite peer yields if its own offer has been unanswered >= 2.5s (deadlock guard)
      if (offerCollision && !polite) {
        const elapsedSinceOffer = existing ? Date.now() - existing.offerSentAt : 0;
        if (elapsedSinceOffer < 2500) {
          return;
        }
      }

      if (existing) {
        this.closePeer(peerUid);
      }

      const record = this.createPeerConnection(
        peerUid,
        effectiveJoinedAt,
        msg.connId ?? makeConnId()
      );
      record.lastAttemptAt = Date.now();

      // Recover any ICE candidates that arrived just before the offer
      const early = this.earlyRemoteIce.get(peerUid);
      if (early && early.length > 0) {
        const remaining: EarlyIceItem[] = [];
        for (const item of early) {
          if (!msg.connId || !item.connId || item.connId === msg.connId) {
            record.iceQueue.push(item.candidate);
          } else {
            remaining.push(item);
          }
        }
        if (remaining.length > 0) {
          this.earlyRemoteIce.set(peerUid, remaining);
        } else {
          this.earlyRemoteIce.delete(peerUid);
        }
      }

      const desc = JSON.parse(msg.payload) as RTCSessionDescriptionInit;
      await record.pc.setRemoteDescription(new RTCSessionDescription(desc));
      record.remoteDescSet = true;
      await this.flushIceQueue(record);

      const answer = await record.pc.createAnswer();
      if (!this.joined || this.peers.get(peerUid) !== record) return;
      await record.pc.setLocalDescription(answer);
      await this.sendSignal(peerUid, {
        from: this.uid,
        fromJoinedAt: this.selfJoinedAt || undefined,
        toJoinedAt: record.peerJoinedAt,
        connId: record.connId,
        type: 'answer',
        payload: JSON.stringify(answer),
      });
      record.localDescSignalSent = true;
      await this.flushOutgoingIce(peerUid, record);
      this.emitDiagnostics();
      return;
    }

    const record = this.peers.get(peerUid);

    if (msg.type === 'answer') {
      if (!record) return;
      if (msg.connId && record.connId && msg.connId !== record.connId) return;
      if (record.pc.signalingState !== 'have-local-offer') return;
      const desc = JSON.parse(msg.payload) as RTCSessionDescriptionInit;
      await record.pc.setRemoteDescription(new RTCSessionDescription(desc));
      record.remoteDescSet = true;
      if (effectiveJoinedAt !== undefined && record.peerJoinedAt === undefined) {
        record.peerJoinedAt = effectiveJoinedAt;
      }
      await this.flushIceQueue(record);
      this.emitDiagnostics();
      return;
    }

    if (msg.type === 'ice') {
      const candidate = JSON.parse(msg.payload) as RTCIceCandidateInit;
      if (!record || (msg.connId && record.connId && msg.connId !== record.connId)) {
        this.queueEarlyIce(peerUid, msg, candidate);
        return;
      }
      if (record.remoteDescSet) {
        await record.pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      } else {
        record.iceQueue.push(candidate);
      }
    }
  }

  private async flushIceQueue(record: PeerRecord): Promise<void> {
    while (record.iceQueue.length > 0) {
      const cand = record.iceQueue.shift()!;
      await record.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
    }
  }

  private async sendSignal(toUid: string, msg: SignalMessage): Promise<void> {
    const clean: Record<string, string | number> = {
      from: msg.from,
      type: msg.type,
      payload: msg.payload,
      ts: msg.ts ?? Date.now(),
    };
    if (msg.fromJoinedAt !== undefined) clean.fromJoinedAt = msg.fromJoinedAt;
    if (msg.toJoinedAt !== undefined) clean.toJoinedAt = msg.toJoinedAt;
    if (msg.connId !== undefined) clean.connId = msg.connId;
    await push(ref(this.db, `rooms/${this.code}/voice/signals/${toUid}`), clean);
  }

  private sampleSpeaking(): void {
    const speaking = new Set<string>();
    const buf = new Uint8Array(128);

    if (!this.muted && this.localAnalyser) {
      this.localAnalyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / buf.length);
      const speechThreshold = this.forceLoudspeaker ? 0.04 : 0.03;
      if (rms > speechThreshold) {
        speaking.add(this.uid);
      }
    }

    // Native WebRTC receiver audioLevel avoids attaching Web Audio to remote streams
    for (const [peerUid, record] of this.peers.entries()) {
      if (this.participants[peerUid]?.muted) continue;
      for (const receiver of record.pc.getReceivers()) {
        if (receiver.track?.kind !== 'audio') continue;
        const sources = receiver.getSynchronizationSources?.() ?? [];
        if (sources.some((s) => (s.audioLevel ?? 0) > 0.02)) {
          speaking.add(peerUid);
          break;
        }
      }
    }

    this.onSpeakingChange(speaking);
  }

  async setMuted(nextMuted: boolean): Promise<void> {
    if (this.noMic) return;
    this.muted = nextMuted;
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !nextMuted;
      }
    }
    if (this.joined) {
      await set(
        ref(this.db, `rooms/${this.code}/voice/participants/${this.uid}/muted`),
        nextMuted
      ).catch(() => {});
    }
  }

  async setForceLoudspeaker(next: boolean): Promise<boolean> {
    this.forceLoudspeaker = next;
    if (!this.joined) return this.forceLoudspeaker;

    if (!this.noMic && typeof navigator.mediaDevices?.getUserMedia === 'function') {
      const existingTrack = this.localStream?.getAudioTracks()[0];
      if (existingTrack && typeof existingTrack.applyConstraints === 'function') {
        await existingTrack
          .applyConstraints({
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          })
          .catch(() => {});
      }
    }

    this.applyAudioSessionForVoice(this.noMic);

    // Refresh remote <video> sink routing without interrupting playback
    for (const record of this.peers.values()) {
      const el = record.mediaEl;
      if (!el) continue;
      this.applyPreferredSpeakerSink(el);
      if (el.paused) {
        try {
          await el.play();
        } catch {
          this.onNeedsTapChange(true);
          this.attachAutoUnlockListener();
        }
      }
    }

    return this.forceLoudspeaker;
  }

  async resumeAudio(): Promise<void> {
    this.ensureAudioContextUnlocked();
    this.applyAudioSessionForVoice(this.noMic);
    let anyFailed = false;
    for (const record of this.peers.values()) {
      if (record.mediaEl) {
        this.applyPreferredSpeakerSink(record.mediaEl);
        try {
          await record.mediaEl.play();
        } catch {
          anyFailed = true;
        }
      }
    }
    this.onNeedsTapChange(anyFailed);
  }

  private closePeer(peerUid: string): void {
    const record = this.peers.get(peerUid);
    if (!record) return;
    if (record.reconnectTimer !== null) {
      window.clearTimeout(record.reconnectTimer);
    }
    if (record.fallbackOfferTimer !== null) {
      window.clearTimeout(record.fallbackOfferTimer);
    }
    try {
      record.pc.close();
    } catch {
      // ignore
    }
    if (record.mediaEl) {
      record.mediaEl.srcObject = null;
      record.mediaEl.remove();
    }
    this.peers.delete(peerUid);
  }

  async leave(): Promise<void> {
    this.joinGeneration += 1;
    this.joined = false;
    this.noMic = false;
    this.recovering = false;
    this.selfJoinedAt = 0;
    this.retryCounts.clear();
    this.earlyRemoteIce.clear();

    if (this.detachLifecycleListeners) {
      this.detachLifecycleListeners();
      this.detachLifecycleListeners = null;
    }
    if (this.unsubConnected) {
      this.unsubConnected();
      this.unsubConnected = null;
    }
    if (this.speakingInterval !== null) {
      window.clearInterval(this.speakingInterval);
      this.speakingInterval = null;
    }
    if (this.watchdogInterval !== null) {
      window.clearInterval(this.watchdogInterval);
      this.watchdogInterval = null;
    }
    if (this.unsubSignals) {
      this.unsubSignals();
      this.unsubSignals = null;
    }

    for (const peerUid of [...this.peers.keys()]) {
      this.closePeer(peerUid);
    }

    try {
      this.localSource?.disconnect();
    } catch {
      // ignore
    }
    this.localSource = null;
    this.localAnalyser = null;

    if (this.localMonitorStream) {
      for (const track of this.localMonitorStream.getTracks()) {
        track.stop();
      }
      this.localMonitorStream = null;
    }

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }

    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }

    const session = getNavigatorAudioSession();
    if (session) {
      try {
        session.type = 'playback';
        session.type = 'auto';
      } catch {
        // ignore
      }
    }

    const myPartRef = ref(this.db, `rooms/${this.code}/voice/participants/${this.uid}`);
    await onDisconnect(myPartRef).cancel().catch(() => {});
    await remove(myPartRef).catch(() => {});

    this.onNeedsTapChange(false);
    this.onSpeakingChange(new Set());
    this.emitDiagnostics();
  }
}

export interface VoiceChatState {
  joined: boolean;
  joining: boolean;
  muted: boolean;
  noMic: boolean;
  needsTap: boolean;
  forceLoudspeaker: boolean;
  switchingSpeaker: boolean;
  error: string | null;
  voiceIds: Set<string>;
  speakingIds: Set<string>;
  isSelfSpeaking: boolean;
  connectedPeers: number;
  otherVoicePeers: number;
  hasFailedPeer: boolean;
  join: () => Promise<void>;
  leave: () => Promise<void>;
  reconnect: () => Promise<void>;
  toggleMute: () => Promise<void>;
  toggleLoudspeaker: () => Promise<void>;
  resumeAudio: () => Promise<void>;
  clearError: () => void;
}

export function useVoiceChat(db: Database | null, code: string | null, uid: string | null): VoiceChatState {
  const [joined, setJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [muted, setMuted] = useState(false);
  const [noMic, setNoMic] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const [forceLoudspeaker, setForceLoudspeaker] = useState<boolean>(() => isMobileDevice());
  const [switchingSpeaker, setSwitchingSpeaker] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voiceIds, setVoiceIds] = useState<Set<string>>(() => new Set());
  const [speakingIds, setSpeakingIds] = useState<Set<string>>(() => new Set());
  const [diag, setDiag] = useState<VoiceDiagnostics>({
    connectedPeers: 0,
    otherVoicePeers: 0,
    hasFailedPeer: false,
  });

  const meshRef = useRef<VoiceMesh | null>(null);

  useEffect(() => {
    if (!db || !code || !uid) {
      setVoiceIds(new Set());
      setSpeakingIds(new Set());
      setJoined(false);
      setNoMic(false);
      setDiag({ connectedPeers: 0, otherVoicePeers: 0, hasFailedPeer: false });
      return;
    }

    const mesh = new VoiceMesh(db, code, uid, {
      onSpeakingChange: setSpeakingIds,
      onNeedsTapChange: setNeedsTap,
      onDiagnosticsChange: setDiag,
      onError: setError,
    });
    meshRef.current = mesh;
    setForceLoudspeaker(mesh.getForceLoudspeaker());

    const partRef = ref(db, `rooms/${code}/voice/participants`);
    const unsub = onValue(
      partRef,
      (snap) => {
        const val = (snap.val() ?? {}) as Record<string, VoiceParticipant>;
        setVoiceIds(new Set(Object.keys(val)));
        mesh.syncParticipants(val);
      },
      () => {}
    );

    return () => {
      unsub();
      mesh.leave().catch(() => {});
      meshRef.current = null;
      setJoined(false);
      setMuted(false);
      setNoMic(false);
    };
  }, [db, code, uid]);

  const join = useCallback(async () => {
    if (!meshRef.current || joined || joining) return;
    setJoining(true);
    setError(null);
    try {
      const res = await meshRef.current.join();
      setJoined(true);
      setNoMic(res.noMic);
      setMuted(res.noMic);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyertai sembang suara';
      setError(msg);
    } finally {
      setJoining(false);
    }
  }, [joined, joining]);

  const leave = useCallback(async () => {
    if (!meshRef.current) return;
    await meshRef.current.leave();
    setJoined(false);
    setMuted(false);
    setNoMic(false);
  }, []);

  const reconnect = useCallback(async () => {
    if (!meshRef.current || !joined) return;
    await meshRef.current.reconnectAll();
  }, [joined]);

  const toggleMute = useCallback(async () => {
    if (!meshRef.current || !joined || noMic) return;
    const next = !muted;
    setMuted(next);
    await meshRef.current.setMuted(next);
  }, [joined, muted, noMic]);

  const toggleLoudspeaker = useCallback(async () => {
    if (!meshRef.current || !joined || switchingSpeaker) return;
    setSwitchingSpeaker(true);
    const next = !forceLoudspeaker;
    try {
      const result = await meshRef.current.setForceLoudspeaker(next);
      setForceLoudspeaker(result);
    } finally {
      setSwitchingSpeaker(false);
    }
  }, [joined, switchingSpeaker, forceLoudspeaker]);

  const resumeAudio = useCallback(async () => {
    if (!meshRef.current) return;
    await meshRef.current.resumeAudio();
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const isSelfSpeaking = Boolean(uid && speakingIds.has(uid));

  return {
    joined,
    joining,
    muted,
    noMic,
    needsTap,
    forceLoudspeaker,
    switchingSpeaker,
    error,
    voiceIds,
    speakingIds,
    isSelfSpeaking,
    connectedPeers: diag.connectedPeers,
    otherVoicePeers: diag.otherVoicePeers,
    hasFailedPeer: diag.hasFailedPeer,
    join,
    leave,
    reconnect,
    toggleMute,
    toggleLoudspeaker,
    resumeAudio,
    clearError,
  };
}
