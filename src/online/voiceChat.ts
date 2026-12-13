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

interface SignalMessage {
  from: string;
  type: 'offer' | 'answer' | 'ice';
  payload: string;
}

interface VoiceParticipant {
  muted?: boolean;
  joinedAt?: number;
}

interface PeerRecord {
  pc: RTCPeerConnection;
  peerJoinedAt: number | undefined;
  remoteDescSet: boolean;
  makingOffer: boolean;
  iceQueue: RTCIceCandidateInit[];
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
  private joined = false;
  private muted = false;
  private noMic = false;
  private forceLoudspeaker: boolean = isMobileDevice();
  private lastSelfSpeechTs = 0;

  private signalChain: Promise<void> = Promise.resolve();
  private unsubSignals: (() => void) | null = null;
  private speakingInterval: number | null = null;
  private unlockListenerAttached = false;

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

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      if (!this.audioCtx || this.audioCtx.state === 'closed') {
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      this.localMonitorStream = stream.clone();
      this.localAnalyser = this.audioCtx.createAnalyser();
      this.localAnalyser.fftSize = 256;
      this.localSource = this.audioCtx.createMediaStreamSource(this.localMonitorStream);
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

  private async acquireMicStream(antiEchoSpeakerMode: boolean): Promise<MediaStream | null> {
    if (typeof navigator.mediaDevices?.getUserMedia !== 'function') {
      return null;
    }
    return navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: { ideal: true },
        noiseSuppression: { ideal: true },
        // Disable AGC in loudspeaker mode so mic sensitivity does not pump speaker bleed
        autoGainControl: { ideal: !antiEchoSpeakerMode },
        channelCount: { ideal: 1 },
      },
    });
  }

  private getTargetRemoteVolume(now: number): number {
    if (!this.forceLoudspeaker) return 1.0;
    // Double-talk ducking + slight headroom prevents micro-speaker clipping & feedback loops
    if (!this.muted && now - this.lastSelfSpeechTs < 380) {
      return 0.48;
    }
    return 0.88;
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

  async join(): Promise<{ noMic: boolean }> {
    if (this.joined) return { noMic: this.noMic };
    this.onError(null);

    if (typeof window === 'undefined' || typeof RTCPeerConnection === 'undefined') {
      const msg = 'Pelayar tidak menyokong sembang suara';
      this.onError(msg);
      throw new Error(msg);
    }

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
        stream = await this.acquireMicStream(this.forceLoudspeaker);
      } catch {
        noMic = true;
      }
    } else {
      noMic = true;
    }

    this.applyAudioSessionForVoice(noMic);

    this.localStream = stream;
    this.noMic = noMic;
    this.muted = noMic;
    this.joined = true;

    if (noMic) {
      this.onError('Mod dengar sahaja (tiada mikrofon)');
    }

    // Clone local stream for speaking analyser so outgoing WebRTC track is untouched
    if (stream) {
      this.setupLocalAnalyser(stream);
    }

    // Clear stale signals and attach signal listener BEFORE announcing ourselves
    const myInboxRef = ref(this.db, `rooms/${this.code}/voice/signals/${this.uid}`);
    await remove(myInboxRef).catch(() => {});

    this.signalChain = Promise.resolve();
    this.unsubSignals = onChildAdded(myInboxRef, (snap) => {
      const val = snap.val() as SignalMessage | null;
      remove(snap.ref).catch(() => {});
      if (val && val.from && val.from !== this.uid) {
        this.signalChain = this.signalChain
          .then(() => this.handleSignal(val))
          .catch(() => {});
      }
    });

    const myPartRef = ref(this.db, `rooms/${this.code}/voice/participants/${this.uid}`);
    await onDisconnect(myPartRef).remove().catch(() => {});
    await set(myPartRef, { muted: this.muted, joinedAt: Date.now() });

    this.speakingInterval = window.setInterval(() => this.sampleSpeaking(), 150);
    this.syncParticipants(this.participants);

    return { noMic };
  }

  syncParticipants(nextParticipants: Record<string, VoiceParticipant>): void {
    this.participants = nextParticipants;
    if (!this.joined) {
      this.emitDiagnostics();
      return;
    }

    const activeIds = new Set(Object.keys(nextParticipants).filter((id) => id !== this.uid));

    // Close departed peers OR peers whose joinedAt changed (rejoined/refreshed)
    for (const [peerUid, record] of this.peers.entries()) {
      const info = nextParticipants[peerUid];
      if (!activeIds.has(peerUid) || info?.joinedAt !== record.peerJoinedAt) {
        this.closePeer(peerUid);
      }
    }

    // Connect to new peers (smaller uid creates offer immediately; larger uid sets 4s fallback)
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
            if (cur && !cur.remoteDescSet && !cur.makingOffer) {
              this.createOfferForPeer(peerUid, peerJoinedAt).catch(() => {});
            }
          }, 4000);
        }
      }
    }

    this.emitDiagnostics();
  }

  private emitDiagnostics(): void {
    const otherIds = Object.keys(this.participants).filter((id) => id !== this.uid);
    let connectedPeers = 0;
    let hasFailedPeer = false;

    for (const peerUid of otherIds) {
      const rec = this.peers.get(peerUid);
      if (!rec) continue;
      const cs = rec.pc.connectionState;
      const ics = rec.pc.iceConnectionState;
      if (cs === 'connected' || ics === 'connected' || ics === 'completed') {
        connectedPeers += 1;
      } else if (cs === 'failed' || ics === 'failed') {
        hasFailedPeer = true;
      }
    }

    this.onDiagnosticsChange({
      connectedPeers,
      otherVoicePeers: otherIds.length,
      hasFailedPeer,
    });
  }

  private createPeerConnection(peerUid: string, peerJoinedAt: number | undefined): PeerRecord {
    const pc = new RTCPeerConnection({
      iceServers: getIceServers(),
      iceCandidatePoolSize: 4,
    });

    const record: PeerRecord = {
      pc,
      peerJoinedAt,
      remoteDescSet: false,
      makingOffer: false,
      iceQueue: [],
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
      if (event.candidate) {
        this.sendSignal(peerUid, {
          from: this.uid,
          type: 'ice',
          payload: JSON.stringify(event.candidate.toJSON()),
        }).catch(() => {});
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      this.attachRemoteAudio(record, stream);
    };

    const handleStateChange = () => {
      this.emitDiagnostics();
      if (
        (pc.connectionState === 'failed' || pc.iceConnectionState === 'failed') &&
        this.joined &&
        this.uid < peerUid
      ) {
        if (record.reconnectTimer !== null) {
          window.clearTimeout(record.reconnectTimer);
        }
        record.reconnectTimer = window.setTimeout(() => {
          if (!this.joined || !this.participants[peerUid]) return;
          const latestJoinedAt = this.participants[peerUid]?.joinedAt;
          this.closePeer(peerUid);
          this.createOfferForPeer(peerUid, latestJoinedAt).catch(() => {});
        }, 2000);
      }
    };

    pc.onconnectionstatechange = handleStateChange;
    pc.oniceconnectionstatechange = handleStateChange;

    this.peers.set(peerUid, record);
    return record;
  }

  private attachRemoteAudio(record: PeerRecord, stream: MediaStream): void {
    // IMPORTANT: Never attach createMediaStreamSource() to remote stream;
    // use off-screen <video playsinline> without display:none so mobile OS prefers loudspeaker over earpiece.
    if (!record.mediaEl) {
      const video = document.createElement('video');
      video.autoplay = true;
      video.muted = false;
      video.volume = this.getTargetRemoteVolume(Date.now());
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
    mediaEl.srcObject = stream;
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
      }, 80);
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
    try {
      const offer = await record.pc.createOffer();
      if (!this.joined || this.peers.get(peerUid) !== record) return;
      await record.pc.setLocalDescription(offer);
      await this.sendSignal(peerUid, {
        from: this.uid,
        type: 'offer',
        payload: JSON.stringify(offer),
      });
    } finally {
      record.makingOffer = false;
    }
  }

  private async handleSignal(msg: SignalMessage): Promise<void> {
    if (!this.joined) return;
    const peerUid = msg.from;
    const peerJoinedAt = this.participants[peerUid]?.joinedAt;

    if (msg.type === 'offer') {
      const existing = this.peers.get(peerUid);
      const polite = this.uid > peerUid;
      const offerCollision = Boolean(
        existing && (existing.makingOffer || existing.pc.signalingState !== 'stable')
      );

      if (offerCollision && !polite) {
        // Impolite peer ignores colliding offer
        return;
      }

      if (existing) {
        this.closePeer(peerUid);
      }

      const record = this.createPeerConnection(peerUid, peerJoinedAt);
      const desc = JSON.parse(msg.payload) as RTCSessionDescriptionInit;
      await record.pc.setRemoteDescription(new RTCSessionDescription(desc));
      record.remoteDescSet = true;
      await this.flushIceQueue(record);

      const answer = await record.pc.createAnswer();
      await record.pc.setLocalDescription(answer);
      await this.sendSignal(peerUid, {
        from: this.uid,
        type: 'answer',
        payload: JSON.stringify(answer),
      });
      return;
    }

    const record = this.peers.get(peerUid);
    if (!record) return;

    if (msg.type === 'answer') {
      if (record.pc.signalingState !== 'have-local-offer') return;
      const desc = JSON.parse(msg.payload) as RTCSessionDescriptionInit;
      await record.pc.setRemoteDescription(new RTCSessionDescription(desc));
      record.remoteDescSet = true;
      await this.flushIceQueue(record);
      return;
    }

    if (msg.type === 'ice') {
      const candidate = JSON.parse(msg.payload) as RTCIceCandidateInit;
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
    await push(ref(this.db, `rooms/${this.code}/voice/signals/${toUid}`), msg);
  }

  private sampleSpeaking(): void {
    const now = Date.now();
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
      const speechThreshold = this.forceLoudspeaker ? 0.042 : 0.03;
      if (rms > speechThreshold) {
        this.lastSelfSpeechTs = now;
        speaking.add(this.uid);
      }
    }

    const targetVolume = this.getTargetRemoteVolume(now);

    // Native WebRTC receiver audioLevel avoids attaching Web Audio to remote streams
    for (const [peerUid, record] of this.peers.entries()) {
      if (record.mediaEl) {
        const diff = Math.abs(record.mediaEl.volume - targetVolume);
        if (diff > 0.02) {
          record.mediaEl.volume = targetVolume;
        }
      }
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
      let updatedInPlace = false;

      // Try applyConstraints in-place first so native AEC adaptive filter stays warm
      if (existingTrack && typeof existingTrack.applyConstraints === 'function') {
        try {
          await existingTrack.applyConstraints({
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: !next,
          });
          updatedInPlace = true;
        } catch {
          updatedInPlace = false;
        }
      }

      if (!updatedInPlace) {
        // Fallback: stop existing mic tracks BEFORE requesting updated constraints (WebKit bug #287872)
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

        const session = getNavigatorAudioSession();
        if (session) {
          try {
            session.type = 'playback';
            session.type = 'auto';
          } catch {
            // ignore
          }
        }

        try {
          const newStream = await this.acquireMicStream(next);
          if (newStream) {
            for (const track of newStream.getAudioTracks()) {
              track.enabled = !this.muted;
            }
            this.applyAudioSessionForVoice(false);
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
          this.onError('Gagal menukar mod pembesar suara mikrofon.');
        }
      }
    } else {
      this.applyAudioSessionForVoice(this.noMic);
    }

    // Flush remote <video> media routes so OS re-evaluates output sink and applies anti-echo volume
    const targetVolume = this.getTargetRemoteVolume(Date.now());
    for (const record of this.peers.values()) {
      const el = record.mediaEl;
      if (!el || !el.srcObject) continue;
      const stream = el.srcObject;
      el.srcObject = null;
      el.load();
      el.volume = targetVolume;
      el.srcObject = stream;
      this.applyPreferredSpeakerSink(el);
      try {
        await el.play();
      } catch {
        this.onNeedsTapChange(true);
        this.attachAutoUnlockListener();
      }
    }

    return this.forceLoudspeaker;
  }

  async resumeAudio(): Promise<void> {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume().catch(() => {});
    }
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
    this.joined = false;
    this.noMic = false;
    if (this.speakingInterval !== null) {
      window.clearInterval(this.speakingInterval);
      this.speakingInterval = null;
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
    const unsub = onValue(partRef, (snap) => {
      const val = (snap.val() ?? {}) as Record<string, VoiceParticipant>;
      setVoiceIds(new Set(Object.keys(val)));
      mesh.syncParticipants(val);
    });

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
    toggleMute,
    toggleLoudspeaker,
    resumeAudio,
    clearError,
  };
}
