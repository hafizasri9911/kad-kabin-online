import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getValidCards, isCardCutting } from '../engine/rules';
import type { GameState, TransferMode } from '../engine/types';
import { useGameSounds } from '../game/useGameSounds';
import { sound } from '../utils/sound';
import { DealAnimation } from './DealAnimation';
import { GameOverOverlay } from './GameOverOverlay';
import { OpponentsZone } from './OpponentsZone';
import { PlayerHand } from './PlayerHand';
import { RoundLogDrawer } from './RoundLogDrawer';
import { RulesModal } from './RulesModal';
import { SettingsModal } from './SettingsModal';
import { TableArena } from './TableArena';
import { TopBar } from './TopBar';
import { TransferModal } from './TransferModal';

interface GameTableProps {
  view: GameState;
  myId: string;
  canRestart: boolean;
  handLocked?: boolean;
  fastBotSpeed?: boolean;
  topBarExtra?: ReactNode;
  banner?: ReactNode;
  presence?: Record<string, boolean>;
  speakingIds?: Set<string>;
  voiceIds?: Set<string>;
  onPlayCard: (cardId: string) => void;
  onRequestTransfer?: (targetId: string, mode: TransferMode) => void;
  onRespondTransfer?: (accept: boolean) => void;
  onCancelTransfer?: () => void;
  onPlayAgain?: () => void;
  onToggleFastBot?: () => void;
  onExit: () => void;
}

export function GameTable({
  view,
  myId,
  canRestart,
  handLocked = false,
  fastBotSpeed = false,
  topBarExtra,
  banner,
  presence,
  speakingIds,
  voiceIds,
  onPlayCard,
  onRequestTransfer,
  onRespondTransfer,
  onCancelTransfer,
  onPlayAgain,
  onToggleFastBot,
  onExit,
}: GameTableProps) {
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTargetId, setTransferTargetId] = useState<string | null>(null);
  const [dealingGameId, setDealingGameId] = useState<string | null>(() =>
    view.roundNumber === 1 && view.tableCards.length === 0 ? view.gameId : null
  );
  const lastSeenGameIdRef = useRef<string>(view.gameId);

  useGameSounds(view, myId);

  // Trigger deal animation when a brand new game starts
  useEffect(() => {
    if (view.gameId !== lastSeenGameIdRef.current) {
      lastSeenGameIdRef.current = view.gameId;
      setSelectedCardId(null);
      if (view.roundNumber === 1 && view.tableCards.length === 0) {
        setDealingGameId(view.gameId);
      }
    }
  }, [view.gameId, view.roundNumber, view.tableCards.length]);

  // Clear selection whenever turn/phase changes
  useEffect(() => {
    setSelectedCardId(null);
  }, [view.currentTurnIndex, view.phase, view.roundNumber]);

  const handleDealDone = useCallback(() => {
    setDealingGameId(null);
  }, []);

  const me = useMemo(
    () => view.players.find((p) => p.id === myId) ?? null,
    [view.players, myId]
  );

  const currentTurnPlayer = useMemo(() => {
    if (view.phase !== 'playing') return null;
    return view.players[view.currentTurnIndex] ?? null;
  }, [view]);

  const validCardIds = useMemo(() => {
    if (!me || handLocked || view.pendingTransfer) return new Set<string>();
    const valid = getValidCards(view, me.id);
    return new Set(valid.map((c) => c.id));
  }, [view, me, handLocked]);

  const humanCanCut = useMemo(() => {
    if (!me || !currentTurnPlayer || currentTurnPlayer.id !== myId || handLocked || view.pendingTransfer) {
      return false;
    }
    const valid = getValidCards(view, me.id);
    return valid.some((c) => isCardCutting(view, me.id, c));
  }, [view, me, currentTurnPlayer, myId, handLocked]);

  const canInitiateTransfer = Boolean(
    onRequestTransfer &&
      me &&
      me.status === 'active' &&
      view.phase === 'playing' &&
      !view.pendingTransfer &&
      !handLocked &&
      view.players.some((p) => p.id !== myId && p.status === 'active')
  );

  const openTransferFor = (targetId: string | null) => {
    setTransferTargetId(targetId);
    setTransferOpen(true);
  };

  const handleSelectCard = (cardId: string) => {
    sound.select();
    setSelectedCardId((prev) => (prev === cardId ? null : cardId));
  };

  const handlePlay = (cardId: string) => {
    setSelectedCardId(null);
    onPlayCard(cardId);
  };

  return (
    <main className="felt-surface h-[100dvh] w-full overflow-hidden flex flex-col relative">
      <TopBar
        roundNumber={view.roundNumber}
        discardedCount={view.discardPile.length}
        isGameOver={view.phase === 'game_over'}
        topBarExtra={topBarExtra}
        onOpenRules={() => setShowRules(true)}
        onOpenLog={() => setShowLog(true)}
        onOpenSettings={() => setShowSettings(true)}
        onReturnLobby={onExit}
      />

      {banner}

      <OpponentsZone
        players={view.players}
        myId={myId}
        currentTurnPlayerId={currentTurnPlayer?.id ?? null}
        phase={view.phase}
        resolution={view.resolution}
        presence={presence}
        speakingIds={speakingIds}
        voiceIds={voiceIds}
        canInitiateTransfer={canInitiateTransfer}
        onSelectOpponent={(pid) => openTransferFor(pid)}
      />

      <TableArena
        roundNumber={view.roundNumber}
        phase={view.phase}
        leadSuit={view.leadSuit}
        tableCards={view.tableCards}
        players={view.players}
        myId={myId}
        currentTurnPlayer={currentTurnPlayer}
        resolution={view.resolution}
        humanCanCut={humanCanCut}
      />

      {me && (
        <PlayerHand
          state={view}
          myId={myId}
          validCardIds={validCardIds}
          selectedCardId={selectedCardId}
          handLocked={handLocked}
          fastBotSpeed={fastBotSpeed}
          canOpenTransfer={canInitiateTransfer}
          onOpenTransfer={() => openTransferFor(null)}
          onSelectCard={handleSelectCard}
          onPlayCard={handlePlay}
          onToggleFastBot={onToggleFastBot}
        />
      )}

      {onRequestTransfer && onRespondTransfer && onCancelTransfer && (
        <TransferModal
          open={transferOpen}
          initialTargetId={transferTargetId}
          players={view.players}
          myId={myId}
          pendingTransfer={view.pendingTransfer}
          onClosePicker={() => setTransferOpen(false)}
          onRequestTransfer={onRequestTransfer}
          onRespondTransfer={onRespondTransfer}
          onCancelTransfer={onCancelTransfer}
        />
      )}

      {dealingGameId === view.gameId && (
        <DealAnimation gameId={view.gameId} onDone={handleDealDone} />
      )}

      {view.phase === 'game_over' && (
        <GameOverOverlay
          state={view}
          myId={myId}
          canRestart={canRestart}
          onPlayAgain={onPlayAgain}
          onBackToLobby={onExit}
        />
      )}

      <RulesModal open={showRules} onClose={() => setShowRules(false)} />
      <RoundLogDrawer open={showLog} logs={view.logs} onClose={() => setShowLog(false)} />
      <SettingsModal open={showSettings} onClose={() => setShowSettings(false)} />
    </main>
  );
}
