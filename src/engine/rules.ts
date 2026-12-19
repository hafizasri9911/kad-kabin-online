import { createDeck, dealCards, formatCard, shuffleDeck, sortHand, SUIT_LABEL_MS, SUIT_SYMBOL } from './deck';
import type {
  BotDifficulty,
  Card,
  GameConfig,
  GameState,
  LogEntry,
  PendingTransfer,
  Player,
  SeatInfo,
  Suit,
  TablePlay,
  TransferMode,
  TurnDirection,
} from './types';

export const BOT_AVATAR_PALETTE: readonly string[] = [
  '#f59e0b',
  '#ec4899',
  '#38bdf8',
  '#a855f7',
  '#fb7185',
  '#2dd4bf',
  '#f97316',
];

export const BOT_NAME_POOL: readonly string[] = [
  'Amir',
  'Siti',
  'Faizal',
  'Nurul',
  'Haziq',
  'Aina',
  'Zul',
  'Hakim',
  'Nadia',
  'Syafiq',
  'Farah',
  'Izzat',
  'Danial',
  'Sofea',
  'Rizal',
  'Balqis',
  'Hafiz',
  'Alya',
  'Firdaus',
  'Yasmin',
  'Khairul',
  'Hannah',
  'Azlan',
  'Mira',
  'Irfan',
  'Sarah',
  'Naim',
  'Dina',
  'Arif',
  'Liyana',
  'Taufiq',
  'Anis',
  'Zikri',
  'Nabila',
  'Haris',
  'Wani',
];

export const BOT_PROFILES: ReadonlyArray<{ name: string; avatarColor: string }> = [
  { name: 'Amir', avatarColor: '#f59e0b' },
  { name: 'Siti', avatarColor: '#ec4899' },
  { name: 'Faizal', avatarColor: '#38bdf8' },
  { name: 'Nurul', avatarColor: '#a855f7' },
  { name: 'Haziq', avatarColor: '#fb7185' },
  { name: 'Aina', avatarColor: '#2dd4bf' },
  { name: 'Zul', avatarColor: '#f97316' },
];

export function pickRandomBotProfiles(
  count: number,
  excludeNames: readonly string[] = [],
  rng: () => number = Math.random
): Array<{ name: string; avatarColor: string }> {
  const excluded = new Set(
    excludeNames.map((n) => n.trim().toLowerCase()).filter(Boolean)
  );
  const candidates = BOT_NAME_POOL.filter((name) => !excluded.has(name.toLowerCase()));
  const pool = candidates.length >= count ? [...candidates] : [...BOT_NAME_POOL];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const palette = [...BOT_AVATAR_PALETTE];
  for (let i = palette.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [palette[i], palette[j]] = [palette[j], palette[i]];
  }
  return Array.from({ length: count }, (_, idx) => ({
    name: pool[idx % pool.length],
    avatarColor: palette[idx % palette.length],
  }));
}

export const ACE_OF_SPADES_ID = 'spades-14';

let logSeq = 0;
function makeLog(round: number, type: LogEntry['type'], message: string): LogEntry {
  logSeq += 1;
  return {
    id: `log-${round}-${logSeq}`,
    round,
    type,
    message,
  };
}

function addVoidSuit(
  voids: Record<string, Suit[]>,
  playerId: string,
  suit: Suit
): Record<string, Suit[]> {
  const existing = voids[playerId] ?? [];
  if (existing.includes(suit)) return voids;
  return { ...voids, [playerId]: [...existing, suit] };
}

function removeSuitsFromVoid(
  voids: Record<string, Suit[]>,
  playerId: string,
  cards: readonly Card[]
): Record<string, Suit[]> {
  const existing = voids[playerId];
  if (!existing || existing.length === 0) return voids;
  const gained = new Set(cards.map((c) => c.suit));
  const remaining = existing.filter((s) => !gained.has(s));
  if (remaining.length === existing.length) return voids;
  if (remaining.length === 0) {
    const copy = { ...voids };
    delete copy[playerId];
    return copy;
  }
  return { ...voids, [playerId]: remaining };
}

function addKnownHeldCards(
  map: Record<string, string[]>,
  playerId: string,
  cards: readonly Card[]
): Record<string, string[]> {
  if (cards.length === 0) return map;
  const existing = new Set(map[playerId] ?? []);
  for (const c of cards) existing.add(c.id);
  return { ...map, [playerId]: Array.from(existing) };
}

function removeKnownHeldCard(
  map: Record<string, string[]>,
  playerId: string,
  cardId: string
): Record<string, string[]> {
  const existing = map[playerId];
  if (!existing || !existing.includes(cardId)) return map;
  const remaining = existing.filter((id) => id !== cardId);
  if (remaining.length === 0) {
    const copy = { ...map };
    delete copy[playerId];
    return copy;
  }
  return { ...map, [playerId]: remaining };
}

function transferKnownHeldCards(
  map: Record<string, string[]>,
  fromId: string,
  toId: string
): Record<string, string[]> {
  const moved = map[fromId];
  if (!moved || moved.length === 0) return map;
  const copy: Record<string, string[]> = { ...map };
  delete copy[fromId];
  const merged = new Set([...(copy[toId] ?? []), ...moved]);
  copy[toId] = Array.from(merged);
  return copy;
}

function recordInferredMinRank(
  map: Record<string, Partial<Record<Suit, number>>>,
  playerId: string,
  suit: Suit,
  minRank: number
): Record<string, Partial<Record<Suit, number>>> {
  const existing = map[playerId]?.[suit] ?? 0;
  if (minRank <= existing) return map;
  return {
    ...map,
    [playerId]: {
      ...(map[playerId] ?? {}),
      [suit]: minRank,
    },
  };
}

function clearInferredMinSuits(
  map: Record<string, Partial<Record<Suit, number>>>,
  playerId: string,
  cards: readonly Card[]
): Record<string, Partial<Record<Suit, number>>> {
  const existing = map[playerId];
  if (!existing) return map;
  const gainedSuits = new Set(cards.map((c) => c.suit));
  const nextSuitMap: Partial<Record<Suit, number>> = { ...existing };
  let changed = false;
  for (const s of gainedSuits) {
    if (s in nextSuitMap) {
      delete nextSuitMap[s];
      changed = true;
    }
  }
  if (!changed) return map;
  const copy = { ...map };
  if (Object.keys(nextSuitMap).length === 0) {
    delete copy[playerId];
  } else {
    copy[playerId] = nextSuitMap;
  }
  return copy;
}

function recordInferredMaxOffSuit(
  map: Record<string, number>,
  playerId: string,
  cutRank: number
): Record<string, number> {
  const prev = map[playerId] ?? 14;
  const inferredMax = Math.min(prev, Math.max(cutRank + 1, 6));
  if (inferredMax === prev && playerId in map) return map;
  return { ...map, [playerId]: inferredMax };
}

function deletePlayerKey<T>(map: Record<string, T>, playerId: string): Record<string, T> {
  if (!(playerId in map)) return map;
  const copy = { ...map };
  delete copy[playerId];
  return copy;
}

export function getNextActivePlayerIndex(
  players: readonly Player[],
  fromIndex: number,
  direction: TurnDirection = 'kiri'
): number {
  const total = players.length;
  const step = direction === 'kanan' ? -1 : 1;
  for (let offset = 1; offset <= total; offset++) {
    const idx = ((fromIndex + offset * step) % total + total) % total;
    if (players[idx].status === 'active') {
      return idx;
    }
  }
  return -1;
}

export function getTurnOrderIds(
  players: readonly Player[],
  leaderIndex: number,
  direction: TurnDirection = 'kiri'
): string[] {
  const ids: string[] = [];
  const total = players.length;
  const step = direction === 'kanan' ? -1 : 1;
  for (let offset = 0; offset < total; offset++) {
    const idx = ((leaderIndex + offset * step) % total + total) % total;
    if (players[idx].status === 'active') {
      ids.push(players[idx].id);
    }
  }
  return ids;
}

export function createGameFromSeats(
  seats: SeatInfo[],
  customDeck?: Card[],
  options?: { turnDirection?: TurnDirection; botDifficulty?: BotDifficulty }
): GameState {
  if (seats.length < 3 || seats.length > 8) {
    throw new Error(`Bilangan pemain mesti antara 3 hingga 8 (diterima ${seats.length}).`);
  }

  const deck = customDeck ? [...customDeck] : shuffleDeck(createDeck());
  if (deck.length !== 52) {
    throw new Error(`Dek mesti mengandungi tepat 52 kad (diterima ${deck.length}).`);
  }

  const turnDirection: TurnDirection = options?.turnDirection ?? 'kiri';
  const botDifficulty: BotDifficulty = options?.botDifficulty ?? 'medium';

  const dealtHands = dealCards(deck, seats.length);
  const players: Player[] = seats.map((seat, i) => ({
    id: seat.id,
    name: seat.name.trim() || (seat.isHuman ? 'Anda' : `Bot ${i}`),
    isHuman: seat.isHuman,
    avatarColor: seat.avatarColor,
    hand: dealtHands[i],
    status: 'active',
    safeOrder: null,
  }));

  const openerIndex = players.findIndex((p) => p.hand.some((c) => c.id === ACE_OF_SPADES_ID));
  if (openerIndex === -1) {
    throw new Error('Sakk Spade (A♠) tidak dijumpai dalam mana-mana tangan pemain.');
  }

  const expectedTurnPlayerIds = getTurnOrderIds(players, openerIndex, turnDirection);
  const gameId = Math.random().toString(36).slice(2, 10);

  return {
    gameId,
    players,
    roundNumber: 1,
    phase: 'playing',
    turnDirection,
    botDifficulty,
    roundLeaderIndex: openerIndex,
    currentTurnIndex: openerIndex,
    leadSuit: null,
    tableCards: [],
    expectedTurnPlayerIds,
    discardPile: [],
    knownVoidSuits: {},
    knownHeldCards: {},
    inferredMinRank: {},
    inferredMaxOffSuitRank: {},
    aiTransferProposedBy: [],
    lastAiTransferRound: -10,
    resolution: null,
    pendingTransfer: null,
    safeCounter: 0,
    totalCuts: 0,
    logs: [
      makeLog(
        1,
        'info',
        `Permainan bermula (${players.length} pemain, mula ${turnDirection === 'kanan' ? 'Kanan' : 'Kiri'}). ${players[openerIndex].name} memegang Sakk Spade (A♠) dan memulakan Pusingan 1.`
      ),
    ],
  };
}

export function createInitialGameState(config: GameConfig): GameState {
  const totalPlayers = Math.max(3, Math.min(8, Math.floor(config.totalPlayers)));
  const trimmedName = config.playerName.trim() || 'Anda';
  const seats: SeatInfo[] = [
    {
      id: 'player-human',
      name: trimmedName,
      isHuman: true,
      avatarColor: '#10b981',
    },
  ];

  const botProfiles = pickRandomBotProfiles(totalPlayers - 1, [trimmedName]);
  for (let i = 1; i < totalPlayers; i++) {
    const profile = botProfiles[i - 1];
    seats.push({
      id: `player-bot-${i}`,
      name: profile.name,
      isHuman: false,
      avatarColor: profile.avatarColor,
    });
  }

  return createGameFromSeats(seats, config.deck, {
    turnDirection: config.turnDirection,
    botDifficulty: config.botDifficulty,
  });
}

export function getValidCards(state: GameState, playerId: string): Card[] {
  if (state.phase !== 'playing') return [];
  const currentPlayer = state.players[state.currentTurnIndex];
  if (!currentPlayer || currentPlayer.id !== playerId || currentPlayer.status !== 'active') {
    return [];
  }

  // Round 1, very first play MUST be Ace of Spades
  if (state.roundNumber === 1 && state.tableCards.length === 0) {
    return currentPlayer.hand.filter((card) => card.id === ACE_OF_SPADES_ID);
  }

  // Round leader of Round 2+ can play any card
  if (state.leadSuit === null) {
    return [...currentPlayer.hand];
  }

  // Follower must follow Lead Suit if holding at least one matching card
  const matching = currentPlayer.hand.filter((card) => card.suit === state.leadSuit);
  if (matching.length > 0) {
    return matching;
  }

  // No matching suit -> any card is playable (in Round 1 safe burn, in Round 2+ Potong!)
  return [...currentPlayer.hand];
}

export function isCardCutting(state: GameState, playerId: string, card: Card): boolean {
  if (state.leadSuit === null) return false;
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return false;
  const hasLeadSuit = player.hand.some((c) => c.suit === state.leadSuit);
  if (hasLeadSuit) return false;
  return card.suit !== state.leadSuit;
}

export function getHighestLeadPlay(
  tableCards: readonly TablePlay[],
  leadSuit: Suit | null
): TablePlay | null {
  if (!leadSuit) return null;
  let best: TablePlay | null = null;
  for (const play of tableCards) {
    if (play.card.suit === leadSuit) {
      if (!best || play.card.rank > best.card.rank) {
        best = play;
      }
    }
  }
  return best;
}

export function playCard(state: GameState, playerId: string, cardId: string): GameState {
  if (state.phase !== 'playing') {
    throw new Error('Tidak boleh meletakkan kad ketika fasa bukan bermain.');
  }
  if (state.pendingTransfer) {
    throw new Error('Selesaikan tawaran kad terlebih dahulu.');
  }

  const currentPlayer = state.players[state.currentTurnIndex];
  if (!currentPlayer || currentPlayer.id !== playerId) {
    throw new Error(`Bukan giliran pemain ${playerId}.`);
  }

  const validCards = getValidCards(state, playerId);
  const chosenCard = validCards.find((c) => c.id === cardId);
  if (!chosenCard) {
    throw new Error(`Kad ${cardId} tidak sah untuk dimainkan sekarang.`);
  }

  const isFirstOfRound = state.tableCards.length === 0;
  const leadSuit: Suit = isFirstOfRound ? chosenCard.suit : (state.leadSuit as Suit);
  const followedSuit = chosenCard.suit === leadSuit;

  const isCut = !isFirstOfRound && !followedSuit;
  const isOffSuitRound1 = false;

  const newPlay: TablePlay = {
    playerId,
    card: chosenCard,
    isCut,
    isOffSuitRound1,
  };

  const updatedPlayers = state.players.map((p, idx) =>
    idx === state.currentTurnIndex
      ? { ...p, hand: p.hand.filter((c) => c.id !== cardId) }
      : p
  );

  const updatedTable = [...state.tableCards, newPlay];
  const logs = [...state.logs];
  const knownVoidSuits =
    isCut || isOffSuitRound1
      ? addVoidSuit(state.knownVoidSuits ?? {}, playerId, leadSuit)
      : state.knownVoidSuits ?? {};
  const knownHeldCards = removeKnownHeldCard(state.knownHeldCards ?? {}, playerId, cardId);

  let inferredMinRank = state.inferredMinRank ?? {};
  let inferredMaxOffSuitRank = state.inferredMaxOffSuitRank ?? {};

  if (!isFirstOfRound && !isCut && followedSuit) {
    const highestBefore = getHighestLeadPlay(state.tableCards, leadSuit);
    if (
      highestBefore &&
      chosenCard.rank > highestBefore.card.rank &&
      updatedTable.length < state.expectedTurnPlayerIds.length
    ) {
      inferredMinRank = recordInferredMinRank(
        inferredMinRank,
        playerId,
        leadSuit,
        highestBefore.card.rank + 1
      );
    }
  } else if (isCut && state.roundNumber >= 2) {
    inferredMaxOffSuitRank = recordInferredMaxOffSuit(
      inferredMaxOffSuitRank,
      playerId,
      chosenCard.rank
    );
  }

  if (isCut) {
    const highestLeadPlay = getHighestLeadPlay(updatedTable, leadSuit);
    if (!highestLeadPlay) {
      throw new Error('Tiada kad Bunga Semasa ditemui semasa Kabin!!.');
    }
    const pickupPlayer = updatedPlayers.find((p) => p.id === highestLeadPlay.playerId)!;
    const pickupCount = updatedTable.length;

    logs.push(
      makeLog(
        state.roundNumber,
        'potong',
        `${currentPlayer.name} KABIN!! dengan ${formatCard(chosenCard)}! ${pickupPlayer.name} kutip ${pickupCount} kad.`
      )
    );

    return {
      ...state,
      players: updatedPlayers,
      leadSuit,
      tableCards: updatedTable,
      knownVoidSuits,
      knownHeldCards,
      inferredMinRank,
      inferredMaxOffSuitRank,
      phase: 'round_resolving',
      totalCuts: state.totalCuts + 1,
      resolution: {
        type: 'cut',
        cutterId: currentPlayer.id,
        pickupPlayerId: pickupPlayer.id,
        pickupCount,
      },
      logs: logs.slice(0, 80).length ? logs.slice(-80) : logs,
    };
  }

  if (isFirstOfRound) {
    logs.push(
      makeLog(
        state.roundNumber,
        'play',
        `${currentPlayer.name} memulakan dengan ${formatCard(chosenCard)} (Bunga: ${SUIT_LABEL_MS[leadSuit]} ${SUIT_SYMBOL[leadSuit]}).`
      )
    );
  } else {
    logs.push(
      makeLog(state.roundNumber, 'play', `${currentPlayer.name} letak ${formatCard(chosenCard)}.`)
    );
  }

  // Check if all expected active players in this round have played
  if (updatedTable.length >= state.expectedTurnPlayerIds.length) {
    const highestLeadPlay = getHighestLeadPlay(updatedTable, leadSuit);
    if (!highestLeadPlay) {
      throw new Error('Tiada kad Bunga Semasa ditemui pada akhir pusingan.');
    }
    const winner = updatedPlayers.find((p) => p.id === highestLeadPlay.playerId)!;
    const isRound1 = state.roundNumber === 1;

    logs.push(
      makeLog(
        state.roundNumber,
        'burn',
        isRound1
          ? `Pusingan 1 selesai — ${updatedTable.length} kad dibuang. ${winner.name} mula Pusingan 2.`
          : `Pusingan bersih! ${updatedTable.length} kad dibuang. ${winner.name} paling tinggi (${formatCard(highestLeadPlay.card)}).`
      )
    );

    return {
      ...state,
      players: updatedPlayers,
      leadSuit,
      tableCards: updatedTable,
      knownVoidSuits,
      knownHeldCards,
      inferredMinRank,
      inferredMaxOffSuitRank,
      phase: 'round_resolving',
      resolution: {
        type: isRound1 ? 'round1_burn' : 'clean',
        winnerId: winner.id,
        discardedCount: updatedTable.length,
      },
      logs: logs.slice(-80),
    };
  }

  // Advance to the next expected active player
  const nextPlayerId = state.expectedTurnPlayerIds[updatedTable.length];
  const nextTurnIndex = updatedPlayers.findIndex((p) => p.id === nextPlayerId);

  return {
    ...state,
    players: updatedPlayers,
    leadSuit,
    tableCards: updatedTable,
    knownVoidSuits,
    knownHeldCards,
    inferredMinRank,
    inferredMaxOffSuitRank,
    currentTurnIndex: nextTurnIndex,
    logs: logs.slice(-80),
  };
}

export function resolveRound(state: GameState): GameState {
  if (state.phase !== 'round_resolving' || !state.resolution) {
    return state;
  }

  let players = state.players.map((p) => ({ ...p, hand: [...p.hand] }));
  let discardPile = [...state.discardPile];
  let safeCounter = state.safeCounter;
  const logs = [...state.logs];

  let nextLeaderId: string;
  let knownVoidSuits = state.knownVoidSuits ?? {};
  let knownHeldCards = state.knownHeldCards ?? {};
  let inferredMinRank = state.inferredMinRank ?? {};
  let inferredMaxOffSuitRank = state.inferredMaxOffSuitRank ?? {};

  if (state.resolution.type === 'cut') {
    const pickupId = state.resolution.pickupPlayerId;
    const pickedCards = state.tableCards.map((tp) => tp.card);
    // Crucial Edge Case 1: Pickup occurs BEFORE checking who has 0 cards,
    // so a highest-lead-suit player who played their last card MUST pick up and is NOT safe.
    players = players.map((p) =>
      p.id === pickupId ? { ...p, hand: sortHand([...p.hand, ...pickedCards]) } : p
    );
    knownVoidSuits = removeSuitsFromVoid(knownVoidSuits, pickupId, pickedCards);
    knownHeldCards = addKnownHeldCards(knownHeldCards, pickupId, pickedCards);
    inferredMinRank = clearInferredMinSuits(inferredMinRank, pickupId, pickedCards);
    inferredMaxOffSuitRank = deletePlayerKey(inferredMaxOffSuitRank, pickupId);
    nextLeaderId = pickupId;
  } else {
    discardPile = [...discardPile, ...state.tableCards.map((tp) => tp.card)];
    nextLeaderId = state.resolution.winnerId;
  }

  // Mark players who finished the round with 0 cards as Safe ("Selamat"),
  // processed in table-play order while ensuring at least 1 active player remains for Kabin.
  let activeCount = players.filter((p) => p.status === 'active').length;
  for (const play of state.tableCards) {
    if (activeCount <= 1) break;
    const idx = players.findIndex((p) => p.id === play.playerId);
    if (idx !== -1 && players[idx].status === 'active' && players[idx].hand.length === 0) {
      safeCounter += 1;
      activeCount -= 1;
      players[idx] = {
        ...players[idx],
        status: 'safe',
        safeOrder: safeCounter,
      };
      logs.push(
        makeLog(
          state.roundNumber,
          'safe',
          `${players[idx].name} SELAMAT! (Tempat ke-${safeCounter})`
        )
      );
    }
  }

  const remainingActive = players.filter((p) => p.status === 'active');

  // Check Game Over: only 1 active player remains -> KABIN!
  if (remainingActive.length <= 1) {
    if (remainingActive.length === 1) {
      const loserId = remainingActive[0].id;
      players = players.map((p) => (p.id === loserId ? { ...p, status: 'kabin' } : p));
      logs.push(
        makeLog(
          state.roundNumber,
          'kabin',
          `KALAH! ${remainingActive[0].name} pemain terakhir memegang kad!`
        )
      );
    }

    return {
      ...state,
      players,
      phase: 'game_over',
      leadSuit: null,
      tableCards: [],
      expectedTurnPlayerIds: [],
      discardPile,
      knownVoidSuits,
      knownHeldCards,
      inferredMinRank,
      inferredMaxOffSuitRank,
      resolution: null,
      safeCounter,
      logs: logs.slice(-80),
    };
  }

  // Edge Case 2: If the round winner became Safe, pass lead to the still-active player
  // who played the highest Lead Suit card on the table in this round; only fall back
  // to turn order if no active player remains in the Lead Suit plays.
  const direction: TurnDirection = state.turnDirection ?? 'kiri';
  let nextLeaderIndex = players.findIndex((p) => p.id === nextLeaderId);
  if (nextLeaderIndex === -1 || players[nextLeaderIndex].status !== 'active') {
    let highestActiveIdx = -1;
    if (state.leadSuit) {
      const leadPlaysDesc = state.tableCards
        .filter((tp) => tp.card.suit === state.leadSuit)
        .sort((a, b) => b.card.rank - a.card.rank);
      for (const play of leadPlaysDesc) {
        const idx = players.findIndex((p) => p.id === play.playerId);
        if (idx !== -1 && players[idx].status === 'active') {
          highestActiveIdx = idx;
          break;
        }
      }
    }
    if (highestActiveIdx !== -1) {
      nextLeaderIndex = highestActiveIdx;
    } else {
      const fallbackIdx = nextLeaderIndex === -1 ? state.roundLeaderIndex : nextLeaderIndex;
      nextLeaderIndex = getNextActivePlayerIndex(players, fallbackIdx, direction);
    }
  }

  const nextRound = state.roundNumber + 1;
  const expectedTurnPlayerIds = getTurnOrderIds(players, nextLeaderIndex, direction);

  return {
    ...state,
    players,
    roundNumber: nextRound,
    phase: 'playing',
    roundLeaderIndex: nextLeaderIndex,
    currentTurnIndex: nextLeaderIndex,
    leadSuit: null,
    tableCards: [],
    expectedTurnPlayerIds,
    discardPile,
    knownVoidSuits,
    knownHeldCards,
    inferredMinRank,
    inferredMaxOffSuitRank,
    resolution: null,
    safeCounter,
    logs: logs.slice(-80),
  };
}

export function requestCardTransfer(
  state: GameState,
  initiatorId: string,
  targetId: string,
  mode: TransferMode
): GameState {
  if (state.phase !== 'playing') {
    throw new Error('Tawaran kad hanya boleh dibuat semasa bermain.');
  }
  if (state.pendingTransfer) {
    throw new Error('Masih ada tawaran kad yang belum dijawab.');
  }
  if (initiatorId === targetId) {
    throw new Error('Tidak boleh memilih diri sendiri.');
  }

  const initiator = state.players.find((p) => p.id === initiatorId);
  const target = state.players.find((p) => p.id === targetId);
  if (!initiator || initiator.status !== 'active') {
    throw new Error('Pemula tidak aktif.');
  }
  if (!target || target.status !== 'active') {
    throw new Error('Pemain sasaran tidak aktif.');
  }

  const fromPlayer = mode === 'take' ? target : initiator;
  const toPlayer = mode === 'take' ? initiator : target;
  if (fromPlayer.hand.length === 0) {
    throw new Error('Tiada kad untuk dipindahkan.');
  }

  const pendingTransfer: PendingTransfer = {
    id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    mode,
    initiatorId,
    targetId,
    fromPlayerId: fromPlayer.id,
    toPlayerId: toPlayer.id,
    cardCount: fromPlayer.hand.length,
    createdAt: Date.now(),
  };

  const logMsg =
    mode === 'take'
      ? `${initiator.name} minta ambil semua ${fromPlayer.hand.length} kad ${target.name}.`
      : `${initiator.name} offer semua ${fromPlayer.hand.length} kad dia kepada ${target.name}.`;

  const nextProposedBy = !initiator.isHuman
    ? Array.from(new Set([...(state.aiTransferProposedBy ?? []), initiatorId]))
    : state.aiTransferProposedBy ?? [];
  const nextTransferRound = !initiator.isHuman
    ? state.roundNumber
    : state.lastAiTransferRound;

  return {
    ...state,
    pendingTransfer,
    aiTransferProposedBy: nextProposedBy,
    lastAiTransferRound: nextTransferRound,
    logs: [...state.logs, makeLog(state.roundNumber, 'transfer', logMsg)].slice(-80),
  };
}

export function cancelCardTransfer(state: GameState, actorId: string): GameState {
  if (!state.pendingTransfer) return state;
  if (actorId !== state.pendingTransfer.initiatorId && actorId !== 'timeout') {
    return state;
  }

  const initiator = state.players.find((p) => p.id === state.pendingTransfer!.initiatorId);
  const target = state.players.find((p) => p.id === state.pendingTransfer!.targetId);
  const msg =
    actorId === 'timeout'
      ? `Tawaran kad kepada ${target?.name ?? 'pemain'} tamat tempoh.`
      : `${initiator?.name ?? 'Pemain'} membatalkan tawaran kad.`;

  return {
    ...state,
    pendingTransfer: null,
    logs: [...state.logs, makeLog(state.roundNumber, 'info', msg)].slice(-80),
  };
}

export function respondCardTransfer(
  state: GameState,
  responderId: string,
  accept: boolean
): GameState {
  const pending = state.pendingTransfer;
  if (!pending || state.phase !== 'playing') {
    throw new Error('Tiada tawaran kad aktif.');
  }
  if (pending.targetId !== responderId) {
    throw new Error('Bukan giliran anda untuk menjawab tawaran ini.');
  }

  const target = state.players.find((p) => p.id === pending.targetId)!;
  const initiator = state.players.find((p) => p.id === pending.initiatorId)!;

  if (!accept) {
    const declineMsg =
      pending.mode === 'take'
        ? `${target.name} menolak — tidak bagi kad kepada ${initiator.name}.`
        : `${target.name} menolak tawaran kad daripada ${initiator.name}.`;

    return {
      ...state,
      pendingTransfer: null,
      logs: [...state.logs, makeLog(state.roundNumber, 'transfer', declineMsg)].slice(-80),
    };
  }

  const giver = state.players.find((p) => p.id === pending.fromPlayerId)!;
  const receiver = state.players.find((p) => p.id === pending.toPlayerId)!;
  const movedCards = [...giver.hand];
  const movedCount = movedCards.length;

  let players = state.players.map((p) => {
    if (p.id === giver.id) {
      return { ...p, hand: [] };
    }
    if (p.id === receiver.id) {
      return { ...p, hand: sortHand([...p.hand, ...movedCards]) };
    }
    return p;
  });

  const knownVoidSuits = removeSuitsFromVoid(state.knownVoidSuits ?? {}, receiver.id, movedCards);
  const knownHeldCards = transferKnownHeldCards(
    state.knownHeldCards ?? {},
    giver.id,
    receiver.id
  );
  let inferredMinRank = clearInferredMinSuits(state.inferredMinRank ?? {}, receiver.id, movedCards);
  inferredMinRank = deletePlayerKey(inferredMinRank, giver.id);
  let inferredMaxOffSuitRank = deletePlayerKey(state.inferredMaxOffSuitRank ?? {}, receiver.id);
  inferredMaxOffSuitRank = deletePlayerKey(inferredMaxOffSuitRank, giver.id);

  const logs = [
    ...state.logs,
    makeLog(
      state.roundNumber,
      'transfer',
      `${receiver.name} mengambil semua ${movedCount} kad daripada ${giver.name}!`
    ),
  ];

  // Check if giver currently holds highest Lead Suit card on table
  const highestLead = getHighestLeadPlay(state.tableCards, state.leadSuit);
  const giverAtCutRisk = highestLead?.playerId === giver.id;

  if (giverAtCutRisk) {
    logs.push(
      makeLog(
        state.roundNumber,
        'info',
        `${giver.name} kini 0 kad (menunggu pusingan selesai kerana memegang kad tertinggi di meja).`
      )
    );
    return {
      ...state,
      players,
      knownVoidSuits,
      knownHeldCards,
      inferredMinRank,
      inferredMaxOffSuitRank,
      pendingTransfer: null,
      logs: logs.slice(-80),
    };
  }

  let safeCounter = state.safeCounter;
  const activeBefore = players.filter((p) => p.status === 'active').length;
  if (activeBefore > 1) {
    safeCounter += 1;
    players = players.map((p) =>
      p.id === giver.id ? { ...p, status: 'safe', safeOrder: safeCounter } : p
    );
    logs.push(
      makeLog(state.roundNumber, 'safe', `${giver.name} SELAMAT! (Tempat ke-${safeCounter})`)
    );
  }

  const remainingActive = players.filter((p) => p.status === 'active');

  if (remainingActive.length <= 1) {
    let discardPile = [...state.discardPile];
    if (state.tableCards.length > 0) {
      discardPile = [...discardPile, ...state.tableCards.map((tp) => tp.card)];
    }

    if (remainingActive.length === 1) {
      const loserId = remainingActive[0].id;
      players = players.map((p) => (p.id === loserId ? { ...p, status: 'kabin' } : p));
      logs.push(
        makeLog(
          state.roundNumber,
          'kabin',
          `KALAH! ${remainingActive[0].name} pemain terakhir memegang kad!`
        )
      );
    }

    return {
      ...state,
      players,
      phase: 'game_over',
      leadSuit: null,
      tableCards: [],
      expectedTurnPlayerIds: [],
      discardPile,
      knownVoidSuits,
      knownHeldCards,
      inferredMinRank,
      inferredMaxOffSuitRank,
      resolution: null,
      pendingTransfer: null,
      safeCounter,
      logs: logs.slice(-80),
    };
  }

  // Update turn / leader pointers while >= 2 active players remain
  const direction: TurnDirection = state.turnDirection ?? 'kiri';
  if (state.tableCards.length === 0) {
    let nextLeaderIndex: number;
    if (state.roundNumber === 1) {
      const aceHolderIdx = players.findIndex(
        (p) => p.status === 'active' && p.hand.some((c) => c.id === ACE_OF_SPADES_ID)
      );
      nextLeaderIndex =
        aceHolderIdx !== -1
          ? aceHolderIdx
          : getNextActivePlayerIndex(players, state.roundLeaderIndex, direction);
    } else {
      nextLeaderIndex =
        players[state.roundLeaderIndex].status === 'active'
          ? state.roundLeaderIndex
          : getNextActivePlayerIndex(players, state.roundLeaderIndex, direction);
    }

    return {
      ...state,
      players,
      roundLeaderIndex: nextLeaderIndex,
      currentTurnIndex: nextLeaderIndex,
      expectedTurnPlayerIds: getTurnOrderIds(players, nextLeaderIndex, direction),
      knownVoidSuits,
      knownHeldCards,
      inferredMinRank,
      inferredMaxOffSuitRank,
      pendingTransfer: null,
      safeCounter,
      logs: logs.slice(-80),
    };
  }

  // Table already has cards played in this round
  const alreadyPlayed = state.tableCards.some((tp) => tp.playerId === giver.id);
  if (alreadyPlayed) {
    return {
      ...state,
      players,
      knownVoidSuits,
      knownHeldCards,
      inferredMinRank,
      inferredMaxOffSuitRank,
      pendingTransfer: null,
      safeCounter,
      logs: logs.slice(-80),
    };
  }

  const newExpected = state.expectedTurnPlayerIds.filter((id) => id !== giver.id);
  if (state.tableCards.length >= newExpected.length) {
    const winnerPlay = getHighestLeadPlay(state.tableCards, state.leadSuit);
    if (!winnerPlay) {
      throw new Error('Tiada kad Bunga Semasa ditemui pada akhir pusingan.');
    }
    const winner = players.find((p) => p.id === winnerPlay.playerId)!;
    const isRound1 = state.roundNumber === 1;

    logs.push(
      makeLog(
        state.roundNumber,
        'burn',
        isRound1
          ? `Pusingan 1 selesai — ${state.tableCards.length} kad dibuang. ${winner.name} mula Pusingan 2.`
          : `Pusingan bersih! ${state.tableCards.length} kad dibuang. ${winner.name} paling tinggi (${formatCard(winnerPlay.card)}).`
      )
    );

    return {
      ...state,
      players,
      expectedTurnPlayerIds: newExpected,
      phase: 'round_resolving',
      resolution: {
        type: isRound1 ? 'round1_burn' : 'clean',
        winnerId: winner.id,
        discardedCount: state.tableCards.length,
      },
      knownVoidSuits,
      knownHeldCards,
      inferredMinRank,
      inferredMaxOffSuitRank,
      pendingTransfer: null,
      safeCounter,
      logs: logs.slice(-80),
    };
  }

  const nextPlayerId = newExpected[state.tableCards.length];
  const nextTurnIndex = players.findIndex((p) => p.id === nextPlayerId);

  return {
    ...state,
    players,
    expectedTurnPlayerIds: newExpected,
    currentTurnIndex: nextTurnIndex,
    knownVoidSuits,
    knownHeldCards,
    inferredMinRank,
    inferredMaxOffSuitRank,
    pendingTransfer: null,
    safeCounter,
    logs: logs.slice(-80),
  };
}

export function surrenderGame(state: GameState, playerId: string): GameState {
  if (state.phase === 'game_over') {
    return state;
  }
  const surrenderer = state.players.find((p) => p.id === playerId);
  if (!surrenderer || surrenderer.status !== 'active') {
    throw new Error('Hanya pemain aktif boleh menyerah kalah.');
  }

  let discardPile = [...state.discardPile];
  let surrendererHand = [...surrenderer.hand];

  if (state.tableCards.length > 0) {
    if (surrendererHand.length === 0) {
      const returned: Card[] = [];
      for (const play of state.tableCards) {
        if (play.playerId === playerId) {
          returned.push(play.card);
        } else {
          discardPile.push(play.card);
        }
      }
      surrendererHand = sortHand(returned);
    } else {
      discardPile = [...discardPile, ...state.tableCards.map((tp) => tp.card)];
    }
  }

  const otherActiveOrdered = state.players
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => p.id !== playerId && p.status === 'active')
    .sort((a, b) => a.p.hand.length - b.p.hand.length || a.idx - b.idx);

  let safeCounter = state.safeCounter;
  const safeOrderMap = new Map<string, number>();
  for (const { p } of otherActiveOrdered) {
    safeCounter += 1;
    safeOrderMap.set(p.id, safeCounter);
  }

  const players: Player[] = state.players.map((p) => {
    if (p.id === playerId) {
      return { ...p, hand: surrendererHand, status: 'kabin' };
    }
    const order = safeOrderMap.get(p.id);
    if (order !== undefined) {
      return { ...p, status: 'safe', safeOrder: order };
    }
    return p;
  });

  const logs = [
    ...state.logs,
    makeLog(
      state.roundNumber,
      'kabin',
      `${surrenderer.name} MENYERAH KALAH (Surrender)! Semua pemain lain Selamat!`
    ),
  ];

  return {
    ...state,
    players,
    phase: 'game_over',
    leadSuit: null,
    tableCards: [],
    expectedTurnPlayerIds: [],
    discardPile,
    resolution: null,
    pendingTransfer: null,
    safeCounter,
    logs: logs.slice(-80),
  };
}

export function getRankedResults(players: readonly Player[]): Player[] {
  return [...players].sort((a, b) => {
    if (a.status === 'safe' && b.status === 'safe') {
      return (a.safeOrder ?? 99) - (b.safeOrder ?? 99);
    }
    if (a.status === 'safe') return -1;
    if (b.status === 'safe') return 1;
    if (a.status === 'kabin' && b.status !== 'kabin') return 1;
    if (b.status === 'kabin' && a.status !== 'kabin') return -1;
    return a.hand.length - b.hand.length;
  });
}
