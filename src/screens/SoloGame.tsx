import { useCallback, useEffect, useState } from 'react';
import { GameTable } from '../components/GameTable';
import { createInitialGameState, playCard } from '../engine/rules';
import type { GameState, Player, RoundResolution } from '../engine/types';
import { useGameDriver } from '../game/useGameDriver';

interface SoloGameProps {
  playerName: string;
  totalPlayers: number;
  onExit: () => void;
}

const HUMAN_ID = 'player-human';

export function SoloGame({ playerName, totalPlayers, onExit }: SoloGameProps) {
  const [state, setState] = useState<GameState | null>(() =>
    createInitialGameState({ playerName, totalPlayers })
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

  const handlePlayAgain = useCallback(() => {
    setFastBotSpeed(false);
    setState(createInitialGameState({ playerName, totalPlayers }));
  }, [playerName, totalPlayers]);

  if (!state) return null;

  return (
    <GameTable
      view={state}
      myId={HUMAN_ID}
      canRestart
      fastBotSpeed={fastBotSpeed}
      onPlayCard={handlePlayCard}
      onPlayAgain={handlePlayAgain}
      onToggleFastBot={() => setFastBotSpeed((v) => !v)}
      onExit={onExit}
    />
  );
}
