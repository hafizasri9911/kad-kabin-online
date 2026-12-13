import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { BookOpen, Globe, Play, RotateCcw, RotateCw, Settings, Spade, Users } from 'lucide-react';
import { BOT_DIFFICULTY_OPTIONS, useSettings } from '../game/settings';
import { isFirebaseConfigured } from '../online/config';

interface MainMenuProps {
  playerName: string;
  totalPlayers: number;
  onChangeName: (name: string) => void;
  onChangePlayers: (count: number) => void;
  onStartSolo: () => void;
  onOpenOnline: () => void;
  onOpenRules: () => void;
  onOpenSettings: () => void;
}

const PLAYER_OPTIONS = [3, 4, 5, 6, 7, 8];

export function MainMenu({
  playerName,
  totalPlayers,
  onChangeName,
  onChangePlayers,
  onStartSolo,
  onOpenOnline,
  onOpenRules,
  onOpenSettings,
}: MainMenuProps) {
  const { botDifficulty, turnDirection, setTurnDirection } = useSettings();
  const [nameError, setNameError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const botLabel =
    BOT_DIFFICULTY_OPTIONS.find((o) => o.id === botDifficulty)?.label ?? 'Medium';

  const handleActionWithName = (cb: () => void) => {
    if (playerName.trim().length === 0) {
      setNameError('Sila masukkan nama anda dahulu sebelum bermain.');
      nameInputRef.current?.focus();
      return;
    }
    setNameError(null);
    cb();
  };
  return (
    <div className="felt-surface min-h-[100dvh] w-full flex flex-col items-center justify-between px-4 py-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-y-auto">
      <div className="w-full max-w-md flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-950/65 hover:bg-emerald-900/80 border border-emerald-400/25 text-emerald-100 text-xs font-semibold transition cursor-pointer"
        >
          <Settings className="w-3.5 h-3.5 text-emerald-200" />
          Tetapan
        </button>
        <button
          type="button"
          onClick={onOpenRules}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-950/65 hover:bg-emerald-900/80 border border-emerald-400/25 text-emerald-100 text-xs font-semibold transition cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5 text-amber-300" />
          Peraturan
        </button>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="w-full max-w-md my-auto py-3 space-y-4"
      >
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <div className="relative mb-2.5">
            <div className="w-15 h-21 rounded-2xl bg-[#fffdf8] border-2 border-amber-400 shadow-[0_12px_32px_rgba(0,0,0,0.45)] flex flex-col items-center justify-center -rotate-6">
              <span className="text-xs font-black text-slate-900 self-start pl-2 leading-none">A</span>
              <Spade className="w-6 h-6 text-slate-900 fill-slate-900 my-0.5" />
              <span className="text-[9px] font-bold text-amber-600 tracking-wider">KABIN</span>
            </div>
          </div>

          <h1 className="text-4xl font-black tracking-tight text-white drop-shadow-sm">
            KABIN
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-emerald-100/80 max-w-xs">
            Permainan kad klasik Malaysia — elak daripada menjadi pemain terakhir memegang kad!
          </p>
        </div>

        {/* Name Card + Solo + Online */}
        <div className="rounded-3xl bg-emerald-950/75 backdrop-blur-md border border-emerald-300/20 p-4 sm:p-5 shadow-[0_20px_50px_rgba(0,0,0,0.45)] space-y-4">
          {/* Player Name */}
          <div>
            <label
              htmlFor="player-name"
              className="block text-xs font-bold uppercase tracking-wider text-emerald-200/80 mb-1.5"
            >
              Nama Pemain
            </label>
            <input
              ref={nameInputRef}
              id="player-name"
              type="text"
              maxLength={14}
              value={playerName}
              onChange={(e) => {
                onChangeName(e.target.value);
                if (e.target.value.trim().length > 0 && nameError) {
                  setNameError(null);
                }
              }}
              placeholder="Masukkan nama anda..."
              className={[
                'w-full rounded-xl bg-emerald-900/60 border px-3.5 py-2.5 text-sm font-semibold text-white placeholder:text-emerald-200/40 focus:outline-none focus:ring-2',
                nameError
                  ? 'border-rose-400 focus:ring-rose-400'
                  : 'border-emerald-400/30 focus:ring-amber-400',
              ].join(' ')}
            />
            {nameError && (
              <p className="mt-1.5 text-xs font-bold text-rose-300">{nameError}</p>
            )}
          </div>

          {/* Main Solo Section */}
          <div className="rounded-2xl bg-emerald-900/35 border border-emerald-400/15 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-100">
                <Users className="w-3.5 h-3.5 text-amber-300" />
                Main Solo
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="px-2 py-0.5 rounded-lg bg-emerald-950/75 hover:bg-emerald-900 border border-amber-400/35 text-[10px] font-bold text-amber-300 cursor-pointer"
                >
                  Bot: {botLabel}
                </button>
                <span className="text-[11px] font-semibold text-emerald-200/85">
                  1 Anda + {totalPlayers - 1} Bot
                </span>
              </div>
            </div>

            <div className="grid grid-cols-6 gap-1.5">
              {PLAYER_OPTIONS.map((count) => {
                const active = totalPlayers === count;
                return (
                  <button
                    key={count}
                    type="button"
                    onClick={() => onChangePlayers(count)}
                    className={[
                      'h-10 rounded-xl font-extrabold text-sm transition-all border cursor-pointer',
                      active
                        ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-[0_6px_16px_rgba(251,191,36,0.35)] scale-[1.03]'
                        : 'bg-emerald-900/50 text-emerald-100 border-emerald-400/20 hover:bg-emerald-800/60',
                    ].join(' ')}
                  >
                    {count}
                  </button>
                );
              })}
            </div>

            {/* Arah Pusingan Selector */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setTurnDirection('kanan')}
                className={[
                  'h-9 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer',
                  turnDirection === 'kanan'
                    ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                    : 'bg-emerald-950/60 text-emerald-100 border-emerald-400/20 hover:bg-emerald-900/60',
                ].join(' ')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Mula Kanan</span>
              </button>
              <button
                type="button"
                onClick={() => setTurnDirection('kiri')}
                className={[
                  'h-9 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer',
                  turnDirection === 'kiri'
                    ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                    : 'bg-emerald-950/60 text-emerald-100 border-emerald-400/20 hover:bg-emerald-900/60',
                ].join(' ')}
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Mula Kiri</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleActionWithName(onStartSolo)}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-amber-400 via-amber-400 to-yellow-300 text-slate-950 font-black text-sm tracking-wide shadow-[0_8px_22px_rgba(245,158,11,0.35)] hover:brightness-105 active:scale-[0.98] transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-slate-950" />
              Main Solo vs Bot
            </button>
          </div>

          {/* Main Dengan Kawan (Online) */}
          <div className="space-y-1.5">
            <button
              type="button"
              disabled={!isFirebaseConfigured}
              onClick={() => handleActionWithName(onOpenOnline)}
              className={[
                'w-full h-12 rounded-2xl font-black text-sm tracking-wide border transition flex items-center justify-center gap-2',
                isFirebaseConfigured
                  ? 'bg-emerald-700/80 hover:bg-emerald-600/85 border-emerald-300/40 text-white shadow-[0_8px_22px_rgba(16,185,129,0.28)] active:scale-[0.98] cursor-pointer'
                  : 'bg-emerald-950/50 border-emerald-400/15 text-emerald-200/45 cursor-not-allowed',
              ].join(' ')}
            >
              <Globe className="w-4 h-4" />
              <span>Main Dengan Kawan (Online + Suara)</span>
            </button>

            {!isFirebaseConfigured && (
              <p className="text-[11px] text-amber-200/75 text-center">
                Mod online belum disetup — rujuk <code className="font-mono">DEPLOY.md</code>
              </p>
            )}
          </div>
        </div>
      </motion.div>

      <div className="text-center text-[11px] text-emerald-200/50 space-y-0.5">
        <p>Versi &ldquo;Kabin!!&rdquo; • Boleh pasang ke skrin utama (PWA)</p>
        <p>Pusingan 1 dimulakan oleh pemegang Sakk Spade (A♠) — boleh terus Kabin!! jika tiada Spade!</p>
      </div>
    </div>
  );
}
