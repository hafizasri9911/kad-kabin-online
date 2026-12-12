import { describe, expect, it } from 'vitest';
import { chooseAiTransferResponse } from '../ai';
import {
  cancelCardTransfer,
  createInitialGameState,
  playCard,
  requestCardTransfer,
  resolveRound,
  respondCardTransfer,
} from '../rules';
import type { Card, GameState, Rank, Suit } from '../types';

function card(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function makeCustomState(overrides: Partial<GameState>): GameState {
  const base = createInitialGameState({ playerName: 'Faizal', totalPlayers: 4 });
  return {
    ...base,
    pendingTransfer: null,
    ...overrides,
  };
}

describe('Card Transfer Rule (Ambil / Offer Semua Kad)', () => {
  it('mode "take" accepted: receiver gets all giver cards and giver becomes Selamat immediately', () => {
    let state = makeCustomState({
      roundNumber: 2,
      roundLeaderIndex: 0,
      currentTurnIndex: 0,
      leadSuit: null,
      tableCards: [],
      expectedTurnPlayerIds: ['p-faizal', 'p-aina', 'p-amir', 'p-siti'],
      players: [
        { id: 'p-faizal', name: 'Faizal', isHuman: true, avatarColor: '#10b981', hand: [card('hearts', 5)], status: 'active', safeOrder: null },
        { id: 'p-aina', name: 'Aina', isHuman: true, avatarColor: '#2dd4bf', hand: [card('spades', 9), card('clubs', 12)], status: 'active', safeOrder: null },
        { id: 'p-amir', name: 'Amir', isHuman: false, avatarColor: '#f59e0b', hand: [card('diamonds', 4)], status: 'active', safeOrder: null },
        { id: 'p-siti', name: 'Siti', isHuman: false, avatarColor: '#ec4899', hand: [card('hearts', 10)], status: 'active', safeOrder: null },
      ],
    });

    state = requestCardTransfer(state, 'p-faizal', 'p-aina', 'take');
    expect(state.pendingTransfer?.fromPlayerId).toBe('p-aina');
    expect(state.pendingTransfer?.toPlayerId).toBe('p-faizal');
    expect(chooseAiTransferResponse(state, state.pendingTransfer!)).toBe(true);

    state = respondCardTransfer(state, 'p-aina', true);
    expect(state.pendingTransfer).toBeNull();

    const faizal = state.players.find((p) => p.id === 'p-faizal')!;
    const aina = state.players.find((p) => p.id === 'p-aina')!;
    expect(faizal.hand).toHaveLength(3);
    expect(faizal.hand.some((c) => c.id === 'spades-9')).toBe(true);
    expect(faizal.hand.some((c) => c.id === 'clubs-12')).toBe(true);
    expect(aina.hand).toHaveLength(0);
    expect(aina.status).toBe('safe');
    expect(aina.safeOrder).toBe(1);
    expect(state.expectedTurnPlayerIds).toEqual(['p-faizal', 'p-amir', 'p-siti']);
  });

  it('mode "offer" declined keeps hands unchanged; accepted moves initiator cards to target', () => {
    let state = makeCustomState({
      roundNumber: 2,
      roundLeaderIndex: 0,
      currentTurnIndex: 0,
      leadSuit: null,
      tableCards: [],
      expectedTurnPlayerIds: ['p-faizal', 'p-aina', 'p-amir'],
      players: [
        { id: 'p-faizal', name: 'Faizal', isHuman: true, avatarColor: '#10b981', hand: [card('hearts', 5), card('clubs', 3)], status: 'active', safeOrder: null },
        { id: 'p-aina', name: 'Aina', isHuman: true, avatarColor: '#2dd4bf', hand: [card('spades', 9)], status: 'active', safeOrder: null },
        { id: 'p-amir', name: 'Amir', isHuman: false, avatarColor: '#f59e0b', hand: [card('diamonds', 4)], status: 'active', safeOrder: null },
      ],
    });

    // Offer declined
    state = requestCardTransfer(state, 'p-faizal', 'p-aina', 'offer');
    expect(chooseAiTransferResponse(state, state.pendingTransfer!)).toBe(false);
    state = respondCardTransfer(state, 'p-aina', false);
    expect(state.pendingTransfer).toBeNull();
    expect(state.players[0].hand).toHaveLength(2);
    expect(state.players[1].hand).toHaveLength(1);

    // Offer accepted
    state = requestCardTransfer(state, 'p-faizal', 'p-aina', 'offer');
    state = respondCardTransfer(state, 'p-aina', true);
    expect(state.players[0].hand).toHaveLength(0);
    expect(state.players[0].status).toBe('safe');
    expect(state.players[1].hand).toHaveLength(3);
    // Leader was Faizal (index 0, now safe), so leader passes clockwise to Aina (index 1)
    expect(state.players[state.roundLeaderIndex].id).toBe('p-aina');
    expect(state.players[state.currentTurnIndex].id).toBe('p-aina');
  });

  it('cut-risk rule: giver holding highest Lead Suit card on table in Round 2+ stays active until round resolves', () => {
    let state = makeCustomState({
      roundNumber: 3,
      roundLeaderIndex: 0,
      currentTurnIndex: 1,
      leadSuit: 'hearts',
      tableCards: [{ playerId: 'p-aina', card: card('hearts', 14), isCut: false, isOffSuitRound1: false }],
      expectedTurnPlayerIds: ['p-aina', 'p-faizal', 'p-amir'],
      players: [
        { id: 'p-aina', name: 'Aina', isHuman: true, avatarColor: '#2dd4bf', hand: [card('clubs', 7)], status: 'active', safeOrder: null },
        { id: 'p-faizal', name: 'Faizal', isHuman: true, avatarColor: '#10b981', hand: [card('spades', 13)], status: 'active', safeOrder: null },
        { id: 'p-amir', name: 'Amir', isHuman: false, avatarColor: '#f59e0b', hand: [card('hearts', 4)], status: 'active', safeOrder: null },
      ],
    });

    // Faizal takes Aina's last card while Aina has highest Heart (A♥) on table
    state = requestCardTransfer(state, 'p-faizal', 'p-aina', 'take');
    state = respondCardTransfer(state, 'p-aina', true);

    const ainaAfterTransfer = state.players.find((p) => p.id === 'p-aina')!;
    expect(ainaAfterTransfer.hand).toHaveLength(0);
    expect(ainaAfterTransfer.status).toBe('active'); // NOT safe yet!

    // Faizal has no hearts -> plays S♠ -> KABIN!!
    state = playCard(state, 'p-faizal', 'spades-13');
    expect(state.resolution?.type).toBe('cut');

    state = resolveRound(state);
    const ainaAfterCut = state.players.find((p) => p.id === 'p-aina')!;
    expect(ainaAfterCut.status).toBe('active');
    expect(ainaAfterCut.hand).toHaveLength(2);
    expect(state.players[state.roundLeaderIndex].id).toBe('p-aina');
  });

  it('mid-round transfer updates turn or resolves round when last unplayed player becomes Selamat', () => {
    let state = makeCustomState({
      roundNumber: 2,
      roundLeaderIndex: 0,
      currentTurnIndex: 2,
      leadSuit: 'diamonds',
      tableCards: [
        { playerId: 'p-faizal', card: card('diamonds', 10), isCut: false, isOffSuitRound1: false },
        { playerId: 'p-amir', card: card('diamonds', 6), isCut: false, isOffSuitRound1: false },
      ],
      expectedTurnPlayerIds: ['p-faizal', 'p-amir', 'p-aina'],
      players: [
        { id: 'p-faizal', name: 'Faizal', isHuman: true, avatarColor: '#10b981', hand: [card('clubs', 2)], status: 'active', safeOrder: null },
        { id: 'p-amir', name: 'Amir', isHuman: false, avatarColor: '#f59e0b', hand: [card('hearts', 8)], status: 'active', safeOrder: null },
        { id: 'p-aina', name: 'Aina', isHuman: true, avatarColor: '#2dd4bf', hand: [card('diamonds', 3)], status: 'active', safeOrder: null },
      ],
    });

    // Aina was the last unplayed player in the round -> Faizal takes her cards -> round resolves cleanly!
    state = requestCardTransfer(state, 'p-faizal', 'p-aina', 'take');
    state = respondCardTransfer(state, 'p-aina', true);

    expect(state.players[2].status).toBe('safe');
    expect(state.phase).toBe('round_resolving');
    expect(state.resolution).toEqual({
      type: 'clean',
      winnerId: 'p-faizal',
      discardedCount: 2,
    });
  });

  it('Round 1 Turn 1 transfer of A♠ updates opener to the new A♠ holder', () => {
    let state = makeCustomState({
      roundNumber: 1,
      roundLeaderIndex: 1,
      currentTurnIndex: 1,
      leadSuit: null,
      tableCards: [],
      expectedTurnPlayerIds: ['p-aina', 'p-amir', 'p-faizal'],
      players: [
        { id: 'p-faizal', name: 'Faizal', isHuman: true, avatarColor: '#10b981', hand: [card('hearts', 5)], status: 'active', safeOrder: null },
        { id: 'p-aina', name: 'Aina', isHuman: true, avatarColor: '#2dd4bf', hand: [card('spades', 14)], status: 'active', safeOrder: null },
        { id: 'p-amir', name: 'Amir', isHuman: false, avatarColor: '#f59e0b', hand: [card('spades', 4)], status: 'active', safeOrder: null },
      ],
    });

    state = requestCardTransfer(state, 'p-faizal', 'p-aina', 'take');
    state = respondCardTransfer(state, 'p-aina', true);

    expect(state.players[1].status).toBe('safe');
    expect(state.players[state.roundLeaderIndex].id).toBe('p-faizal');
    expect(state.players[state.currentTurnIndex].id).toBe('p-faizal');
    expect(state.expectedTurnPlayerIds).toEqual(['p-faizal', 'p-amir']);
  });

  it('2-player endgame transfer triggers game_over with 1 Safe, 1 KALAH!, and moves table cards to discard', () => {
    let state = makeCustomState({
      roundNumber: 5,
      safeCounter: 1,
      roundLeaderIndex: 0,
      currentTurnIndex: 1,
      leadSuit: 'clubs',
      tableCards: [{ playerId: 'p-faizal', card: card('clubs', 4), isCut: false, isOffSuitRound1: false }],
      expectedTurnPlayerIds: ['p-faizal', 'p-aina'],
      players: [
        { id: 'p-faizal', name: 'Faizal', isHuman: true, avatarColor: '#10b981', hand: [card('hearts', 5)], status: 'active', safeOrder: null },
        { id: 'p-aina', name: 'Aina', isHuman: true, avatarColor: '#2dd4bf', hand: [card('clubs', 9)], status: 'active', safeOrder: null },
        { id: 'p-amir', name: 'Amir', isHuman: false, avatarColor: '#f59e0b', hand: [], status: 'safe', safeOrder: 1 },
      ],
    });

    state = requestCardTransfer(state, 'p-faizal', 'p-aina', 'take');
    state = respondCardTransfer(state, 'p-aina', true);

    expect(state.phase).toBe('game_over');
    expect(state.tableCards).toHaveLength(0);
    expect(state.discardPile).toHaveLength(1);
    expect(state.players.find((p) => p.id === 'p-aina')?.status).toBe('safe');
    expect(state.players.find((p) => p.id === 'p-aina')?.safeOrder).toBe(2);
    expect(state.players.find((p) => p.id === 'p-faizal')?.status).toBe('kabin');
  });

  it('cancelCardTransfer clears pendingTransfer', () => {
    let state = makeCustomState({
      roundNumber: 2,
      roundLeaderIndex: 0,
      currentTurnIndex: 0,
      leadSuit: null,
      tableCards: [],
      expectedTurnPlayerIds: ['p-faizal', 'p-aina', 'p-amir'],
      players: [
        { id: 'p-faizal', name: 'Faizal', isHuman: true, avatarColor: '#10b981', hand: [card('hearts', 5)], status: 'active', safeOrder: null },
        { id: 'p-aina', name: 'Aina', isHuman: true, avatarColor: '#2dd4bf', hand: [card('spades', 9)], status: 'active', safeOrder: null },
        { id: 'p-amir', name: 'Amir', isHuman: false, avatarColor: '#f59e0b', hand: [card('diamonds', 4)], status: 'active', safeOrder: null },
      ],
    });

    state = requestCardTransfer(state, 'p-faizal', 'p-aina', 'take');
    expect(state.pendingTransfer).not.toBeNull();
    state = cancelCardTransfer(state, 'p-faizal');
    expect(state.pendingTransfer).toBeNull();
  });
});
