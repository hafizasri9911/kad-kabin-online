import type { Card, GameState, LogEntry, Player } from '../engine/types';

export interface PublicPlayer extends Omit<Player, 'hand'> {
  handCount: number;
  revealedHand?: Card[];
}

export interface PublicGameState extends Omit<GameState, 'players' | 'discardPile' | 'logs'> {
  players: PublicPlayer[];
  discardCount: number;
  logs: LogEntry[];
  version: number;
}

export function toPublicState(state: GameState, version: number): PublicGameState {
  const revealAll = state.phase === 'game_over';

  const players: PublicPlayer[] = state.players.map(({ hand, ...rest }) => ({
    ...rest,
    handCount: hand.length,
    ...(revealAll ? { revealedHand: [...hand] } : {}),
  }));

  return {
    gameId: state.gameId,
    players,
    roundNumber: state.roundNumber,
    phase: state.phase,
    turnDirection: state.turnDirection,
    botDifficulty: state.botDifficulty,
    roundLeaderIndex: state.roundLeaderIndex,
    currentTurnIndex: state.currentTurnIndex,
    leadSuit: state.leadSuit,
    tableCards: state.tableCards,
    expectedTurnPlayerIds: state.expectedTurnPlayerIds,
    discardCount: state.discardPile.length,
    knownVoidSuits: state.knownVoidSuits,
    knownHeldCards: state.knownHeldCards ?? {},
    inferredMinRank: state.inferredMinRank ?? {},
    inferredMaxOffSuitRank: state.inferredMaxOffSuitRank ?? {},
    aiTransferProposedBy: state.aiTransferProposedBy ?? [],
    lastAiTransferRound: state.lastAiTransferRound ?? -10,
    resolution: state.resolution,
    pendingTransfer: state.pendingTransfer,
    safeCounter: state.safeCounter,
    totalCuts: state.totalCuts,
    logs: state.logs.slice(-40),
    version,
  };
}

function makePlaceholderCards(prefix: string, count: number): Card[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `hidden-${prefix}-${i}`,
    suit: 'spades',
    rank: 2,
  }));
}

export function buildViewState(
  pub: PublicGameState,
  myId: string,
  myHand: readonly Card[]
): GameState {
  const players: Player[] = pub.players.map(({ handCount, revealedHand, ...rest }) => {
    if (rest.id === myId) {
      return {
        ...rest,
        hand: [...myHand],
      };
    }
    return {
      ...rest,
      hand: revealedHand ? [...revealedHand] : makePlaceholderCards(rest.id, handCount),
    };
  });

  return {
    gameId: pub.gameId,
    players,
    roundNumber: pub.roundNumber,
    phase: pub.phase,
    turnDirection: pub.turnDirection ?? 'kiri',
    botDifficulty: pub.botDifficulty ?? 'medium',
    roundLeaderIndex: pub.roundLeaderIndex,
    currentTurnIndex: pub.currentTurnIndex,
    leadSuit: pub.leadSuit,
    tableCards: pub.tableCards,
    expectedTurnPlayerIds: pub.expectedTurnPlayerIds,
    discardPile: makePlaceholderCards('discard', pub.discardCount),
    knownVoidSuits: pub.knownVoidSuits ?? {},
    knownHeldCards: pub.knownHeldCards ?? {},
    inferredMinRank: pub.inferredMinRank ?? {},
    inferredMaxOffSuitRank: pub.inferredMaxOffSuitRank ?? {},
    aiTransferProposedBy: pub.aiTransferProposedBy ?? [],
    lastAiTransferRound: pub.lastAiTransferRound ?? -10,
    resolution: pub.resolution,
    pendingTransfer: pub.pendingTransfer ?? null,
    safeCounter: pub.safeCounter,
    totalCuts: pub.totalCuts,
    logs: pub.logs,
  };
}
