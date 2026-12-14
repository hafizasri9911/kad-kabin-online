import { motion } from 'framer-motion';
import { ArrowLeftRight, CheckCircle2, FastForward, Flag, Flame, Send } from 'lucide-react';
import { formatCard, isRedSuit, SUIT_LABEL_MS, SUIT_SYMBOL } from '../engine/deck';
import { isCardCutting } from '../engine/rules';
import type { Card, GameState } from '../engine/types';
import type { RoomScoreEntry } from '../online/roomApi';
import { PlayingCard } from './PlayingCard';

interface PlayerHandProps {
  state: GameState;
  myId: string;
  validCardIds: Set<string>;
  selectedCardId: string | null;
  myScore?: RoomScoreEntry | null;
  handLocked?: boolean;
  fastBotSpeed?: boolean;
  canOpenTransfer?: boolean;
  canSurrender?: boolean;
  onOpenTransfer?: () => void;
  onOpenSurrender?: () => void;
  onSelectCard: (cardId: string) => void;
  onPlayCard: (cardId: string) => void;
  onToggleFastBot?: () => void;
}

export function PlayerHand({
  state,
  myId,
  validCardIds,
  selectedCardId,
  myScore,
  handLocked = false,
  fastBotSpeed = false,
  canOpenTransfer = false,
  canSurrender = false,
  onOpenTransfer,
  onOpenSurrender,
  onSelectCard,
  onPlayCard,
  onToggleFastBot,
}: PlayerHandProps) {
  const me = state.players.find((p) => p.id === myId)!;
  const isMyTurn =
    !handLocked &&
    !state.pendingTransfer &&
    state.phase === 'playing' &&
    state.players[state.currentTurnIndex]?.id === myId &&
    me.status === 'active';

  const selectedCard = me.hand.find((c) => c.id === selectedCardId) ?? null;
  const selectedIsCut =
    selectedCard !== null && isMyTurn && isCardCutting(state, myId, selectedCard);

  const isPickupMe =
    state.phase === 'round_resolving' &&
    state.resolution?.type === 'cut' &&
    state.resolution.pickupPlayerId === myId;

  // Player already Selamat! Show celebratory bar & optional fast-forward control (solo)
  if (me.status === 'safe') {
    return (
      <section className="w-full shrink-0 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-emerald-950/80 border-t border-emerald-400/20">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3 rounded-2xl bg-emerald-900/60 border border-emerald-300/30 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-6 h-6 text-emerald-300 shrink-0" />
            <div>
              <p className="text-sm font-black text-white">
                Anda Selamat! (Tempat ke-{me.safeOrder})
              </p>
              <p className="text-[11px] text-emerald-200/80">
                Menonton baki pemain sehingga permainan tamat...
              </p>
            </div>
          </div>

          {onToggleFastBot && (
            <button
              type="button"
              onClick={onToggleFastBot}
              className={[
                'px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition cursor-pointer shrink-0',
                fastBotSpeed
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-emerald-950/70 text-emerald-100 border-emerald-400/30',
              ].join(' ')}
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>{fastBotSpeed ? 'Laju 2x' : 'Lajukan Bot'}</span>
            </button>
          )}
        </div>
      </section>
    );
  }

  const handleCardTap = (card: Card) => {
    if (!isMyTurn || !validCardIds.has(card.id)) return;
    if (selectedCardId === card.id) {
      onPlayCard(card.id);
    } else {
      onSelectCard(card.id);
    }
  };

  let hintText = 'Menunggu giliran pemain lain...';
  if (handLocked) {
    hintText = 'Menghantar kad...';
  } else if (isPickupMe && state.resolution?.type === 'cut') {
    hintText = `Anda perlu kutip ${state.resolution.pickupCount} kad!`;
  } else if (isMyTurn) {
    if (state.roundNumber === 1 && state.tableCards.length === 0) {
      hintText = 'Mesti mulakan dengan Sakk Spade (A♠)';
    } else if (state.leadSuit === null) {
      hintText = 'Pilih sebarang kad untuk mula pusingan';
    } else if (me.hand.some((c) => c.suit === state.leadSuit)) {
      hintText = `Ikut bunga ${SUIT_LABEL_MS[state.leadSuit]} ${SUIT_SYMBOL[state.leadSuit]}`;
    } else {
      hintText = 'Tiada bunga sama — pilih kad untuk KABIN!!';
    }
  }

  const handLen = me.hand.length;
  const useTwoRows = handLen >= 10 && handLen <= 18;
  const useScrollableRows = handLen >= 19;

  const renderCardItem = (card: Card, index: number, overlapClass: string, size: 'sm' | 'md') => {
    const isValid = isMyTurn && validCardIds.has(card.id);
    const isSelected = selectedCardId === card.id && isValid;
    const isCut = isValid && isCardCutting(state, myId, card);

    return (
      <motion.div
        key={card.id}
        initial={{ y: 40, opacity: 0, rotateY: 180 }}
        animate={{ y: isSelected ? -14 : 0, opacity: 1, rotateY: 0 }}
        transition={{
          duration: 0.28,
          delay: Math.min(index * 0.025, 0.35),
          ease: [0.22, 1, 0.36, 1],
        }}
        style={{ zIndex: isSelected ? 40 : index + 1 }}
        className={['relative', index > 0 ? overlapClass : ''].join(' ')}
      >
        <PlayingCard
          card={card}
          size={size}
          selected={isSelected}
          disabled={!isValid}
          isCut={isCut}
          onClick={() => handleCardTap(card)}
        />
      </motion.div>
    );
  };

  const splitIndex = Math.ceil(handLen / 2);
  const topRow = me.hand.slice(0, splitIndex);
  const bottomRow = me.hand.slice(splitIndex);

  return (
    <section
      aria-label="Kad Anda"
      className={[
        'w-full shrink-0 px-2 pt-1.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] border-t transition-colors duration-200 z-20',
        isPickupMe
          ? 'bg-rose-950/85 border-rose-400/50'
          : isMyTurn
            ? 'bg-emerald-950/85 border-amber-400/40'
            : 'bg-emerald-950/75 border-emerald-400/15',
      ].join(' ')}
    >
      <div key={state.gameId} className="max-w-2xl mx-auto">
        {/* Action Bar */}
        <div className="h-10 mb-1.5 px-1 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-900/90 border border-emerald-300/20 text-[11px] font-black text-amber-200 shrink-0">
              {me.name} • {handLen} Kad
              {myScore && myScore.games > 0 && (
                <span className="text-[10px] font-bold text-emerald-200/80">
                  ({myScore.wins}M·{myScore.losses}K)
                </span>
              )}
            </span>
            <span
              className={[
                'text-[11px] font-semibold truncate',
                isPickupMe
                  ? 'text-rose-200 font-bold'
                  : isMyTurn
                    ? 'text-amber-200'
                    : 'text-emerald-200/70',
              ].join(' ')}
            >
              {hintText}
            </span>
          </div>

          {selectedCard && isMyTurn ? (
            <button
              type="button"
              onClick={() => onPlayCard(selectedCard.id)}
              className={[
                'h-9 px-3.5 rounded-xl font-black text-xs tracking-wide inline-flex items-center gap-1.5 shadow-lg active:scale-95 transition cursor-pointer shrink-0',
                selectedIsCut
                  ? 'bg-gradient-to-r from-rose-500 to-red-600 text-white shadow-rose-600/40'
                  : 'bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 shadow-amber-500/35',
              ].join(' ')}
            >
              {selectedIsCut ? (
                <Flame className="w-3.5 h-3.5 fill-amber-200" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>
                {selectedIsCut ? 'KABIN!!' : 'Letak Kad'} (
                <span className={isRedSuit(selectedCard.suit) && !selectedIsCut ? 'text-rose-700' : ''}>
                  {formatCard(selectedCard)}
                </span>
                )
              </span>
            </button>
          ) : (
            <div className="flex items-center gap-1 shrink-0">
              {canOpenTransfer && onOpenTransfer && (
                <button
                  type="button"
                  onClick={onOpenTransfer}
                  className="h-8 px-2 rounded-xl bg-emerald-800/85 hover:bg-emerald-700/90 border border-emerald-300/30 text-emerald-50 font-bold text-[11px] inline-flex items-center gap-1 transition active:scale-95 cursor-pointer shrink-0"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>Ambil/Offer</span>
                </button>
              )}
              {canSurrender && onOpenSurrender && (
                <button
                  type="button"
                  onClick={onOpenSurrender}
                  aria-label="Menyerah Kalah"
                  title="Menyerah Kalah (Surrender)"
                  className="w-8 h-8 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-400/35 text-rose-200 flex items-center justify-center transition active:scale-95 cursor-pointer shrink-0"
                >
                  <Flag className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Adaptive Card Hand */}
        {!useTwoRows && !useScrollableRows && (
          <div className="w-full flex items-end justify-center pt-4 pb-1 px-1 overflow-visible">
            {me.hand.map((card, idx) =>
              renderCardItem(
                card,
                idx,
                handLen >= 7 ? '-ml-5 sm:-ml-3' : '-ml-3 sm:-ml-2',
                'md'
              )
            )}
          </div>
        )}

        {useTwoRows && (
          <div className="w-full flex flex-col items-center gap-1 pt-3 pb-0.5">
            <div className="flex items-end justify-center">
              {topRow.map((card, idx) =>
                renderCardItem(card, idx, '-ml-4 sm:-ml-2.5', 'sm')
              )}
            </div>
            <div className="flex items-end justify-center">
              {bottomRow.map((card, idx) =>
                renderCardItem(card, idx, '-ml-4 sm:-ml-2.5', 'sm')
              )}
            </div>
          </div>
        )}

        {useScrollableRows && (
          <div className="w-full overflow-x-auto no-scrollbar pt-3 pb-1">
            <div className="w-max mx-auto flex flex-col items-start gap-1 px-2">
              <div className="flex items-end">
                {topRow.map((card, idx) => renderCardItem(card, idx, '-ml-3', 'sm'))}
              </div>
              <div className="flex items-end">
                {bottomRow.map((card, idx) => renderCardItem(card, idx, '-ml-3', 'sm'))}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
