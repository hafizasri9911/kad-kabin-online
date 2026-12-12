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

export interface RoomMeta {
  hostUid: string;
  hostName: string;
  status: RoomStatus;
  botCount: number;
  turnDirection?: TurnDirection;
  botDifficulty?: BotDifficulty;
  createdAt: number;
}

export interface RoomMember {
  name: string;
  avatarColor: string;
  joinedAt: number;
  online: boolean;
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
  const name = rawName.trim() || 'Hos';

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
    createdAt: Date.now(),
  };

  const member: RoomMember = {
    name,
    avatarColor: HUMAN_AVATAR_PALETTE[0],
    joinedAt: Date.now(),
    online: true,
  };

  await set(ref(db, `rooms/${code}/meta`), meta);
  await set(ref(db, `rooms/${code}/members/${uid}`), member);

  return code;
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
  const name = rawName.trim() || 'Pemain';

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

  // Rejoin if already a member (even if game is already playing)
  if (members[uid]) {
    await update(ref(db, `rooms/${code}/members/${uid}`), {
      name,
      online: true,
    });
    return code;
  }

  if (meta.status !== 'lobby') {
    throw new Error('Permainan sudah bermula');
  }

  const count = Object.keys(members).length;
  if (count >= 8) {
    throw new Error('Bilik penuh');
  }

  const usedColors = new Set(Object.values(members).map((m) => m.avatarColor));
  const avatarColor =
    HUMAN_AVATAR_PALETTE.find((c) => !usedColors.has(c)) ??
    HUMAN_AVATAR_PALETTE[count % HUMAN_AVATAR_PALETTE.length];

  const member: RoomMember = {
    name,
    avatarColor,
    joinedAt: Date.now(),
    online: true,
  };

  await set(ref(db, `rooms/${code}/members/${uid}`), member);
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
  await set(ref(db, `rooms/${code}/meta/status`), 'playing');
  await publishGame(db, code, initial, version);
  return initial;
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

export function setupPresence(db: Database, code: string, uid: string): () => void {
  const connectedRef = ref(db, '.info/connected');
  const onlineRef = ref(db, `rooms/${code}/members/${uid}/online`);

  const unsubscribe = onValue(connectedRef, (snap) => {
    if (snap.val() === true) {
      onDisconnect(onlineRef)
        .set(false)
        .then(() => set(onlineRef, true))
        .catch(() => {});
    }
  });

  return () => {
    onDisconnect(onlineRef).cancel().catch(() => {});
    unsubscribe();
  };
}
