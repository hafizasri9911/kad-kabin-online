import { AnimatePresence, motion } from 'framer-motion';
import { MessageSquare, Send, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '../online/roomApi';

const QUICK_CHAT_PHRASES = [
  'Jangan kabin!',
  'Tukar kad?',
  'Sabar jap',
  'Mantap!',
  'GG!',
] as const;

interface ChatDrawerProps {
  open: boolean;
  messages: readonly ChatMessage[];
  myId: string;
  onSend: (text: string) => void;
  onClose: () => void;
}

function formatChatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('ms-MY', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return '';
  }
}

export function ChatDrawer({
  open,
  messages,
  myId,
  onSend,
  onClose,
}: ChatDrawerProps) {
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [open, messages.length]);

  const submitText = (raw: string) => {
    const cleaned = raw.trim();
    if (!cleaned) return;
    onSend(cleaned);
    setDraft('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitText(draft);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Sembang Bilik"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[76dvh] rounded-t-3xl sm:rounded-3xl bg-emerald-950 border border-emerald-400/25 shadow-2xl flex flex-col overflow-hidden pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-emerald-400/15 shrink-0">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-amber-300 shrink-0" />
                <div>
                  <h2 className="text-sm font-black text-white">Sembang Bilik</h2>
                  <p className="text-[10px] text-emerald-200/70">
                    Mesej terus kepada semua pemain dalam bilik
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

            {/* Messages Feed */}
            <div className="flex-1 min-h-[160px] overflow-y-auto px-3.5 py-3 space-y-2">
              {messages.length === 0 ? (
                <div className="h-full flex items-center justify-center py-8 text-center">
                  <p className="text-xs text-emerald-200/55">
                    Belum ada mesej — mulakan sembang atau tekan balasan pantas di bawah.
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.uid === myId;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      {!isMine && (
                        <div className="flex items-center gap-1.5 mb-0.5 px-1">
                          <span
                            style={{ backgroundColor: msg.avatarColor }}
                            className="w-3.5 h-3.5 rounded-full text-[8px] font-black text-slate-950 flex items-center justify-center"
                          >
                            {msg.name.charAt(0).toUpperCase()}
                          </span>
                          <span className="text-[10px] font-bold text-emerald-200/80">
                            {msg.name}
                          </span>
                        </div>
                      )}
                      <div
                        className={[
                          'max-w-[82%] rounded-2xl px-3 py-1.5 text-xs leading-snug break-words shadow-sm',
                          isMine
                            ? 'bg-amber-400 text-slate-950 font-semibold rounded-tr-sm'
                            : 'bg-emerald-900/80 border border-emerald-400/20 text-emerald-50 rounded-tl-sm',
                        ].join(' ')}
                      >
                        <span>{msg.text}</span>
                        <span
                          className={[
                            'ml-2 text-[9px] font-medium whitespace-nowrap',
                            isMine ? 'text-slate-800/70' : 'text-emerald-200/55',
                          ].join(' ')}
                        >
                          {formatChatTime(msg.ts)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            {/* Quick Reply Chips */}
            <div className="px-3 pb-2 flex items-center gap-1.5 overflow-x-auto shrink-0 no-scrollbar">
              {QUICK_CHAT_PHRASES.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={() => submitText(phrase)}
                  className="px-2.5 py-1 rounded-full bg-emerald-900/70 hover:bg-emerald-800 border border-emerald-400/25 text-[11px] font-bold text-emerald-100 whitespace-nowrap shrink-0 active:scale-95 transition cursor-pointer"
                >
                  {phrase}
                </button>
              ))}
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSubmit}
              className="px-3 pb-2.5 pt-1 flex items-center gap-2 border-t border-emerald-400/10 shrink-0"
            >
              <input
                type="text"
                maxLength={160}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Tulis mesej..."
                aria-label="Tulis mesej"
                className="flex-1 h-10 rounded-xl bg-emerald-900/65 border border-emerald-400/30 px-3 text-xs font-medium text-white placeholder:text-emerald-200/40 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <button
                type="submit"
                disabled={draft.trim().length === 0}
                aria-label="Hantar mesej"
                className="h-10 px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 transition active:scale-95 cursor-pointer disabled:opacity-40 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Hantar</span>
              </button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
