import { AnimatePresence, motion } from 'framer-motion';
import { Smile } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export const QUICK_EMOJIS = [
  '😂', '🤣', '🔥', '😭', '💀',
  '😱', '😎', '😏', '👏', '🙌',
  '🤡', '😈', '😡', '🤬', '🥵',
  '🥶', '🤯', '🤔', '👀', '🫣',
  '🙏', '🫡', '🤝', '👍', '👎',
  '💯', '🎉', '❤️',
] as const;

export interface EmojiBurst {
  id: string;
  uid: string;
  name: string;
  emoji: string;
  ts: number;
}

interface EmojiPickerButtonProps {
  onSend: (emoji: string) => void;
  compact?: boolean;
  align?: 'right' | 'left';
}

export function EmojiPickerButton({
  onSend,
  compact = false,
  align = 'right',
}: EmojiPickerButtonProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Hantar Emoji"
        title="Hantar Emoji"
        className={[
          'rounded-full bg-emerald-950/85 hover:bg-emerald-900 border border-amber-400/45 text-amber-300 shadow-lg flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer',
          compact ? 'w-9 h-9' : 'h-8 px-2.5 text-[11px] font-bold',
        ].join(' ')}
      >
        <Smile className="w-4 h-4 shrink-0" />
        {!compact && <span>Emoji</span>}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.88, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.88, y: 6 }}
            transition={{ duration: 0.14 }}
            className={[
              'absolute bottom-11 z-40 w-[252px] max-w-[calc(100vw-24px)] max-h-[216px] overflow-y-auto rounded-2xl bg-emerald-950/95 backdrop-blur-md border border-emerald-300/35 p-2 shadow-[0_14px_34px_rgba(0,0,0,0.55)] grid grid-cols-5 gap-1.5',
              align === 'right' ? 'right-0' : 'left-0',
            ].join(' ')}
          >
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                aria-label={`Emoji ${emoji}`}
                onClick={() => {
                  onSend(emoji);
                  setOpen(false);
                }}
                className="h-9 rounded-xl bg-emerald-900/55 hover:bg-emerald-800/80 active:scale-90 text-xl flex items-center justify-center transition cursor-pointer"
              >
                {emoji}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function EmojiFloatingFeed({ bursts }: { bursts: readonly EmojiBurst[] }) {
  const visible = bursts.slice(-5);
  if (visible.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-20 z-40 flex flex-col items-center gap-1.5 px-4"
    >
      <AnimatePresence initial={false}>
        {visible.map((burst) => (
          <motion.div
            key={burst.id}
            initial={{ opacity: 0, y: 18, scale: 0.7 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -22, scale: 0.85 }}
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/90 border border-amber-300/45 shadow-[0_10px_28px_rgba(0,0,0,0.45)]"
          >
            <span className="text-xl leading-none">{burst.emoji}</span>
            <span className="text-xs font-extrabold text-amber-200 max-w-[140px] truncate">
              {burst.name}
            </span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
