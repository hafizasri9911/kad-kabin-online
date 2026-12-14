import { useState, type ReactNode } from 'react';
import { BookOpen, Home, ScrollText, Settings, Trophy, Volume2, VolumeX } from 'lucide-react';
import type { TurnDirection } from '../engine/types';
import { useSettings } from '../game/settings';

interface TopBarProps {
  roundNumber: number;
  turnDirection?: TurnDirection;
  discardedCount: number;
  isGameOver: boolean;
  hasScoreboard?: boolean;
  topBarExtra?: ReactNode;
  onOpenScoreboard?: () => void;
  onOpenRules: () => void;
  onOpenLog: () => void;
  onOpenSettings: () => void;
  onReturnLobby: () => void;
}

export function TopBar({
  roundNumber,
  turnDirection = 'kiri',
  discardedCount,
  isGameOver,
  hasScoreboard = false,
  topBarExtra,
  onOpenScoreboard,
  onOpenRules,
  onOpenLog,
  onOpenSettings,
  onReturnLobby,
}: TopBarProps) {
  const [confirmExit, setConfirmExit] = useState(false);
  const { soundEnabled, toggleSound } = useSettings();

  const handleHomeClick = () => {
    if (isGameOver && !topBarExtra) {
      onReturnLobby();
      return;
    }
    if (!confirmExit) {
      setConfirmExit(true);
      setTimeout(() => setConfirmExit(false), 3000);
      return;
    }
    setConfirmExit(false);
    onReturnLobby();
  };

  return (
    <header className="w-full shrink-0 px-2.5 sm:px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1.5 bg-emerald-950/65 backdrop-blur-md border-b border-emerald-400/15 z-20">
      <div className="max-w-3xl mx-auto flex items-center justify-between gap-1.5 sm:gap-2">
        {/* Left: Exit + Brand + Round */}
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={handleHomeClick}
            title={topBarExtra ? 'Keluar Bilik' : 'Kembali ke Lobi'}
            aria-label={topBarExtra ? 'Keluar Bilik' : 'Kembali ke Lobi'}
            className={[
              'rounded-lg border text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer shrink-0',
              topBarExtra ? 'h-7 sm:h-8' : 'h-8',
              confirmExit
                ? 'px-2 bg-rose-600/90 border-rose-400 text-white'
                : topBarExtra
                  ? 'w-7 sm:w-8 bg-emerald-900/60 border-emerald-400/20 text-emerald-100 hover:bg-emerald-800/70'
                  : 'w-8 bg-emerald-900/60 border-emerald-400/20 text-emerald-100 hover:bg-emerald-800/70',
            ].join(' ')}
          >
            <Home className="w-3.5 h-3.5 shrink-0" />
            {confirmExit && <span>Keluar?</span>}
          </button>

          <div
            className={[
              'items-center gap-1 px-1.5 sm:px-2.5 py-1 rounded-lg bg-emerald-900/50 border border-emerald-400/15 shrink-0',
              confirmExit ? 'hidden sm:flex' : 'flex',
            ].join(' ')}
          >
            <span className="hidden min-[440px]:inline text-xs font-black tracking-wider text-amber-300">
              KABIN
            </span>
            <span className="hidden min-[440px]:inline text-emerald-400/40">•</span>
            <span className="text-[11px] font-bold text-emerald-100 whitespace-nowrap">
              <span className={topBarExtra ? 'hidden min-[400px]:inline' : ''}>Pusingan </span>
              {topBarExtra && <span className="min-[400px]:hidden">P</span>}
              {roundNumber}
            </span>
            <span
              title={turnDirection === 'kanan' ? 'Mula Kanan (Lawan Jam)' : 'Mula Kiri (Ikut Jam)'}
              className="text-[11px] font-black text-amber-300 leading-none"
            >
              {turnDirection === 'kanan' ? '↺' : '↻'}
            </span>
          </div>

          {discardedCount > 0 && (
            <span
              className={[
                'text-[10px] font-semibold text-emerald-200/70 bg-emerald-900/40 px-2 py-1 rounded-lg border border-emerald-400/10 whitespace-nowrap',
                topBarExtra ? 'hidden lg:inline-flex' : 'hidden min-[480px]:inline-flex',
              ].join(' ')}
            >
              Buang: {discardedCount}
            </span>
          )}
        </div>

        {/* Right: Voice extra (optional), Scoreboard, Log, Rules, Settings, Sound (solo only) */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {topBarExtra}

          {onOpenScoreboard && (
            <button
              type="button"
              onClick={onOpenScoreboard}
              aria-label="Rekod Menang Kalah"
              title="Rekod Menang & Kalah"
              className={[
                'rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer shrink-0',
                hasScoreboard
                  ? 'bg-amber-400/20 hover:bg-amber-400/30 border-amber-300/45 text-amber-200'
                  : 'bg-emerald-900/60 hover:bg-emerald-800/70 border-emerald-400/20 text-emerald-100',
                topBarExtra ? 'h-7 w-7 sm:h-8 xl:w-auto xl:px-2.5' : 'h-8 w-8 sm:w-auto sm:px-2.5',
              ].join(' ')}
            >
              <Trophy className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className={topBarExtra ? 'hidden xl:inline' : 'hidden sm:inline'}>Rekod</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenLog}
            aria-label="Log Pusingan"
            title="Log Pusingan"
            className={[
              'rounded-lg bg-emerald-900/60 hover:bg-emerald-800/70 border border-emerald-400/20 text-emerald-100 text-[11px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer',
              topBarExtra ? 'h-7 w-7 sm:h-8 lg:w-auto lg:px-2.5' : 'h-8 w-8 sm:w-auto sm:px-2.5',
            ].join(' ')}
          >
            <ScrollText className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className={topBarExtra ? 'hidden lg:inline' : 'hidden sm:inline'}>Log Pusingan</span>
          </button>

          <button
            type="button"
            onClick={onOpenRules}
            aria-label="Peraturan"
            title="Peraturan"
            className={[
              'rounded-lg bg-emerald-900/60 hover:bg-emerald-800/70 border border-emerald-400/20 text-emerald-100 text-[11px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer',
              topBarExtra ? 'h-7 w-7 sm:h-8 lg:w-auto lg:px-2.5' : 'h-8 w-8 sm:w-auto sm:px-2.5',
            ].join(' ')}
          >
            <BookOpen className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className={topBarExtra ? 'hidden lg:inline' : 'hidden sm:inline'}>Peraturan</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Tetapan"
            title="Tetapan"
            className={[
              'rounded-lg bg-emerald-900/60 hover:bg-emerald-800/70 border border-emerald-400/20 text-emerald-100 text-[11px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer',
              topBarExtra ? 'h-7 w-7 sm:h-8 lg:w-auto lg:px-2.5' : 'h-8 w-8 sm:w-auto sm:px-2.5',
            ].join(' ')}
          >
            <Settings className="w-3.5 h-3.5 text-emerald-200 shrink-0" />
            <span className={topBarExtra ? 'hidden lg:inline' : 'hidden sm:inline'}>Tetapan</span>
          </button>

          {!topBarExtra && (
            <button
              type="button"
              onClick={toggleSound}
              aria-label={soundEnabled ? 'Tutup bunyi' : 'Buka bunyi'}
              title={soundEnabled ? 'Tutup bunyi' : 'Buka bunyi'}
              className="h-8 w-8 rounded-lg bg-emerald-900/60 hover:bg-emerald-800/70 border border-emerald-400/20 text-emerald-100 flex items-center justify-center transition cursor-pointer"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-emerald-200" />
              ) : (
                <VolumeX className="w-4 h-4 text-emerald-200/45" />
              )}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
