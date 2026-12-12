import { useEffect, useRef } from 'react';
import type { GamePhase, GameState } from '../engine/types';
import { sound } from '../utils/sound';

interface Snapshot {
  gameId: string;
  tableLen: number;
  phase: GamePhase;
  resolutionType: string | null;
  safeCounter: number;
  currentTurnPlayerId: string | null;
  pendingTransferId: string | null;
  lastLogId: string | null;
}

export function useGameSounds(view: GameState | null, myId: string): void {
  const prevRef = useRef<Snapshot | null>(null);

  useEffect(() => {
    if (!view) {
      prevRef.current = null;
      return;
    }

    const currentTurnPlayerId =
      view.phase === 'playing' ? (view.players[view.currentTurnIndex]?.id ?? null) : null;
    const resolutionType = view.resolution?.type ?? null;
    const pendingTransferId = view.pendingTransfer?.id ?? null;
    const lastLog = view.logs[view.logs.length - 1] ?? null;

    const nextSnap: Snapshot = {
      gameId: view.gameId,
      tableLen: view.tableCards.length,
      phase: view.phase,
      resolutionType,
      safeCounter: view.safeCounter,
      currentTurnPlayerId,
      pendingTransferId,
      lastLogId: lastLog?.id ?? null,
    };

    const prev = prevRef.current;
    if (!prev || prev.gameId !== nextSnap.gameId) {
      prevRef.current = nextSnap;
      return;
    }

    if (nextSnap.tableLen > prev.tableLen) {
      const lastPlay = view.tableCards[view.tableCards.length - 1];
      if (lastPlay?.isCut) {
        sound.potong();
        navigator.vibrate?.(60);
      } else {
        sound.play();
      }
    }

    if (prev.phase === 'round_resolving' && nextSnap.phase === 'playing' && prev.resolutionType !== 'cut') {
      sound.discard();
    }

    if (nextSnap.phase === 'game_over' && prev.phase !== 'game_over') {
      const me = view.players.find((p) => p.id === myId);
      if (me?.status === 'kabin') {
        sound.kabin();
      } else {
        sound.safe();
      }
    } else if (nextSnap.safeCounter > prev.safeCounter) {
      sound.safe();
    }

    if (
      nextSnap.pendingTransferId &&
      nextSnap.pendingTransferId !== prev.pendingTransferId &&
      view.pendingTransfer?.targetId === myId
    ) {
      sound.turn();
      navigator.vibrate?.(40);
    }

    if (
      nextSnap.lastLogId &&
      nextSnap.lastLogId !== prev.lastLogId &&
      lastLog?.type === 'transfer' &&
      lastLog.message.includes('mengambil semua')
    ) {
      sound.shuffle();
    }

    if (
      nextSnap.phase === 'playing' &&
      nextSnap.currentTurnPlayerId === myId &&
      (prev.currentTurnPlayerId !== myId || prev.phase !== 'playing')
    ) {
      sound.turn();
      navigator.vibrate?.(25);
    }

    prevRef.current = nextSnap;
  }, [view, myId]);
}
