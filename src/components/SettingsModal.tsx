import { AnimatePresence, motion } from 'framer-motion';
import { Bot, Check, Volume2, VolumeX, X } from 'lucide-react';
import {
  BOT_DIFFICULTY_OPTIONS,
  CARD_BACK_OPTIONS,
  useSettings,
} from '../game/settings';
import { CardBack } from './CardBack';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const {
    cardBack,
    setCardBack,
    botDifficulty,
    setBotDifficulty,
    soundEnabled,
    toggleSound,
  } = useSettings();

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
            aria-label="Tetapan Permainan"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[86dvh] rounded-t-3xl sm:rounded-3xl bg-emerald-950 border border-emerald-400/25 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-emerald-400/15">
              <div>
                <h2 className="text-lg font-black text-white">Tetapan</h2>
                <p className="text-xs text-emerald-200/75">Corak belakang kad &amp; audio</p>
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

            <div className="p-5 overflow-y-auto space-y-5">
              {/* Card Back Selector */}
              <div>
                <h3 className="font-extrabold text-amber-300 text-xs uppercase tracking-wider mb-3">
                  Corak Belakang Kad
                </h3>
                <div className="grid grid-cols-3 gap-2.5">
                  {CARD_BACK_OPTIONS.map((option) => {
                    const selected = cardBack === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setCardBack(option.id)}
                        className={[
                          'relative flex flex-col items-center gap-1.5 p-2.5 rounded-2xl border transition cursor-pointer',
                          selected
                            ? 'bg-emerald-900/80 border-amber-400 ring-2 ring-amber-400/60'
                            : 'bg-emerald-900/35 border-emerald-400/15 hover:bg-emerald-900/60',
                        ].join(' ')}
                      >
                        {selected && (
                          <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </span>
                        )}
                        <CardBack design={option.id} className="w-12 h-[68px] rounded-lg" />
                        <span className="text-[11px] font-bold text-emerald-50 text-center leading-tight">
                          {option.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bot AI Difficulty */}
              <div>
                <h3 className="font-extrabold text-amber-300 text-xs uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                  <Bot className="w-3.5 h-3.5" />
                  Tahap Kepintaran Bot (AI)
                </h3>
                <div className="space-y-1.5">
                  {BOT_DIFFICULTY_OPTIONS.map((opt) => {
                    const active = botDifficulty === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBotDifficulty(opt.id)}
                        className={[
                          'w-full text-left px-3 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer',
                          active
                            ? 'bg-emerald-900/85 border-amber-400 ring-1 ring-amber-400/70'
                            : 'bg-emerald-900/35 border-emerald-400/15 hover:bg-emerald-900/60',
                        ].join(' ')}
                      >
                        <div className="min-w-0">
                          <p
                            className={[
                              'text-xs font-black',
                              active ? 'text-amber-300' : 'text-white',
                            ].join(' ')}
                          >
                            {opt.label}
                          </p>
                          <p className="text-[11px] text-emerald-200/75 leading-snug">
                            {opt.desc}
                          </p>
                        </div>
                        {active && (
                          <span className="w-5 h-5 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sound Toggle */}
              <div className="flex items-center justify-between rounded-2xl bg-emerald-900/45 border border-emerald-400/15 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  {soundEnabled ? (
                    <Volume2 className="w-5 h-5 text-amber-300" />
                  ) : (
                    <VolumeX className="w-5 h-5 text-emerald-200/50" />
                  )}
                  <div>
                    <p className="text-sm font-bold text-white">Kesan Bunyi Kad</p>
                    <p className="text-[11px] text-emerald-200/70">
                      Bunyi kocok, letak kad, Kabin!! &amp; giliran
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={toggleSound}
                  className={[
                    'px-3.5 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer',
                    soundEnabled
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-emerald-950/70 text-emerald-200 border-emerald-400/25',
                  ].join(' ')}
                >
                  {soundEnabled ? 'Hidup' : 'Mati'}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
