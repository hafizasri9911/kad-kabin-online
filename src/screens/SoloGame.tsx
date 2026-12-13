import { useCallback, useEffect, useRef, useState } from 'react';
import type { EmojiBurst } from '../components/EmojiReactions';
import { GameTable } from '../components/GameTable';
import { sound } from '../utils/sound';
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
  const [emojiBursts, setEmojiBursts] = useState<EmojiBurst[]>([]);
  const lastReactLogIdRef = useRef<string | null>(null);

  const pushEmojiBurst = useCallback((uid: string, name: string, emoji: string) => {
    const id = `em-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    sound.emoji();
    setEmojiBursts((prev) => [...prev.slice(-6), { id, uid, name, emoji, ts: Date.now() }]);
    window.setTimeout(() => {
      setEmojiBursts((prev) => prev.filter((b) => b.id !== id));
    }, 2600);
  }, []);

  const handleSendEmoji = useCallback(
    (emoji: string) => {
      pushEmojiBurst(HUMAN_ID, playerName.trim() || 'Anda', emoji);
    },
    [pushEmojiBurst, playerName]
  );

  // Bot playful emoji reactions on KABIN!! cuts
  useEffect(() => {
    if (!state || state.phase !== 'round_resolving' || state.resolution?.type !== 'cut') return;
    const res = state.resolution;
    const lastId = state.logs[state.logs.length - 1]?.id ?? null;
    if (!lastId || lastId === lastReactLogIdRef.current) return;
    lastReactLogIdRef.current = lastId;

    const cutter = state.players.find((p) => p.id === res.cutterId);
    const victim = state.players.find((p) => p.id === res.pickupPlayerId);
    const reactor =
      victim && !victim.isHuman && Math.random() < 0.6
        ? { player: victim, emoji: Math.random() < 0.5 ? '😭' : '💀' }
        : cutter && !cutter.isHuman && Math.random() < 0.55
          ? { player: cutter, emoji: Math.random() < 0.5 ? '🔥' : '😂' }
          : null;

    if (!reactor) return;
    const t = window.setTimeout(() => {
      pushEmojiBurst(reactor.player.id, reactor.player.name, reactor.emoji);
    }, 250);
    return () => window.clearTimeout(t);
  }, [state, pushEmojiBurst]);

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
      emojiBursts={emojiBursts}
      onSendEmoji={handleSendEmoji}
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
