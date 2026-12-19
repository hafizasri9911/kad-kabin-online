import { useCallback, useEffect, useRef, useState } from 'react';
import type { EmojiBurst } from '../components/EmojiReactions';
import { GameTable } from '../components/GameTable';
import { chooseAiThinkDelay, chooseSmartBotEmoji } from '../engine/ai';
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
import { computeUpdatedScoreboard, type RoomScoreboard } from '../online/roomApi';
import { sound } from '../utils/sound';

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
  const [scoreboard, setScoreboard] = useState<RoomScoreboard | null>(null);
  const lastReactLogIdRef = useRef<string | null>(null);
  const lastBotEmojiAtRef = useRef<number>(0);
  const botEmojiCountRef = useRef<number>(0);
  const recordedGameIdRef = useRef<string | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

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
      const cur = stateRef.current;
      if (!cur) return;
      const pick = chooseSmartBotEmoji({
        event: 'human_emoji',
        players: cur.players,
        roundNumber: cur.roundNumber,
        lastBotEmojiAt: lastBotEmojiAtRef.current,
        botEmojiCount: botEmojiCountRef.current,
      });
      if (!pick) return;
      lastBotEmojiAtRef.current = Date.now();
      botEmojiCountRef.current += 1;
      window.setTimeout(() => {
        pushEmojiBurst(pick.botId, pick.botName, pick.emoji);
      }, 900);
    },
    [pushEmojiBurst, playerName]
  );

  // Update live on-the-spot session scoreboard whenever a game finishes
  useEffect(() => {
    if (!state || state.phase !== 'game_over') return;
    if (recordedGameIdRef.current === state.gameId) return;
    recordedGameIdRef.current = state.gameId;
    setScoreboard((prev) => computeUpdatedScoreboard(prev, state));
  }, [state]);

  // Context-aware bot emoji reactions (big cuts / #1 safe only, with 20s cooldown & game cap)
  useEffect(() => {
    if (!state) return;
    const lastLog = state.logs[state.logs.length - 1];
    if (!lastLog || lastLog.id === lastReactLogIdRef.current) return;

    let pick: { botId: string; botName: string; emoji: string } | null = null;

    if (state.phase === 'round_resolving' && state.resolution?.type === 'cut') {
      lastReactLogIdRef.current = lastLog.id;
      pick = chooseSmartBotEmoji({
        event: 'cut',
        players: state.players,
        roundNumber: state.roundNumber,
        actorId: state.resolution.cutterId,
        pickupPlayerId: state.resolution.pickupPlayerId,
        pickupCount: state.resolution.pickupCount,
        lastBotEmojiAt: lastBotEmojiAtRef.current,
        botEmojiCount: botEmojiCountRef.current,
      });
    } else if (lastLog.type === 'safe') {
      const winner = state.players.find((p) => !p.isHuman && p.status === 'safe' && p.safeOrder === 1);
      if (winner) {
        lastReactLogIdRef.current = lastLog.id;
        pick = chooseSmartBotEmoji({
          event: 'safe',
          players: state.players,
          roundNumber: state.roundNumber,
          actorId: winner.id,
          safeOrder: winner.safeOrder,
          lastBotEmojiAt: lastBotEmojiAtRef.current,
          botEmojiCount: botEmojiCountRef.current,
        });
      }
    }

    if (!pick) return;
    lastBotEmojiAtRef.current = Date.now();
    botEmojiCountRef.current += 1;
    const selected = pick;
    const t = window.setTimeout(() => {
      pushEmojiBurst(selected.botId, selected.botName, selected.emoji);
    }, 350);
    return () => window.clearTimeout(t);
  }, [state, pushEmojiBurst]);

  // Pause driver for 1500ms at the start of each new game while DealAnimation runs
  useEffect(() => {
    if (!state) return;
    botEmojiCountRef.current = 0;
    lastBotEmojiAtRef.current = 0;
    setDealPaused(true);
    const timer = window.setTimeout(() => setDealPaused(false), 1500);
    return () => window.clearTimeout(timer);
  }, [state?.gameId]);

  const human = state?.players.find((p) => p.id === HUMAN_ID);
  const isFast = human?.status === 'safe' && fastBotSpeed;

  const getAutoDelay = useCallback(
    (player: Player): number | null => {
      if (player.isHuman) return null;
      const cur = stateRef.current;
      if (!cur) return isFast ? 200 : 750;
      return chooseAiThinkDelay(cur, player.id, isFast);
    },
    [isFast]
  );

  const resolveDelay = useCallback(
    (resolution: RoundResolution): number => {
      if (isFast) return resolution.type === 'cut' ? 750 : 380;
      return resolution.type === 'cut' ? 3200 : 1200;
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
      scoreboard={scoreboard}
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
