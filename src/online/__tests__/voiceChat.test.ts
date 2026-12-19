import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// In-memory mock Firebase RTDB store + listeners
type Listener = (snap: { val: () => unknown; ref: { path: string }; exists: () => boolean }) => void;

const store = new Map<string, unknown>();
const valueListeners = new Map<string, Set<Listener>>();
const childAddedListeners = new Map<string, Set<Listener>>();
let pushSeq = 0;

function getAtPath(path: string): unknown {
  if (store.has(path)) return store.get(path);
  const prefix = path ? `${path}/` : '';
  const obj: Record<string, unknown> = {};
  let found = false;
  for (const [k, v] of store.entries()) {
    if (k.startsWith(prefix)) {
      const rest = k.slice(prefix.length);
      if (!rest.includes('/')) {
        obj[rest] = v;
        found = true;
      }
    }
  }
  return found ? obj : null;
}

function setAtPath(path: string, value: unknown): void {
  const prefix = `${path}/`;
  for (const k of [...store.keys()]) {
    if (k === path || k.startsWith(prefix)) {
      store.delete(k);
    }
  }
  if (value !== null && value !== undefined) {
    if (typeof value === 'object' && !Array.isArray(value)) {
      store.set(path, value);
    } else {
      store.set(path, value);
    }
  }
  notifyParents(path);
}

function notifyParents(path: string): void {
  const parts = path.split('/');
  for (let i = parts.length; i >= 1; i--) {
    const subPath = parts.slice(0, i).join('/');
    const set = valueListeners.get(subPath);
    if (set) {
      const val = getAtPath(subPath);
      const snap = {
        val: () => val,
        ref: { path: subPath },
        exists: () => val !== null,
      };
      for (const cb of set) cb(snap);
    }
  }
}

const transmittedSignals: Array<{ toPath: string; msg: Record<string, unknown> }> = [];
let dropFirstOfferToUid: string | null = null;

vi.mock('firebase/database', () => {
  return {
    ref: (_db: unknown, path: string) => ({ path }),
    set: async (r: { path: string }, value: unknown) => {
      setAtPath(r.path, value);
    },
    remove: async (r: { path: string }) => {
      setAtPath(r.path, null);
    },
    push: async (r: { path: string }, value: unknown) => {
      pushSeq += 1;
      const key = `k-${pushSeq}`;
      const childPath = `${r.path}/${key}`;
      const msg = value as Record<string, unknown>;
      transmittedSignals.push({ toPath: r.path, msg });
      if (
        dropFirstOfferToUid &&
        r.path.endsWith(`/signals/${dropFirstOfferToUid}`) &&
        msg.type === 'offer'
      ) {
        dropFirstOfferToUid = null;
        return { path: childPath };
      }
      store.set(childPath, value);
      const listeners = childAddedListeners.get(r.path);
      if (listeners) {
        const snap = { val: () => value, ref: { path: childPath }, exists: () => true };
        for (const cb of listeners) cb(snap);
      }
      return { path: childPath };
    },
    onChildAdded: (r: { path: string }, cb: Listener) => {
      let set = childAddedListeners.get(r.path);
      if (!set) {
        set = new Set();
        childAddedListeners.set(r.path, set);
      }
      set.add(cb);
      return () => {
        set?.delete(cb);
      };
    },
    onValue: (r: { path: string }, cb: Listener) => {
      let set = valueListeners.get(r.path);
      if (!set) {
        set = new Set();
        valueListeners.set(r.path, set);
      }
      set.add(cb);
      const val = getAtPath(r.path);
      cb({ val: () => val, ref: { path: r.path }, exists: () => val !== null });
      return () => {
        set?.delete(cb);
      };
    },
    onDisconnect: () => ({
      remove: async () => {},
      cancel: async () => {},
    }),
  };
});

class MockMediaStreamTrack {
  id = `trk-${Math.random().toString(36).slice(2, 7)}`;
  kind = 'audio';
  enabled = true;
  readyState: 'live' | 'ended' = 'live';
  onunmute: (() => void) | null = null;
  stop = vi.fn(() => {
    this.readyState = 'ended';
  });
  applyConstraints = vi.fn(async () => {});
}

class MockMediaStream {
  private tracks: MockMediaStreamTrack[];
  constructor(tracks: MockMediaStreamTrack[] = [new MockMediaStreamTrack()]) {
    this.tracks = tracks;
  }
  getTracks() {
    return this.tracks;
  }
  getAudioTracks() {
    return this.tracks;
  }
  addTrack(t: MockMediaStreamTrack) {
    this.tracks.push(t);
  }
  clone() {
    return new MockMediaStream(this.tracks);
  }
}

class MockRTCPeerConnection {
  signalingState: RTCSignalingState = 'stable';
  connectionState: RTCPeerConnectionState = 'new';
  iceConnectionState: RTCIceConnectionState = 'new';
  onicecandidate: ((e: { candidate: { toJSON: () => RTCIceCandidateInit } | null }) => void) | null = null;
  ontrack: ((e: { track: MockMediaStreamTrack; streams: MediaStream[] }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  oniceconnectionstatechange: (() => void) | null = null;
  onsignalingstatechange: (() => void) | null = null;

  senders = [
    {
      track: new MockMediaStreamTrack(),
      replaceTrack: vi.fn(async (nextTrack: MockMediaStreamTrack) => {
        this.senders[0].track = nextTrack;
      }),
    },
  ];

  addTrack = vi.fn((track: MockMediaStreamTrack) => {
    this.senders[0].track = track;
  });
  addTransceiver = vi.fn();
  getSenders = () => this.senders;
  getReceivers = () => [];
  close = vi.fn(() => {
    this.connectionState = 'closed';
  });

  createOffer = vi.fn(async () => ({ type: 'offer' as const, sdp: 'v=0-offer' }));
  createAnswer = vi.fn(async () => ({ type: 'answer' as const, sdp: 'v=0-answer' }));

  setLocalDescription = vi.fn(async (desc: RTCSessionDescriptionInit) => {
    this.signalingState = desc.type === 'offer' ? 'have-local-offer' : 'stable';
    // Simulate synchronous pooled ICE candidate emission BEFORE sendSignal('offer'|'answer') runs!
    this.onicecandidate?.({
      candidate: { toJSON: () => ({ candidate: 'candidate:1 1 udp 2122 1.2.3.4 5000 typ host' }) },
    });
    if (desc.type === 'answer') {
      this.connectionState = 'connected';
      this.iceConnectionState = 'connected';
      this.ontrack?.({
        track: new MockMediaStreamTrack(),
        streams: [new MockMediaStream() as unknown as MediaStream],
      });
      this.onconnectionstatechange?.();
    }
  });

  setRemoteDescription = vi.fn(async (desc: RTCSessionDescriptionInit) => {
    if (desc.type === 'offer') {
      this.signalingState = 'have-remote-offer';
    } else if (desc.type === 'answer') {
      this.signalingState = 'stable';
      this.connectionState = 'connected';
      this.iceConnectionState = 'connected';
      this.ontrack?.({
        track: new MockMediaStreamTrack(),
        streams: [new MockMediaStream() as unknown as MediaStream],
      });
      this.onconnectionstatechange?.();
    }
  });

  addIceCandidate = vi.fn(async () => {});
}

const createdVideos: Array<{
  autoplay: boolean;
  muted: boolean;
  volume: number;
  playsInline: boolean;
  paused: boolean;
  srcObject: unknown;
  play: ReturnType<typeof vi.fn>;
  setAttribute: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  style: Record<string, string>;
}> = [];

const docListeners = new Map<string, Set<() => void>>();
let getUserMediaImpl: (constraints: MediaStreamConstraints) => Promise<MockMediaStream>;

function installBrowserMocks() {
  createdVideos.length = 0;
  docListeners.clear();
  getUserMediaImpl = async () => new MockMediaStream();

  vi.stubGlobal('window', {
    setTimeout: (...args: Parameters<typeof setTimeout>) => globalThis.setTimeout(...args),
    clearTimeout: (id?: ReturnType<typeof setTimeout>) => globalThis.clearTimeout(id),
    setInterval: (...args: Parameters<typeof setInterval>) => globalThis.setInterval(...args),
    clearInterval: (id?: ReturnType<typeof setInterval>) => globalThis.clearInterval(id),
    addEventListener: (ev: string, cb: () => void) => {
      let s = docListeners.get(`win:${ev}`);
      if (!s) {
        s = new Set();
        docListeners.set(`win:${ev}`, s);
      }
      s.add(cb);
    },
    removeEventListener: (ev: string, cb: () => void) => {
      docListeners.get(`win:${ev}`)?.delete(cb);
    },
    AudioContext: undefined,
  });

  vi.stubGlobal('document', {
    visibilityState: 'visible',
    createElement: (tag: string) => {
      if (tag === 'video') {
        const el = {
          autoplay: false,
          muted: false,
          volume: 1.0,
          playsInline: false,
          paused: false,
          srcObject: null as unknown,
          style: {} as Record<string, string>,
          setAttribute: vi.fn(),
          play: vi.fn(async () => {}),
          remove: vi.fn(),
        };
        createdVideos.push(el);
        return el;
      }
      return {};
    },
    body: {
      appendChild: vi.fn(),
    },
    addEventListener: (ev: string, cb: () => void) => {
      let s = docListeners.get(`doc:${ev}`);
      if (!s) {
        s = new Set();
        docListeners.set(`doc:${ev}`, s);
      }
      s.add(cb);
    },
    removeEventListener: (ev: string, cb: () => void) => {
      docListeners.get(`doc:${ev}`)?.delete(cb);
    },
  });

  vi.stubGlobal('navigator', {
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
    mediaDevices: {
      getUserMedia: (c: MediaStreamConstraints) => getUserMediaImpl(c),
      enumerateDevices: async () => [],
    },
  });

  vi.stubGlobal('RTCPeerConnection', MockRTCPeerConnection);
  vi.stubGlobal('RTCSessionDescription', class {
    type?: string;
    sdp?: string;
    constructor(init: RTCSessionDescriptionInit) {
      Object.assign(this, init);
    }
  });
  vi.stubGlobal('RTCIceCandidate', class {
    constructor(init: RTCIceCandidateInit) {
      Object.assign(this, init);
    }
  });
  vi.stubGlobal('MediaStream', MockMediaStream);
}

describe('VoiceMesh WebRTC Signaling & Recovery', () => {
  beforeEach(() => {
    store.clear();
    valueListeners.clear();
    childAddedListeners.clear();
    transmittedSignals.length = 0;
    dropFirstOfferToUid = null;
    pushSeq = 0;
    store.set('.info/connected', true);
    installBrowserMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('orders offer/answer BEFORE pooled ICE candidates and connects both peers at full volume', async () => {
    const { VoiceMesh } = await import('../voiceChat');
    const fakeDb = {} as Parameters<typeof VoiceMesh['prototype']['join'] extends never ? never : never>;
    let diagA = { connectedPeers: 0, otherVoicePeers: 0, hasFailedPeer: false };
    let diagB = { connectedPeers: 0, otherVoicePeers: 0, hasFailedPeer: false };

    const meshA = new VoiceMesh(fakeDb as never, 'ROOM1', 'uid-a', {
      onSpeakingChange: () => {},
      onNeedsTapChange: () => {},
      onDiagnosticsChange: (d) => {
        diagA = d;
      },
      onError: () => {},
    });
    const meshB = new VoiceMesh(fakeDb as never, 'ROOM1', 'uid-b', {
      onSpeakingChange: () => {},
      onNeedsTapChange: () => {},
      onDiagnosticsChange: (d) => {
        diagB = d;
      },
      onError: () => {},
    });

    await meshA.join();
    await meshB.join();

    // Sync participants as Firebase RTDB onValue would
    const participants = getAtPath('rooms/ROOM1/voice/participants') as Record<string, { joinedAt: number }>;
    meshA.syncParticipants(participants);
    meshB.syncParticipants(participants);

    await new Promise((r) => setTimeout(r, 30));

    expect(diagA.connectedPeers).toBe(1);
    expect(diagB.connectedPeers).toBe(1);
    expect(createdVideos.length).toBeGreaterThanOrEqual(2);
    expect(createdVideos.every((v) => v.volume === 1.0 && v.playsInline)).toBe(true);

    // Check signal order: offer -> ice to B, and answer -> ice to A
    const toB = transmittedSignals.filter((s) => s.toPath.endsWith('/signals/uid-b')).map((s) => s.msg.type);
    const toA = transmittedSignals.filter((s) => s.toPath.endsWith('/signals/uid-a')).map((s) => s.msg.type);
    expect(toB[0]).toBe('offer');
    expect(toB).toContain('ice');
    expect(toA[0]).toBe('answer');
    expect(toA).toContain('ice');

    await meshA.leave();
    await meshB.leave();
  });

  it('recovers automatically via fallback/watchdog when initial offer is lost', async () => {
    vi.useFakeTimers();
    dropFirstOfferToUid = 'uid-b';

    const { VoiceMesh } = await import('../voiceChat');
    let diagA = { connectedPeers: 0, otherVoicePeers: 0, hasFailedPeer: false };
    let diagB = { connectedPeers: 0, otherVoicePeers: 0, hasFailedPeer: false };

    const meshA = new VoiceMesh({} as never, 'ROOM2', 'uid-a', {
      onSpeakingChange: () => {},
      onNeedsTapChange: () => {},
      onDiagnosticsChange: (d) => {
        diagA = d;
      },
      onError: () => {},
    });
    const meshB = new VoiceMesh({} as never, 'ROOM2', 'uid-b', {
      onSpeakingChange: () => {},
      onNeedsTapChange: () => {},
      onDiagnosticsChange: (d) => {
        diagB = d;
      },
      onError: () => {},
    });

    await meshA.join();
    await meshB.join();

    const participants = getAtPath('rooms/ROOM2/voice/participants') as Record<string, { joinedAt: number }>;
    meshA.syncParticipants(participants);
    meshB.syncParticipants(participants);

    // First offer was dropped; advance timers past 3.5s fallback offer & impolite 2.5s yield window
    await vi.advanceTimersByTimeAsync(4000);

    expect(diagA.connectedPeers).toBe(1);
    expect(diagB.connectedPeers).toBe(1);

    await meshA.leave();
    await meshB.leave();
  });

  it('falls back to unconstrained { audio: true } instead of falling into noMic when OverconstrainedError occurs', async () => {
    const calls: MediaStreamConstraints[] = [];
    getUserMediaImpl = async (c) => {
      calls.push(c);
      if (typeof c.audio === 'object') {
        const err = new Error('Constraint rejected');
        err.name = 'OverconstrainedError';
        throw err;
      }
      return new MockMediaStream();
    };

    const { VoiceMesh } = await import('../voiceChat');
    const mesh = new VoiceMesh({} as never, 'ROOM3', 'uid-a', {
      onSpeakingChange: () => {},
      onNeedsTapChange: () => {},
      onDiagnosticsChange: () => {},
      onError: () => {},
    });

    const res = await mesh.join();
    expect(res.noMic).toBe(false);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual({ audio: true });

    await mesh.leave();
  });

  it('re-acquires ended microphone track and refreshes playback after returning from WhatsApp (visibilitychange)', async () => {
    const stream1 = new MockMediaStream();
    const stream2 = new MockMediaStream();
    let reqCount = 0;
    getUserMediaImpl = async () => {
      reqCount += 1;
      return reqCount === 1 ? stream1 : stream2;
    };

    const { VoiceMesh } = await import('../voiceChat');
    const meshA = new VoiceMesh({} as never, 'ROOM4', 'uid-a', {
      onSpeakingChange: () => {},
      onNeedsTapChange: () => {},
      onDiagnosticsChange: () => {},
      onError: () => {},
    });
    const meshB = new VoiceMesh({} as never, 'ROOM4', 'uid-b', {
      onSpeakingChange: () => {},
      onNeedsTapChange: () => {},
      onDiagnosticsChange: () => {},
      onError: () => {},
    });

    await meshA.join();
    await meshB.join();
    const participants = getAtPath('rooms/ROOM4/voice/participants') as Record<string, { joinedAt: number }>;
    meshA.syncParticipants(participants);
    meshB.syncParticipants(participants);
    await new Promise((r) => setTimeout(r, 25));

    // Simulate mobile OS killing mic track while user switched to WhatsApp
    stream1.getAudioTracks()[0].readyState = 'ended';
    for (const cb of docListeners.get('doc:visibilitychange') ?? []) {
      cb();
    }

    await new Promise((r) => setTimeout(r, 30));

    // Confirm getUserMedia re-ran for stream2 recovery
    expect(reqCount).toBeGreaterThanOrEqual(2);

    await meshA.leave();
    await meshB.leave();
  });

  it('tuneOpusSdp enforces low-latency FEC/DTX mono parameters without duplicate keys', async () => {
    const { tuneOpusSdp } = await import('../voiceChat');
    const rawSdp = [
      'v=0',
      'm=audio 9 UDP/TLS/RTP/SAVPF 111',
      'a=rtpmap:111 opus/48000/2',
      'a=fmtp:111 minptime=20;useinbandfec=0;stereo=1',
      '',
    ].join('\r\n');

    const tuned = tuneOpusSdp(rawSdp);
    expect(tuned).toContain('minptime=10');
    expect(tuned).toContain('useinbandfec=1');
    expect(tuned).toContain('usedtx=1');
    expect(tuned).toContain('maxaveragebitrate=28000');
    expect(tuned).toContain('stereo=0');
    expect(tuned).toContain('sprop-stereo=0');
    expect(tuned.match(/useinbandfec=/g)).toHaveLength(1);
  });

  it('switches output sink and speakerphone mic input when toggling setForceLoudspeaker', async () => {
    const sinkCalls: string[] = [];
    const inputDevices = [
      { kind: 'audioinput', deviceId: 'mic-default', label: 'Built-in Handset Mic' },
      { kind: 'audioinput', deviceId: 'mic-speaker', label: 'Speakerphone Mic' },
      { kind: 'audiooutput', deviceId: 'out-earpiece', label: 'Earpiece Receiver' },
      { kind: 'audiooutput', deviceId: 'out-speaker', label: 'Loudspeaker' },
    ];
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Linux; Android 14)',
      mediaDevices: {
        getUserMedia: (c: MediaStreamConstraints) => getUserMediaImpl(c),
        enumerateDevices: async () => inputDevices,
      },
    });
    const origCreate = document.createElement;
    vi.stubGlobal('document', {
      ...document,
      createElement: (tag: string) => {
        const el = origCreate(tag) as unknown as Record<string, unknown>;
        if (tag === 'video') {
          el.setSinkId = vi.fn(async (id: string) => {
            sinkCalls.push(id);
          });
          el.pause = vi.fn();
        }
        return el;
      },
    });

    const { VoiceMesh } = await import('../voiceChat');
    const meshA = new VoiceMesh({} as never, 'ROOM5', 'uid-a', {
      onSpeakingChange: () => {},
      onNeedsTapChange: () => {},
      onDiagnosticsChange: () => {},
      onError: () => {},
    });
    const meshB = new VoiceMesh({} as never, 'ROOM5', 'uid-b', {
      onSpeakingChange: () => {},
      onNeedsTapChange: () => {},
      onDiagnosticsChange: () => {},
      onError: () => {},
    });

    await meshA.join();
    await meshB.join();
    const participants = getAtPath('rooms/ROOM5/voice/participants') as Record<string, { joinedAt: number }>;
    meshA.syncParticipants(participants);
    meshB.syncParticipants(participants);
    await new Promise((r) => setTimeout(r, 30));

    await meshA.setForceLoudspeaker(false);
    await new Promise((r) => setTimeout(r, 20));
    expect(sinkCalls).toContain('out-earpiece');

    await meshA.setForceLoudspeaker(true);
    await new Promise((r) => setTimeout(r, 20));
    expect(sinkCalls).toContain('out-speaker');

    await meshA.leave();
    await meshB.leave();
  });
});
