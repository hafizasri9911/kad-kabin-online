import { useEffect, useRef, useState } from 'react';
import type { Database } from 'firebase/database';
import {
  ArrowLeft,
  DoorOpen,
  Eye,
  KeyRound,
  LogOut,
  PlusCircle,
  Shield,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  adminDeleteRoom,
  checkIsAdmin,
  loginAdmin,
  logoutAdmin,
  setupInitialAdminPin,
  subscribeAdminInitialized,
  subscribeRoomList,
  type PublicRoomSummary,
} from './roomApi';

interface RoomEntryProps {
  db: Database;
  uid: string;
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
  db,
  uid,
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
  const [rooms, setRooms] = useState<PublicRoomSummary[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminInitialized, setAdminInitialized] = useState(true);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [manualDeleteCode, setManualDeleteCode] = useState('');
  const [confirmDeleteCode, setConfirmDeleteCode] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialCode) {
      setCode(initialCode);
    }
  }, [initialCode]);

  useEffect(() => {
    if (playerName.trim().length === 0) {
      nameInputRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    const unsubRooms = subscribeRoomList(db, setRooms);
    const unsubInit = subscribeAdminInitialized(db, setAdminInitialized);
    checkIsAdmin(db, uid).then(setIsAdmin).catch(() => {});
    return () => {
      unsubRooms();
      unsubInit();
    };
  }, [db, uid]);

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

  const handleJoinListedRoom = (roomCode: string) => {
    if (!ensureValidName()) return;
    setCode(roomCode);
    onJoinRoom(roomCode);
  };

  const handleAdminAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminBusy(true);
    setAdminError(null);
    try {
      if (!adminInitialized) {
        await setupInitialAdminPin(db, uid, pinInput);
      } else {
        await loginAdmin(db, uid, pinInput);
      }
      setIsAdmin(true);
      setPinInput('');
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Gagal pengesahan Admin.');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleAdminDelete = async (targetCode: string) => {
    if (confirmDeleteCode !== targetCode) {
      setConfirmDeleteCode(targetCode);
      window.setTimeout(() => {
        setConfirmDeleteCode((cur) => (cur === targetCode ? null : cur));
      }, 3000);
      return;
    }

    setConfirmDeleteCode(null);
    setAdminBusy(true);
    setAdminError(null);
    try {
      await adminDeleteRoom(db, targetCode);
      if (manualDeleteCode.trim().toUpperCase() === targetCode) {
        setManualDeleteCode('');
      }
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Gagal memadam bilik.');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleAdminManualDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualDeleteCode.trim().toUpperCase();
    if (cleaned.length < 4) return;
    setAdminBusy(true);
    setAdminError(null);
    try {
      await adminDeleteRoom(db, cleaned);
      setManualDeleteCode('');
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Gagal memadam bilik.');
    } finally {
      setAdminBusy(false);
    }
  };

  const displayError = localError || error;
  const trimmedInitialCode = initialCode.trim();

  return (
    <div className="felt-surface min-h-[100dvh] w-full flex flex-col items-center justify-between px-4 py-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-y-auto">
      {/* Top Nav: Back & Admin Mode */}
      <div className="w-full max-w-md flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-950/65 hover:bg-emerald-900/80 border border-emerald-400/25 text-emerald-100 text-xs font-semibold transition cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Menu Utama
        </button>

        <button
          type="button"
          onClick={() => {
            setAdminError(null);
            setShowAdminModal(true);
          }}
          className={[
            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-bold transition cursor-pointer',
            isAdmin
              ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.45)]'
              : 'bg-emerald-950/65 hover:bg-emerald-900/80 border-emerald-400/25 text-emerald-100',
          ].join(' ')}
        >
          {isAdmin ? (
            <>
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Admin Aktif</span>
            </>
          ) : (
            <>
              <Shield className="w-3.5 h-3.5 text-amber-300" />
              <span>Admin</span>
            </>
          )}
        </button>
      </div>

      <div className="w-full max-w-md my-4 space-y-4">
        {/* Main Entry Card */}
        <div className="rounded-3xl bg-emerald-950/75 backdrop-blur-md border border-emerald-300/20 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.45)] space-y-4">
          <div className="text-center">
            <h1 className="text-2xl font-black text-white">Main Dengan Kawan</h1>
            <p className="text-xs text-emerald-200/75 mt-1">
              Cipta bilik atau sertai bilik aktif di bawah (3–8 pemain termasuk bot).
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

          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-emerald-400/20" />
            <span className="mx-3 text-[11px] font-bold uppercase tracking-wider text-emerald-200/55">
              Atau Masukkan Kod Bilik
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

        {/* Live Room List Card */}
        <div className="rounded-3xl bg-emerald-950/75 backdrop-blur-md border border-emerald-300/20 p-4 shadow-xl space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-emerald-200/85 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-amber-300" />
              Senarai Bilik Aktif ({rooms.length})
            </h2>
            {isAdmin && (
              <span className="text-[10px] font-bold text-amber-300">
                Akses Padam Bilik Aktif
              </span>
            )}
          </div>

          {rooms.length === 0 ? (
            <p className="text-xs text-emerald-200/60 text-center py-3">
              Tiada bilik aktif buat masa ini — cipta bilik baru di atas!
            </p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {rooms.map((room) => {
                const isPlaying = room.status === 'playing';
                const confirmingDelete = confirmDeleteCode === room.code;

                return (
                  <div
                    key={room.code}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl bg-emerald-900/45 border border-emerald-400/15"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-black tracking-widest text-amber-300 bg-emerald-950/80 px-2 py-0.5 rounded-md border border-amber-400/30">
                          {room.code}
                        </span>
                        <span
                          className={[
                            'px-1.5 py-0.5 rounded text-[10px] font-bold',
                            isPlaying
                              ? 'bg-sky-500/20 text-sky-200 border border-sky-400/30'
                              : 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30',
                          ].join(' ')}
                        >
                          {isPlaying ? 'Sedang Main' : 'Menunggu'}
                        </span>
                        {!room.hostOnline && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-700/80 text-slate-300 text-[9px] font-bold">
                            Hos Offline
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-emerald-100/85 truncate">
                        Hos: <span className="font-bold text-white">{room.hostName}</span> •{' '}
                        {room.humanCount}/8 Pemain
                        {room.botCount > 0 ? ` + ${room.botCount} Bot` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleJoinListedRoom(room.code)}
                        className="h-8 px-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 border border-emerald-300/30 text-white text-xs font-extrabold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                      >
                        {isPlaying ? (
                          <>
                            <Eye className="w-3.5 h-3.5 text-amber-300" />
                            <span>Tonton</span>
                          </>
                        ) : (
                          <>
                            <DoorOpen className="w-3.5 h-3.5" />
                            <span>Sertai</span>
                          </>
                        )}
                      </button>

                      {isAdmin && (
                        <button
                          type="button"
                          disabled={adminBusy}
                          onClick={() => handleAdminDelete(room.code)}
                          aria-label={`Padam bilik ${room.code}`}
                          title={`Padam bilik ${room.code}`}
                          className={[
                            'h-8 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer',
                            confirmingDelete
                              ? 'px-2.5 bg-rose-600 border-rose-300 text-white'
                              : 'w-8 bg-rose-950/80 hover:bg-rose-900 border-rose-400/40 text-rose-200',
                          ].join(' ')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {confirmingDelete && <span>Padam?</span>}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="text-[11px] text-emerald-200/50 text-center">
        Sembang suara menggunakan mikrofon tersedia selepas masuk bilik.
      </div>

      {/* Admin Login / Manage Modal */}
      {showAdminModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowAdminModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Mod Admin"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-emerald-950 border border-amber-400/40 shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-amber-300" />
                <h2 className="text-base font-black text-white">
                  {isAdmin
                    ? 'Panel Admin'
                    : adminInitialized
                      ? 'Log Masuk Admin'
                      : 'Tetapkan PIN Admin'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setShowAdminModal(false)}
                className="w-8 h-8 rounded-full bg-emerald-900/70 text-emerald-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {adminError && (
              <div className="rounded-xl bg-rose-950/80 border border-rose-400/40 px-3 py-2 text-xs font-bold text-rose-200">
                {adminError}
              </div>
            )}

            {isAdmin ? (
              <div className="space-y-4">
                <p className="text-xs text-emerald-100/85 leading-relaxed">
                  Anda mempunyai akses penuh Admin untuk memadam mana-mana bilik pada{' '}
                  <span className="font-bold text-amber-300">Senarai Bilik Aktif</span> atau melalui kod bilik di bawah:
                </p>

                <form onSubmit={handleAdminManualDelete} className="flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={manualDeleteCode}
                    onChange={(e) =>
                      setManualDeleteCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                    }
                    placeholder="KOD BILIK"
                    aria-label="Kod Bilik untuk Dipadam"
                    className="flex-1 rounded-xl bg-emerald-900/60 border border-emerald-400/30 px-3 py-2 text-sm font-black tracking-widest text-center uppercase text-white placeholder:text-emerald-200/35 placeholder:tracking-normal"
                  />
                  <button
                    type="submit"
                    disabled={adminBusy || manualDeleteCode.trim().length < 4}
                    className="px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1 cursor-pointer disabled:opacity-45"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Padam</span>
                  </button>
                </form>

                <button
                  type="button"
                  onClick={() => {
                    logoutAdmin(db, uid).catch(() => {});
                    setIsAdmin(false);
                    setShowAdminModal(false);
                  }}
                  className="w-full h-10 rounded-xl bg-emerald-900/70 hover:bg-emerald-800 border border-emerald-400/25 text-emerald-100 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Log Keluar Admin</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleAdminAuthSubmit} className="space-y-3">
                <p className="text-xs text-emerald-100/80 leading-relaxed">
                  {adminInitialized
                    ? 'Masukkan PIN Admin anda untuk membuka butang padam bilik.'
                    : 'Tetapkan PIN Admin peribadi anda (4–32 aksara) sekali sahaja. Selepas ditetapkan, hanya pemilik PIN ini dapat memadam mana-mana bilik.'}
                </p>

                <input
                  type="password"
                  value={pinInput}
                  maxLength={32}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Masukkan PIN Admin..."
                  aria-label="PIN Admin"
                  className="w-full rounded-xl bg-emerald-900/60 border border-emerald-400/30 px-3.5 py-2.5 text-sm font-semibold text-white placeholder:text-emerald-200/40 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />

                <button
                  type="submit"
                  disabled={adminBusy || pinInput.trim().length < 4}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>
                    {adminBusy
                      ? 'Mengesahkan...'
                      : adminInitialized
                        ? 'Masuk Mod Admin'
                        : 'Simpan PIN & Aktifkan Admin'}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
