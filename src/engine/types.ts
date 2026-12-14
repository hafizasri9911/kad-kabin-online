export type Suit = 'spades' | 'hearts' | 'clubs' | 'diamonds';

export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface Card {
  id: string;
  suit: Suit;
  rank: Rank;
}

export type PlayerStatus = 'active' | 'safe' | 'kabin';

export interface SeatInfo {
  id: string;
  name: string;
  isHuman: boolean;
  avatarColor: string;
}

export interface Player {
  id: string;
  name: string;
  isHuman: boolean;
  avatarColor: string;
  hand: Card[];
  status: PlayerStatus;
  safeOrder: number | null;
}

export interface TablePlay {
  playerId: string;
  card: Card;
  isCut: boolean;
  isOffSuitRound1: boolean;
}

export type RoundResolution =
  | {
      type: 'round1_burn';
      winnerId: string;
      discardedCount: number;
    }
  | {
      type: 'clean';
      winnerId: string;
      discardedCount: number;
    }
  | {
      type: 'cut';
      cutterId: string;
      pickupPlayerId: string;
      pickupCount: number;
    };

export type TransferMode = 'take' | 'offer';

export interface PendingTransfer {
  id: string;
  mode: TransferMode;
  initiatorId: string;
  targetId: string;
  fromPlayerId: string;
  toPlayerId: string;
  cardCount: number;
  createdAt: number;
}

export interface LogEntry {
  id: string;
  round: number;
  message: string;
  type: 'play' | 'potong' | 'burn' | 'safe' | 'kabin' | 'transfer' | 'info';
}

export type TurnDirection = 'kanan' | 'kiri';

export type BotDifficulty =
  | 'easy'
  | 'medium'
  | 'hard'
  | 'very_hard'
  | 'hardcore'
  | 'extreme_hardcore';

export type GamePhase = 'playing' | 'round_resolving' | 'game_over';

export interface GameState {
  gameId: string;
  players: Player[];
  roundNumber: number;
  phase: GamePhase;
  turnDirection: TurnDirection;
  botDifficulty: BotDifficulty;
  roundLeaderIndex: number;
  currentTurnIndex: number;
  leadSuit: Suit | null;
  tableCards: TablePlay[];
  expectedTurnPlayerIds: string[];
  discardPile: Card[];
  knownVoidSuits: Record<string, Suit[]>;
  knownHeldCards?: Record<string, string[]>;
  inferredMinRank?: Record<string, Partial<Record<Suit, number>>>;
  inferredMaxOffSuitRank?: Record<string, number>;
  aiTransferProposedBy?: string[];
  lastAiTransferRound?: number;
  resolution: RoundResolution | null;
  pendingTransfer: PendingTransfer | null;
  safeCounter: number;
  totalCuts: number;
  logs: LogEntry[];
}

export interface GameConfig {
  playerName: string;
  totalPlayers: number;
  turnDirection?: TurnDirection;
  botDifficulty?: BotDifficulty;
  deck?: Card[];
}
