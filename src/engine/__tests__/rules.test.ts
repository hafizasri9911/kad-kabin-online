import { describe, expect, it } from 'vitest';
import { createDeck, getCardImageUrl, SUIT_LABEL_MS } from '../deck';
import {
  ACE_OF_SPADES_ID,
  createInitialGameState,
  getValidCards,
  playCard,
  resolveRound,
} from '../rules';
import type { Card, GameState, Rank, Suit } from '../types';

function card(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function makeCustomState(overrides: Partial<GameState>): GameState {
  const base = createInitialGameState({ playerName: 'Tester', totalPlayers: 4 });
  return {
    ...base,
    ...overrides,
  };
}

describe('Deck & Dealing', () => {
  it.each([3, 4, 5, 6, 7, 8])('deals all 52 unique cards across %i players', (totalPlayers) => {
    const state = createInitialGameState({ playerName: 'Hafiz', totalPlayers });
    const allCards = state.players.flatMap((p) => p.hand);
    expect(allCards).toHaveLength(52);
    expect(new Set(allCards.map((c) => c.id)).size).toBe(52);

    const minSize = Math.floor(52 / totalPlayers);
    const maxSize = Math.ceil(52 / totalPlayers);
    for (const player of state.players) {
      expect(player.hand.length).toBeGreaterThanOrEqual(minSize);
      expect(player.hand.length).toBeLessThanOrEqual(maxSize);
    }
  });

  it('uses Malaysian suit labels Spade, Heart, Sakk, Diamond and generates 52 unique Deck of Cards API URLs', () => {
    expect(SUIT_LABEL_MS).toEqual({
      spades: 'Spade',
      hearts: 'Heart',
      clubs: 'Sakk',
      diamonds: 'Diamond',
    });

    const deck = createDeck();
    const urls = deck.map(getCardImageUrl);
    expect(urls).toHaveLength(52);
    expect(new Set(urls).size).toBe(52);
    expect(getCardImageUrl({ suit: 'spades', rank: 14 })).toBe(
      'https://deckofcardsapi.com/static/img/AS.png'
    );
    expect(getCardImageUrl({ suit: 'spades', rank: 10 })).toBe(
      'https://deckofcardsapi.com/static/img/0S.png'
    );
    expect(getCardImageUrl({ suit: 'clubs', rank: 10 })).toBe(
      'https://deckofcardsapi.com/static/img/0C.png'
    );
    expect(getCardImageUrl({ suit: 'hearts', rank: 13 })).toBe(
      'https://deckofcardsapi.com/static/img/KH.png'
    );
    expect(getCardImageUrl({ suit: 'diamonds', rank: 2 })).toBe(
      'https://deckofcardsapi.com/static/img/2D.png'
    );
  });
});

describe('Round 1 (Opening Round)', () => {
  it('forces the Ace of Spades holder to open with A♠', () => {
    const state = createInitialGameState({ playerName: 'Anda', totalPlayers: 4 });
    const opener = state.players[state.currentTurnIndex];
    expect(opener.hand.some((c) => c.id === ACE_OF_SPADES_ID)).toBe(true);

    const valid = getValidCards(state, opener.id);
    expect(valid).toHaveLength(1);
    expect(valid[0].id).toBe(ACE_OF_SPADES_ID);

    const nonAce = opener.hand.find((c) => c.id !== ACE_OF_SPADES_ID)!;
    expect(() => playCard(state, opener.id, nonAce.id)).toThrow();
  });

  it('burns all cards in Round 1 even when a player has no Spades and plays off-suit', () => {
    // Construct a deterministic 52-card deck where player 1 has NO spades
    const allDeck = createDeck();
    const spades = allDeck.filter((c) => c.suit === 'spades');
    const nonSpades = allDeck.filter((c) => c.suit !== 'spades');

    // Give spades to players 0, 2, 3 (in deal order: idx % 4)
    const customDeck: Card[] = new Array(52);
    const spadeSlots: number[] = [];
    const nonSpadeSlots: number[] = [];
    for (let i = 0; i < 52; i++) {
      if (i % 4 !== 1) spadeSlots.push(i);
      else nonSpadeSlots.push(i);
    }

    let sIdx = 0;
    let nsIdx = 0;
    for (const slot of spadeSlots) {
      if (sIdx < spades.length) {
        customDeck[slot] = spades[sIdx++];
      } else {
        customDeck[slot] = nonSpades[nsIdx++];
      }
    }
    for (const slot of nonSpadeSlots) {
      customDeck[slot] = nonSpades[nsIdx++];
    }

    let state = createInitialGameState({
      playerName: 'Anda',
      totalPlayers: 4,
      deck: customDeck,
    });

    expect(state.players[1].hand.some((c) => c.suit === 'spades')).toBe(false);
    const openerId = state.players[state.currentTurnIndex].id;

    // Play all 4 turns of Round 1
    for (let turn = 0; turn < 4; turn++) {
      const current = state.players[state.currentTurnIndex];
      const valid = getValidCards(state, current.id);
      state = playCard(state, current.id, valid[0].id);
      if (turn < 3) {
        expect(state.phase).toBe('playing');
      }
    }

    expect(state.phase).toBe('round_resolving');
    expect(state.resolution?.type).toBe('round1_burn');
    expect(state.totalCuts).toBe(0);

    state = resolveRound(state);
    expect(state.phase).toBe('playing');
    expect(state.roundNumber).toBe(2);
    expect(state.discardPile).toHaveLength(4);
    expect(state.players.reduce((sum, p) => sum + p.hand.length, 0)).toBe(48);
    expect(state.players[state.roundLeaderIndex].id).toBe(openerId);
  });
});

describe('Standard Rounds, Potong & Edge Cases', () => {
  it('enforces following suit when holding Lead Suit', () => {
    const state = makeCustomState({
      roundNumber: 2,
      roundLeaderIndex: 0,
      currentTurnIndex: 1,
      leadSuit: 'hearts',
      tableCards: [{ playerId: 'player-human', card: card('hearts', 10), isCut: false, isOffSuitRound1: false }],
      expectedTurnPlayerIds: ['player-human', 'player-bot-1', 'player-bot-2', 'player-bot-3'],
      players: [
        { id: 'player-human', name: 'Anda', isHuman: true, avatarColor: '#10b981', hand: [card('spades', 2)], status: 'active', safeOrder: null },
        { id: 'player-bot-1', name: 'Amir', isHuman: false, avatarColor: '#f59e0b', hand: [card('hearts', 4), card('clubs', 14)], status: 'active', safeOrder: null },
        { id: 'player-bot-2', name: 'Siti', isHuman: false, avatarColor: '#ec4899', hand: [card('hearts', 9)], status: 'active', safeOrder: null },
        { id: 'player-bot-3', name: 'Faizal', isHuman: false, avatarColor: '#38bdf8', hand: [card('hearts', 12)], status: 'active', safeOrder: null },
      ],
    });

    const valid = getValidCards(state, 'player-bot-1');
    expect(valid.map((c) => c.id)).toEqual(['hearts-4']);
    expect(() => playCard(state, 'player-bot-1', 'clubs-14')).toThrow();
  });

  it('stops immediately on Potong and forces highest Lead Suit player to pick up all table cards', () => {
    let state = makeCustomState({
      roundNumber: 2,
      roundLeaderIndex: 0,
      currentTurnIndex: 0,
      leadSuit: null,
      tableCards: [],
      expectedTurnPlayerIds: ['player-human', 'player-bot-1', 'player-bot-2', 'player-bot-3'],
      players: [
        { id: 'player-human', name: 'Anda', isHuman: true, avatarColor: '#10b981', hand: [card('hearts', 7), card('clubs', 3)], status: 'active', safeOrder: null },
        { id: 'player-bot-1', name: 'Amir', isHuman: false, avatarColor: '#f59e0b', hand: [card('hearts', 13), card('diamonds', 2)], status: 'active', safeOrder: null },
        { id: 'player-bot-2', name: 'Siti', isHuman: false, avatarColor: '#ec4899', hand: [card('spades', 14), card('clubs', 8)], status: 'active', safeOrder: null },
        { id: 'player-bot-3', name: 'Faizal', isHuman: false, avatarColor: '#38bdf8', hand: [card('hearts', 5), card('diamonds', 9)], status: 'active', safeOrder: null },
      ],
    });

    state = playCard(state, 'player-human', 'hearts-7');
    state = playCard(state, 'player-bot-1', 'hearts-13'); // Highest hearts
    state = playCard(state, 'player-bot-2', 'spades-14'); // No hearts -> POTONG!

    expect(state.phase).toBe('round_resolving');
    expect(state.resolution).toEqual({
      type: 'cut',
      cutterId: 'player-bot-2',
      pickupPlayerId: 'player-bot-1',
      pickupCount: 3,
    });
    // Faizal (player-bot-3) did NOT play because round stopped immediately
    expect(state.tableCards).toHaveLength(3);

    state = resolveRound(state);
    expect(state.phase).toBe('playing');
    expect(state.roundNumber).toBe(3);
    // Amir started with 2, played 1, picked up 3 => 4 cards
    const amir = state.players.find((p) => p.id === 'player-bot-1')!;
    expect(amir.hand).toHaveLength(4);
    expect(amir.hand.some((c) => c.id === 'spades-14')).toBe(true);
    expect(state.players[state.roundLeaderIndex].id).toBe('player-bot-1');
  });

  it('Edge Case 1: highest Lead Suit player playing their LAST card is NOT safe if cut later in same round', () => {
    let state = makeCustomState({
      roundNumber: 4,
      roundLeaderIndex: 0,
      currentTurnIndex: 0,
      leadSuit: null,
      tableCards: [],
      expectedTurnPlayerIds: ['player-human', 'player-bot-1', 'player-bot-2'],
      players: [
        { id: 'player-human', name: 'Anda', isHuman: true, avatarColor: '#10b981', hand: [card('clubs', 14)], status: 'active', safeOrder: null },
        { id: 'player-bot-1', name: 'Amir', isHuman: false, avatarColor: '#f59e0b', hand: [card('clubs', 6), card('hearts', 4)], status: 'active', safeOrder: null },
        { id: 'player-bot-2', name: 'Siti', isHuman: false, avatarColor: '#ec4899', hand: [card('diamonds', 12), card('spades', 5)], status: 'active', safeOrder: null },
      ],
    });

    state = playCard(state, 'player-human', 'clubs-14'); // Human plays last card (highest!)
    expect(state.players[0].hand).toHaveLength(0);
    expect(state.players[0].status).toBe('active'); // Not resolved yet

    state = playCard(state, 'player-bot-1', 'clubs-6');
    state = playCard(state, 'player-bot-2', 'diamonds-12'); // Siti cuts!

    state = resolveRound(state);
    const human = state.players[0];
    expect(human.status).toBe('active');
    expect(human.safeOrder).toBeNull();
    expect(human.hand).toHaveLength(3);
    expect(state.players[state.roundLeaderIndex].id).toBe('player-human');
  });

  it('Edge Case 2: player playing last card and winning a clean round becomes Safe and passes lead clockwise', () => {
    let state = makeCustomState({
      roundNumber: 5,
      roundLeaderIndex: 0,
      currentTurnIndex: 0,
      leadSuit: null,
      tableCards: [],
      expectedTurnPlayerIds: ['player-human', 'player-bot-1', 'player-bot-2'],
      players: [
        { id: 'player-human', name: 'Anda', isHuman: true, avatarColor: '#10b981', hand: [card('diamonds', 14)], status: 'active', safeOrder: null },
        { id: 'player-bot-1', name: 'Amir', isHuman: false, avatarColor: '#f59e0b', hand: [card('diamonds', 9), card('hearts', 3)], status: 'active', safeOrder: null },
        { id: 'player-bot-2', name: 'Siti', isHuman: false, avatarColor: '#ec4899', hand: [card('diamonds', 4), card('clubs', 7)], status: 'active', safeOrder: null },
      ],
    });

    state = playCard(state, 'player-human', 'diamonds-14');
    state = playCard(state, 'player-bot-1', 'diamonds-9');
    state = playCard(state, 'player-bot-2', 'diamonds-4');

    expect(state.resolution?.type).toBe('clean');
    state = resolveRound(state);

    expect(state.players[0].status).toBe('safe');
    expect(state.players[0].safeOrder).toBe(1);
    // Lead passes clockwise from index 0 (now safe) to index 1 (Amir)
    expect(state.players[state.roundLeaderIndex].id).toBe('player-bot-1');
    expect(state.expectedTurnPlayerIds).toEqual(['player-bot-1', 'player-bot-2']);
  });

  it('Edge Case 3: cutter playing final card becomes Safe and ends game if only 1 active player remains', () => {
    let state = makeCustomState({
      roundNumber: 6,
      safeCounter: 1,
      roundLeaderIndex: 0,
      currentTurnIndex: 0,
      leadSuit: null,
      tableCards: [],
      expectedTurnPlayerIds: ['player-human', 'player-bot-1'],
      players: [
        { id: 'player-human', name: 'Anda', isHuman: true, avatarColor: '#10b981', hand: [card('hearts', 10), card('clubs', 2)], status: 'active', safeOrder: null },
        { id: 'player-bot-1', name: 'Amir', isHuman: false, avatarColor: '#f59e0b', hand: [card('spades', 13)], status: 'active', safeOrder: null },
        { id: 'player-bot-2', name: 'Siti', isHuman: false, avatarColor: '#ec4899', hand: [], status: 'safe', safeOrder: 1 },
      ],
    });

    state = playCard(state, 'player-human', 'hearts-10');
    state = playCard(state, 'player-bot-1', 'spades-13'); // Amir cuts with final card!
    state = resolveRound(state);

    expect(state.phase).toBe('game_over');
    expect(state.players[1].status).toBe('safe');
    expect(state.players[1].safeOrder).toBe(2);
    expect(state.players[0].status).toBe('kabin');
    expect(state.players[0].hand).toHaveLength(3);
  });

  it('Edge Case 4: simultaneous last-card clean round with 2 active players leaves 1 Safe and 1 Kabin', () => {
    let state = makeCustomState({
      roundNumber: 8,
      safeCounter: 1,
      roundLeaderIndex: 0,
      currentTurnIndex: 0,
      leadSuit: null,
      tableCards: [],
      expectedTurnPlayerIds: ['player-human', 'player-bot-1'],
      players: [
        { id: 'player-human', name: 'Anda', isHuman: true, avatarColor: '#10b981', hand: [card('clubs', 5)], status: 'active', safeOrder: null },
        { id: 'player-bot-1', name: 'Amir', isHuman: false, avatarColor: '#f59e0b', hand: [card('clubs', 11)], status: 'active', safeOrder: null },
        { id: 'player-bot-2', name: 'Siti', isHuman: false, avatarColor: '#ec4899', hand: [], status: 'safe', safeOrder: 1 },
      ],
    });

    state = playCard(state, 'player-human', 'clubs-5');
    state = playCard(state, 'player-bot-1', 'clubs-11');
    state = resolveRound(state);

    expect(state.phase).toBe('game_over');
    const safePlayers = state.players.filter((p) => p.status === 'safe');
    const kabinPlayers = state.players.filter((p) => p.status === 'kabin');
    expect(safePlayers).toHaveLength(2);
    expect(kabinPlayers).toHaveLength(1);
  });
});
