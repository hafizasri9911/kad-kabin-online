import { useEffect, type Dispatch, type SetStateAction } from 'react';
import { chooseAiCard, chooseAiTransferProposal, chooseAiTransferResponse } from '../engine/ai';
import {
  cancelCardTransfer,
  playCard,
  requestCardTransfer,
  resolveRound,
  respondCardTransfer,
} from '../engine/rules';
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
    if (!enabled || paused || !state || state.phase !== 'playing' || state.pendingTransfer) {
      return;
    }
    const activePlayer = state.players[state.currentTurnIndex];
    if (!activePlayer) return;

    const delayMs = getAutoDelay(activePlayer);
    if (delayMs === null) return;

    const timer = window.setTimeout(() => {
      setState((prev) => {
        if (!prev || prev.phase !== 'playing' || prev.pendingTransfer) return prev;
        const turnPlayer = prev.players[prev.currentTurnIndex];
        if (!turnPlayer || turnPlayer.id !== activePlayer.id) return prev;
        if (!turnPlayer.isHuman) {
          const proposal = chooseAiTransferProposal(prev, turnPlayer.id);
          if (proposal) {
            try {
              return requestCardTransfer(prev, turnPlayer.id, proposal.targetId, proposal.mode);
            } catch {
              // Fall back to regular card play
            }
          }
        }
        const chosen = chooseAiCard(prev, turnPlayer.id);
        return playCard(prev, turnPlayer.id, chosen.id);
      });
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [enabled, paused, state, setState, getAutoDelay]);

  // Pending card-transfer timer: bot responds in 750ms, human times out in 18s
  useEffect(() => {
    if (!enabled || paused || !state || state.phase !== 'playing' || !state.pendingTransfer) {
      return;
    }
    const pending = state.pendingTransfer;
    const targetPlayer = state.players.find((p) => p.id === pending.targetId);
    if (!targetPlayer) return;

    if (!targetPlayer.isHuman) {
      const timer = window.setTimeout(() => {
        setState((prev) => {
          if (!prev || prev.pendingTransfer?.id !== pending.id) return prev;
          const accept = chooseAiTransferResponse(prev, prev.pendingTransfer);
          try {
            return respondCardTransfer(prev, targetPlayer.id, accept);
          } catch {
            return prev;
          }
        });
      }, 750);
      return () => window.clearTimeout(timer);
    }

    const timeoutTimer = window.setTimeout(() => {
      setState((prev) => {
        if (!prev || prev.pendingTransfer?.id !== pending.id) return prev;
        return cancelCardTransfer(prev, 'timeout');
      });
    }, 18000);

    return () => window.clearTimeout(timeoutTimer);
  }, [enabled, paused, state, setState]);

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
