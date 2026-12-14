import { describe, expect, it } from 'vitest';
import {
  chooseAiCard,
  chooseAiTransferProposal,
  chooseAiTransferResponse,
  chooseSmartBotEmoji,
} from '../ai';
import {
  createInitialGameState,
  getValidCards,
  pickRandomBotProfiles,
  playCard,
  requestCardTransfer,
  resolveRound,
  respondCardTransfer,
} from '../rules';
import type { BotDifficulty, Card, GameState, Rank, Suit } from '../types';
import { computeUpdatedScoreboard } from '../../online/roomApi';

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

  it('pickRandomBotProfiles excludes human names and returns distinct bot names', () => {
    const bots = pickRandomBotProfiles(6, ['Amir', 'Siti']);
    expect(bots).toHaveLength(6);
    const names = bots.map((b) => b.name.toLowerCase());
    expect(new Set(names).size).toBe(6);
    expect(names).not.toContain('amir');
    expect(names).not.toContain('siti');
  });

  it('tracks inferredMinRank when an opponent must overtake mid-round and clears on pickup', () => {
    let state = makeCustomState({
      roundNumber: 2,
      roundLeaderIndex: 0,
      currentTurnIndex: 0,
      leadSuit: null,
      tableCards: [],
      expectedTurnPlayerIds: ['p-lead', 'p-ali', 'p-third'],
      players: [
        { id: 'p-lead', name: 'Lead', isHuman: false, avatarColor: '#10b981', hand: [card('diamonds', 7), card('clubs', 2)], status: 'active', safeOrder: null },
        { id: 'p-ali', name: 'Ali', isHuman: true, avatarColor: '#38bdf8', hand: [card('diamonds', 11)], status: 'active', safeOrder: null },
        { id: 'p-third', name: 'Third', isHuman: false, avatarColor: '#f59e0b', hand: [card('clubs', 9)], status: 'active', safeOrder: null },
      ],
    });

    state = playCard(state, 'p-lead', 'diamonds-7');
    // Ali overtakes 7♦ with J♦ while p-third still remains -> Ali had no card <= 7♦
    state = playCard(state, 'p-ali', 'diamonds-11');
    expect(state.inferredMinRank?.['p-ali']?.diamonds).toBe(8);

    // Third cuts -> Ali picks up diamonds -> inferredMinRank for diamonds clears
    state = playCard(state, 'p-third', 'clubs-9');
    state = resolveRound(state);
    expect(state.inferredMinRank?.['p-ali']?.diamonds).toBeUndefined();
  });

  it('extreme_hardcore evaluates transfer offers tactically and detects cut-trap counterplay', () => {
    // 1. Cut-trap counter-play: Human holds A♥ on table, offers 1 card to bot who holds no hearts -> bot accepts to KABIN!! human!
    let trapState = makeCustomState({
      roundNumber: 4,
      botDifficulty: 'extreme_hardcore',
      roundLeaderIndex: 0,
      currentTurnIndex: 1,
      leadSuit: 'hearts',
      tableCards: [{ playerId: 'p-human', card: card('hearts', 14), isCut: false, isOffSuitRound1: false }],
      expectedTurnPlayerIds: ['p-human', 'p-bot', 'p-other'],
      players: [
        { id: 'p-human', name: 'Ali', isHuman: true, avatarColor: '#10b981', hand: [card('clubs', 6)], status: 'active', safeOrder: null },
        { id: 'p-bot', name: 'Bot', isHuman: false, avatarColor: '#38bdf8', hand: [card('spades', 9)], status: 'active', safeOrder: null },
        { id: 'p-other', name: 'Siti', isHuman: false, avatarColor: '#f59e0b', hand: [card('hearts', 3), card('clubs', 8), card('diamonds', 5)], status: 'active', safeOrder: null },
      ],
    });
    trapState = requestCardTransfer(trapState, 'p-human', 'p-bot', 'offer');
    expect(chooseAiTransferResponse(trapState, trapState.pendingTransfer!)).toBe(true);

    // 2. Clean strategic absorption: 4 active players, rival has 7 cards, bot has 1 card, human offers 1 harmless low card
    let acceptState = makeCustomState({
      roundNumber: 5,
      botDifficulty: 'extreme_hardcore',
      roundLeaderIndex: 0,
      currentTurnIndex: 0,
      leadSuit: null,
      tableCards: [],
      expectedTurnPlayerIds: ['p-human', 'p-bot', 'p-r1', 'p-r2'],
      inferredMaxOffSuitRank: { 'p-human': 7 },
      players: [
        { id: 'p-human', name: 'Ali', isHuman: true, avatarColor: '#10b981', hand: [card('clubs', 5)], status: 'active', safeOrder: null },
        { id: 'p-bot', name: 'Bot', isHuman: false, avatarColor: '#38bdf8', hand: [card('spades', 4)], status: 'active', safeOrder: null },
        { id: 'p-r1', name: 'Rival1', isHuman: false, avatarColor: '#f59e0b', hand: [card('hearts', 2), card('hearts', 3), card('hearts', 4), card('hearts', 5), card('hearts', 6), card('hearts', 7), card('hearts', 8)], status: 'active', safeOrder: null },
        { id: 'p-r2', name: 'Rival2', isHuman: false, avatarColor: '#ec4899', hand: [card('diamonds', 9), card('diamonds', 10)], status: 'active', safeOrder: null },
      ],
    });
    acceptState = requestCardTransfer(acceptState, 'p-human', 'p-bot', 'offer');
    expect(chooseAiTransferResponse(acceptState, acceptState.pendingTransfer!)).toBe(true);

    // 3. 1v1 offer: NEVER accept
    const oneVsOne = makeCustomState({
      roundNumber: 6,
      botDifficulty: 'extreme_hardcore',
      pendingTransfer: {
        id: 'tx-1v1',
        mode: 'offer',
        initiatorId: 'p-human',
        targetId: 'p-bot',
        fromPlayerId: 'p-human',
        toPlayerId: 'p-bot',
        cardCount: 1,
        createdAt: 1,
      },
      players: [
        { id: 'p-human', name: 'Ali', isHuman: true, avatarColor: '#10b981', hand: [card('clubs', 5)], status: 'active', safeOrder: null },
        { id: 'p-bot', name: 'Bot', isHuman: false, avatarColor: '#38bdf8', hand: [card('spades', 4)], status: 'active', safeOrder: null },
        { id: 'p-safe', name: 'Safe', isHuman: false, avatarColor: '#f59e0b', hand: [], status: 'safe', safeOrder: 1 },
      ],
    });
    expect(chooseAiTransferResponse(oneVsOne, oneVsOne.pendingTransfer!)).toBe(false);

    // 4. Pro sabotage proposal: extreme_hardcore takes 1-card leader's card right before KABIN!!
    const sabotageState = makeCustomState({
      roundNumber: 5,
      botDifficulty: 'extreme_hardcore',
      roundLeaderIndex: 0,
      currentTurnIndex: 1,
      leadSuit: 'hearts',
      tableCards: [{ playerId: 'p-human', card: card('hearts', 14), isCut: false, isOffSuitRound1: false }],
      expectedTurnPlayerIds: ['p-human', 'p-bot', 'p-other'],
      players: [
        { id: 'p-human', name: 'Ali', isHuman: true, avatarColor: '#10b981', hand: [card('clubs', 6)], status: 'active', safeOrder: null },
        { id: 'p-bot', name: 'Bot', isHuman: false, avatarColor: '#38bdf8', hand: [card('spades', 9)], status: 'active', safeOrder: null },
        { id: 'p-other', name: 'Siti', isHuman: false, avatarColor: '#f59e0b', hand: [card('hearts', 3)], status: 'active', safeOrder: null },
      ],
    });
    expect(chooseAiTransferProposal(sabotageState, 'p-bot')).toEqual({
      targetId: 'p-human',
      mode: 'take',
    });
  });

  it('chooseSmartBotEmoji ignores routine small cuts and enforces cooldowns/caps', () => {
    const players = [
      { id: 'p1', name: 'Ali', isHuman: true, avatarColor: '#10b981', hand: [card('spades', 2)], status: 'active' as const, safeOrder: null },
      { id: 'p2', name: 'Amir', isHuman: false, avatarColor: '#f59e0b', hand: [card('hearts', 5)], status: 'active' as const, safeOrder: null },
      { id: 'p3', name: 'Siti', isHuman: false, avatarColor: '#ec4899', hand: [card('clubs', 4)], status: 'active' as const, safeOrder: null },
    ];

    // Routine 2-card cut -> silent
    expect(
      chooseSmartBotEmoji({
        event: 'cut',
        players,
        roundNumber: 3,
        actorId: 'p2',
        pickupPlayerId: 'p3',
        pickupCount: 2,
        lastBotEmojiAt: 0,
        botEmojiCount: 0,
        now: 50000,
        rng: () => 0.1,
      })
    ).toBeNull();

    // Big 5-card cut -> reacts when rng allows
    const big = chooseSmartBotEmoji({
      event: 'cut',
      players,
      roundNumber: 4,
      actorId: 'p2',
      pickupPlayerId: 'p3',
      pickupCount: 5,
      lastBotEmojiAt: 0,
      botEmojiCount: 0,
      now: 50000,
      rng: () => 0.1,
    });
    expect(big?.botId).toBeTruthy();

    // Respects 20s cooldown
    expect(
      chooseSmartBotEmoji({
        event: 'cut',
        players,
        roundNumber: 5,
        actorId: 'p2',
        pickupPlayerId: 'p3',
        pickupCount: 6,
        lastBotEmojiAt: 40000,
        botEmojiCount: 1,
        now: 50000,
        rng: () => 0.1,
      })
    ).toBeNull();
  });

  it('computeUpdatedScoreboard tallies wins, firsts, and losses once per gameId', () => {
    const finished = makeCustomState({
      gameId: 'game-99',
      phase: 'game_over',
      players: [
        { id: 'p1', name: 'Ali', isHuman: true, avatarColor: '#10b981', hand: [], status: 'safe', safeOrder: 1 },
        { id: 'p2', name: 'Budi', isHuman: true, avatarColor: '#38bdf8', hand: [], status: 'safe', safeOrder: 2 },
        { id: 'bot-1', name: 'Amir', isHuman: false, avatarColor: '#f59e0b', hand: [card('hearts', 9)], status: 'kabin', safeOrder: null },
      ],
    });

    const b1 = computeUpdatedScoreboard(null, finished);
    expect(b1.lastGameId).toBe('game-99');
    expect(b1.entries['h:p1'].wins).toBe(1);
    expect(b1.entries['h:p1'].firsts).toBe(1);
    expect(b1.entries['bot:amir'].losses).toBe(1);

    // Same gameId is idempotent (no double-counting)
    const b2 = computeUpdatedScoreboard(b1, finished);
    expect(b2.entries['h:p1'].wins).toBe(1);
  });
});
