import { useEffect, type Dispatch, type SetStateAction } from 'react';
import { chooseAiCard } from '../engine/ai';
import { playCard, resolveRound } from '../engine/rules';
import type { GameState, Player, RoundResolution } from '../engine/types';

export interface UseGameDriverOptions {
  enabled: boolean;
  paused?: boolean;
  getAutoDelay: (player: Player) => number | null;
  resolveDelay: (resolution: RoundResolution) => number;
}

export function useGameDriver(
  state: GameState | null,
  setState: Dispatch<SetStateAction<GameState | null>>,
  options: UseGameDriverOptions
): void {
  const { enabled, paused = false, getAutoDelay, resolveDelay } = options;

  // Auto-play turn timer (bots or disconnected online players)
  useEffect(() => {
    if (!enabled || paused || !state || state.phase !== 'playing') return;
    const activePlayer = state.players[state.currentTurnIndex];
    if (!activePlayer) return;

    const delayMs = getAutoDelay(activePlayer);
    if (delayMs === null) return;

    const timer = window.setTimeout(() => {
      setState((prev) => {
        if (!prev || prev.phase !== 'playing') return prev;
        const turnPlayer = prev.players[prev.currentTurnIndex];
        if (!turnPlayer || turnPlayer.id !== activePlayer.id) return prev;
        const chosen = chooseAiCard(prev, turnPlayer.id);
        return playCard(prev, turnPlayer.id, chosen.id);
      });
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [enabled, paused, state, setState, getAutoDelay]);

  // Round resolution auto-advance timer
  useEffect(() => {
    if (!enabled || paused || !state || state.phase !== 'round_resolving' || !state.resolution) {
      return;
    }

    const delayMs = resolveDelay(state.resolution);
    const timer = window.setTimeout(() => {
      setState((prev) => {
        if (!prev || prev.phase !== 'round_resolving') return prev;
        return resolveRound(prev);
      });
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [enabled, paused, state, setState, resolveDelay]);
}
