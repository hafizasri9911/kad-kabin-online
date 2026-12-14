import { motion } from 'framer-motion';
import { DoorOpen, Eye, Flame, Home, RotateCcw, ShieldCheck, Trophy } from 'lucide-react';
import { formatCard } from '../engine/deck';
import { getRankedResults } from '../engine/rules';
import type { GameState } from '../engine/types';
import type { RoomScoreEntry } from '../online/roomApi';

interface GameOverOverlayProps {
  state: GameState;
  myId: string;
  canRestart: boolean;
  exitLabel?: string;
  scoresByPlayerId?: Record<string, RoomScoreEntry>;
  onPlayAgain?: () => void;
  onReturnToRoomLobby?: () => void;
  onBackToLobby: () => void;
}

export function GameOverOverlay({
  state,
  myId,
  canRestart,
  exitLabel = 'Lobi',
  scoresByPlayerId,
  onPlayAgain,
  onReturnToRoomLobby,
  onBackToLobby,
}: GameOverOverlayProps) {
  const ranked = getRankedResults(state.players);
  const kabinPlayer = ranked.find((p) => p.status === 'kabin');
  const me = state.players.find((p) => p.id === myId);
  const isSpectator = !me;
  const meWon = me?.status === 'safe';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Keputusan Permainan"
        initial={{ scale: 0.9, y: 18 }}
        animate={{ scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 24 }}
        className="w-full max-w-md max-h-[88dvh] rounded-3xl bg-emerald-950 border border-emerald-300/25 shadow-[0_24px_64px_rgba(0,0,0,0.65)] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div
          className={[
            'px-5 py-5 text-center border-b border-emerald-400/15',
            isSpectator || meWon
              ? 'bg-gradient-to-b from-emerald-800/60 to-emerald-950'
              : 'bg-gradient-to-b from-rose-900/60 to-emerald-950',
          ].join(' ')}
        >
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-black/25 border border-white/15 mb-2">
            {isSpectator ? (
              <Eye className="w-6 h-6 text-amber-300" />
            ) : meWon ? (
              <Trophy className="w-6 h-6 text-amber-300" />
            ) : (
              <Flame className="w-6 h-6 text-rose-400" />
            )}
          </div>
          <h2 className="text-2xl font-black text-white tracking-tight">
            {isSpectator
              ? 'Permainan Tamat'
              : meWon
                ? 'Anda Selamat'
                : 'Anda Kalah'}
          </h2>
          <p className="text-xs text-emerald-100/80 mt-1">
            {isSpectator
              ? `${kabinPlayer?.name ?? 'Pemain'} KALAH! Anda sudah berada dalam bilik & akan ikut bermain selepas ini.`
              : kabinPlayer
                ? kabinPlayer.hand.length > 0
                  ? `${kabinPlayer.name} ialah pemain terakhir memegang kad (${kabinPlayer.hand.length} kad).`
                  : `${kabinPlayer.name} ialah pemain terakhir menamatkan giliran.`
                : 'Permainan tamat.'}
          </p>

          {/* Summary Stats */}
          <div className="mt-3 flex items-center justify-center gap-3 text-[11px] font-bold">
            <span className="px-2.5 py-1 rounded-full bg-emerald-900/70 text-emerald-100 border border-emerald-400/20">
              {state.roundNumber} Pusingan
            </span>
            <span className="px-2.5 py-1 rounded-full bg-rose-950/70 text-rose-200 border border-rose-400/20">
              {state.totalCuts} Kali Kabin!!
            </span>
          </div>
        </div>

        {/* Ranking Table */}
        <div className="p-4 overflow-y-auto space-y-2 flex-1">
          {ranked.map((player, index) => {
            const isKabin = player.status === 'kabin';
            const isMe = player.id === myId;
            return (
              <div
                key={player.id}
                className={[
                  'flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl border',
                  isKabin
                    ? 'bg-rose-950/75 border-rose-400/50'
                    : isMe
                      ? 'bg-emerald-900/75 border-amber-400/50'
                      : 'bg-emerald-900/40 border-emerald-400/15',
                ].join(' ')}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={[
                      'w-6 h-6 rounded-full flex items-center justify-center text-xs font-black shrink-0',
                      isKabin
                        ? 'bg-rose-600 text-white'
                        : index === 0
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-emerald-800 text-emerald-100',
                    ].join(' ')}
                  >
                    {isKabin ? '!' : index + 1}
                  </span>

                  <div
                    style={{ backgroundColor: player.avatarColor }}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-black text-slate-950 shrink-0"
                  >
                    {player.name.charAt(0).toUpperCase()}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-bold text-white truncate">
                        {player.name} {isMe && '(Anda)'}
                      </p>
                      {scoresByPlayerId?.[player.id] && scoresByPlayerId[player.id].games > 0 && (
                        <span className="px-1.5 py-[1px] rounded bg-black/25 text-[10px] font-bold text-amber-200/90 shrink-0">
                          {scoresByPlayerId[player.id].wins}M·{scoresByPlayerId[player.id].losses}K
                        </span>
                      )}
                    </div>
                    {isKabin && player.hand.length > 0 && (
                      <p className="text-[10px] text-rose-200/80 truncate">
                        Baki: {player.hand.slice(0, 6).map(formatCard).join(' ')}
                        {player.hand.length > 6 ? ` +${player.hand.length - 6}` : ''}
                      </p>
                    )}
                  </div>
                </div>

                {isKabin ? (
                  <span className="px-2.5 py-1 rounded-full bg-rose-600 text-white text-[11px] font-black tracking-wide shrink-0">
                    KALAH!
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-800/80 text-emerald-200 text-[11px] font-bold shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
                    Selamat #{player.safeOrder}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Actions */}
        {canRestart && onReturnToRoomLobby && onPlayAgain ? (
          <div className="p-4 pt-2 border-t border-emerald-400/15 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onReturnToRoomLobby}
                className="h-11 px-3 rounded-xl bg-emerald-800/85 hover:bg-emerald-700 border border-emerald-300/35 text-emerald-50 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <DoorOpen className="w-4 h-4 shrink-0" />
                <span>Kembali ke Lobi Bilik</span>
              </button>

              <button
                type="button"
                onClick={onPlayAgain}
                className="h-11 px-3 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-[0_8px_20px_rgba(245,158,11,0.35)] hover:brightness-105 active:scale-[0.98] transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Main Semula</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onBackToLobby}
              className="w-full py-1.5 text-[11px] font-semibold text-emerald-200/70 hover:text-rose-200 transition cursor-pointer"
            >
              Keluar dari Bilik Ini
            </button>
          </div>
        ) : !canRestart && exitLabel === 'Keluar Bilik' ? (
          <div className="p-4 pt-2 border-t border-emerald-400/15 flex flex-wrap items-center gap-2">
            <div className="flex-1 min-w-[180px] min-h-[2.75rem] py-1.5 px-3 rounded-xl bg-emerald-900/45 border border-emerald-400/20 text-emerald-100/90 font-semibold text-[11px] flex items-center justify-center text-center leading-snug">
              Kekal di sini untuk main semula dalam lobi yang sama — menunggu hos...
            </div>
            <button
              type="button"
              onClick={onBackToLobby}
              className="h-11 px-3 rounded-xl bg-rose-950/60 hover:bg-rose-900/75 border border-rose-400/30 text-rose-100 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <Home className="w-4 h-4" />
              <span>{exitLabel}</span>
            </button>
          </div>
        ) : (
          <div className="p-4 pt-2 border-t border-emerald-400/15 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onBackToLobby}
              className="h-11 px-3 rounded-xl bg-emerald-900/70 hover:bg-emerald-800/80 border border-emerald-400/20 text-emerald-100 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <Home className="w-4 h-4" />
              <span>{exitLabel}</span>
            </button>

            {canRestart && onPlayAgain ? (
              <button
                type="button"
                onClick={onPlayAgain}
                className="flex-1 min-w-[140px] h-11 px-3 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-[0_8px_20px_rgba(245,158,11,0.35)] hover:brightness-105 active:scale-[0.98] transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Main Semula</span>
              </button>
            ) : (
              <div className="flex-1 min-w-[160px] h-11 rounded-xl bg-emerald-900/40 border border-emerald-400/15 text-emerald-200/80 font-semibold text-xs flex items-center justify-center px-3 text-center">
                Menunggu host mulakan semula...
              </div>
            )}
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
