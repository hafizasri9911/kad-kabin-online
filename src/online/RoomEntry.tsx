import { useEffect, useMemo, useRef, useState } from 'react';
import type { Database } from 'firebase/database';
import {
  ArrowLeft,
  BarChart3,
  DoorOpen,
  Eye,
  Flame,
  KeyRound,
  Lock,
  LogOut,
  PlusCircle,
  Shield,
  ShieldCheck,
  Trash2,
  Trophy,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import {
  adminDeleteRoom,
  adminResetPlayerStat,
  checkIsAdmin,
  loginAdmin,
  logoutAdmin,
  setupInitialAdminPin,
  subscribeAdminInitialized,
  subscribeGlobalPlayerStats,
  subscribeRoomList,
  type GlobalPlayerStat,
  type PublicRoomSummary,
} from './roomApi';

interface RoomEntryProps {
  db: Database;
  uid: string;
  playerName: string;
  initialCode: string;
  pendingPasswordCode: string | null;
  busy: boolean;
  error: string | null;
  onChangeName: (name: string) => void;
  onCreateRoom: (password?: string) => void;
  onJoinRoom: (code: string, password?: string) => void;
  onClearPendingPassword: () => void;
  onBack: () => void;
}

export function RoomEntry({
  db,
  uid,
  playerName,
  initialCode,
  pendingPasswordCode,
  busy,
  error,
  onChangeName,
  onCreateRoom,
  onJoinRoom,
  onClearPendingPassword,
  onBack,
}: RoomEntryProps) {
  const [code, setCode] = useState(initialCode);
  const [localError, setLocalError] = useState<string | null>(null);
  const [rooms, setRooms] = useState<PublicRoomSummary[]>([]);

  // Create room password toggle
  const [useCreatePassword, setUseCreatePassword] = useState(false);
  const [createPassword, setCreatePassword] = useState('');

  // Join password prompt
  const [promptRoomCode, setPromptRoomCode] = useState<string | null>(null);
  const [joinPasswordInput, setJoinPasswordInput] = useState('');

  // Admin state
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminInitialized, setAdminInitialized] = useState(true);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [adminTab, setAdminTab] = useState<'rooms' | 'stats'>('rooms');
  const [pinInput, setPinInput] = useState('');
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [manualDeleteCode, setManualDeleteCode] = useState('');
  const [confirmDeleteCode, setConfirmDeleteCode] = useState<string | null>(null);
  const [playerStats, setPlayerStats] = useState<GlobalPlayerStat[]>([]);
  const [statsSort, setStatsSort] = useState<'wins' | 'losses' | 'recent'>('wins');
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialCode) {
      setCode(initialCode);
    }
  }, [initialCode]);

  useEffect(() => {
    if (pendingPasswordCode) {
      setPromptRoomCode(pendingPasswordCode);
      setJoinPasswordInput('');
    }
  }, [pendingPasswordCode]);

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

  useEffect(() => {
    if (!isAdmin) {
      setPlayerStats([]);
      return;
    }
    return subscribeGlobalPlayerStats(db, setPlayerStats);
  }, [db, isAdmin]);

  const sortedStats = useMemo(() => {
    const copy = [...playerStats];
    if (statsSort === 'losses') {
      copy.sort((a, b) => b.losses - a.losses || a.wins - b.wins || b.gamesPlayed - a.gamesPlayed);
    } else if (statsSort === 'recent') {
      copy.sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0));
    } else {
      copy.sort(
        (a, b) =>
          b.wins - a.wins ||
          b.firstPlaceWins - a.firstPlaceWins ||
          a.losses - b.losses
      );
    }
    return copy;
  }, [playerStats, statsSort]);

  const topGlobalWinner = useMemo(() => {
    if (playerStats.length === 0) return null;
    const sorted = [...playerStats].sort(
      (a, b) => b.wins - a.wins || b.firstPlaceWins - a.firstPlaceWins
    );
    return sorted[0].wins > 0 ? sorted[0] : null;
  }, [playerStats]);

  const topGlobalLoser = useMemo(() => {
    if (playerStats.length === 0) return null;
    const sorted = [...playerStats].sort((a, b) => b.losses - a.losses || a.wins - b.wins);
    return sorted[0].losses > 0 ? sorted[0] : null;
  }, [playerStats]);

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
    if (useCreatePassword) {
      const pw = createPassword.trim();
      if (pw.length < 3 || pw.length > 24) {
        setLocalError('Kata laluan bilik mesti antara 3 hingga 24 aksara.');
        return;
      }
      onCreateRoom(pw);
      return;
    }
    onCreateRoom();
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ensureValidName()) return;
    const targetCode = code.trim().toUpperCase();
    const listed = rooms.find((r) => r.code === targetCode);
    if (listed?.hasPassword) {
      setPromptRoomCode(targetCode);
      setJoinPasswordInput('');
      return;
    }
    onJoinRoom(targetCode);
  };

  const handleJoinListedRoom = (room: PublicRoomSummary) => {
    if (!ensureValidName()) return;
    setCode(room.code);
    if (room.hasPassword) {
      setPromptRoomCode(room.code);
      setJoinPasswordInput('');
      return;
    }
    onJoinRoom(room.code);
  };

  const handleSubmitJoinPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptRoomCode) return;
    const pw = joinPasswordInput.trim();
    if (!pw) return;
    setPromptRoomCode(null);
    onClearPendingPassword();
    onJoinRoom(promptRoomCode, pw);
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
            <h1 className="text-2xl font-black text-white">Bilik Online</h1>
            <p className="text-xs text-emerald-200/75 mt-1">
              3–8 pemain termasuk bot AI
            </p>
          </div>

          {trimmedInitialCode.length >= 4 && (
            <div className="rounded-xl bg-amber-400/15 border border-amber-400/45 px-3.5 py-2 text-xs font-bold text-amber-200 text-center">
              Jemputan Bilik {code || trimmedInitialCode} — Masukkan nama dan tekan Sertai.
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

          {/* Create Room Privacy Choice + Button */}
          <div className="rounded-2xl bg-emerald-900/35 border border-emerald-400/15 p-3 space-y-2.5">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setUseCreatePassword(false);
                  setLocalError(null);
                }}
                className={[
                  'h-8 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer',
                  !useCreatePassword
                    ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                    : 'bg-emerald-950/60 text-emerald-100 border-emerald-400/20 hover:bg-emerald-900/60',
                ].join(' ')}
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Tanpa Kata Laluan</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setUseCreatePassword(true);
                  setLocalError(null);
                }}
                className={[
                  'h-8 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer',
                  useCreatePassword
                    ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                    : 'bg-emerald-950/60 text-emerald-100 border-emerald-400/20 hover:bg-emerald-900/60',
                ].join(' ')}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Kata Laluan</span>
              </button>
            </div>

            {useCreatePassword && (
              <input
                type="text"
                maxLength={24}
                value={createPassword}
                onChange={(e) => setCreatePassword(e.target.value)}
                placeholder="Tetapkan kata laluan bilik (min 3 aksara)..."
                aria-label="Kata laluan bilik"
                className="w-full rounded-xl bg-emerald-950/75 border border-emerald-400/30 px-3 py-2 text-xs font-semibold text-white placeholder:text-emerald-200/40 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleCreateClick}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-black text-sm shadow-[0_8px_20px_rgba(245,158,11,0.35)] hover:brightness-105 active:scale-[0.98] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{busy ? 'Memproses...' : 'Cipta Bilik Baru'}</span>
            </button>
          </div>

          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-emerald-400/20" />
            <span className="mx-3 text-[11px] font-bold uppercase tracking-wider text-emerald-200/55">
              Atau Kod Bilik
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
                Akses Admin
              </span>
            )}
          </div>

          {rooms.length === 0 ? (
            <p className="text-xs text-emerald-200/60 text-center py-3">
              Tiada bilik aktif buat masa ini.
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
                        {room.hasPassword && (
                          <span
                            title="Bilik dilindungi kata laluan"
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-400/15 border border-amber-400/35 text-amber-300 text-[9px] font-bold"
                          >
                            <Lock className="w-2.5 h-2.5" />
                          </span>
                        )}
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
                        onClick={() => handleJoinListedRoom(room)}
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
        Sembang suara tersedia di dalam bilik.
      </div>

      {/* Password Prompt Modal when joining a locked room */}
      {promptRoomCode && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            setPromptRoomCode(null);
            onClearPendingPassword();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Kata Laluan Bilik"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-3xl bg-emerald-950 border border-amber-400/45 shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-300" />
                <h2 className="text-sm font-black text-white">Bilik {promptRoomCode}</h2>
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => {
                  setPromptRoomCode(null);
                  onClearPendingPassword();
                }}
                className="w-7 h-7 rounded-full bg-emerald-900/70 text-emerald-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <form onSubmit={handleSubmitJoinPassword} className="space-y-3">
              <p className="text-xs text-emerald-100/80">
                Masukkan kata laluan untuk menyertai bilik ini.
              </p>
              <input
                type="password"
                autoFocus
                maxLength={24}
                value={joinPasswordInput}
                onChange={(e) => setJoinPasswordInput(e.target.value)}
                placeholder="Kata laluan..."
                aria-label="Kata laluan bilik"
                className="w-full rounded-xl bg-emerald-900/60 border border-emerald-400/30 px-3 py-2.5 text-sm font-semibold text-white placeholder:text-emerald-200/40 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <button
                type="submit"
                disabled={busy || joinPasswordInput.trim().length === 0}
                className="w-full h-10 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-45"
              >
                Masuk Bilik
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Admin Login / Manage & Stats Modal */}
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
            className="w-full max-w-md max-h-[86dvh] rounded-3xl bg-emerald-950 border border-amber-400/40 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-emerald-400/15">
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

            <div className="p-5 overflow-y-auto space-y-4">
              {adminError && (
                <div className="rounded-xl bg-rose-950/80 border border-rose-400/40 px-3 py-2 text-xs font-bold text-rose-200">
                  {adminError}
                </div>
              )}

              {isAdmin ? (
                <div className="space-y-4">
                  {/* Admin Tabs */}
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-emerald-900/50 border border-emerald-400/15">
                    <button
                      type="button"
                      onClick={() => setAdminTab('rooms')}
                      className={[
                        'h-9 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer',
                        adminTab === 'rooms'
                          ? 'bg-amber-400 text-slate-950 shadow'
                          : 'text-emerald-100 hover:bg-emerald-900/60',
                      ].join(' ')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Urus Bilik</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdminTab('stats')}
                      className={[
                        'h-9 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer',
                        adminTab === 'stats'
                          ? 'bg-amber-400 text-slate-950 shadow'
                          : 'text-emerald-100 hover:bg-emerald-900/60',
                      ].join(' ')}
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      <span>Statistik Pemain ({playerStats.length})</span>
                    </button>
                  </div>

                  {adminTab === 'rooms' ? (
                    <div className="space-y-3">
                      <p className="text-xs text-emerald-100/85 leading-relaxed">
                        Padam bilik melalui senarai aktif atau masukkan kod bilik di bawah:
                      </p>

                      <form onSubmit={handleAdminManualDelete} className="flex gap-2">
                        <input
                          type="text"
                          maxLength={6}
                          value={manualDeleteCode}
                          onChange={(e) =>
                            setManualDeleteCode(
                              e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
                            )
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
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {/* Highlights */}
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-2xl bg-emerald-900/55 border border-emerald-300/25 p-3">
                          <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                            <Trophy className="w-3 h-3" />
                            <span>Paling Menang</span>
                          </div>
                          {topGlobalWinner ? (
                            <div className="mt-1">
                              <p className="text-xs font-black text-white truncate">
                                {topGlobalWinner.currentName}{' '}
                                <span className="text-[10px] text-amber-300/80">
                                  #{topGlobalWinner.shortTag}
                                </span>
                              </p>
                              <p className="text-[11px] font-bold text-emerald-300">
                                {topGlobalWinner.wins} Menang ({topGlobalWinner.firstPlaceWins}× #1)
                              </p>
                            </div>
                          ) : (
                            <p className="mt-1 text-xs text-emerald-200/60">Tiada rekod</p>
                          )}
                        </div>

                        <div className="rounded-2xl bg-rose-950/60 border border-rose-400/30 p-3">
                          <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-rose-300">
                            <Flame className="w-3 h-3" />
                            <span>Paling Kalah</span>
                          </div>
                          {topGlobalLoser ? (
                            <div className="mt-1">
                              <p className="text-xs font-black text-white truncate">
                                {topGlobalLoser.currentName}{' '}
                                <span className="text-[10px] text-amber-300/80">
                                  #{topGlobalLoser.shortTag}
                                </span>
                              </p>
                              <p className="text-[11px] font-bold text-rose-300">
                                {topGlobalLoser.losses} Kalah / {topGlobalLoser.gamesPlayed} Main
                              </p>
                            </div>
                          ) : (
                            <p className="mt-1 text-xs text-emerald-200/60">Tiada rekod</p>
                          )}
                        </div>
                      </div>

                      {/* Sort Filter */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-200/75">
                          Jejak ID Peranti &amp; Nama Terdahulu
                        </span>
                        <div className="flex gap-1">
                          {(
                            [
                              ['wins', 'Menang'],
                              ['losses', 'Kalah'],
                              ['recent', 'Terkini'],
                            ] as const
                          ).map(([key, label]) => (
                            <button
                              key={key}
                              type="button"
                              onClick={() => setStatsSort(key)}
                              className={[
                                'px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer',
                                statsSort === key
                                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                                  : 'bg-emerald-900/50 text-emerald-100 border-emerald-400/20',
                              ].join(' ')}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {sortedStats.length === 0 ? (
                        <p className="text-xs text-emerald-200/60 text-center py-4">
                          Belum ada statistik permainan direkodkan.
                        </p>
                      ) : (
                        <div className="space-y-1.5 max-h-60 overflow-y-auto">
                          {sortedStats.map((stat) => {
                            const winRate =
                              stat.gamesPlayed > 0
                                ? Math.round((stat.wins / stat.gamesPlayed) * 100)
                                : 0;
                            return (
                              <div
                                key={stat.clientId}
                                className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-emerald-900/45 border border-emerald-400/15"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs font-black text-white truncate">
                                      {stat.currentName}
                                    </span>
                                    <span className="px-1.5 py-[1px] rounded bg-emerald-950/80 border border-amber-400/25 text-[9px] font-mono font-bold text-amber-300">
                                      #{stat.shortTag}
                                    </span>
                                  </div>
                                  {stat.aliases.length > 0 && (
                                    <p className="text-[10px] text-amber-200/75 truncate">
                                      Nama lain: {stat.aliases.join(', ')}
                                    </p>
                                  )}
                                  <p className="text-[10px] text-emerald-200/65">
                                    {stat.gamesPlayed} Main • {winRate}% Menang • {stat.firstPlaceWins}× #1
                                  </p>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-800/80 text-emerald-200 text-[10px] font-extrabold">
                                    {stat.wins}M
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-rose-950/80 text-rose-200 text-[10px] font-extrabold">
                                    {stat.losses}K
                                  </span>
                                  <button
                                    type="button"
                                    title="Padam rekod pemain"
                                    aria-label={`Padam rekod ${stat.currentName}`}
                                    onClick={() =>
                                      adminResetPlayerStat(db, stat.clientId).catch(() => {})
                                    }
                                    className="w-7 h-7 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-400/30 text-rose-200 flex items-center justify-center cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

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
                      ? 'Masukkan PIN Admin untuk mengakses pengurusan bilik & statistik pemain.'
                      : 'Tetapkan PIN Admin (4–32 aksara) sekali sahaja.'}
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
        </div>
      )}
    </div>
  );
}
