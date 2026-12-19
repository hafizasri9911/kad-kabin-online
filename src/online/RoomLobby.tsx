import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Crown,
  Headphones,
  ListOrdered,
  Lock,
  LogOut,
  MessageCircle,
  MessageSquare,
  Minus,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Share2,
  Shuffle,
  Trophy,
  Unlock,
  UserMinus,
} from 'lucide-react';
import { ChatDrawer } from '../components/ChatDrawer';
import { EmojiFloatingFeed, EmojiPickerButton, type EmojiBurst } from '../components/EmojiReactions';
import { ScoreboardModal } from '../components/ScoreboardModal';
import { VoiceControls } from '../components/VoiceControls';
import type { BotDifficulty, TurnDirection } from '../engine/types';
import { BOT_DIFFICULTY_OPTIONS } from '../game/settings';
import {
  dedupeRoomMembers,
  type ChatMessage,
  type RoomMember,
  type RoomMeta,
  type RoomScoreboard,
} from './roomApi';
import type { VoiceChatState } from './voiceChat';

interface RoomLobbyProps {
  code: string;
  uid: string;
  meta: RoomMeta;
  members: Record<string, RoomMember>;
  isHost: boolean;
  voice: VoiceChatState;
  scoreboard?: RoomScoreboard | null;
  emojiBursts?: readonly EmojiBurst[];
  chatMessages?: readonly ChatMessage[];
  onSendEmoji?: (emoji: string) => void;
  onSendChat?: (text: string) => void;
  onChangeBots: (count: number) => void;
  onChangeTurnDirection: (dir: TurnDirection) => void;
  onChangeBotDifficulty: (diff: BotDifficulty) => void;
  onChangeRandomSeats: (random: boolean) => void;
  onChangeRoomPassword?: (password: string | null) => Promise<void>;
  onKickMember: (targetUid: string) => void;
  onStartGame: () => void;
  onLeave: () => void;
}

export function RoomLobby({
  code,
  uid,
  meta,
  members,
  isHost,
  voice,
  scoreboard = null,
  emojiBursts = [],
  chatMessages = [],
  onSendEmoji,
  onSendChat,
  onChangeBots,
  onChangeTurnDirection,
  onChangeBotDifficulty,
  onChangeRandomSeats,
  onChangeRoomPassword,
  onKickMember,
  onStartGame,
  onLeave,
}: RoomLobbyProps) {
  const [copied, setCopied] = useState(false);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [lastReadChatId, setLastReadChatId] = useState<string | null>(null);
  const [latestChatToast, setLatestChatToast] = useState<ChatMessage | null>(null);
  const lastSeenChatToastIdRef = useRef<string | null>(null);
  const chatInitRef = useRef(false);
  const [editingPassword, setEditingPassword] = useState(false);
  const [passwordDraft, setPasswordDraft] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    const newest = chatMessages[chatMessages.length - 1];
    if (!newest) return;
    if (!chatInitRef.current) {
      chatInitRef.current = true;
      lastSeenChatToastIdRef.current = newest.id;
      setLastReadChatId(newest.id);
      return;
    }
    if (chatOpen) {
      lastSeenChatToastIdRef.current = newest.id;
      setLastReadChatId(newest.id);
      setLatestChatToast(null);
      return;
    }
    if (newest.id !== lastSeenChatToastIdRef.current && newest.uid !== uid) {
      lastSeenChatToastIdRef.current = newest.id;
      setLatestChatToast(newest);
      const t = window.setTimeout(() => {
        setLatestChatToast((cur) => (cur?.id === newest.id ? null : cur));
      }, 4000);
      return () => window.clearTimeout(t);
    }
  }, [chatMessages, chatOpen, uid]);

  const unreadChatCount = useMemo(() => {
    if (chatOpen || chatMessages.length === 0) return 0;
    if (!lastReadChatId) {
      return chatMessages.filter((m) => m.uid !== uid).length;
    }
    const idx = chatMessages.findIndex((m) => m.id === lastReadChatId);
    if (idx === -1) return chatMessages.filter((m) => m.uid !== uid).length;
    return chatMessages.slice(idx + 1).filter((m) => m.uid !== uid).length;
  }, [chatMessages, chatOpen, lastReadChatId, uid]);

  const shareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?room=${code}` : `/?room=${code}`;

  const memberList = dedupeRoomMembers(members, meta.hostUid);

  const onlineHumansCount = memberList.filter(
    ([id, m]) => m.online || id === uid
  ).length;
  const maxBots = Math.max(0, 8 - onlineHumansCount);
  const clampedBots = Math.min(maxBots, meta.botCount);
  const totalPlayers = onlineHumansCount + clampedBots;
  const canStart = totalPlayers >= 3 && totalPlayers <= 8;
  const turnDirection: TurnDirection = meta.turnDirection ?? 'kiri';
  const botDifficulty: BotDifficulty = meta.botDifficulty ?? 'medium';
  const randomSeats = meta.randomSeats ?? true;
  const botDiffLabel =
    BOT_DIFFICULTY_OPTIONS.find((o) => o.id === botDifficulty)?.label ?? 'Medium';

  const latestEmojiByUid: Record<string, string> = {};
  for (const burst of emojiBursts) {
    latestEmojiByUid[burst.uid] = burst.emoji;
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard failures
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Kabin — Jom Main Kad!',
          text: `Jom main Kabin! Masuk bilik ${code}:`,
          url: shareUrl,
        });
      } catch {
        // user cancelled
      }
    } else {
      handleCopy();
    }
  };

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(
    `Jom main Kabin! Masuk bilik ${code}: ${shareUrl}`
  )}`;

  const hasScoreboard = Object.keys(scoreboard?.entries ?? {}).length > 0;
  const getMemberScore = (memberId: string, m: RoomMember) => {
    if (!scoreboard) return null;
    const key = (m.clientId?.trim() || `h:${memberId}`).replace(/[.#$[\]/]/g, '_');
    return scoreboard.entries[key] ?? null;
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onChangeRoomPassword) return;
    setPasswordBusy(true);
    setPasswordError(null);
    try {
      await onChangeRoomPassword(passwordDraft);
      setPasswordDraft('');
      setEditingPassword(false);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Gagal menetapkan kata laluan.');
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleRemovePassword = async () => {
    if (!onChangeRoomPassword) return;
    setPasswordBusy(true);
    setPasswordError(null);
    try {
      await onChangeRoomPassword(null);
      setEditingPassword(false);
      setPasswordDraft('');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Gagal membuang kata laluan.');
    } finally {
      setPasswordBusy(false);
    }
  };

  return (
    <div className="felt-surface min-h-[100dvh] w-full flex flex-col items-center justify-between px-4 py-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-y-auto">
      {/* Top Bar */}
      <div className="w-full max-w-md flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onLeave}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-950/70 hover:bg-rose-900/80 border border-rose-400/30 text-rose-100 text-xs font-bold transition cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Keluar Bilik
        </button>

        <VoiceControls voice={voice} />
      </div>

      {voice.otherVoicePeers > 0 && !voice.joined && (
        <div className="w-full max-w-md mt-2.5 rounded-2xl bg-emerald-900/85 border border-emerald-300/40 px-3.5 py-2 flex items-center justify-between gap-2 shadow-lg">
          <span className="text-xs font-bold text-emerald-50">
            🔊 Kawan sedang buka Suara — Sertai untuk dengar &amp; bercakap
          </span>
          <button
            type="button"
            disabled={voice.joining}
            onClick={() => voice.join().catch(() => {})}
            className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black shrink-0 cursor-pointer disabled:opacity-50"
          >
            Sertai Suara
          </button>
        </div>
      )}

      <div className="w-full max-w-md my-4 space-y-4">
        {/* Room Code & Share Card */}
        <div className="rounded-3xl bg-emerald-950/75 backdrop-blur-md border border-emerald-300/20 p-5 shadow-xl text-center space-y-3">
          <div className="flex items-center justify-center gap-2">
            <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-200/75">
              Kod Bilik
            </p>
            {meta.hasPassword && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/35 text-amber-300 text-[10px] font-bold">
                <Lock className="w-2.5 h-2.5" />
                Kata Laluan
              </span>
            )}
          </div>
          <div className="text-4xl font-black tracking-[0.25em] text-amber-300 pl-2">
            {code}
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              onClick={handleCopy}
              className="h-10 rounded-xl bg-emerald-900/70 hover:bg-emerald-800 border border-emerald-400/25 text-emerald-50 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Disalin!' : 'Salin Pautan'}</span>
            </button>

            <button
              type="button"
              onClick={handleNativeShare}
              className="h-10 rounded-xl bg-emerald-900/70 hover:bg-emerald-800 border border-emerald-400/25 text-emerald-50 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Kongsi</span>
            </button>

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="h-10 rounded-xl bg-[#25D366]/90 hover:bg-[#25D366] text-slate-950 text-xs font-black flex items-center justify-center gap-1.5"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </a>
          </div>
        </div>

        {/* Members List */}
        <div className="rounded-3xl bg-emerald-950/75 backdrop-blur-md border border-emerald-300/20 p-4 shadow-xl space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-emerald-200/80">
              Pemain Dalam Bilik ({memberList.length})
            </h2>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-amber-300">
                Jumlah: {totalPlayers}
              </span>
              {hasScoreboard && (
                <button
                  type="button"
                  onClick={() => setShowScoreboard(true)}
                  aria-label="Rekod Menang Kalah"
                  title="Rekod Menang & Kalah"
                  className="h-7 px-2 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trophy className="w-3 h-3" />
                  <span>Rekod</span>
                </button>
              )}
              {onSendChat && (
                <button
                  type="button"
                  onClick={() => {
                    setChatOpen(true);
                    setLatestChatToast(null);
                    const newest = chatMessages[chatMessages.length - 1];
                    if (newest) setLastReadChatId(newest.id);
                  }}
                  aria-label="Sembang Teks"
                  title="Sembang Teks"
                  className="relative h-8 px-2.5 rounded-full bg-emerald-950/85 hover:bg-emerald-900 border border-emerald-300/45 text-emerald-100 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                  <span>Chat</span>
                  {unreadChatCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center shadow">
                      {unreadChatCount > 9 ? '9+' : unreadChatCount}
                    </span>
                  )}
                </button>
              )}
              {onSendEmoji && (
                <EmojiPickerButton onSend={onSendEmoji} align="right" />
              )}
            </div>
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto">
            {memberList.map(([id, m]) => {
              const isMe = id === uid;
              const isRoomHost = id === meta.hostUid;
              const inVoice = voice.voiceIds.has(id);
              const isSpeaking = voice.speakingIds.has(id);
              const score = getMemberScore(id, m);

              return (
                <div
                  key={id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-emerald-900/45 border border-emerald-400/15"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative shrink-0">
                      <div
                        style={{ backgroundColor: m.avatarColor }}
                        className={[
                          'w-8 h-8 rounded-full flex items-center justify-center text-xs font-black text-slate-950',
                          isSpeaking
                            ? 'ring-2 ring-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)] animate-pulse'
                            : '',
                        ].join(' ')}
                      >
                        {m.name.charAt(0).toUpperCase()}
                      </div>
                      {latestEmojiByUid[id] && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute -top-2.5 -left-1.5 z-20 text-base leading-none drop-shadow animate-bounce"
                        >
                          {latestEmojiByUid[id]}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-white truncate">
                          {m.name} {isMe && '(Anda)'}
                        </span>
                        {isRoomHost && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded bg-amber-400/20 border border-amber-400/40 text-amber-300 text-[10px] font-black">
                            <Crown className="w-2.5 h-2.5" />
                            Hos
                          </span>
                        )}
                        {!m.online && !isMe && (
                          <span className="px-1.5 py-[1px] rounded bg-slate-700/80 text-slate-200 text-[9px] font-bold">
                            Luar talian
                          </span>
                        )}
                        {score && score.games > 0 && (
                          <span className="px-1.5 py-[1px] rounded bg-emerald-800/80 border border-emerald-400/20 text-emerald-200 text-[9px] font-bold shrink-0">
                            {score.wins}M·{score.losses}K
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {inVoice && (
                      <Headphones
                        className={[
                          'w-4 h-4',
                          isSpeaking ? 'text-emerald-300' : 'text-emerald-200/70',
                        ].join(' ')}
                      />
                    )}
                    <span
                      className={[
                        'w-2.5 h-2.5 rounded-full',
                        m.online ? 'bg-emerald-400' : 'bg-slate-500',
                      ].join(' ')}
                      title={m.online ? 'Dalam talian' : 'Luar talian'}
                    />
                    {isHost && !isRoomHost && !isMe && (
                      <button
                        type="button"
                        onClick={() => onKickMember(id)}
                        aria-label={`Buang ${m.name}`}
                        title={`Buang ${m.name} daripada bilik`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-400/40 text-rose-200 text-[10px] font-bold transition cursor-pointer"
                      >
                        <UserMinus className="w-3 h-3" />
                        <span>Buang</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Host Controls: Turn Direction, Bot Stepper, Bot Difficulty & Start */}
          {isHost ? (
            <div className="pt-2 border-t border-emerald-400/15 space-y-2.5">
              {/* Arah Pusingan */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeTurnDirection('kanan')}
                  className={[
                    'h-9 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer',
                    turnDirection === 'kanan'
                      ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                      : 'bg-emerald-900/50 text-emerald-100 border-emerald-400/20 hover:bg-emerald-800/60',
                  ].join(' ')}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Mula Kanan</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTurnDirection('kiri')}
                  className={[
                    'h-9 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer',
                    turnDirection === 'kiri'
                      ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                      : 'bg-emerald-900/50 text-emerald-100 border-emerald-400/20 hover:bg-emerald-800/60',
                  ].join(' ')}
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Mula Kiri</span>
                </button>
              </div>

              {/* Susunan Duduk (Owner bilik sahaja) */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeRandomSeats(true)}
                  className={[
                    'h-9 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer',
                    randomSeats
                      ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                      : 'bg-emerald-900/50 text-emerald-100 border-emerald-400/20 hover:bg-emerald-800/60',
                  ].join(' ')}
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Susunan Rawak</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeRandomSeats(false)}
                  className={[
                    'h-9 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer',
                    !randomSeats
                      ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                      : 'bg-emerald-900/50 text-emerald-100 border-emerald-400/20 hover:bg-emerald-800/60',
                  ].join(' ')}
                >
                  <ListOrdered className="w-3.5 h-3.5" />
                  <span>Ikut Turutan</span>
                </button>
              </div>

              {/* Bot AI Count */}
              <div className="flex items-center justify-between rounded-2xl bg-emerald-900/45 border border-emerald-400/15 px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <Bot className="w-4 h-4 text-amber-300" />
                  <div>
                    <p className="text-xs font-bold text-white">Bot AI Tambahan</p>
                    <p className="text-[10px] text-emerald-200/70">
                      Jumlah pemain: {totalPlayers} (3–8 pemain)
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={clampedBots <= 0}
                    onClick={() => onChangeBots(clampedBots - 1)}
                    aria-label="Kurangkan bot"
                    className="w-8 h-8 rounded-lg bg-emerald-800/80 border border-emerald-400/25 text-white flex items-center justify-center disabled:opacity-35 cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-5 text-center font-black text-sm text-amber-300">
                    {clampedBots}
                  </span>
                  <button
                    type="button"
                    disabled={clampedBots >= maxBots}
                    onClick={() => onChangeBots(clampedBots + 1)}
                    aria-label="Tambah bot"
                    className="w-8 h-8 rounded-lg bg-emerald-800/80 border border-emerald-400/25 text-white flex items-center justify-center disabled:opacity-35 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Bot Difficulty Selector when >= 1 bot */}
              {clampedBots > 0 && (
                <div className="rounded-2xl bg-emerald-900/35 border border-emerald-400/15 p-2.5 space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-200/75 px-0.5">
                    Tahap Bot AI
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {BOT_DIFFICULTY_OPTIONS.map((opt) => {
                      const active = botDifficulty === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChangeBotDifficulty(opt.id)}
                          className={[
                            'py-1.5 px-1 rounded-lg border text-[10px] font-extrabold transition cursor-pointer truncate',
                            active
                              ? 'bg-amber-400 text-slate-950 border-amber-300'
                              : 'bg-emerald-950/60 text-emerald-100 border-emerald-400/20 hover:bg-emerald-900/60',
                          ].join(' ')}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Room Password Toggle (Host Only) */}
              {onChangeRoomPassword && (
                <div className="rounded-2xl bg-emerald-900/35 border border-emerald-400/15 px-3 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {meta.hasPassword ? (
                        <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      ) : (
                        <Unlock className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white">Kata Laluan Bilik</p>
                        <p className="text-[10px] text-emerald-200/70">
                          {meta.hasPassword ? 'Aktif — perlu kata laluan' : 'Terbuka (tiada kata laluan)'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {meta.hasPassword && !editingPassword && (
                        <button
                          type="button"
                          disabled={passwordBusy}
                          onClick={handleRemovePassword}
                          className="px-2 py-1 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-400/35 text-rose-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          Buang
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={passwordBusy}
                        onClick={() => {
                          setEditingPassword((v) => !v);
                          setPasswordError(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-800/80 hover:bg-emerald-700 border border-emerald-400/25 text-emerald-50 text-[10px] font-bold cursor-pointer"
                      >
                        {editingPassword ? 'Batal' : meta.hasPassword ? 'Tukar' : 'Tetapkan'}
                      </button>
                    </div>
                  </div>

                  {editingPassword && (
                    <form onSubmit={handleSavePassword} className="space-y-1.5">
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          maxLength={24}
                          value={passwordDraft}
                          onChange={(e) => setPasswordDraft(e.target.value)}
                          placeholder="Kata laluan (min 3 aksara)..."
                          className="flex-1 rounded-lg bg-emerald-950/75 border border-emerald-400/30 px-2.5 py-1.5 text-xs font-semibold text-white placeholder:text-emerald-200/40 focus:outline-none focus:ring-1 focus:ring-amber-400"
                        />
                        <button
                          type="submit"
                          disabled={passwordBusy || passwordDraft.trim().length < 3}
                          className="px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-45"
                        >
                          Simpan
                        </button>
                      </div>
                      {passwordError && (
                        <p className="text-[10px] font-bold text-rose-300">{passwordError}</p>
                      )}
                    </form>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={!canStart}
                onClick={onStartGame}
                className="w-full h-12 rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-black text-sm shadow-[0_8px_22px_rgba(245,158,11,0.35)] hover:brightness-105 active:scale-[0.98] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
              >
                <Play className="w-4 h-4 fill-slate-950" />
                <span>Mula Permainan ({totalPlayers} Pemain)</span>
              </button>
            </div>
          ) : (
            <div className="pt-2 border-t border-emerald-400/15 text-center py-2 space-y-1">
              <p className="text-[11px] font-bold text-emerald-200/80">
                Arah: {turnDirection === 'kanan' ? '↺ Mula Kanan' : '↻ Mula Kiri'} • Susunan:{' '}
                {randomSeats ? '🎲 Rawak' : '📋 Ikut Turutan'}
                {clampedBots > 0 ? ` • Bot: ${botDiffLabel}` : ''}
              </p>
              <p className="text-xs font-semibold text-amber-200 animate-pulse">
                Menunggu host memulakan permainan...
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="text-[11px] text-emerald-200/50 text-center">
        Tekan &ldquo;Suara&rdquo; di atas untuk berbual dengan kawan-kawan.
      </div>

      <EmojiFloatingFeed bursts={emojiBursts} />
      {latestChatToast && onSendChat && (
        <button
          type="button"
          onClick={() => {
            setChatOpen(true);
            setLatestChatToast(null);
            const newest = chatMessages[chatMessages.length - 1];
            if (newest) setLastReadChatId(newest.id);
          }}
          className="fixed bottom-4 left-4 right-4 max-w-md mx-auto z-40 px-3.5 py-2 rounded-2xl bg-emerald-950/95 border border-emerald-300/40 shadow-xl text-left flex items-center gap-2 cursor-pointer"
        >
          <span
            style={{ backgroundColor: latestChatToast.avatarColor }}
            className="w-5 h-5 rounded-full text-[9px] font-black text-slate-950 flex items-center justify-center shrink-0"
          >
            {latestChatToast.name.charAt(0).toUpperCase()}
          </span>
          <span className="text-xs text-emerald-50 truncate">
            <span className="font-extrabold text-amber-300">{latestChatToast.name}: </span>
            {latestChatToast.text}
          </span>
        </button>
      )}
      {onSendChat && (
        <ChatDrawer
          open={chatOpen}
          messages={chatMessages}
          myId={uid}
          onSend={onSendChat}
          onClose={() => setChatOpen(false)}
        />
      )}
      <ScoreboardModal
        open={showScoreboard}
        scoreboard={scoreboard}
        onClose={() => setShowScoreboard(false)}
      />
    </div>
  );
}
