import {
  get,
  onDisconnect,
  onValue,
  push,
  ref,
  remove,
  set,
  update,
  type Database,
} from 'firebase/database';
import { createGameFromSeats } from '../engine/rules';
import type {
  BotDifficulty,
  Card,
  GameState,
  SeatInfo,
  TransferMode,
  TurnDirection,
} from '../engine/types';
import { toPublicState } from './serialize';

export type RoomStatus = 'lobby' | 'playing' | 'closed';

export interface PublicRoomSummary {
  code: string;
  hostUid: string;
  hostName: string;
  status: RoomStatus;
  humanCount: number;
  botCount: number;
  hostOnline: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface EmojiPayload {
  id: string;
  uid: string;
  name: string;
  emoji: string;
  ts: number;
}

const ADMIN_SESSION_PIN_KEY = 'kabin_admin_pin';

export interface RoomMeta {
  hostUid: string;
  hostName: string;
  status: RoomStatus;
  botCount: number;
  turnDirection?: TurnDirection;
  botDifficulty?: BotDifficulty;
  randomSeats?: boolean;
  createdAt: number;
}

export interface RoomMember {
  name: string;
  avatarColor: string;
  joinedAt: number;
  online: boolean;
  clientId?: string;
}

const CLIENT_ID_KEY = 'kabin_client_id';
let fallbackClientId: string | null = null;

export function getOrCreateClientId(): string {
  try {
    const existing = localStorage.getItem(CLIENT_ID_KEY);
    if (existing && existing.trim().length > 0) return existing;
    const created = `cid-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    localStorage.setItem(CLIENT_ID_KEY, created);
    return created;
  } catch {
    if (!fallbackClientId) {
      fallbackClientId = `cid-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    }
    return fallbackClientId;
  }
}

function resolveMemberCollisions(
  members: Record<string, RoomMember>,
  hostUid: string,
  preserveIds?: ReadonlySet<string>
): { kept: Array<[string, RoomMember]>; redundantIds: string[] } {
  const hostMember = members[hostUid];
  const redundantIds: string[] = [];
  const kept: Array<[string, RoomMember]> = [];

  if (hostMember) {
    kept.push([hostUid, hostMember]);
  }

  const hostNormName = hostMember?.name.trim().toLowerCase() ?? '';
  const hostClientId = hostMember?.clientId?.trim() ?? '';

  const nonHostEntries = Object.entries(members)
    .filter(([id]) => id !== hostUid)
    // Prefer online entries over offline, then newest joinedAt first
    .sort(([, a], [, b]) => {
      const onlineDiff = Number(Boolean(b.online)) - Number(Boolean(a.online));
      if (onlineDiff !== 0) return onlineDiff;
      return (b.joinedAt ?? 0) - (a.joinedAt ?? 0);
    });

  const seenNames = new Set<string>(hostNormName ? [hostNormName] : []);
  const seenClientIds = new Set<string>(hostClientId ? [hostClientId] : []);

  for (const [id, m] of nonHostEntries) {
    if (preserveIds?.has(id)) {
      kept.push([id, m]);
      const normName = m.name.trim().toLowerCase();
      if (normName) seenNames.add(normName);
      const cid = m.clientId?.trim() ?? '';
      if (cid) seenClientIds.add(cid);
      continue;
    }

    const normName = m.name.trim().toLowerCase();
    const cid = m.clientId?.trim() ?? '';
    const isDupClient = Boolean(cid && seenClientIds.has(cid));
    const isDupName = Boolean(normName && seenNames.has(normName));

    if (isDupClient || isDupName) {
      redundantIds.push(id);
      continue;
    }

    if (normName) seenNames.add(normName);
    if (cid) seenClientIds.add(cid);
    kept.push([id, m]);
  }

  kept.sort(([idA, a], [idB, b]) => {
    if (idA === hostUid) return -1;
    if (idB === hostUid) return 1;
    return (a.joinedAt ?? 0) - (b.joinedAt ?? 0);
  });

  return { kept, redundantIds };
}

export function dedupeRoomMembers(
  members: Record<string, RoomMember>,
  hostUid: string,
  preserveIds?: ReadonlySet<string>
): Array<[string, RoomMember]> {
  return resolveMemberCollisions(members, hostUid, preserveIds).kept;
}

export function findRedundantMemberIds(
  members: Record<string, RoomMember>,
  hostUid: string,
  preserveIds?: ReadonlySet<string>
): string[] {
  return resolveMemberCollisions(members, hostUid, preserveIds).redundantIds;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const HUMAN_AVATAR_PALETTE = [
  '#10b981',
  '#38bdf8',
  '#f59e0b',
  '#ec4899',
  '#a855f7',
  '#fb7185',
  '#2dd4bf',
  '#f97316',
];

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export async function createRoom(db: Database, uid: string, rawName: string): Promise<string> {
  const name = rawName.trim();
  if (!name) {
    throw new Error('Sila masukkan nama anda dahulu.');
  }

  let code = '';
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = generateRoomCode();
    const snap = await get(ref(db, `rooms/${candidate}/meta`));
    if (!snap.exists()) {
      code = candidate;
      break;
    }
  }
  if (!code) {
    throw new Error('Gagal menjana kod bilik. Sila cuba lagi.');
  }

  const meta: RoomMeta = {
    hostUid: uid,
    hostName: name,
    status: 'lobby',
    botCount: 2,
    turnDirection: 'kiri',
    botDifficulty: 'medium',
    randomSeats: true,
    createdAt: Date.now(),
  };

  const member: RoomMember = {
    name,
    avatarColor: HUMAN_AVATAR_PALETTE[0],
    joinedAt: Date.now(),
    online: true,
    clientId: getOrCreateClientId(),
  };

  await set(ref(db, `rooms/${code}/meta`), meta);
  await set(ref(db, `rooms/${code}/members/${uid}`), member);
  await syncRoomListSummary(db, code, meta, { [uid]: member }).catch(() => {});

  return code;
}

export async function syncRoomListSummary(
  db: Database,
  code: string,
  meta: RoomMeta,
  members: Record<string, RoomMember>
): Promise<void> {
  if (meta.status === 'closed') {
    await remove(ref(db, `roomList/${code}`)).catch(() => {});
    return;
  }

  const deduped = dedupeRoomMembers(members, meta.hostUid);
  const humanCount = Math.max(1, deduped.filter(([, m]) => m.online).length);
  const hostOnline = members[meta.hostUid]?.online !== false;

  const summary: PublicRoomSummary = {
    code,
    hostUid: meta.hostUid,
    hostName: meta.hostName,
    status: meta.status,
    humanCount,
    botCount: meta.botCount ?? 0,
    hostOnline,
    createdAt: meta.createdAt ?? Date.now(),
    updatedAt: Date.now(),
  };

  await set(ref(db, `roomList/${code}`), summary);
}

export function subscribeRoomList(
  db: Database,
  onRooms: (rooms: PublicRoomSummary[]) => void
): () => void {
  return onValue(ref(db, 'roomList'), (snap) => {
    const val = (snap.val() ?? {}) as Record<string, PublicRoomSummary>;
    const list = Object.entries(val)
      .map(([code, r]) => ({ ...r, code: r.code || code }))
      .filter((r) => r.status === 'lobby' || r.status === 'playing')
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'lobby' ? -1 : 1;
        if (a.hostOnline !== b.hostOnline) return a.hostOnline ? -1 : 1;
        return (b.updatedAt ?? 0) - (a.updatedAt ?? 0);
      });
    onRooms(list);
  });
}

export async function joinRoom(
  db: Database,
  rawCode: string,
  uid: string,
  rawName: string
): Promise<string> {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    throw new Error('Sila masukkan kod bilik.');
  }
  const name = rawName.trim();
  if (!name) {
    throw new Error('Sila masukkan nama anda dahulu.');
  }

  const metaSnap = await get(ref(db, `rooms/${code}/meta`));
  if (!metaSnap.exists()) {
    throw new Error('Bilik tidak dijumpai');
  }
  const meta = metaSnap.val() as RoomMeta;

  if (meta.status === 'closed') {
    throw new Error('Bilik telah ditutup');
  }

  const membersSnap = await get(ref(db, `rooms/${code}/members`));
  const members = (membersSnap.val() ?? {}) as Record<string, RoomMember>;

  const clientId = getOrCreateClientId();
  const normName = name.toLowerCase();

  // Rejoin if already a member (even if game is already playing)
  if (members[uid]) {
    const patch: Partial<RoomMember> = {
      name,
      online: true,
      clientId,
    };
    if (!members[uid].online) {
      patch.joinedAt = Date.now();
    }
    await update(ref(db, `rooms/${code}/members/${uid}`), patch);
    await syncRoomListSummary(db, code, meta, {
      ...members,
      [uid]: { ...members[uid], ...patch },
    }).catch(() => {});
    return code;
  }

  // Prevent impersonating / duplicating the online Host from another browser/UID
  const hostMember = members[meta.hostUid];
  if (
    uid !== meta.hostUid &&
    hostMember &&
    hostMember.online !== false &&
    hostMember.name.trim().toLowerCase() === normName
  ) {
    throw new Error(
      `Nama "${meta.hostName}" sedang digunakan oleh Hos bilik ini. Jika anda Hos, guna tab asal; jika pemain lain, sila guna nama lain.`
    );
  }

  const deduped = dedupeRoomMembers(members, meta.hostUid);
  const matchingPrevious = Object.values(members).find(
    (m) => m.clientId === clientId || m.name.trim().toLowerCase() === normName
  );
  const onlineCount = deduped.filter(([, m]) => m.online).length;
  if (onlineCount >= 8 || deduped.length >= 12) {
    throw new Error('Bilik penuh (maksimum 8 pemain)');
  }

  const count = deduped.length;
  const usedColors = new Set(deduped.map(([, m]) => m.avatarColor));
  const avatarColor =
    matchingPrevious?.avatarColor ??
    HUMAN_AVATAR_PALETTE.find((c) => !usedColors.has(c)) ??
    HUMAN_AVATAR_PALETTE[count % HUMAN_AVATAR_PALETTE.length];

  const member: RoomMember = {
    name,
    avatarColor,
    joinedAt: Date.now(),
    online: true,
    clientId,
  };

  await set(ref(db, `rooms/${code}/members/${uid}`), member);
  await syncRoomListSummary(db, code, meta, { ...members, [uid]: member }).catch(() => {});
  return code;
}

export async function setBotCount(db: Database, code: string, botCount: number): Promise<void> {
  const clamped = Math.max(0, Math.min(7, Math.floor(botCount)));
  await set(ref(db, `rooms/${code}/meta/botCount`), clamped);
}

export async function setRoomTurnDirection(
  db: Database,
  code: string,
  direction: TurnDirection
): Promise<void> {
  await set(ref(db, `rooms/${code}/meta/turnDirection`), direction);
}

export async function setRoomBotDifficulty(
  db: Database,
  code: string,
  difficulty: BotDifficulty
): Promise<void> {
  await set(ref(db, `rooms/${code}/meta/botDifficulty`), difficulty);
}

export async function setRoomRandomSeats(
  db: Database,
  code: string,
  randomSeats: boolean
): Promise<void> {
  await set(ref(db, `rooms/${code}/meta/randomSeats`), randomSeats);
}

export function shuffleSeats(
  seats: readonly SeatInfo[],
  prevOrderIds?: readonly string[],
  rng: () => number = Math.random
): SeatInfo[] {
  const fisherYates = (items: readonly SeatInfo[]): SeatInfo[] => {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const canAvoidPrev =
    Boolean(prevOrderIds) &&
    prevOrderIds!.length === seats.length &&
    seats.length >= 3 &&
    prevOrderIds!.every((id) => seats.some((s) => s.id === id));

  let result = fisherYates(seats);
  if (canAvoidPrev) {
    const isSameOrder = (candidate: readonly SeatInfo[]) =>
      candidate.every((s, idx) => s.id === prevOrderIds![idx]);

    for (let attempt = 0; attempt < 5 && isSameOrder(result); attempt++) {
      result = fisherYates(seats);
    }
    if (isSameOrder(result)) {
      [result[0], result[1]] = [result[1], result[0]];
    }
  }

  return result;
}

export async function leaveRoom(
  db: Database,
  code: string,
  uid: string,
  closeRoomIfHostInLobby: boolean
): Promise<void> {
  const onlineRef = ref(db, `rooms/${code}/members/${uid}/online`);
  try {
    await onDisconnect(onlineRef).cancel();
  } catch {
    // ignore if offline
  }

  if (closeRoomIfHostInLobby) {
    try {
      await set(ref(db, `rooms/${code}/meta/status`), 'closed');
      await remove(ref(db, `roomList/${code}`)).catch(() => {});
    } catch {
      // ignore
    }
  } else {
    try {
      const [metaSnap, memSnap] = await Promise.all([
        get(ref(db, `rooms/${code}/meta`)),
        get(ref(db, `rooms/${code}/members`)),
      ]);
      if (metaSnap.exists()) {
        const nextMembers = { ...((memSnap.val() ?? {}) as Record<string, RoomMember>) };
        delete nextMembers[uid];
        await syncRoomListSummary(db, code, metaSnap.val() as RoomMeta, nextMembers);
      }
    } catch {
      // ignore
    }
  }

  try {
    await remove(ref(db, `rooms/${code}/members/${uid}`));
  } catch {
    // ignore
  }
}

export async function kickMember(
  db: Database,
  code: string,
  targetUid: string
): Promise<void> {
  await remove(ref(db, `rooms/${code}/members/${targetUid}`));
  await remove(ref(db, `rooms/${code}/voice/participants/${targetUid}`)).catch(() => {});
}

export async function publishGame(
  db: Database,
  code: string,
  state: GameState,
  version: number
): Promise<void> {
  const pub = toPublicState(state, version);
  const updates: Record<string, unknown> = {
    state: {
      json: JSON.stringify(pub),
      version,
    },
    hostPrivate: {
      json: JSON.stringify(state),
    },
  };

  for (const player of state.players) {
    if (player.isHuman) {
      updates[`hands/${player.id}`] = {
        json: JSON.stringify(player.hand),
        version,
      };
    }
  }

  await update(ref(db, `rooms/${code}`), updates);
}

export async function startGame(
  db: Database,
  code: string,
  seats: SeatInfo[],
  version = 1,
  customDeck?: Card[],
  options?: { turnDirection?: TurnDirection; botDifficulty?: BotDifficulty }
): Promise<GameState> {
  const initial = createGameFromSeats(seats, customDeck, options);
  await publishGame(db, code, initial, version);
  await set(ref(db, `rooms/${code}/meta/status`), 'playing');
  await update(ref(db, `roomList/${code}`), {
    status: 'playing',
    updatedAt: Date.now(),
  }).catch(() => {});
  return initial;
}

export async function returnRoomToLobby(db: Database, code: string): Promise<void> {
  await set(ref(db, `rooms/${code}/meta/status`), 'lobby');
  await update(ref(db, `roomList/${code}`), {
    status: 'lobby',
    updatedAt: Date.now(),
  }).catch(() => {});
  await Promise.all([
    remove(ref(db, `rooms/${code}/state`)).catch(() => {}),
    remove(ref(db, `rooms/${code}/hostPrivate`)).catch(() => {}),
  ]);
}

export async function sendEmojiReaction(
  db: Database,
  code: string,
  uid: string,
  name: string,
  emoji: string
): Promise<void> {
  const payload: EmojiPayload = {
    id: `em-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    uid,
    name: name.trim() || 'Pemain',
    emoji,
    ts: Date.now(),
  };
  await set(ref(db, `rooms/${code}/emojis/${uid}`), payload);
}

export function subscribeAdminInitialized(
  db: Database,
  onInitialized: (initialized: boolean) => void
): () => void {
  return onValue(ref(db, 'adminStatus'), (snap) => {
    onInitialized(snap.val() === true);
  });
}

export async function setupInitialAdminPin(
  db: Database,
  uid: string,
  rawPin: string
): Promise<void> {
  const pin = rawPin.trim();
  if (pin.length < 4 || pin.length > 32) {
    throw new Error('PIN Admin mesti antara 4 hingga 32 aksara.');
  }
  await set(ref(db, 'adminConfig'), { pin });
  await set(ref(db, 'adminStatus'), true).catch(() => {});
  await set(ref(db, `admins/${uid}`), { pin, grantedAt: Date.now() });
  try {
    sessionStorage.setItem(ADMIN_SESSION_PIN_KEY, pin);
  } catch {
    // ignore storage failures
  }
}

export async function loginAdmin(db: Database, uid: string, rawPin: string): Promise<void> {
  const pin = rawPin.trim();
  if (pin.length < 4) {
    throw new Error('Sila masukkan PIN Admin yang sah.');
  }
  try {
    await set(ref(db, `admins/${uid}`), { pin, grantedAt: Date.now() });
    try {
      sessionStorage.setItem(ADMIN_SESSION_PIN_KEY, pin);
    } catch {
      // ignore
    }
  } catch {
    throw new Error('PIN Admin tidak sah.');
  }
}

export async function logoutAdmin(db: Database, uid: string): Promise<void> {
  try {
    sessionStorage.removeItem(ADMIN_SESSION_PIN_KEY);
  } catch {
    // ignore
  }
  await remove(ref(db, `admins/${uid}`)).catch(() => {});
}

export async function checkIsAdmin(db: Database, uid: string): Promise<boolean> {
  try {
    const snap = await get(ref(db, `admins/${uid}`));
    if (snap.exists()) return true;
    let savedPin: string | null = null;
    try {
      savedPin = sessionStorage.getItem(ADMIN_SESSION_PIN_KEY);
    } catch {
      savedPin = null;
    }
    if (savedPin && savedPin.length >= 4) {
      await set(ref(db, `admins/${uid}`), { pin: savedPin, grantedAt: Date.now() });
      return true;
    }
  } catch {
    // invalid cached PIN or unauthenticated
  }
  return false;
}

export async function adminDeleteRoom(db: Database, rawCode: string): Promise<void> {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    throw new Error('Kod bilik tidak sah.');
  }
  await remove(ref(db, `rooms/${code}`));
  await remove(ref(db, `roomList/${code}`)).catch(() => {});
}

export async function sendAction(
  db: Database,
  code: string,
  uid: string,
  cardId: string
): Promise<void> {
  await push(ref(db, `rooms/${code}/actions`), {
    uid,
    type: 'play',
    cardId,
    ts: Date.now(),
  });
}

export async function sendTransferRequest(
  db: Database,
  code: string,
  uid: string,
  targetId: string,
  mode: TransferMode
): Promise<void> {
  await push(ref(db, `rooms/${code}/actions`), {
    uid,
    type: 'transfer_request',
    targetId,
    mode,
    ts: Date.now(),
  });
}

export async function sendTransferResponse(
  db: Database,
  code: string,
  uid: string,
  transferId: string,
  accept: boolean
): Promise<void> {
  await push(ref(db, `rooms/${code}/actions`), {
    uid,
    type: 'transfer_response',
    transferId,
    accept,
    ts: Date.now(),
  });
}

export async function sendTransferCancel(
  db: Database,
  code: string,
  uid: string,
  transferId: string
): Promise<void> {
  await push(ref(db, `rooms/${code}/actions`), {
    uid,
    type: 'transfer_cancel',
    transferId,
    ts: Date.now(),
  });
}

export async function sendSurrender(db: Database, code: string, uid: string): Promise<void> {
  await push(ref(db, `rooms/${code}/actions`), {
    uid,
    type: 'surrender',
    ts: Date.now(),
  });
}

export function setupPresence(
  db: Database,
  code: string,
  uid: string,
  isHost = false
): () => void {
  const connectedRef = ref(db, '.info/connected');
  const onlineRef = ref(db, `rooms/${code}/members/${uid}/online`);
  const listHostOnlineRef = isHost ? ref(db, `roomList/${code}/hostOnline`) : null;

  const unsubscribe = onValue(connectedRef, (snap) => {
    if (snap.val() === true) {
      onDisconnect(onlineRef)
        .set(false)
        .then(() => set(onlineRef, true))
        .catch(() => {});
      if (listHostOnlineRef) {
        onDisconnect(listHostOnlineRef)
          .set(false)
          .then(() => set(listHostOnlineRef, true))
          .catch(() => {});
      }
    }
  });

  return () => {
    onDisconnect(onlineRef).cancel().catch(() => {});
    if (listHostOnlineRef) {
      onDisconnect(listHostOnlineRef).cancel().catch(() => {});
    }
    unsubscribe();
  };
}
