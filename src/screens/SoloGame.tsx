import { useCallback, useEffect, useState } from 'react';
import { GameTable } from '../components/GameTable';
import {
  cancelCardTransfer,
  createInitialGameState,
  playCard,
  requestCardTransfer,
  respondCardTransfer,
  surrenderGame,
} from '../engine/rules';
import type { GameState, Player, RoundResolution, TransferMode } from '../engine/types';
import { useSettings } from '../game/settings';
import { useGameDriver } from '../game/useGameDriver';

interface SoloGameProps {
  playerName: string;
  totalPlayers: number;
  onExit: () => void;
}

const HUMAN_ID = 'player-human';

export function SoloGame({ playerName, totalPlayers, onExit }: SoloGameProps) {
  const { turnDirection, botDifficulty } = useSettings();

  const [state, setState] = useState<GameState | null>(() =>
    createInitialGameState({
      playerName,
      totalPlayers,
      turnDirection,
      botDifficulty,
    })
  );
  const [fastBotSpeed, setFastBotSpeed] = useState(false);
  const [dealPaused, setDealPaused] = useState(true);

  // Pause driver for 1500ms at the start of each new game while DealAnimation runs
  useEffect(() => {
    if (!state) return;
    setDealPaused(true);
    const timer = window.setTimeout(() => setDealPaused(false), 1500);
    return () => window.clearTimeout(timer);
  }, [state?.gameId]);

  const human = state?.players.find((p) => p.id === HUMAN_ID);
  const isFast = human?.status === 'safe' && fastBotSpeed;

  const getAutoDelay = useCallback(
    (player: Player): number | null => {
      if (player.isHuman) return null;
      return isFast ? 220 : 650 + Math.floor(Math.random() * 250);
    },
    [isFast]
  );

  const resolveDelay = useCallback(
    (resolution: RoundResolution): number => {
      if (isFast) return 360;
      return resolution.type === 'cut' ? 1500 : 1150;
    },
    [isFast]
  );

  useGameDriver(state, setState, {
    enabled: Boolean(state),
    paused: dealPaused,
    getAutoDelay,
    resolveDelay,
  });

  const handlePlayCard = useCallback((cardId: string) => {
    setState((prev) => {
      if (!prev || prev.phase !== 'playing') return prev;
      const cur = prev.players[prev.currentTurnIndex];
      if (!cur || cur.id !== HUMAN_ID) return prev;
      return playCard(prev, HUMAN_ID, cardId);
    });
  }, []);

  const handleRequestTransfer = useCallback((targetId: string, mode: TransferMode) => {
    setState((prev) => {
      if (!prev || prev.phase !== 'playing') return prev;
      try {
        return requestCardTransfer(prev, HUMAN_ID, targetId, mode);
      } catch {
        return prev;
      }
    });
  }, []);

  const handleRespondTransfer = useCallback((accept: boolean) => {
    setState((prev) => {
      if (!prev || prev.phase !== 'playing' || !prev.pendingTransfer) return prev;
      try {
        return respondCardTransfer(prev, HUMAN_ID, accept);
      } catch {
        return prev;
      }
    });
  }, []);

  const handleCancelTransfer = useCallback(() => {
    setState((prev) => {
      if (!prev || !prev.pendingTransfer) return prev;
      return cancelCardTransfer(prev, HUMAN_ID);
    });
  }, []);

  const handleSurrender = useCallback(() => {
    setState((prev) => {
      if (!prev || prev.phase === 'game_over') return prev;
      try {
        return surrenderGame(prev, HUMAN_ID);
      } catch {
        return prev;
      }
    });
  }, []);

  const handlePlayAgain = useCallback(() => {
    setFastBotSpeed(false);
    setState(
      createInitialGameState({
        playerName,
        totalPlayers,
        turnDirection,
        botDifficulty,
      })
    );
  }, [playerName, totalPlayers, turnDirection, botDifficulty]);

  if (!state) return null;

  return (
    <GameTable
      view={state}
      myId={HUMAN_ID}
      canRestart
      fastBotSpeed={fastBotSpeed}
      onPlayCard={handlePlayCard}
      onRequestTransfer={handleRequestTransfer}
      onRespondTransfer={handleRespondTransfer}
      onCancelTransfer={handleCancelTransfer}
      onSurrender={handleSurrender}
      onPlayAgain={handlePlayAgain}
      onToggleFastBot={() => setFastBotSpeed((v) => !v)}
      onExit={onExit}
    />
  );
}
