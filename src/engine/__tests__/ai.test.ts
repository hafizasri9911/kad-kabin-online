import { describe, expect, it } from 'vitest';
import { chooseAiCard } from '../ai';
import {
  createInitialGameState,
  getValidCards,
  playCard,
  requestCardTransfer,
  resolveRound,
  respondCardTransfer,
} from '../rules';
import type { BotDifficulty, Card, GameState, Rank, Suit } from '../types';

const DIFFICULTIES: BotDifficulty[] = [
  'easy',
  'medium',
  'hard',
  'very_hard',
  'hardcore',
  'extreme_hardcore',
];

function card(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function makeCustomState(overrides: Partial<GameState>): GameState {
  const base = createInitialGameState({ playerName: 'Tester', totalPlayers: 4 });
  return {
    ...base,
    pendingTransfer: null,
    ...overrides,
  };
}

describe('Smart AI Fuzz Simulation', () => {
  it.each(DIFFICULTIES)(
    'completes 15 full games across 3 to 8 players on "%s" difficulty with strict 52-card conservation',
    (botDifficulty) => {
      for (let gameIdx = 0; gameIdx < 15; gameIdx++) {
        const totalPlayers = 3 + (gameIdx % 6); // 3..8
        let state = createInitialGameState({
          playerName: 'Bot-0',
          totalPlayers,
          botDifficulty,
          turnDirection: gameIdx % 2 === 0 ? 'kiri' : 'kanan',
        });

        let safetySteps = 0;
        while (state.phase !== 'game_over' && safetySteps < 2000) {
          safetySteps += 1;

          if (state.phase === 'round_resolving') {
            state = resolveRound(state);
          } else {
            const current = state.players[state.currentTurnIndex];
            const valid = getValidCards(state, current.id);
            expect(valid.length).toBeGreaterThan(0);

            const chosen = chooseAiCard(state, current.id);
            expect(valid.some((c) => c.id === chosen.id)).toBe(true);
            state = playCard(state, current.id, chosen.id);
          }

          const handCards = state.players.reduce((sum, p) => sum + p.hand.length, 0);
          const tableCards = state.tableCards.length;
          const discardedCards = state.discardPile.length;
          expect(handCards + tableCards + discardedCards).toBe(52);
        }

        expect(state.phase).toBe('game_over');
        const safePlayers = state.players.filter((p) => p.status === 'safe');
        const kabinPlayers = state.players.filter((p) => p.status === 'kabin');
        expect(safePlayers).toHaveLength(totalPlayers - 1);
        expect(kabinPlayers).toHaveLength(1);
        expect(kabinPlayers[0].hand.length > 0 || state.discardPile.length === 52).toBe(true);
      }
    }
  );

  it('tracks knownHeldCards across KABIN!! pickups, card plays, and card transfers', () => {
    let state = makeCustomState({
      roundNumber: 2,
      roundLeaderIndex: 0,
      currentTurnIndex: 0,
      leadSuit: null,
      tableCards: [],
      expectedTurnPlayerIds: ['p-bot', 'p-aina', 'p-amir'],
      players: [
        { id: 'p-bot', name: 'Bot', isHuman: false, avatarColor: '#10b981', hand: [card('hearts', 12), card('clubs', 3)], status: 'active', safeOrder: null },
        { id: 'p-aina', name: 'Aina', isHuman: true, avatarColor: '#2dd4bf', hand: [card('spades', 9), card('diamonds', 4)], status: 'active', safeOrder: null },
        { id: 'p-amir', name: 'Amir', isHuman: false, avatarColor: '#f59e0b', hand: [card('hearts', 5)], status: 'active', safeOrder: null },
      ],
    });

    state = playCard(state, 'p-bot', 'hearts-12');
    state = playCard(state, 'p-aina', 'spades-9'); // KABIN!!
    state = resolveRound(state);

    // Bot picked up Q♥ and 9♠ -> publicly recorded in knownHeldCards
    expect(new Set(state.knownHeldCards?.['p-bot'])).toEqual(new Set(['hearts-12', 'spades-9']));

    // When Bot plays Q♥, it is removed from knownHeldCards
    state = playCard(state, 'p-bot', 'hearts-12');
    expect(state.knownHeldCards?.['p-bot']).toEqual(['spades-9']);

    // When Bot transfers cards to Amir, knownHeldCards moves to Amir
    state = requestCardTransfer(state, 'p-amir', 'p-bot', 'take');
    state = respondCardTransfer(state, 'p-bot', true);
    expect(state.knownHeldCards?.['p-bot']).toBeUndefined();
    expect(state.knownHeldCards?.['p-amir']).toEqual(['spades-9']);
  });

  it('extreme_hardcore avoids leading into an immediately-next void player (anti-self-trap)', () => {
    const state = makeCustomState({
      roundNumber: 4,
      botDifficulty: 'extreme_hardcore',
      roundLeaderIndex: 0,
      currentTurnIndex: 0,
      leadSuit: null,
      tableCards: [],
      expectedTurnPlayerIds: ['p-bot', 'p-void-next', 'p-third'],
      knownVoidSuits: {
        'p-void-next': ['hearts'],
      },
      players: [
        {
          id: 'p-bot',
          name: 'Bot',
          isHuman: false,
          avatarColor: '#10b981',
          hand: [card('hearts', 13), card('clubs', 7), card('clubs', 4)],
          status: 'active',
          safeOrder: null,
        },
        {
          id: 'p-void-next',
          name: 'Lawan1',
          isHuman: true,
          avatarColor: '#38bdf8',
          hand: [card('clubs', 9), card('spades', 6)],
          status: 'active',
          safeOrder: null,
        },
        {
          id: 'p-third',
          name: 'Lawan2',
          isHuman: false,
          avatarColor: '#f59e0b',
          hand: [card('hearts', 2), card('clubs', 11)],
          status: 'active',
          safeOrder: null,
        },
      ],
    });

    const chosen = chooseAiCard(state, 'p-bot', 'extreme_hardcore');
    expect(chosen.suit).toBe('clubs');
  });
});
