import { useEffect, useState } from 'react';
import { Crown, Gem, Sword } from 'lucide-react';
import {
  createDeck,
  getCardImageUrl,
  isRedSuit,
  RANK_LABEL,
  SUIT_LABEL_MS,
  SUIT_SYMBOL,
} from '../engine/deck';
import type { Card, Rank } from '../engine/types';

const loadedCardUrls = new Set<string>();
let preloadedAll = false;

export function preloadCardImages(): void {
  if (preloadedAll || typeof window === 'undefined') return;
  preloadedAll = true;
  for (const card of createDeck()) {
    const url = getCardImageUrl(card);
    if (loadedCardUrls.has(url)) continue;
    const img = new Image();
    img.onload = () => {
      loadedCardUrls.add(url);
    };
    img.src = url;
  }
}

interface PlayingCardProps {
  card: Card;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  selected?: boolean;
  disabled?: boolean;
  isCut?: boolean;
  isHighest?: boolean;
  isCutTrigger?: boolean;
  onClick?: () => void;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PlayingCardProps['size']>, string> = {
  xs: 'w-11 h-16 rounded-lg',
  sm: 'w-14 h-20 rounded-xl',
  md: 'w-[58px] h-[84px] sm:w-[66px] sm:h-[96px] rounded-xl',
  lg: 'w-[66px] h-[94px] sm:w-[76px] sm:h-[110px] rounded-xl',
};

const INDEX_TEXT: Record<
  NonNullable<PlayingCardProps['size']>,
  { rank: string; suit: string; pip: string; ace: string }
> = {
  xs: {
    rank: 'text-[10px] leading-none',
    suit: 'text-[10px] leading-none',
    pip: 'text-[10px]',
    ace: 'text-xl',
  },
  sm: {
    rank: 'text-[11px] leading-none',
    suit: 'text-[10px] leading-none',
    pip: 'text-[10px] leading-none',
    ace: 'text-2xl',
  },
  md: {
    rank: 'text-[13px] leading-none',
    suit: 'text-[11px] leading-none',
    pip: 'text-[13px] leading-none',
    ace: 'text-3xl',
  },
  lg: {
    rank: 'text-[15px] leading-none',
    suit: 'text-[13px] leading-none',
    pip: 'text-[15px] leading-none',
    ace: 'text-4xl',
  },
};

type PipCoord = readonly [x: number, y: number];

const L = 28;
const C = 50;
const R = 72;

const PIP_LAYOUTS: Partial<Record<Rank, readonly PipCoord[]>> = {
  2: [
    [C, 18],
    [C, 82],
  ],
  3: [
    [C, 18],
    [C, 50],
    [C, 82],
  ],
  4: [
    [L, 18],
    [R, 18],
    [L, 82],
    [R, 82],
  ],
  5: [
    [L, 18],
    [R, 18],
    [C, 50],
    [L, 82],
    [R, 82],
  ],
  6: [
    [L, 18],
    [R, 18],
    [L, 50],
    [R, 50],
    [L, 82],
    [R, 82],
  ],
  7: [
    [L, 18],
    [R, 18],
    [C, 34],
    [L, 50],
    [R, 50],
    [L, 82],
    [R, 82],
  ],
  8: [
    [L, 18],
    [R, 18],
    [C, 34],
    [L, 50],
    [R, 50],
    [C, 66],
    [L, 82],
    [R, 82],
  ],
  9: [
    [L, 18],
    [R, 18],
    [L, 39],
    [R, 39],
    [C, 50],
    [L, 61],
    [R, 61],
    [L, 82],
    [R, 82],
  ],
  10: [
    [L, 18],
    [R, 18],
    [C, 29],
    [L, 39],
    [R, 39],
    [L, 61],
    [R, 61],
    [C, 71],
    [L, 82],
    [R, 82],
  ],
};

function CourtCenter({
  rank,
  suitStr,
  red,
  size,
}: {
  rank: Rank;
  suitStr: string;
  red: boolean;
  size: NonNullable<PlayingCardProps['size']>;
}) {
  const rankStr = RANK_LABEL[rank];
  const gradient =
    rank === 13
      ? 'from-amber-100 via-amber-50 to-amber-100'
      : rank === 12
        ? 'from-rose-100 via-pink-50 to-rose-100'
        : 'from-sky-100 via-indigo-50 to-sky-100';
  const borderColor = red ? 'border-rose-400/55' : 'border-slate-500/45';
  const iconColor =
    rank === 13 ? 'text-amber-600' : rank === 12 ? 'text-rose-600' : 'text-indigo-600';

  const Icon = rank === 13 ? Crown : rank === 12 ? Gem : Sword;
  const iconSize = size === 'xs' ? 'w-3 h-3' : size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';
  const letterSize = size === 'xs' ? 'text-[10px]' : size === 'sm' ? 'text-xs' : 'text-sm';

  return (
    <div
      className={[
        'pointer-events-none absolute inset-y-[14%] inset-x-[20%] rounded-md border bg-gradient-to-b flex flex-col justify-between items-center py-0.5 overflow-hidden shadow-inner',
        gradient,
        borderColor,
      ].join(' ')}
    >
      {/* Top half */}
      <div className="flex flex-col items-center leading-none">
        <Icon className={`${iconSize} ${iconColor}`} />
        <span className={`font-serif font-black ${letterSize} ${red ? 'text-rose-700' : 'text-slate-900'}`}>
          {rankStr}
        </span>
      </div>

      {/* Subtle divider suit */}
      <span className={`text-[9px] leading-none opacity-45 ${red ? 'text-rose-700' : 'text-slate-800'}`}>
        {suitStr}
      </span>

      {/* Mirrored bottom half */}
      <div className="flex flex-col items-center leading-none rotate-180">
        <Icon className={`${iconSize} ${iconColor}`} />
        <span className={`font-serif font-black ${letterSize} ${red ? 'text-rose-700' : 'text-slate-900'}`}>
          {rankStr}
        </span>
      </div>
    </div>
  );
}

export function PlayingCard({
  card,
  size = 'md',
  selected = false,
  disabled = false,
  isCut = false,
  isHighest = false,
  isCutTrigger = false,
  onClick,
  className = '',
}: PlayingCardProps) {
  const red = isRedSuit(card.suit);
  const rankStr = RANK_LABEL[card.rank];
  const suitStr = SUIT_SYMBOL[card.suit];
  const suitLabel = SUIT_LABEL_MS[card.suit];
  const typo = INDEX_TEXT[size];

  const isRealCard = !card.id.startsWith('hidden-');
  const imageUrl = isRealCard ? getCardImageUrl(card) : '';
  const [imgLoaded, setImgLoaded] = useState(() => Boolean(imageUrl && loadedCardUrls.has(imageUrl)));
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgLoaded(Boolean(imageUrl && loadedCardUrls.has(imageUrl)));
    setImgFailed(false);
  }, [imageUrl]);

  const showRemoteImage = isRealCard && !imgFailed;
  const showVectorFallback = !showRemoteImage || !imgLoaded;

  const colorClass = red ? 'text-rose-600' : 'text-slate-900';

  const ringClass = selected
    ? 'ring-2 ring-amber-400 shadow-[0_10px_24px_rgba(251,191,36,0.42)] border-amber-400'
    : isCutTrigger
      ? 'ring-2 ring-rose-500 shadow-[0_8px_22px_rgba(244,63,94,0.4)] border-rose-400'
      : isHighest
        ? 'ring-2 ring-amber-400/90 shadow-[0_8px_20px_rgba(251,191,36,0.3)] border-amber-300'
        : isCut
          ? 'border-amber-300/80 ring-1 ring-amber-300/60'
          : 'border-stone-300/90 shadow-[0_4px_12px_rgba(0,0,0,0.34)]';

  const interactiveClass =
    onClick && !disabled
      ? 'cursor-pointer active:scale-[0.97]'
      : disabled
        ? 'cursor-not-allowed opacity-45 saturate-50 brightness-90'
        : '';

  const pips = PIP_LAYOUTS[card.rank];
  const isCourt = card.rank === 11 || card.rank === 12 || card.rank === 13;
  const isAceOfSpades = card.rank === 14 && card.suit === 'spades';

  return (
    <button
      type="button"
      disabled={disabled || !onClick}
      onClick={onClick}
      aria-label={`${rankStr} ${suitLabel}`}
      style={{
        background: 'linear-gradient(160deg, #ffffff 0%, #f7f3ea 100%)',
      }}
      className={[
        'relative flex flex-col justify-between border select-none transition-all duration-150 shrink-0 text-left',
        SIZE_CLASSES[size],
        ringClass,
        interactiveClass,
        className,
      ].join(' ')}
    >
      {/* Deck of Cards API front image inside clipped inner box */}
      {showRemoteImage && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] bg-white">
          <img
            src={imageUrl}
            alt={`${rankStr} ${suitLabel}`}
            draggable={false}
            onLoad={() => {
              loadedCardUrls.add(imageUrl);
              setImgLoaded(true);
            }}
            onError={() => setImgFailed(true)}
            className={[
              'w-full h-full object-fill select-none transition-opacity duration-150',
              imgLoaded ? 'opacity-100' : 'opacity-0',
            ].join(' ')}
          />
        </div>
      )}

      {/* Fallback vector face while loading or if offline */}
      {showVectorFallback && (
        <>
          {/* Subtle paper inner border */}
          <span className="pointer-events-none absolute inset-[2px] rounded-[inherit] border border-stone-900/5" />

          {/* Top-left crisp stacked corner index */}
          <div className={`relative z-10 flex flex-col items-center w-fit pl-1 pt-0.5 ${colorClass}`}>
            <span className={`font-extrabold tracking-tighter ${typo.rank}`}>{rankStr}</span>
            <span className={`${typo.suit} mt-[1px]`}>{suitStr}</span>
          </div>

          {/* Center Card Artwork */}
          {isCourt ? (
            <CourtCenter rank={card.rank} suitStr={suitStr} red={red} size={size} />
          ) : card.rank === 14 ? (
            <div
              className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center ${colorClass}`}
            >
              {isAceOfSpades ? (
                <div className="flex flex-col items-center justify-center">
                  <div
                    className={[
                      'rounded-full border border-amber-500/50 bg-amber-50/60 flex items-center justify-center shadow-inner',
                      size === 'xs'
                        ? 'w-7 h-7'
                        : size === 'sm'
                          ? 'w-9 h-9'
                          : 'w-11 h-11',
                    ].join(' ')}
                  >
                    <span className={`${typo.ace} leading-none`}>{suitStr}</span>
                  </div>
                  {size !== 'xs' && (
                    <span className="mt-0.5 text-[6px] font-black tracking-[0.18em] text-amber-700/80 uppercase">
                      KABIN
                    </span>
                  )}
                </div>
              ) : (
                <span className={`${typo.ace} drop-shadow-[0_1px_1px_rgba(0,0,0,0.06)]`}>
                  {suitStr}
                </span>
              )}
            </div>
          ) : size === 'xs' || !pips ? (
            <div
              className={`pointer-events-none absolute inset-0 flex items-center justify-center ${colorClass} opacity-90`}
            >
              <span className={`${typo.ace}`}>{suitStr}</span>
            </div>
          ) : (
            <div className="pointer-events-none absolute inset-y-[10%] inset-x-[18%]">
              {pips.map(([x, y], i) => (
                <span
                  key={i}
                  style={{ left: `${x}%`, top: `${y}%` }}
                  className={[
                    'absolute -translate-x-1/2 -translate-y-1/2 select-none',
                    typo.pip,
                    colorClass,
                    y > 50 ? 'rotate-180' : '',
                  ].join(' ')}
                >
                  {suitStr}
                </span>
              ))}
            </div>
          )}

          {/* Bottom-right mirrored corner index */}
          <div
            className={`relative z-10 flex flex-col items-center self-end pr-1 pb-0.5 rotate-180 w-fit ${colorClass}`}
          >
            <span className={`font-extrabold tracking-tighter ${typo.rank}`}>{rankStr}</span>
            <span className={`${typo.suit} mt-[1px]`}>{suitStr}</span>
          </div>
        </>
      )}

      {/* Cut badge when playable off-suit */}
      {isCut && !disabled && !selected && (
        <span className="absolute -top-1.5 right-1 z-20 px-1 py-[1px] rounded bg-rose-600 text-white text-[8px] font-bold tracking-wide shadow">
          KABIN!!
        </span>
      )}
    </button>
  );
}
