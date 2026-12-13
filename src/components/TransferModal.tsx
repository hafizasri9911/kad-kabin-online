import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDownToLine, ArrowUpFromLine, Check, Handshake, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PendingTransfer, Player, TransferMode } from '../engine/types';

interface TransferModalProps {
  open: boolean;
  initialTargetId: string | null;
  players: readonly Player[];
  myId: string;
  pendingTransfer: PendingTransfer | null;
  onClosePicker: () => void;
  onRequestTransfer: (targetId: string, mode: TransferMode) => void;
  onRespondTransfer: (accept: boolean) => void;
  onCancelTransfer: () => void;
}

export function TransferModal({
  open,
  initialTargetId,
  players,
  myId,
  pendingTransfer,
  onClosePicker,
  onRequestTransfer,
  onRespondTransfer,
  onCancelTransfer,
}: TransferModalProps) {
  const me = players.find((p) => p.id === myId) ?? null;
  const activeOpponents = players.filter((p) => p.id !== myId && p.status === 'active');

  const [selectedTargetId, setSelectedTargetId] = useState<string>('');
  const [confirmMode, setConfirmMode] = useState<TransferMode | null>(null);

  useEffect(() => {
    setConfirmMode(null);
    if (!open) return;
    if (initialTargetId && activeOpponents.some((o) => o.id === initialTargetId)) {
      setSelectedTargetId(initialTargetId);
      return;
    }
    const withCards = activeOpponents.find((o) => o.hand.length > 0);
    setSelectedTargetId(withCards?.id ?? activeOpponents[0]?.id ?? '');
  }, [open, initialTargetId, players, myId]);

  useEffect(() => {
    setConfirmMode(null);
  }, [selectedTargetId, pendingTransfer?.id]);

  const target = activeOpponents.find((o) => o.id === selectedTargetId) ?? activeOpponents[0] ?? null;

  // 1. Incoming confirmation prompt for the target player
  if (pendingTransfer && pendingTransfer.targetId === myId) {
    const initiator = players.find((p) => p.id === pendingTransfer.initiatorId);
    const initiatorName = initiator?.name ?? 'Pemain';
    const isTake = pendingTransfer.mode === 'take';

    return (
      <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Tawaran Kad"
          initial={{ scale: 0.9, y: 12, opacity: 0 }}
          animate={{ scale: 1, y: 0, opacity: 1 }}
          className="w-full max-w-sm rounded-3xl bg-emerald-950 border-2 border-amber-400/70 shadow-[0_24px_60px_rgba(0,0,0,0.65)] p-5 space-y-4 text-center"
        >
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-400/40 mx-auto">
            <Handshake className="w-6 h-6 text-amber-300" />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-lg font-black text-white">
              {isTake ? 'Benarkan Ambil Kad?' : 'Ingin Ambil Kad?'}
            </h2>
            <p className="text-sm text-emerald-100 leading-relaxed">
              {isTake ? (
                <>
                  <span className="font-black text-amber-300">{initiatorName}</span> ingin ambil semua{' '}
                  <span className="font-black text-white">{pendingTransfer.cardCount} kad</span> anda. Benarkan ambil semua kad ini?
                </>
              ) : (
                <>
                  <span className="font-black text-amber-300">{initiatorName}</span> offer semua{' '}
                  <span className="font-black text-white">{pendingTransfer.cardCount} kad</span> dia kepada anda. Adakah anda ingin ambil semua kad ini?
                </>
              )}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onRespondTransfer(false)}
              className="h-11 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-400/40 text-rose-100 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>Tidak</span>
            </button>

            <button
              type="button"
              onClick={() => onRespondTransfer(true)}
              className="h-11 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-lg cursor-pointer"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>{isTake ? 'Ya, Bagi' : 'Ya, Ambil'}</span>
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  // 2. Waiting / Observer banner while a transfer request is pending for another player
  if (pendingTransfer) {
    const initiator = players.find((p) => p.id === pendingTransfer.initiatorId);
    const pendingTarget = players.find((p) => p.id === pendingTransfer.targetId);
    const isInitiator = pendingTransfer.initiatorId === myId;

    return (
      <div className="fixed inset-x-0 top-14 z-40 flex justify-center px-3 pointer-events-none">
        <div className="pointer-events-auto inline-flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-emerald-950/95 border border-amber-400/50 shadow-xl text-xs font-bold text-amber-100">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping shrink-0" />
          <span>
            {isInitiator
              ? `Menunggu jawapan ${pendingTarget?.name ?? 'pemain'}...`
              : `${initiator?.name ?? 'Pemain'} ↔ ${pendingTarget?.name ?? 'Pemain'} (tawaran kad)...`}
          </span>
          {isInitiator && (
            <button
              type="button"
              onClick={onCancelTransfer}
              className="px-2 py-0.5 rounded-lg bg-rose-600/85 hover:bg-rose-500 text-white text-[11px] font-black cursor-pointer"
            >
              Batal
            </button>
          )}
        </div>
      </div>
    );
  }

  // 3. Initiate Picker Dialog
  return (
    <AnimatePresence>
      {open && me && target && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={onClosePicker}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Ambil atau Offer Semua Kad"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-emerald-950 border border-emerald-400/25 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-emerald-400/15">
              <div>
                <h2 className="text-base font-black text-white">Ambil / Offer Semua Kad</h2>
                <p className="text-[11px] text-emerald-200/75">
                  Pilih pemain &amp; hantar permintaan (perlu persetujuan).
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={onClosePicker}
                className="w-8 h-8 rounded-full bg-emerald-900/70 hover:bg-emerald-800 text-emerald-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              {confirmMode !== null ? (
                <div className="space-y-4 py-1 text-center">
                  <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-400/40 mx-auto">
                    <Handshake className="w-6 h-6 text-amber-300" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-base font-black text-white">
                      {confirmMode === 'take' ? 'Ingin Ambil Kad?' : 'Ingin Offer Kad?'}
                    </h3>
                    <p className="text-sm text-emerald-100 leading-relaxed">
                      {confirmMode === 'take' ? (
                        <>
                          Adakah anda pasti ingin ambil semua{' '}
                          <span className="font-black text-white">{target.hand.length} kad</span> daripada{' '}
                          <span className="font-black text-amber-300">{target.name}</span>?
                        </>
                      ) : (
                        <>
                          Adakah anda pasti ingin offer semua{' '}
                          <span className="font-black text-white">{me.hand.length} kad</span> anda kepada{' '}
                          <span className="font-black text-amber-300">{target.name}</span>?
                        </>
                      )}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setConfirmMode(null)}
                      className="h-11 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-400/40 text-rose-100 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                      <span>Tidak</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onRequestTransfer(target.id, confirmMode);
                        setConfirmMode(null);
                        onClosePicker();
                      }}
                      className="h-11 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-lg cursor-pointer"
                    >
                      <Check className="w-4 h-4 stroke-[3]" />
                      <span>{confirmMode === 'take' ? 'Ya, Ambil' : 'Ya, Offer'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Target player pills */}
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/75 mb-2">
                      Pilih Pemain
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {activeOpponents.map((opp) => {
                        const active = opp.id === target.id;
                        return (
                          <button
                            key={opp.id}
                            type="button"
                            onClick={() => setSelectedTargetId(opp.id)}
                            className={[
                              'px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer',
                              active
                                ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                                : 'bg-emerald-900/60 text-emerald-100 border-emerald-400/20 hover:bg-emerald-800/70',
                            ].join(' ')}
                          >
                            <span
                              style={{ backgroundColor: opp.avatarColor }}
                              className="w-4 h-4 rounded-full text-[9px] font-black text-slate-950 flex items-center justify-center"
                            >
                              {opp.name.charAt(0).toUpperCase()}
                            </span>
                            <span>{opp.name}</span>
                            <span className="opacity-75">({opp.hand.length})</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Action options */}
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      disabled={target.hand.length === 0}
                      onClick={() => setConfirmMode('take')}
                      className="w-full px-4 py-3 rounded-2xl bg-emerald-800/80 hover:bg-emerald-700/85 border border-emerald-300/30 text-white font-bold text-xs flex items-center justify-between gap-2 transition cursor-pointer disabled:opacity-40"
                    >
                      <span className="flex items-center gap-2 text-left">
                        <ArrowDownToLine className="w-4 h-4 text-amber-300 shrink-0" />
                        <span>
                          Minta Ambil Semua Kad {target.name} ({target.hand.length} kad)
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={me.hand.length === 0}
                      onClick={() => setConfirmMode('offer')}
                      className="w-full px-4 py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-black text-xs flex items-center justify-between gap-2 shadow-lg transition cursor-pointer disabled:opacity-40"
                    >
                      <span className="flex items-center gap-2 text-left">
                        <ArrowUpFromLine className="w-4 h-4 shrink-0" />
                        <span>
                          Offer Semua Kad Saya kepada {target.name} ({me.hand.length} kad)
                        </span>
                      </span>
                    </button>
                  </div>

                  <p className="text-[11px] text-emerald-200/70 leading-snug">
                    Nota: Pemain yang menyerahkan semua kadnya terus diisytiharkan <span className="font-bold text-emerald-300">Selamat!</span> (melainkan dia sedang memegang kad tertinggi di meja pada pusingan ini).
                  </p>
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
