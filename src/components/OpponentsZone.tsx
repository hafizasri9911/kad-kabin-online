import { ArrowLeftRight, Bot, CheckCircle2, Flame, Headphones } from 'lucide-react';
import type { GamePhase, Player, RoundResolution } from '../engine/types';
import type { RoomScoreEntry } from '../online/roomApi';
import { CardBack } from './CardBack';

export function getOpponentsInSeatOrder(players: readonly Player[], myId: string): Player[] {
  const myIndex = players.findIndex((p) => p.id === myId);
  if (myIndex === -1) {
    return players.filter((p) => p.id !== myId);
  }
  const ordered: Player[] = [];
  for (let offset = 1; offset < players.length; offset++) {
    ordered.push(players[(myIndex + offset) % players.length]);
  }
  return ordered;
}

interface OpponentsZoneProps {
  players: readonly Player[];
  myId: string;
  currentTurnPlayerId: string | null;
  phase: GamePhase;
  resolution: RoundResolution | null;
  presence?: Record<string, boolean>;
  speakingIds?: Set<string>;
  voiceIds?: Set<string>;
  latestEmojiByUid?: Record<string, string>;
  scoresByPlayerId?: Record<string, RoomScoreEntry>;
  canInitiateTransfer?: boolean;
  onSelectOpponent?: (playerId: string) => void;
}

const FAN_ROTATIONS: Record<number, number[]> = {
  1: [0],
  2: [-7, 7],
  3: [-11, 0, 11],
  4: [-12, -4, 4, 12],
};

export function OpponentsZone({
  players,
  myId,
  currentTurnPlayerId,
  phase,
  resolution,
  presence,
  speakingIds,
  voiceIds,
  latestEmojiByUid,
  scoresByPlayerId,
  canInitiateTransfer = false,
  onSelectOpponent,
}: OpponentsZoneProps) {
  const opponents = getOpponentsInSeatOrder(players, myId);
  const compactMode = opponents.length >= 5;

  return (
    <section
      aria-label="Senarai Lawan"
      className="w-full shrink-0 px-2.5 pt-1.5 pb-1 z-10"
    >
      <div
        className={[
          'max-w-2xl mx-auto grid gap-1.5',
          opponents.length === 1
            ? 'grid-cols-1 max-w-[180px]'
            : opponents.length === 2
              ? 'grid-cols-2 max-w-xs'
              : opponents.length === 3
                ? 'grid-cols-3'
                : opponents.length === 4
                  ? 'grid-cols-4'
                  : opponents.length <= 6
                    ? 'grid-cols-3 sm:grid-cols-6'
                    : opponents.length === 7
                      ? 'grid-cols-4 sm:grid-cols-7'
                      : 'grid-cols-4 sm:grid-cols-4 md:grid-cols-8',
        ].join(' ')}
      >
        {opponents.map((opp) => {
          const isTurn = phase === 'playing' && currentTurnPlayerId === opp.id;
          const isSafe = opp.status === 'safe';
          const isKabin = opp.status === 'kabin';
          const isOffline = Boolean(presence && opp.isHuman && presence[opp.id] === false);
          const isSpeaking = Boolean(speakingIds?.has(opp.id));
          const inVoice = Boolean(voiceIds?.has(opp.id));
          const isPickingUp =
            phase === 'round_resolving' &&
            resolution?.type === 'cut' &&
            resolution.pickupPlayerId === opp.id;

          const fanCount = Math.min(opp.hand.length, compactMode ? 3 : 4);
          const angles = FAN_ROTATIONS[fanCount] ?? [];
          const clickable = Boolean(
            canInitiateTransfer && onSelectOpponent && opp.status === 'active'
          );

          const chipClasses = [
            'relative flex items-center gap-1.5 rounded-xl border transition-all duration-200 text-left w-full',
            compactMode ? 'px-1.5 py-1' : 'px-2 py-1.5',
            clickable ? 'cursor-pointer hover:border-amber-300/70 active:scale-[0.98]' : '',
            isPickingUp
              ? 'bg-rose-950/85 border-rose-400 ring-2 ring-rose-400/60 shadow-[0_0_16px_rgba(244,63,94,0.35)]'
              : isTurn
                ? 'bg-emerald-900/90 border-amber-400 ring-2 ring-amber-400/60 shadow-[0_0_16px_rgba(251,191,36,0.3)]'
                : isSafe
                  ? 'bg-emerald-950/45 border-emerald-400/20 opacity-75'
                  : isKabin
                    ? 'bg-rose-950/75 border-rose-400/50'
                    : 'bg-emerald-950/60 border-emerald-400/15',
          ].join(' ');

          const chipContent = (
            <>
              {/* Avatar Initial with speaking ring */}
              <div
                style={{ backgroundColor: opp.avatarColor }}
                className={[
                  'relative rounded-full flex items-center justify-center font-black text-slate-950 shrink-0 shadow-sm transition-shadow',
                  compactMode ? 'w-6 h-6 text-[11px]' : 'w-7 h-7 text-xs',
                  isSpeaking
                    ? 'ring-2 ring-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)] animate-pulse'
                    : '',
                ].join(' ')}
              >
                {opp.name.charAt(0).toUpperCase()}
              </div>

              {/* Name & Status / Mini CardBack Fan */}
              <div className="min-w-0 flex-1 leading-tight">
                <div className="flex items-center gap-1 min-w-0">
                  <span
                    className={[
                      'font-bold truncate text-white',
                      compactMode ? 'text-[10px]' : 'text-xs',
                    ].join(' ')}
                  >
                    {opp.name}
                  </span>
                  {!opp.isHuman && (
                    <Bot className="w-2.5 h-2.5 text-emerald-300/75 shrink-0" />
                  )}
                  {inVoice && (
                    <Headphones
                      className={[
                        'w-2.5 h-2.5 shrink-0',
                        isSpeaking ? 'text-emerald-300' : 'text-emerald-200/70',
                      ].join(' ')}
                    />
                  )}
                  {clickable && (
                    <ArrowLeftRight className="w-2.5 h-2.5 text-amber-300/75 shrink-0 ml-auto" />
                  )}
                </div>

                {isOffline ? (
                  <span className="inline-block mt-0.5 px-1.5 py-[1px] rounded bg-slate-700/80 text-slate-200 text-[9px] font-bold">
                    Luar talian
                  </span>
                ) : isSafe ? (
                  <div className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-300">
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                    <span>Selamat #{opp.safeOrder}</span>
                  </div>
                ) : isKabin ? (
                  <div className="inline-flex items-center gap-0.5 text-[10px] font-black text-rose-300">
                    <Flame className="w-3 h-3 shrink-0" />
                    <span>KALAH!</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1 mt-0.5">
                    {fanCount > 0 && (
                      <div className="flex items-center pl-0.5 shrink-0 -space-x-2">
                        {angles.map((deg, idx) => (
                          <div
                            key={idx}
                            style={{ transform: `rotate(${deg}deg)` }}
                            className="origin-bottom"
                          >
                            <CardBack
                              className={
                                compactMode
                                  ? 'w-2.5 h-3.5 rounded-[2px]'
                                  : 'w-3.5 h-5 rounded-[3px]'
                              }
                            />
                          </div>
                        ))}
                      </div>
                    )}
                    <span className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded bg-emerald-900/90 border border-emerald-300/20 text-[10px] font-extrabold text-amber-200">
                      {opp.hand.length}
                    </span>
                    {scoresByPlayerId?.[opp.id] && scoresByPlayerId[opp.id].games > 0 && !compactMode && (
                      <span className="text-[9px] font-bold text-emerald-200/75 whitespace-nowrap">
                        {scoresByPlayerId[opp.id].wins}M·{scoresByPlayerId[opp.id].losses}K
                      </span>
                    )}
                    {isTurn && (
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                    )}
                  </div>
                )}
              </div>

              {/* Pickup indicator badge */}
              {isPickingUp && resolution?.type === 'cut' && (
                <span className="absolute -top-2 -right-1 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black shadow">
                  +{resolution.pickupCount}
                </span>
              )}

              {/* Live Emoji Reaction Pop */}
              {latestEmojiByUid?.[opp.id] && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-3 -left-1 z-30 text-lg leading-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)] animate-bounce"
                >
                  {latestEmojiByUid[opp.id]}
                </span>
              )}
            </>
          );

          return clickable ? (
            <button
              key={opp.id}
              type="button"
              onClick={() => onSelectOpponent!(opp.id)}
              title={`Minta atau offer semua kad kepada ${opp.name}`}
              className={chipClasses}
            >
              {chipContent}
            </button>
          ) : (
            <div key={opp.id} className={chipClasses}>
              {chipContent}
            </div>
          );
        })}
      </div>
    </section>
  );
}
