import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, DoorOpen, PlusCircle } from 'lucide-react';

interface RoomEntryProps {
  playerName: string;
  initialCode: string;
  busy: boolean;
  error: string | null;
  onChangeName: (name: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onBack: () => void;
}

export function RoomEntry({
  playerName,
  initialCode,
  busy,
  error,
  onChangeName,
  onCreateRoom,
  onJoinRoom,
  onBack,
}: RoomEntryProps) {
  const [code, setCode] = useState(initialCode);
  const [localError, setLocalError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (playerName.trim().length === 0) {
      nameInputRef.current?.focus();
    }
  }, []);

  const ensureValidName = (): boolean => {
    if (playerName.trim().length === 0) {
      setLocalError('Sila masukkan nama anda dahulu.');
      nameInputRef.current?.focus();
      return false;
    }
    setLocalError(null);
    return true;
  };

  const handleCreateClick = () => {
    if (!ensureValidName()) return;
    onCreateRoom();
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ensureValidName()) return;
    onJoinRoom(code);
  };

  const displayError = localError || error;
  const trimmedInitialCode = initialCode.trim();

  return (
    <div className="felt-surface min-h-[100dvh] w-full flex flex-col items-center justify-between px-4 py-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-md flex justify-start">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-950/65 hover:bg-emerald-900/80 border border-emerald-400/25 text-emerald-100 text-xs font-semibold transition cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Menu Utama
        </button>
      </div>

      <div className="w-full max-w-md my-auto rounded-3xl bg-emerald-950/75 backdrop-blur-md border border-emerald-300/20 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.45)] space-y-5">
        <div className="text-center">
          <h1 className="text-2xl font-black text-white">Main Dengan Kawan</h1>
          <p className="text-xs text-emerald-200/75 mt-1">
            Cipta bilik dan kongsi pautan kepada kawan-kawan (3–8 pemain termasuk bot).
          </p>
        </div>

        {trimmedInitialCode.length >= 4 && (
          <div className="rounded-xl bg-amber-400/15 border border-amber-400/45 px-3.5 py-2 text-xs font-bold text-amber-200 text-center">
            Jemputan Bilik {code || trimmedInitialCode} — Masukkan nama anda dahulu &amp; tekan Sertai!
          </div>
        )}

        <div>
          <label
            htmlFor="online-name"
            className="block text-xs font-bold uppercase tracking-wider text-emerald-200/80 mb-1.5"
          >
            Nama Anda
          </label>
          <input
            ref={nameInputRef}
            id="online-name"
            type="text"
            maxLength={14}
            value={playerName}
            onChange={(e) => {
              onChangeName(e.target.value);
              if (e.target.value.trim().length > 0 && localError) {
                setLocalError(null);
              }
            }}
            placeholder="Masukkan nama anda..."
            className={[
              'w-full rounded-xl bg-emerald-900/60 border px-3.5 py-2.5 text-sm font-semibold text-white placeholder:text-emerald-200/40 focus:outline-none focus:ring-2',
              localError
                ? 'border-rose-400 focus:ring-rose-400'
                : 'border-emerald-400/30 focus:ring-amber-400',
            ].join(' ')}
          />
        </div>

        {displayError && (
          <div className="rounded-xl bg-rose-950/80 border border-rose-400/40 px-3.5 py-2.5 text-xs font-bold text-rose-200">
            {displayError}
          </div>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={handleCreateClick}
          className="w-full h-12 rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-black text-sm shadow-[0_8px_20px_rgba(245,158,11,0.35)] hover:brightness-105 active:scale-[0.98] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <PlusCircle className="w-4 h-4" />
          <span>{busy ? 'Memproses...' : 'Cipta Bilik Baru'}</span>
        </button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-emerald-400/20" />
          <span className="mx-3 text-[11px] font-bold uppercase tracking-wider text-emerald-200/55">
            Atau Sertai Bilik
          </span>
          <div className="flex-grow border-t border-emerald-400/20" />
        </div>

        <form onSubmit={handleJoinSubmit} className="flex gap-2">
          <input
            type="text"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            placeholder="KOD BILIK"
            aria-label="Kod Bilik"
            className="flex-1 rounded-xl bg-emerald-900/60 border border-emerald-400/30 px-3.5 py-2.5 text-sm font-black tracking-[0.2em] text-center uppercase text-white placeholder:text-emerald-200/35 placeholder:tracking-normal focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
          <button
            type="submit"
            disabled={busy || code.trim().length < 4}
            className="px-4 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-black text-sm flex items-center gap-1.5 transition cursor-pointer disabled:opacity-45"
          >
            <DoorOpen className="w-4 h-4" />
            <span>Sertai</span>
          </button>
        </form>
      </div>

      <div className="text-[11px] text-emerald-200/50 text-center">
        Sembang suara menggunakan mikrofon tersedia selepas masuk bilik.
      </div>
    </div>
  );
}
