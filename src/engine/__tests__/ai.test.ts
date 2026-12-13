import { describe, expect, it } from 'vitest';
import { chooseAiCard } from '../ai';
import { createInitialGameState, getValidCards, playCard, resolveRound } from '../rules';
import type { BotDifficulty } from '../types';

const DIFFICULTIES: BotDifficulty[] = ['easy', 'medium', 'hard', 'very_hard', 'hardcore'];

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
});
