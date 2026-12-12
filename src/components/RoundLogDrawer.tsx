import { AnimatePresence, motion } from 'framer-motion';
import { ScrollText, X } from 'lucide-react';
import type { LogEntry } from '../engine/types';

interface RoundLogDrawerProps {
  open: boolean;
  logs: readonly LogEntry[];
  onClose: () => void;
}

const BADGE_STYLE: Record<LogEntry['type'], string> = {
  potong: 'border-l-rose-500 bg-rose-950/45 text-rose-100',
  safe: 'border-l-emerald-400 bg-emerald-900/45 text-emerald-100',
  kabin: 'border-l-amber-400 bg-rose-950/65 text-amber-200 font-bold',
  burn: 'border-l-sky-400 bg-emerald-900/35 text-sky-100',
  transfer: 'border-l-amber-400 bg-amber-950/40 text-amber-100',
  play: 'border-l-emerald-500/40 bg-emerald-900/25 text-emerald-100/85',
  info: 'border-l-amber-300 bg-emerald-900/45 text-amber-100',
};

export function RoundLogDrawer({ open, logs, onClose }: RoundLogDrawerProps) {
  const reversed = [...logs].reverse();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex justify-end"
          onClick={onClose}
        >
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Log Pusingan"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-[86vw] max-w-sm h-full bg-emerald-950 border-l border-emerald-400/20 shadow-2xl flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
          >
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-emerald-400/15">
              <div className="flex items-center gap-2">
                <ScrollText className="w-4 h-4 text-amber-300" />
                <h2 className="text-sm font-black text-white">Log Pusingan</h2>
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-emerald-900/70 text-emerald-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {reversed.map((entry) => (
                <div
                  key={entry.id}
                  className={`rounded-xl border border-emerald-400/10 border-l-4 px-3 py-2 text-xs leading-snug ${BADGE_STYLE[entry.type]}`}
                >
                  <span className="text-[10px] font-bold uppercase tracking-wider opacity-65 block mb-0.5">
                    Pusingan {entry.round}
                  </span>
                  <span>{entry.message}</span>
                </div>
              ))}
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
