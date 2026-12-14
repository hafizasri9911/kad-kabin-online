import { AnimatePresence, motion } from 'framer-motion';
import { Flame, Trophy, X } from 'lucide-react';
import type { RoomScoreboard, RoomScoreEntry } from '../online/roomApi';

interface ScoreboardModalProps {
  open: boolean;
  scoreboard: RoomScoreboard | null;
  onClose: () => void;
}

export function ScoreboardModal({ open, scoreboard, onClose }: ScoreboardModalProps) {
  const entries: RoomScoreEntry[] = Object.values(scoreboard?.entries ?? {}).sort(
    (a, b) =>
      b.wins - a.wins ||
      b.firsts - a.firsts ||
      a.losses - b.losses ||
      a.name.localeCompare(b.name)
  );

  const topWinner =
    entries.length > 0 && entries[0].wins > 0 ? entries[0] : null;
  const sortedByLosses = [...entries].sort(
    (a, b) => b.losses - a.losses || a.wins - b.wins
  );
  const topLoser =
    sortedByLosses.length > 0 && sortedByLosses[0].losses > 0 ? sortedByLosses[0] : null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Rekod Menang & Kalah"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[82dvh] rounded-t-3xl sm:rounded-3xl bg-emerald-950 border border-emerald-400/25 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-emerald-400/15">
              <div className="flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-300 shrink-0" />
                <div>
                  <h2 className="text-base font-black text-white">Rekod Sesi Semasa</h2>
                  <p className="text-[11px] text-emerald-200/75">
                    Statistik menang &amp; kalah dikira secara langsung
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-emerald-900/70 hover:bg-emerald-800 text-emerald-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3">
              {entries.length === 0 ? (
                <div className="py-8 text-center text-xs text-emerald-200/70">
                  Belum ada pusingan tamat — rekod menang &amp; kalah akan dipaparkan selepas permainan pertama selesai.
                </div>
              ) : (
                <>
                  {/* Highlight Cards: Most Wins & Most Losses */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-2xl bg-emerald-900/55 border border-emerald-300/25 p-3">
                      <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                        <Trophy className="w-3 h-3" />
                        <span>Paling Menang</span>
                      </div>
                      {topWinner ? (
                        <div className="mt-1">
                          <p className="text-sm font-black text-white truncate">
                            {topWinner.name}
                          </p>
                          <p className="text-[11px] font-bold text-emerald-300">
                            {topWinner.wins} Menang ({topWinner.firsts}× #1)
                          </p>
                        </div>
                      ) : (
                        <p className="mt-1 text-xs text-emerald-200/60">—</p>
                      )}
                    </div>

                    <div className="rounded-2xl bg-rose-950/60 border border-rose-400/30 p-3">
                      <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-rose-300">
                        <Flame className="w-3 h-3" />
                        <span>Paling Kalah</span>
                      </div>
                      {topLoser ? (
                        <div className="mt-1">
                          <p className="text-sm font-black text-white truncate">
                            {topLoser.name}
                          </p>
                          <p className="text-[11px] font-bold text-rose-300">
                            {topLoser.losses} Kalah / {topLoser.games} Main
                          </p>
                        </div>
                      ) : (
                        <p className="mt-1 text-xs text-emerald-200/60">—</p>
                      )}
                    </div>
                  </div>

                  {/* Full Table */}
                  <div className="space-y-1.5">
                    {entries.map((entry, idx) => (
                      <div
                        key={entry.key}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-emerald-900/40 border border-emerald-400/15"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-5 text-center text-[11px] font-black text-emerald-200/70">
                            {idx + 1}
                          </span>
                          <div
                            style={{ backgroundColor: entry.avatarColor }}
                            className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-black text-slate-950 shrink-0"
                          >
                            {entry.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">
                              {entry.name}
                            </p>
                            <p className="text-[10px] text-emerald-200/65">
                              {entry.games} Permainan
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-extrabold">
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-800/80 text-emerald-200 border border-emerald-400/20">
                            {entry.wins}M
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-rose-950/80 text-rose-200 border border-rose-400/25">
                            {entry.losses}K
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
