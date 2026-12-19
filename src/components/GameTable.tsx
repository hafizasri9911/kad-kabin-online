import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Eye, Flag } from 'lucide-react';
import { getValidCards, isCardCutting } from '../engine/rules';
import type { GameState, TransferMode } from '../engine/types';
import { useGameSounds } from '../game/useGameSounds';
import {
  mapScoreboardToPlayers,
  type ChatMessage,
  type RoomMember,
  type RoomScoreboard,
} from '../online/roomApi';
import { sound } from '../utils/sound';
import { ChatDrawer } from './ChatDrawer';
import { DealAnimation } from './DealAnimation';
import { EmojiFloatingFeed, type EmojiBurst } from './EmojiReactions';
import { GameOverOverlay } from './GameOverOverlay';
import { OpponentsZone } from './OpponentsZone';
import { PlayerHand } from './PlayerHand';
import { RoundLogDrawer } from './RoundLogDrawer';
import { RulesModal } from './RulesModal';
import { ScoreboardModal } from './ScoreboardModal';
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
  exitLabel?: string;
  topBarExtra?: ReactNode;
  banner?: ReactNode;
  presence?: Record<string, boolean>;
  speakingIds?: Set<string>;
  voiceIds?: Set<string>;
  emojiBursts?: readonly EmojiBurst[];
  chatMessages?: readonly ChatMessage[];
  scoreboard?: RoomScoreboard | null;
  roomMembers?: Record<string, RoomMember>;
  onPlayCard: (cardId: string) => void;
  onSendEmoji?: (emoji: string) => void;
  onSendChat?: (text: string) => void;
  onRequestTransfer?: (targetId: string, mode: TransferMode) => void;
  onRespondTransfer?: (accept: boolean) => void;
  onCancelTransfer?: () => void;
  onSurrender?: () => void;
  onPlayAgain?: () => void;
  onReturnToRoomLobby?: () => void;
  onToggleFastBot?: () => void;
  onExit: () => void;
}

export function GameTable({
  view,
  myId,
  canRestart,
  handLocked = false,
  fastBotSpeed = false,
  exitLabel,
  topBarExtra,
  banner,
  presence,
  speakingIds,
  voiceIds,
  emojiBursts = [],
  chatMessages = [],
  scoreboard = null,
  roomMembers,
  onPlayCard,
  onSendEmoji,
  onSendChat,
  onRequestTransfer,
  onRespondTransfer,
  onCancelTransfer,
  onSurrender,
  onPlayAgain,
  onReturnToRoomLobby,
  onToggleFastBot,
  onExit,
}: GameTableProps) {
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [lastReadChatId, setLastReadChatId] = useState<string | null>(null);
  const [latestChatToast, setLatestChatToast] = useState<ChatMessage | null>(null);
  const lastSeenChatToastIdRef = useRef<string | null>(null);
  const chatInitRef = useRef(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTargetId, setTransferTargetId] = useState<string | null>(null);
  const [confirmSurrender, setConfirmSurrender] = useState(false);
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

  // Track unread chat messages & show brief toast when someone else chats while drawer is closed
  useEffect(() => {
    const newest = chatMessages[chatMessages.length - 1];
    if (!newest) return;
    if (!chatInitRef.current) {
      chatInitRef.current = true;
      lastSeenChatToastIdRef.current = newest.id;
      setLastReadChatId(newest.id);
      return;
    }
    if (chatOpen) {
      lastSeenChatToastIdRef.current = newest.id;
      setLastReadChatId(newest.id);
      setLatestChatToast(null);
      return;
    }
    if (newest.id !== lastSeenChatToastIdRef.current && newest.uid !== myId) {
      lastSeenChatToastIdRef.current = newest.id;
      setLatestChatToast(newest);
      const t = window.setTimeout(() => {
        setLatestChatToast((cur) => (cur?.id === newest.id ? null : cur));
      }, 4000);
      return () => window.clearTimeout(t);
    }
  }, [chatMessages, chatOpen, myId]);

  const unreadChatCount = useMemo(() => {
    if (chatOpen || chatMessages.length === 0) return 0;
    if (!lastReadChatId) {
      return chatMessages.filter((m) => m.uid !== myId).length;
    }
    const idx = chatMessages.findIndex((m) => m.id === lastReadChatId);
    if (idx === -1) return chatMessages.filter((m) => m.uid !== myId).length;
    return chatMessages.slice(idx + 1).filter((m) => m.uid !== myId).length;
  }, [chatMessages, chatOpen, lastReadChatId, myId]);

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

  const canSurrender = Boolean(
    onSurrender && me && me.status === 'active' && view.phase === 'playing' && !handLocked
  );

  const openTransferFor = (targetId: string | null) => {
    setTransferTargetId(targetId);
    setTransferOpen(true);
  };

  const handleSelectCard = (cardId: string) => {
    sound.select();
    setSelectedCardId((prev) => (prev === cardId ? null : cardId));
  };

  const latestEmojiByUid = useMemo(() => {
    const map: Record<string, string> = {};
    for (const b of emojiBursts) {
      map[b.uid] = b.emoji;
    }
    return map;
  }, [emojiBursts]);

  const handlePlay = (cardId: string) => {
    setSelectedCardId(null);
    onPlayCard(cardId);
  };

  const scoresByPlayerId = useMemo(
    () => mapScoreboardToPlayers(scoreboard, view.players, roomMembers),
    [scoreboard, view.players, roomMembers]
  );

  const hasScoreboard = Object.keys(scoreboard?.entries ?? {}).length > 0;

  return (
    <main className="felt-surface h-[100dvh] w-full overflow-hidden flex flex-col relative">
      <TopBar
        roundNumber={view.roundNumber}
        turnDirection={view.turnDirection}
        discardedCount={view.discardPile.length}
        isGameOver={view.phase === 'game_over'}
        hasScoreboard={hasScoreboard}
        topBarExtra={topBarExtra}
        onOpenScoreboard={() => setShowScoreboard(true)}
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
        latestEmojiByUid={latestEmojiByUid}
        scoresByPlayerId={scoresByPlayerId}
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
        onSendEmoji={onSendEmoji}
        onOpenChat={
          onSendChat
            ? () => {
                setChatOpen(true);
                setLatestChatToast(null);
                const newest = chatMessages[chatMessages.length - 1];
                if (newest) setLastReadChatId(newest.id);
              }
            : undefined
        }
        unreadChatCount={unreadChatCount}
        latestChatToast={latestChatToast}
      />

      <EmojiFloatingFeed bursts={emojiBursts} />

      {me ? (
        <PlayerHand
          state={view}
          myId={myId}
          validCardIds={validCardIds}
          selectedCardId={selectedCardId}
          myScore={scoresByPlayerId[myId] ?? null}
          handLocked={handLocked}
          fastBotSpeed={fastBotSpeed}
          canOpenTransfer={canInitiateTransfer}
          canSurrender={canSurrender}
          onOpenTransfer={() => openTransferFor(null)}
          onOpenSurrender={() => setConfirmSurrender(true)}
          onSelectCard={handleSelectCard}
          onPlayCard={handlePlay}
          onToggleFastBot={onToggleFastBot}
        />
      ) : (
        <section
          aria-label="Mod Penonton"
          className="w-full shrink-0 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-emerald-950/75 border-t border-emerald-400/20 backdrop-blur-md z-20"
        >
          <div className="max-w-2xl mx-auto rounded-2xl bg-emerald-900/55 border border-emerald-300/25 px-3.5 py-2.5 flex items-center gap-2.5 text-left">
            <div className="w-8 h-8 rounded-xl bg-amber-400/15 border border-amber-300/35 flex items-center justify-center shrink-0">
              <Eye className="w-4 h-4 text-amber-300" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-black text-amber-300">Mod Penonton</p>
              <p className="text-[11px] font-medium text-emerald-100/85 leading-snug">
                Menonton permainan semasa — anda automatik ada dalam bilik &amp; ikut bermain pada pusingan seterusnya.
              </p>
            </div>
          </div>
        </section>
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

      {confirmSurrender && onSurrender && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmSurrender(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menyerah Kalah"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-emerald-950 border-2 border-rose-400/60 shadow-2xl p-5 space-y-4 text-center"
          >
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-400/40 mx-auto">
              <Flag className="w-6 h-6 text-rose-400" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-black text-white">Menyerah Kalah (Surrender)?</h2>
              <p className="text-xs text-emerald-100/85 leading-relaxed">
                Anda akan terus dikira <span className="font-black text-rose-400">KALAH!</span> dan semua pemain lain dikira <span className="font-bold text-emerald-300">Selamat!</span>.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmSurrender(false)}
                className="h-11 rounded-xl bg-emerald-900/70 hover:bg-emerald-800 border border-emerald-400/25 text-emerald-100 font-bold text-xs cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmSurrender(false);
                  onSurrender();
                }}
                className="h-11 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs shadow-lg cursor-pointer"
              >
                Ya, Surrender
              </button>
            </div>
          </div>
        </div>
      )}

      {view.phase === 'game_over' && (
        <GameOverOverlay
          state={view}
          myId={myId}
          canRestart={canRestart}
          exitLabel={exitLabel}
          scoresByPlayerId={scoresByPlayerId}
          onPlayAgain={onPlayAgain}
          onReturnToRoomLobby={onReturnToRoomLobby}
          onBackToLobby={onExit}
        />
      )}

      <ScoreboardModal
        open={showScoreboard}
        scoreboard={scoreboard}
        onClose={() => setShowScoreboard(false)}
      />
      {onSendChat && (
        <ChatDrawer
          open={chatOpen}
          messages={chatMessages}
          myId={myId}
          onSend={onSendChat}
          onClose={() => setChatOpen(false)}
        />
      )}
      <RulesModal open={showRules} onClose={() => setShowRules(false)} />
      <RoundLogDrawer open={showLog} logs={view.logs} onClose={() => setShowLog(false)} />
      <SettingsModal open={showSettings} onClose={() => setShowSettings(false)} />
    </main>
  );
}
