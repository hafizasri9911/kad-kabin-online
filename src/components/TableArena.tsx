import { AnimatePresence, motion } from 'framer-motion';
import { Crown, Flame, MessageSquare, Sparkles, Trash2 } from 'lucide-react';
import { formatCard, isRedSuit, SUIT_LABEL_MS, SUIT_SYMBOL } from '../engine/deck';
import { getHighestLeadPlay } from '../engine/rules';
import type { GamePhase, Player, RoundResolution, Suit, TablePlay } from '../engine/types';
import type { ChatMessage } from '../online/roomApi';
import { CardBack } from './CardBack';
import { EmojiPickerButton } from './EmojiReactions';
import { FlipCard } from './FlipCard';
import { getOpponentsInSeatOrder } from './OpponentsZone';
import { PlayingCard } from './PlayingCard';

interface TableArenaProps {
  roundNumber: number;
  phase: GamePhase;
  leadSuit: Suit | null;
  tableCards: readonly TablePlay[];
  players: readonly Player[];
  myId: string;
  currentTurnPlayer: Player | null;
  resolution: RoundResolution | null;
  humanCanCut: boolean;
  onSendEmoji?: (emoji: string) => void;
  onOpenChat?: () => void;
  unreadChatCount?: number;
  latestChatToast?: ChatMessage | null;
}

export function TableArena({
  roundNumber,
  phase,
  leadSuit,
  tableCards,
  players,
  myId,
  currentTurnPlayer,
  resolution,
  humanCanCut,
  onSendEmoji,
  onOpenChat,
  unreadChatCount = 0,
  latestChatToast = null,
}: TableArenaProps) {
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const opponents = getOpponentsInSeatOrder(players, myId);
  const highestPlay = getHighestLeadPlay(tableCards, leadSuit);
  const cutPlay = tableCards.find((tp) => tp.isCut) ?? null;

  const isCompactCards = tableCards.length >= 6;
  const isMyTurn = currentTurnPlayer?.id === myId;

  const getOriginOffset = (playerId: string): { x: number; y: number } => {
    if (playerId === myId) {
      return { x: 0, y: 120 };
    }
    const oppIdx = opponents.findIndex((o) => o.id === playerId);
    if (oppIdx === -1 || opponents.length <= 1) {
      return { x: 0, y: -90 };
    }
    const ratio = oppIdx / (opponents.length - 1) - 0.5;
    return { x: Math.round(ratio * 180), y: -90 };
  };

  return (
    <section
      aria-label="Meja Permainan"
      className="relative flex-1 min-h-0 w-full px-3 py-1.5 flex flex-col items-center justify-between"
    >
      {/* Top Status Strip: Bunga Semasa & Turn Pill */}
      <div className="w-full max-w-2xl flex items-center justify-between gap-2 shrink-0">
        {/* Bunga Semasa Indicator */}
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/80 border border-emerald-300/20 shadow-sm">
          <span className="text-[11px] font-bold text-emerald-200/75">Bunga Semasa:</span>
          {leadSuit ? (
            <span
              className={[
                'inline-flex items-center gap-1 text-xs font-black',
                isRedSuit(leadSuit) ? 'text-rose-400' : 'text-white',
              ].join(' ')}
            >
              <span className="text-sm leading-none">{SUIT_SYMBOL[leadSuit]}</span>
              <span>{SUIT_LABEL_MS[leadSuit]}</span>
            </span>
          ) : (
            <span className="text-xs font-bold text-amber-300">
              {roundNumber === 1 ? 'Spade (Sakk♠ Mula)' : 'Bebas'}
            </span>
          )}
        </div>

        {/* Turn / Round 1 Safe Indicator */}
        {phase === 'playing' && currentTurnPlayer ? (
          isMyTurn ? (
            <div
              className={[
                'inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-black shadow-sm',
                humanCanCut
                  ? 'bg-rose-600/90 border-rose-300 text-white animate-pulse'
                  : 'bg-amber-400 border-amber-200 text-slate-950',
              ].join(' ')}
            >
              {humanCanCut ? (
                <>
                  <Flame className="w-3.5 h-3.5" />
                  <span>Boleh KABIN!!</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Giliran Anda</span>
                </>
              )}
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/70 border border-emerald-400/20 text-xs font-semibold text-emerald-100">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: currentTurnPlayer.avatarColor }}
              />
              <span>Giliran {currentTurnPlayer.name}...</span>
            </div>
          )
        ) : roundNumber === 1 ? (
          <div className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-900/70 border border-emerald-400/25 text-[11px] font-bold text-emerald-200">
            Pusingan 1 • Sakk♠ Mula
          </div>
        ) : null}
      </div>

      {/* Center Felt Ring with Played Cards */}
      <div className="relative w-full max-w-xl flex-1 min-h-0 my-1.5 rounded-3xl felt-arena-ring border border-emerald-300/15 flex flex-col items-center justify-center p-2.5 overflow-hidden">
        {roundNumber === 1 && tableCards.length === 0 && (
          <div className="text-center px-4">
            <p className="text-xs font-bold text-amber-300 uppercase tracking-wider mb-1">
              Pusingan 1
            </p>
            <p className="text-xs text-emerald-100/75">
              Pemegang <span className="font-black text-white">Sakk Spade (A♠)</span> memulakan giliran.
            </p>
          </div>
        )}

        {roundNumber > 1 && tableCards.length === 0 && phase === 'playing' && (
          <div className="text-center px-4">
            <p className="text-xs font-semibold text-emerald-100/70">
              {isMyTurn
                ? 'Pilih sebarang kad untuk menetapkan Bunga Semasa.'
                : `Menunggu ${currentTurnPlayer?.name ?? 'pemain'} membuka pusingan...`}
            </p>
          </div>
        )}

        {/* Table Cards Cluster */}
        {tableCards.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 max-w-full">
            <AnimatePresence initial={false}>
              {tableCards.map((play) => {
                const owner = playerMap.get(play.playerId);
                const isMine = play.playerId === myId;
                const isHighest =
                  highestPlay?.playerId === play.playerId && highestPlay?.card.id === play.card.id;
                const origin = getOriginOffset(play.playerId);
                const cardSize = isCompactCards ? 'xs' : 'sm';
                const backSizeClass = isCompactCards
                  ? 'w-11 h-16 rounded-lg'
                  : 'w-14 h-20 rounded-xl';

                return (
                  <motion.div
                    key={`${play.playerId}-${play.card.id}`}
                    initial={{ opacity: 0, scale: 0.72, x: origin.x, y: origin.y }}
                    animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 26 }}
                    className="flex flex-col items-center gap-1"
                  >
                    <div className="relative">
                      <FlipCard
                        startFaceDown
                        front={
                          <PlayingCard
                            card={play.card}
                            size={cardSize}
                            isHighest={isHighest && !play.isCut}
                            isCutTrigger={play.isCut}
                          />
                        }
                        back={<CardBack className={backSizeClass} />}
                      />

                      {play.isCut && (
                        <span className="absolute -top-2 left-1/2 -translate-x-1/2 z-20 px-1.5 py-[1px] rounded-full bg-rose-600 text-white text-[9px] font-black tracking-wide shadow whitespace-nowrap">
                          KABIN!!
                        </span>
                      )}

                      {isHighest && !play.isCut && tableCards.length > 1 && (
                        <span
                          title="Tertinggi"
                          className="absolute -top-2 -right-1.5 z-20 w-5 h-5 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow"
                        >
                          <Crown className="w-3 h-3" />
                        </span>
                      )}
                    </div>

                    <span
                      className={[
                        'text-[10px] font-bold px-1.5 py-[1px] rounded-full max-w-[68px] truncate',
                        isMine
                          ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/30'
                          : 'bg-black/30 text-emerald-100/85',
                      ].join(' ')}
                    >
                      {owner?.name ?? '?'}
                    </span>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}

        {/* Animated Resolution Banner Overlay */}
        <AnimatePresence>
          {phase === 'round_resolving' && resolution && (
            <motion.div
              initial={{ opacity: 0, scale: 0.88, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-x-3 bottom-2.5 z-30 flex justify-center pointer-events-none"
            >
              {resolution.type === 'cut' ? (
                <div className="px-4 py-2 rounded-2xl bg-rose-600/95 border border-rose-300 shadow-[0_10px_28px_rgba(225,29,72,0.5)] text-center max-w-full">
                  <div className="flex items-center justify-center gap-1.5 text-white font-black text-sm tracking-wide flex-wrap">
                    <Flame className="w-4 h-4 fill-amber-300 text-amber-300 shrink-0" />
                    <span>
                      KABIN!!
                      {cutPlay
                        ? ` • ${playerMap.get(cutPlay.playerId)?.name ?? ''} (${formatCard(cutPlay.card)})`
                        : ' • Kutip Semua Kad'}
                    </span>
                  </div>
                  <p className="text-[11px] font-bold text-rose-100 mt-0.5">
                    {playerMap.get(resolution.pickupPlayerId)?.name} kutip {resolution.pickupCount} kad
                    {highestPlay ? ` (tertinggi: ${formatCard(highestPlay.card)})` : ''}
                  </p>
                </div>
              ) : (
                <div className="px-4 py-2 rounded-2xl bg-emerald-900/95 border border-emerald-300/40 shadow-[0_10px_26px_rgba(0,0,0,0.45)] text-center">
                  <div className="flex items-center justify-center gap-1.5 text-amber-300 font-black text-sm">
                    <Trash2 className="w-4 h-4" />
                    <span>Buang Kad ({resolution.discardedCount})</span>
                  </div>
                  <p className="text-[11px] font-semibold text-emerald-100 mt-0.5">
                    {resolution.type === 'round1_burn'
                      ? `Pusingan 1 selesai! ${playerMap.get(resolution.winnerId)?.name} mula Pusingan 2.`
                      : `${playerMap.get(resolution.winnerId)?.name} tertinggi — mengetuai pusingan seterusnya.`}
                  </p>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Incoming Chat Toast (tappable to open drawer) */}
        <AnimatePresence>
          {latestChatToast && onOpenChat && (
            <motion.button
              type="button"
              initial={{ opacity: 0, y: 8, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.94 }}
              transition={{ duration: 0.16 }}
              onClick={onOpenChat}
              className="absolute bottom-2.5 left-2.5 right-24 z-20 max-w-xs px-3 py-1.5 rounded-2xl bg-emerald-950/92 border border-emerald-300/35 shadow-lg text-left flex items-center gap-2 cursor-pointer"
            >
              <span
                style={{ backgroundColor: latestChatToast.avatarColor }}
                className="w-5 h-5 rounded-full text-[9px] font-black text-slate-950 flex items-center justify-center shrink-0"
              >
                {latestChatToast.name.charAt(0).toUpperCase()}
              </span>
              <span className="text-[11px] text-emerald-50 truncate">
                <span className="font-extrabold text-amber-300">{latestChatToast.name}: </span>
                {latestChatToast.text}
              </span>
            </motion.button>
          )}
        </AnimatePresence>

        {/* Quick Emoji & Chat Buttons */}
        {(onSendEmoji || onOpenChat) && (
          <div className="absolute bottom-2.5 right-2.5 z-20 flex items-center gap-1.5">
            {onOpenChat && (
              <button
                type="button"
                onClick={onOpenChat}
                aria-label="Sembang Teks"
                title="Sembang Teks"
                className="relative w-9 h-9 rounded-full bg-emerald-950/85 hover:bg-emerald-900 border border-emerald-300/45 text-emerald-100 shadow-lg flex items-center justify-center transition active:scale-95 cursor-pointer"
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                {unreadChatCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center shadow">
                    {unreadChatCount > 9 ? '9+' : unreadChatCount}
                  </span>
                )}
              </button>
            )}
            {onSendEmoji && (
              <EmojiPickerButton compact onSend={onSendEmoji} align="right" />
            )}
          </div>
        )}
      </div>
    </section>
  );
}
