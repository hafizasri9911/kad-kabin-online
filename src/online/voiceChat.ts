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
  remoteDescSet: boolean;
  iceQueue: RTCIceCandidateInit[];
  audioEl: HTMLAudioElement | null;
  analyser: AnalyserNode | null;
  sourceNode: MediaStreamAudioSourceNode | null;
  reconnectTimer: number | null;
}

export class VoiceMesh {
  private db: Database;
  private code: string;
  private uid: string;

  private localStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;

  private peers = new Map<string, PeerRecord>();
  private participants: Record<string, VoiceParticipant> = {};
  private joined = false;
  private muted = false;

  private unsubSignals: (() => void) | null = null;
  private speakingInterval: number | null = null;

  private onSpeakingChange: (ids: Set<string>) => void;
  private onNeedsTapChange: (needsTap: boolean) => void;
  private onError: (msg: string | null) => void;

  constructor(
    db: Database,
    code: string,
    uid: string,
    callbacks: {
      onSpeakingChange: (ids: Set<string>) => void;
      onNeedsTapChange: (needsTap: boolean) => void;
      onError: (msg: string | null) => void;
    }
  ) {
    this.db = db;
    this.code = code;
    this.uid = uid;
    this.onSpeakingChange = callbacks.onSpeakingChange;
    this.onNeedsTapChange = callbacks.onNeedsTapChange;
    this.onError = callbacks.onError;
  }

  async join(): Promise<void> {
    if (this.joined) return;
    this.onError(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof RTCPeerConnection === 'undefined'
    ) {
      const msg = 'Pelayar tidak menyokong sembang suara';
      this.onError(msg);
      throw new Error(msg);
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch {
      const msg = 'Mikrofon tidak dibenarkan';
      this.onError(msg);
      throw new Error(msg);
    }

    this.localStream = stream;
    this.muted = false;
    this.joined = true;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      this.audioCtx = new AudioCtx();
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      try {
        this.localAnalyser = this.audioCtx.createAnalyser();
        this.localAnalyser.fftSize = 256;
        this.localSource = this.audioCtx.createMediaStreamSource(stream);
        this.localSource.connect(this.localAnalyser);
      } catch {
        // Ignore analyser error
      }
    }

    // Clear stale signals in my inbox before announcing participation
    const myInboxRef = ref(this.db, `rooms/${this.code}/voice/signals/${this.uid}`);
    await remove(myInboxRef).catch(() => {});

    const myPartRef = ref(this.db, `rooms/${this.code}/voice/participants/${this.uid}`);
    await onDisconnect(myPartRef).remove().catch(() => {});
    await set(myPartRef, { muted: false, joinedAt: Date.now() });

    this.unsubSignals = onChildAdded(myInboxRef, (snap) => {
      const val = snap.val() as SignalMessage | null;
      remove(snap.ref).catch(() => {});
      if (val && val.from && val.from !== this.uid) {
        this.handleSignal(val).catch(() => {});
      }
    });

    this.speakingInterval = window.setInterval(() => this.sampleSpeaking(), 200);
    this.syncParticipants(this.participants);
  }

  syncParticipants(nextParticipants: Record<string, VoiceParticipant>): void {
    this.participants = nextParticipants;
    if (!this.joined) return;

    const activeIds = new Set(Object.keys(nextParticipants).filter((id) => id !== this.uid));

    // Remove departed peers
    for (const peerUid of this.peers.keys()) {
      if (!activeIds.has(peerUid)) {
        this.closePeer(peerUid);
      }
    }

    // Connect to new peers (only smaller uid creates offer)
    for (const peerUid of activeIds) {
      if (!this.peers.has(peerUid) && this.uid < peerUid) {
        this.createOfferForPeer(peerUid).catch(() => {});
      }
    }
  }

  private createPeerConnection(peerUid: string): PeerRecord {
    const pc = new RTCPeerConnection({ iceServers: getIceServers() });
    const record: PeerRecord = {
      pc,
      remoteDescSet: false,
      iceQueue: [],
      audioEl: null,
      analyser: null,
      sourceNode: null,
      reconnectTimer: null,
    };

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream);
      }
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
      this.attachRemoteAudio(peerUid, record, stream);
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' && this.joined && this.uid < peerUid) {
        if (record.reconnectTimer !== null) {
          window.clearTimeout(record.reconnectTimer);
        }
        record.reconnectTimer = window.setTimeout(() => {
          if (!this.joined || !this.participants[peerUid]) return;
          this.closePeer(peerUid);
          this.createOfferForPeer(peerUid).catch(() => {});
        }, 2000);
      }
    };

    this.peers.set(peerUid, record);
    return record;
  }

  private attachRemoteAudio(peerUid: string, record: PeerRecord, stream: MediaStream): void {
    if (!record.audioEl) {
      const audio = document.createElement('audio');
      audio.autoplay = true;
      audio.setAttribute('playsinline', 'true');
      audio.style.display = 'none';
      document.body.appendChild(audio);
      record.audioEl = audio;
    }

    record.audioEl.srcObject = stream;
    record.audioEl.play().catch(() => {
      this.onNeedsTapChange(true);
    });

    if (this.audioCtx && !record.analyser) {
      try {
        const analyser = this.audioCtx.createAnalyser();
        analyser.fftSize = 256;
        const src = this.audioCtx.createMediaStreamSource(stream);
        src.connect(analyser);
        record.analyser = analyser;
        record.sourceNode = src;
      } catch {
        // Ignore remote analyser failure
      }
    }

    // Touch peerUid so unused param check never trips
    void peerUid;
  }

  private async createOfferForPeer(peerUid: string): Promise<void> {
    this.closePeer(peerUid);
    const record = this.createPeerConnection(peerUid);
    const offer = await record.pc.createOffer();
    await record.pc.setLocalDescription(offer);
    await this.sendSignal(peerUid, {
      from: this.uid,
      type: 'offer',
      payload: JSON.stringify(offer),
    });
  }

  private async handleSignal(msg: SignalMessage): Promise<void> {
    if (!this.joined) return;
    const peerUid = msg.from;

    if (msg.type === 'offer') {
      if (this.peers.has(peerUid)) {
        this.closePeer(peerUid);
      }
      const record = this.createPeerConnection(peerUid);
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
    const speaking = new Set<string>();
    const buf = new Uint8Array(128);

    const calcRms = (analyser: AnalyserNode | null): number => {
      if (!analyser) return 0;
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      return Math.sqrt(sum / buf.length);
    };

    if (!this.muted && calcRms(this.localAnalyser) > 0.035) {
      speaking.add(this.uid);
    }

    for (const [peerUid, record] of this.peers.entries()) {
      const partMuted = this.participants[peerUid]?.muted;
      if (!partMuted && calcRms(record.analyser) > 0.035) {
        speaking.add(peerUid);
      }
    }

    this.onSpeakingChange(speaking);
  }

  async setMuted(nextMuted: boolean): Promise<void> {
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

  async resumeAudio(): Promise<void> {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume().catch(() => {});
    }
    let anyFailed = false;
    for (const record of this.peers.values()) {
      if (record.audioEl) {
        try {
          await record.audioEl.play();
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
    try {
      record.sourceNode?.disconnect();
    } catch {
      // ignore
    }
    try {
      record.pc.close();
    } catch {
      // ignore
    }
    if (record.audioEl) {
      record.audioEl.srcObject = null;
      record.audioEl.remove();
    }
    this.peers.delete(peerUid);
  }

  async leave(): Promise<void> {
    this.joined = false;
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

    const myPartRef = ref(this.db, `rooms/${this.code}/voice/participants/${this.uid}`);
    await onDisconnect(myPartRef).cancel().catch(() => {});
    await remove(myPartRef).catch(() => {});

    this.onNeedsTapChange(false);
    this.onSpeakingChange(new Set());
  }
}

export interface VoiceChatState {
  joined: boolean;
  joining: boolean;
  muted: boolean;
  needsTap: boolean;
  error: string | null;
  voiceIds: Set<string>;
  speakingIds: Set<string>;
  join: () => Promise<void>;
  leave: () => Promise<void>;
  toggleMute: () => Promise<void>;
  resumeAudio: () => Promise<void>;
  clearError: () => void;
}

export function useVoiceChat(db: Database | null, code: string | null, uid: string | null): VoiceChatState {
  const [joined, setJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [muted, setMuted] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voiceIds, setVoiceIds] = useState<Set<string>>(() => new Set());
  const [speakingIds, setSpeakingIds] = useState<Set<string>>(() => new Set());

  const meshRef = useRef<VoiceMesh | null>(null);

  useEffect(() => {
    if (!db || !code || !uid) {
      setVoiceIds(new Set());
      setSpeakingIds(new Set());
      setJoined(false);
      return;
    }

    const mesh = new VoiceMesh(db, code, uid, {
      onSpeakingChange: setSpeakingIds,
      onNeedsTapChange: setNeedsTap,
      onError: setError,
    });
    meshRef.current = mesh;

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
    };
  }, [db, code, uid]);

  const join = useCallback(async () => {
    if (!meshRef.current || joined || joining) return;
    setJoining(true);
    setError(null);
    try {
      await meshRef.current.join();
      setJoined(true);
      setMuted(false);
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
  }, []);

  const toggleMute = useCallback(async () => {
    if (!meshRef.current || !joined) return;
    const next = !muted;
    setMuted(next);
    await meshRef.current.setMuted(next);
  }, [joined, muted]);

  const resumeAudio = useCallback(async () => {
    if (!meshRef.current) return;
    await meshRef.current.resumeAudio();
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return {
    joined,
    joining,
    muted,
    needsTap,
    error,
    voiceIds,
    speakingIds,
    join,
    leave,
    toggleMute,
    resumeAudio,
    clearError,
  };
}
