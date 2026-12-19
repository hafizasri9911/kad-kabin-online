import {
  get,
  limitToLast,
  onChildAdded,
  onValue,
  query,
  ref,
  remove,
  type Database,
} from 'firebase/database';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EmojiBurst } from '../components/EmojiReactions';
import { chooseAiThinkDelay, chooseSmartBotEmoji } from '../engine/ai';
import {
  cancelCardTransfer,
  pickRandomBotProfiles,
  playCard,
  requestCardTransfer,
  respondCardTransfer,
  surrenderGame,
} from '../engine/rules';
import type {
  BotDifficulty,
  Card,
  GameState,
  Player,
  RoundResolution,
  SeatInfo,
  TransferMode,
  TurnDirection,
} from '../engine/types';
import { useGameDriver } from '../game/useGameDriver';
import { sound } from '../utils/sound';
import {
  dedupeRoomMembers,
  findRedundantMemberIds,
  kickMember,
  leaveRoom,
  publishGame,
  recordOnlineGameResult,
  returnRoomToLobby,
  sendAction,
  sendChatMessage,
  sendEmojiReaction,
  sendSurrender,
  sendTransferCancel,
  sendTransferRequest,
  sendTransferResponse,
  setBotCount,
  setRoomBotDifficulty,
  setRoomPassword,
  setRoomRandomSeats,
  setRoomTurnDirection,
  setupPresence,
  shuffleSeats,
  startGame,
  syncRoomListSummary,
  type ChatMessage,
  type EmojiPayload,
  type RoomMember,
  type RoomMeta,
  type RoomScoreboard,
} from './roomApi';
import { buildViewState, type PublicGameState } from './serialize';

interface RawStatePayload {
  json: string;
  version: number;
}

interface RawHandPayload {
  json: string;
  version: number;
}

type ActionPayload =
  | {
      uid: string;
      type?: 'play';
      cardId: string;
      ts: number;
    }
  | {
      uid: string;
      type: 'transfer_request';
      targetId: string;
      mode: TransferMode;
      ts: number;
    }
  | {
      uid: string;
      type: 'transfer_response';
      transferId: string;
      accept: boolean;
      ts: number;
    }
  | {
      uid: string;
      type: 'transfer_cancel';
      transferId: string;
      ts: number;
    }
  | {
      uid: string;
      type: 'surrender';
      ts: number;
    };

function getPublishSignature(s: GameState): string {
  const lastLogId = s.logs[s.logs.length - 1]?.id ?? '';
  const playerSnap = s.players.map((p) => `${p.status}:${p.hand.length}`).join(',');
  return `${s.gameId}|${s.roundNumber}|${s.tableCards.length}|${s.phase}|${s.currentTurnIndex}|${s.safeCounter}|${s.pendingTransfer?.id ?? 'none'}|${lastLogId}|${playerSnap}`;
}

export interface OnlineRoomHook {
  meta: RoomMeta | null;
  members: Record<string, RoomMember>;
  isHost: boolean;
  isSpectator: boolean;
  spectators: Array<{ id: string; name: string; avatarColor: string }>;
  view: GameState | null;
  presence: Record<string, boolean>;
  emojiBursts: EmojiBurst[];
  chatMessages: ChatMessage[];
  scoreboard: RoomScoreboard | null;
  handLocked: boolean;
  hostOffline: boolean;
  closedByHost: boolean;
  kickedByHost: boolean;
  roomDeleted: boolean;
  playMyCard: (cardId: string) => void;
  sendEmoji: (emoji: string) => void;
  sendChat: (text: string) => void;
  requestTransfer: (targetId: string, mode: TransferMode) => void;
  respondTransfer: (accept: boolean) => void;
  cancelTransfer: () => void;
  surrender: () => void;
  updateBots: (count: number) => void;
  updateTurnDirection: (dir: TurnDirection) => void;
  updateBotDifficulty: (diff: BotDifficulty) => void;
  updateRandomSeats: (random: boolean) => void;
  updateRoomPassword: (password: string | null) => Promise<void>;
  kickPlayer: (targetUid: string) => void;
  startOrRestartGame: () => Promise<void>;
  returnToLobby: () => Promise<void>;
  exitRoom: () => Promise<void>;
}

export function useOnlineRoom(
  db: Database,
  code: string,
  uid: string
): OnlineRoomHook {
  const [meta, setMeta] = useState<RoomMeta | null>(null);
  const [members, setMembers] = useState<Record<string, RoomMember>>({});
  const [pubState, setPubState] = useState<PublicGameState | null>(null);
  const [pubVersion, setPubVersion] = useState<number>(-1);
  const [myHand, setMyHand] = useState<Card[] | null>(null);
  const [handVersion, setHandVersion] = useState<number>(-2);
  const [view, setView] = useState<GameState | null>(null);

  // Authoritative state for the host
  const [hostState, setHostState] = useState<GameState | null>(null);
  const [dealPaused, setDealPaused] = useState(false);
  const versionRef = useRef<number>(0);
  const lastPublishedSigRef = useRef<string>('');
  const pendingActionVersionRef = useRef<number | null>(null);
  const [handLocked, setHandLocked] = useState(false);
  const [kickedByHost, setKickedByHost] = useState(false);
  const [roomDeleted, setRoomDeleted] = useState(false);
  const [emojiBursts, setEmojiBursts] = useState<EmojiBurst[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [scoreboard, setScoreboard] = useState<RoomScoreboard | null>(null);
  const scoreboardRef = useRef<RoomScoreboard | null>(null);
  scoreboardRef.current = scoreboard;
  const seenEmojiIdsRef = useRef<Set<string>>(new Set());
  const emojiCooldownRef = useRef<number>(0);
  const chatCooldownRef = useRef<number>(0);
  const emojiLoadedRef = useRef(false);
  const lastBotEmojiAtRef = useRef<number>(0);
  const botEmojiCountRef = useRef<number>(0);
  const lastBotReactLogIdRef = useRef<string | null>(null);
  const recordedGameIdRef = useRef<string | null>(null);
  const wasMemberRef = useRef(false);
  const hadMetaRef = useRef(false);
  const exitingRef = useRef(false);
  const hostStateRef = useRef<GameState | null>(null);
  hostStateRef.current = hostState;

  const isHost = meta?.hostUid === uid;
  const closedByHost = meta?.status === 'closed';
  const isMember = Boolean(members[uid]);

  // Presence tracking (stopped if user was kicked, deleted, or intentionally leaving)
  useEffect(() => {
    if (!isMember || kickedByHost || roomDeleted || exitingRef.current) return;
    return setupPresence(db, code, uid, isHost);
  }, [db, code, uid, isMember, isHost, kickedByHost, roomDeleted]);

  // Subscribe to meta & members (also detects kicked user or Admin-deleted room)
  const metaStatusRef = useRef(meta?.status);
  metaStatusRef.current = meta?.status;

  useEffect(() => {
    hadMetaRef.current = false;
    setRoomDeleted(false);

    const unsubMeta = onValue(ref(db, `rooms/${code}/meta`), (snap) => {
      if (snap.exists()) {
        hadMetaRef.current = true;
        setMeta(snap.val() as RoomMeta);
      } else {
        setMeta(null);
        if (!exitingRef.current) {
          setRoomDeleted(true);
        }
      }
    });
    const unsubMembers = onValue(ref(db, `rooms/${code}/members`), (snap) => {
      const val = (snap.val() ?? {}) as Record<string, RoomMember>;
      if (val[uid]) {
        wasMemberRef.current = true;
      } else if (
        wasMemberRef.current &&
        !exitingRef.current &&
        metaStatusRef.current !== 'closed' &&
        hadMetaRef.current
      ) {
        setKickedByHost(true);
      }
      setMembers(val);
    });
    return () => {
      unsubMeta();
      unsubMembers();
    };
  }, [db, code, uid]);

  // Subscribe to live emoji reactions inside room
  useEffect(() => {
    if (!isMember) return;
    emojiLoadedRef.current = false;
    seenEmojiIdsRef.current.clear();

    const unsubEmojis = onValue(ref(db, `rooms/${code}/emojis`), (snap) => {
      const val = (snap.val() ?? {}) as Record<string, EmojiPayload>;
      const now = Date.now();
      const firstLoad = !emojiLoadedRef.current;
      emojiLoadedRef.current = true;

      for (const payload of Object.values(val)) {
        if (!payload?.id || !payload.emoji) continue;
        if (seenEmojiIdsRef.current.has(payload.id)) continue;
        seenEmojiIdsRef.current.add(payload.id);

        if (firstLoad && now - (payload.ts ?? 0) > 4000) {
          continue;
        }
        if (now - (payload.ts ?? 0) > 8000) {
          continue;
        }

        sound.emoji();
        const burst: EmojiBurst = {
          id: payload.id,
          uid: payload.uid,
          name: payload.name,
          emoji: payload.emoji,
          ts: payload.ts,
        };
        setEmojiBursts((prev) => [...prev.slice(-6), burst]);
        window.setTimeout(() => {
          setEmojiBursts((prev) => prev.filter((b) => b.id !== burst.id));
        }, 2600);
      }
    });

    const chatQuery = query(ref(db, `rooms/${code}/chat`), limitToLast(60));
    const unsubChat = onValue(
      chatQuery,
      (snap) => {
        const val = (snap.val() ?? {}) as Record<string, Omit<ChatMessage, 'id'>>;
        const list: ChatMessage[] = Object.entries(val)
          .filter(([, item]) => Boolean(item && item.text && item.uid))
          .map(([id, item]) => ({
            id,
            uid: item.uid,
            name: item.name || 'Pemain',
            avatarColor: item.avatarColor || '#10b981',
            text: item.text,
            ts: item.ts ?? 0,
          }))
          .sort((a, b) => a.ts - b.ts);
        setChatMessages(list);
      },
      () => {}
    );

    return () => {
      unsubEmojis();
      unsubChat();
    };
  }, [db, code, isMember]);

  // Subscribe to public state and private hand once we are a member
  useEffect(() => {
    if (!isMember) return;

    const unsubState = onValue(ref(db, `rooms/${code}/state`), (snap) => {
      if (!snap.exists()) return;
      const payload = snap.val() as RawStatePayload;
      try {
        const parsed = JSON.parse(payload.json) as PublicGameState;
        setPubState(parsed);
        setPubVersion(payload.version);
      } catch {
        // ignore malformed json
      }
    });

    const unsubHand = onValue(ref(db, `rooms/${code}/hands/${uid}`), (snap) => {
      if (!snap.exists()) return;
      const payload = snap.val() as RawHandPayload;
      try {
        const parsed = JSON.parse(payload.json) as Card[];
        setMyHand(parsed);
        setHandVersion(payload.version);
      } catch {
        // ignore malformed json
      }
    });

    const unsubScoreboard = onValue(
      ref(db, `rooms/${code}/scoreboard`),
      (snap) => {
        if (!snap.exists()) {
          setScoreboard(null);
          return;
        }
        setScoreboard(snap.val() as RoomScoreboard);
      },
      () => {}
    );

    return () => {
      unsubState();
      unsubHand();
      unsubScoreboard();
    };
  }, [db, code, uid, isMember]);

  // Reset game view state whenever host returns room to lobby
  useEffect(() => {
    if (meta?.status === 'lobby') {
      setView(null);
      setPubState(null);
      setMyHand(null);
      setPubVersion(-1);
      setHandVersion(-2);
      setHostState(null);
      setHandLocked(false);
      pendingActionVersionRef.current = null;
    }
  }, [meta?.status]);

  // View synchronization: seated players swap when state.version === hand.version;
  // spectators who joined mid-game watch immediately from pubState with empty hand.
  useEffect(() => {
    if (!pubState || pubVersion < 0) return;
    const amISeated = pubState.players.some((p) => p.id === uid);
    if (!amISeated) {
      setView(buildViewState(pubState, uid, []));
      return;
    }
    if (!myHand) return;
    if (pubVersion === handVersion) {
      setView(buildViewState(pubState, uid, myHand));
      if (
        pendingActionVersionRef.current !== null &&
        pubVersion > pendingActionVersionRef.current
      ) {
        pendingActionVersionRef.current = null;
        setHandLocked(false);
      }
    }
  }, [pubState, myHand, pubVersion, handVersion, uid]);

  // Safety timeout on pending hand lock (if an action was rejected/stale)
  useEffect(() => {
    if (!handLocked) return;
    const t = window.setTimeout(() => {
      pendingActionVersionRef.current = null;
      setHandLocked(false);
    }, 3000);
    return () => window.clearTimeout(t);
  }, [handLocked]);

  // Host resume after refresh: load hostPrivate if status === 'playing' and hostState is null
  useEffect(() => {
    if (!isHost || meta?.status !== 'playing' || hostState !== null) return;

    let cancelled = false;
    (async () => {
      const [privSnap, stateSnap] = await Promise.all([
        get(ref(db, `rooms/${code}/hostPrivate`)),
        get(ref(db, `rooms/${code}/state`)),
      ]);
      if (cancelled) return;
      if (stateSnap.exists()) {
        const sv = (stateSnap.val() as RawStatePayload).version ?? 0;
        versionRef.current = Math.max(versionRef.current, sv);
      }
      if (privSnap.exists()) {
        try {
          const parsed = JSON.parse((privSnap.val() as { json: string }).json) as GameState;
          lastPublishedSigRef.current = getPublishSignature(parsed);
          setHostState(parsed);
        } catch {
          // ignore
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [db, code, isHost, meta?.status, hostState]);

  // Host: pause driver for 1500ms whenever a new gameId starts (deal animation)
  useEffect(() => {
    if (!isHost || !hostState) return;
    botEmojiCountRef.current = 0;
    lastBotEmojiAtRef.current = 0;
    if (hostState.roundNumber === 1 && hostState.tableCards.length === 0) {
      setDealPaused(true);
      const t = window.setTimeout(() => setDealPaused(false), 1500);
      return () => window.clearTimeout(t);
    }
  }, [isHost, hostState?.gameId]);

  // Host: record game_over scoreboard + persistent playerStats once per gameId
  useEffect(() => {
    if (!isHost || !hostState || hostState.phase !== 'game_over') return;
    if (recordedGameIdRef.current === hostState.gameId) return;
    recordedGameIdRef.current = hostState.gameId;
    recordOnlineGameResult(
      db,
      code,
      hostState,
      membersRef.current,
      scoreboardRef.current
    )
      .then((nextBoard) => setScoreboard(nextBoard))
      .catch(() => {});
  }, [db, code, isHost, hostState]);

  // Host: context-aware bot emoji reactions (big cuts / #1 safe only, max 4/game, 20s cooldown)
  useEffect(() => {
    if (!isHost || !hostState) return;
    const lastLog = hostState.logs[hostState.logs.length - 1];
    if (!lastLog || lastLog.id === lastBotReactLogIdRef.current) return;

    let pick: { botId: string; botName: string; emoji: string } | null = null;
    if (hostState.phase === 'round_resolving' && hostState.resolution?.type === 'cut') {
      lastBotReactLogIdRef.current = lastLog.id;
      pick = chooseSmartBotEmoji({
        event: 'cut',
        players: hostState.players,
        roundNumber: hostState.roundNumber,
        actorId: hostState.resolution.cutterId,
        pickupPlayerId: hostState.resolution.pickupPlayerId,
        pickupCount: hostState.resolution.pickupCount,
        lastBotEmojiAt: lastBotEmojiAtRef.current,
        botEmojiCount: botEmojiCountRef.current,
      });
    } else if (lastLog.type === 'safe') {
      const winner = hostState.players.find(
        (p) => !p.isHuman && p.status === 'safe' && p.safeOrder === 1
      );
      if (winner) {
        lastBotReactLogIdRef.current = lastLog.id;
        pick = chooseSmartBotEmoji({
          event: 'safe',
          players: hostState.players,
          roundNumber: hostState.roundNumber,
          actorId: winner.id,
          safeOrder: winner.safeOrder,
          lastBotEmojiAt: lastBotEmojiAtRef.current,
          botEmojiCount: botEmojiCountRef.current,
        });
      }
    }

    if (!pick) return;
    lastBotEmojiAtRef.current = Date.now();
    botEmojiCountRef.current += 1;
    const selected = pick;
    const t = window.setTimeout(() => {
      sendEmojiReaction(db, code, selected.botId, selected.botName, selected.emoji).catch(() => {});
    }, 350);
    return () => window.clearTimeout(t);
  }, [db, code, isHost, hostState]);

  // Host: publish state changes to RTDB
  useEffect(() => {
    if (!isHost || !hostState) return;
    const sig = getPublishSignature(hostState);
    if (sig === lastPublishedSigRef.current) return;
    lastPublishedSigRef.current = sig;

    const nextVer = versionRef.current + 1;
    versionRef.current = nextVer;
    publishGame(db, code, hostState, nextVer).catch(() => {});
  }, [db, code, isHost, hostState]);

  // Host: process client actions from RTDB
  useEffect(() => {
    if (!isHost || meta?.status !== 'playing') return;

    const actionsRef = ref(db, `rooms/${code}/actions`);
    const unsub = onChildAdded(actionsRef, (snap) => {
      const action = snap.val() as ActionPayload | null;
      remove(snap.ref).catch(() => {});
      if (!action || !action.uid) return;

      setHostState((prev) => {
        if (!prev || prev.phase !== 'playing') return prev;
        try {
          if (action.type === 'transfer_request') {
            return requestCardTransfer(prev, action.uid, action.targetId, action.mode);
          }
          if (action.type === 'transfer_response') {
            if (prev.pendingTransfer?.id !== action.transferId) return prev;
            return respondCardTransfer(prev, action.uid, action.accept);
          }
          if (action.type === 'transfer_cancel') {
            if (prev.pendingTransfer?.id !== action.transferId) return prev;
            return cancelCardTransfer(prev, action.uid);
          }
          if (action.type === 'surrender') {
            return surrenderGame(prev, action.uid);
          }
          if ('cardId' in action && action.cardId) {
            return playCard(prev, action.uid, action.cardId);
          }
          return prev;
        } catch {
          return prev;
        }
      });
    });

    return () => unsub();
  }, [db, code, isHost, meta?.status]);

  // Host: drive bots, disconnected human players, and round resolution
  const membersRef = useRef(members);
  membersRef.current = members;

  const getAutoDelay = useCallback(
    (player: Player): number | null => {
      if (!player.isHuman) {
        const cur = hostStateRef.current;
        if (!cur) return 650 + Math.floor(Math.random() * 250);
        return chooseAiThinkDelay(cur, player.id, false);
      }
      if (player.id !== uid) {
        const mem = membersRef.current[player.id];
        // Player left or kicked -> take over immediately instead of stalling 12s!
        if (!mem) {
          return 900;
        }
        if (mem.online !== true) {
          return 10000;
        }
      }
      return null;
    },
    [uid]
  );

  // Host: cancel pending transfer quickly if target human player has left the room
  useEffect(() => {
    if (!isHost || !hostState?.pendingTransfer) return;
    const pending = hostState.pendingTransfer;
    const targetPlayer = hostState.players.find((p) => p.id === pending.targetId);
    if (!targetPlayer?.isHuman) return;
    if (members[targetPlayer.id]) return;

    const timer = window.setTimeout(() => {
      setHostState((prev) => {
        if (!prev || prev.pendingTransfer?.id !== pending.id) return prev;
        return cancelCardTransfer(prev, 'timeout');
      });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [isHost, hostState?.pendingTransfer, hostState?.players, members]);

  const resolveDelay = useCallback((res: RoundResolution): number => {
    return res.type === 'cut' ? 3200 : 1200;
  }, []);

  useGameDriver(hostState, setHostState, {
    enabled: Boolean(isHost && meta?.status === 'playing' && hostState),
    paused: dealPaused,
    getAutoDelay,
    resolveDelay,
  });

  const presence = useMemo(() => {
    const map: Record<string, boolean> = {};
    for (const [id, m] of Object.entries(members)) {
      map[id] = Boolean(m.online);
    }
    return map;
  }, [members]);

  const hostOffline = Boolean(
    !isHost && meta && members[meta.hostUid] && members[meta.hostUid].online === false
  );

  const playMyCard = useCallback(
    (cardId: string) => {
      if (isHost) {
        setHostState((prev) => {
          if (!prev || prev.phase !== 'playing') return prev;
          try {
            return playCard(prev, uid, cardId);
          } catch {
            return prev;
          }
        });
      } else {
        pendingActionVersionRef.current = pubVersion;
        setHandLocked(true);
        sendAction(db, code, uid, cardId).catch(() => {
          pendingActionVersionRef.current = null;
          setHandLocked(false);
        });
      }
    },
    [isHost, db, code, uid, pubVersion]
  );

  const requestTransfer = useCallback(
    (targetId: string, mode: TransferMode) => {
      if (isHost) {
        setHostState((prev) => {
          if (!prev || prev.phase !== 'playing') return prev;
          try {
            return requestCardTransfer(prev, uid, targetId, mode);
          } catch {
            return prev;
          }
        });
      } else {
        sendTransferRequest(db, code, uid, targetId, mode).catch(() => {});
      }
    },
    [isHost, db, code, uid]
  );

  const respondTransfer = useCallback(
    (accept: boolean) => {
      if (isHost) {
        setHostState((prev) => {
          if (!prev || prev.phase !== 'playing' || !prev.pendingTransfer) return prev;
          try {
            return respondCardTransfer(prev, uid, accept);
          } catch {
            return prev;
          }
        });
      } else {
        const txId = view?.pendingTransfer?.id;
        if (!txId) return;
        sendTransferResponse(db, code, uid, txId, accept).catch(() => {});
      }
    },
    [isHost, db, code, uid, view?.pendingTransfer?.id]
  );

  const cancelTransfer = useCallback(() => {
    if (isHost) {
      setHostState((prev) => {
        if (!prev || !prev.pendingTransfer) return prev;
        return cancelCardTransfer(prev, uid);
      });
    } else {
      const txId = view?.pendingTransfer?.id;
      if (!txId) return;
      sendTransferCancel(db, code, uid, txId).catch(() => {});
    }
  }, [isHost, db, code, uid, view?.pendingTransfer?.id]);

  const surrender = useCallback(() => {
    if (isHost) {
      setHostState((prev) => {
        if (!prev || prev.phase === 'game_over') return prev;
        try {
          return surrenderGame(prev, uid);
        } catch {
          return prev;
        }
      });
    } else {
      sendSurrender(db, code, uid).catch(() => {});
    }
  }, [isHost, db, code, uid]);

  const updateBots = useCallback(
    (count: number) => {
      if (!isHost) return;
      setBotCount(db, code, count).catch(() => {});
    },
    [db, code, isHost]
  );

  const updateTurnDirection = useCallback(
    (dir: TurnDirection) => {
      if (!isHost) return;
      setRoomTurnDirection(db, code, dir).catch(() => {});
    },
    [db, code, isHost]
  );

  const updateBotDifficulty = useCallback(
    (diff: BotDifficulty) => {
      if (!isHost) return;
      setRoomBotDifficulty(db, code, diff).catch(() => {});
    },
    [db, code, isHost]
  );

  const updateRandomSeats = useCallback(
    (random: boolean) => {
      if (!isHost) return;
      setRoomRandomSeats(db, code, random).catch(() => {});
    },
    [db, code, isHost]
  );

  const updateRoomPassword = useCallback(
    async (password: string | null) => {
      if (!isHost) return;
      await setRoomPassword(db, code, password);
    },
    [db, code, isHost]
  );

  // Host: auto-prune redundant duplicate lobby entries & stale offline lobby ghosts
  useEffect(() => {
    if (!isHost || !meta) return;

    const preserveIds =
      meta.status === 'playing' && hostState
        ? new Set(hostState.players.map((p) => p.id))
        : new Set<string>();

    const redundantIds = findRedundantMemberIds(members, meta.hostUid, preserveIds);
    for (const dupId of redundantIds) {
      kickMember(db, code, dupId).catch(() => {});
    }

    if (meta.status !== 'lobby') return;
    const staleOfflineIds = Object.entries(members)
      .filter(([id, m]) => id !== meta.hostUid && !m.online && !redundantIds.includes(id))
      .map(([id]) => id);

    if (staleOfflineIds.length === 0) return;

    const timer = window.setTimeout(() => {
      for (const staleId of staleOfflineIds) {
        const latest = membersRef.current[staleId];
        if (latest && !latest.online) {
          kickMember(db, code, staleId).catch(() => {});
        }
      }
    }, 20000);

    return () => window.clearTimeout(timer);
  }, [db, code, isHost, meta, members, hostState]);

  // Host: keep public /roomList summary synced with latest member count & settings
  useEffect(() => {
    if (!isHost || !meta || meta.status === 'closed' || Object.keys(members).length === 0) return;
    syncRoomListSummary(db, code, meta, members).catch(() => {});
  }, [db, code, isHost, meta, members]);

  const sendChat = useCallback(
    (text: string) => {
      const now = Date.now();
      if (now - chatCooldownRef.current < 450) return;
      const cleaned = text.trim();
      if (!cleaned) return;
      chatCooldownRef.current = now;
      const mem = membersRef.current[uid];
      const myName = mem?.name ?? meta?.hostName ?? 'Pemain';
      const avatarColor = mem?.avatarColor ?? '#10b981';
      sendChatMessage(db, code, uid, myName, avatarColor, cleaned).catch(() => {});
    },
    [db, code, uid, meta?.hostName]
  );

  const sendEmoji = useCallback(
    (emoji: string) => {
      const now = Date.now();
      if (now - emojiCooldownRef.current < 450) return;
      emojiCooldownRef.current = now;
      const myName = membersRef.current[uid]?.name ?? meta?.hostName ?? 'Pemain';
      sendEmojiReaction(db, code, uid, myName, emoji).catch(() => {});

      const cur = hostStateRef.current;
      if (isHost && cur) {
        const pick = chooseSmartBotEmoji({
          event: 'human_emoji',
          players: cur.players,
          roundNumber: cur.roundNumber,
          lastBotEmojiAt: lastBotEmojiAtRef.current,
          botEmojiCount: botEmojiCountRef.current,
        });
        if (pick) {
          lastBotEmojiAtRef.current = Date.now();
          botEmojiCountRef.current += 1;
          const selected = pick;
          window.setTimeout(() => {
            sendEmojiReaction(db, code, selected.botId, selected.botName, selected.emoji).catch(() => {});
          }, 900);
        }
      }
    },
    [db, code, uid, isHost, meta?.hostName]
  );

  const startOrRestartGame = useCallback(async () => {
    if (!isHost || !meta) return;
    const deduped = dedupeRoomMembers(members, meta.hostUid);
    const onlineHumans = deduped.filter(([id, m]) => m.online || id === uid);

    const humanSeats: SeatInfo[] = onlineHumans.slice(0, 8).map(([id, m]) => ({
      id,
      name: m.name,
      isHuman: true,
      avatarColor: m.avatarColor,
    }));

    const maxBots = Math.max(0, 8 - humanSeats.length);
    const botTotal = Math.min(maxBots, meta.botCount);
    const randomBots = pickRandomBotProfiles(
      botTotal,
      humanSeats.map((h) => h.name)
    );
    const botSeats: SeatInfo[] = randomBots.map((profile, i) => ({
      id: `bot-${i + 1}`,
      name: profile.name,
      isHuman: false,
      avatarColor: profile.avatarColor,
    }));

    const baseSeats = [...humanSeats, ...botSeats];
    if (baseSeats.length < 3 || baseSeats.length > 8) return;

    const useRandom = meta.randomSeats ?? true;
    const prevOrderIds = hostState?.players.map((p) => p.id);
    const seats = useRandom ? shuffleSeats(baseSeats, prevOrderIds) : baseSeats;

    const nextVer = versionRef.current + 1;
    versionRef.current = nextVer;
    const initial = await startGame(db, code, seats, nextVer, undefined, {
      turnDirection: meta.turnDirection ?? 'kiri',
      botDifficulty: meta.botDifficulty ?? 'medium',
    });
    lastPublishedSigRef.current = getPublishSignature(initial);
    setHostState(initial);
  }, [db, code, uid, isHost, meta, members, hostState?.players]);

  const kickPlayer = useCallback(
    (targetUid: string) => {
      if (!isHost || !meta || targetUid === uid || targetUid === meta.hostUid) return;
      kickMember(db, code, targetUid).catch(() => {});
    },
    [db, code, uid, isHost, meta]
  );

  const returnToLobby = useCallback(async () => {
    if (!isHost) return;
    setHostState(null);
    await returnRoomToLobby(db, code);
  }, [db, code, isHost]);

  const isSpectator = Boolean(
    meta?.status === 'playing' && view && !view.players.some((p) => p.id === uid)
  );

  const spectators = useMemo(() => {
    if (meta?.status !== 'playing' || !meta || !view) return [];
    const seatedIds = new Set(view.players.map((p) => p.id));
    return dedupeRoomMembers(members, meta.hostUid, seatedIds)
      .filter(([id, m]) => (m.online || id === uid) && !seatedIds.has(id))
      .map(([id, m]) => ({
        id,
        name: m.name,
        avatarColor: m.avatarColor,
      }));
  }, [meta, view, members, uid]);

  const exitRoom = useCallback(async () => {
    exitingRef.current = true;
    const hostInLobby = Boolean(isHost && meta?.status === 'lobby');
    await leaveRoom(db, code, uid, hostInLobby);
  }, [db, code, uid, isHost, meta?.status]);

  return {
    meta,
    members,
    isHost,
    isSpectator,
    spectators,
    view,
    presence,
    emojiBursts,
    chatMessages,
    scoreboard,
    handLocked,
    hostOffline,
    closedByHost,
    kickedByHost,
    roomDeleted,
    playMyCard,
    sendEmoji,
    sendChat,
    requestTransfer,
    respondTransfer,
    cancelTransfer,
    surrender,
    updateBots,
    updateTurnDirection,
    updateBotDifficulty,
    updateRandomSeats,
    updateRoomPassword,
    kickPlayer,
    startOrRestartGame,
    returnToLobby,
    exitRoom,
  };
}
