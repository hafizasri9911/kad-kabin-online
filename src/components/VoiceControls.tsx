import { Mic, MicOff, PhoneOff, Volume2 } from 'lucide-react';
import type { VoiceChatState } from '../online/voiceChat';

interface VoiceControlsProps {
  voice: VoiceChatState;
  compact?: boolean;
}

export function VoiceControls({ voice, compact = false }: VoiceControlsProps) {
  if (!voice.joined) {
    return (
      <div className="relative flex items-center gap-1">
        <button
          type="button"
          disabled={voice.joining}
          onClick={() => voice.join().catch(() => {})}
          aria-label="Sertai sembang suara"
          title="Sembang Suara"
          className={[
            'h-8 rounded-lg bg-emerald-700/80 hover:bg-emerald-600/90 border border-emerald-300/35 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50',
            compact ? 'w-8 sm:w-auto sm:px-2.5' : 'px-3',
          ].join(' ')}
        >
          <Mic className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span className={compact ? 'hidden sm:inline' : ''}>
            {voice.joining ? 'Menyambung...' : 'Suara'}
          </span>
        </button>

        {voice.error && (
          <button
            type="button"
            onClick={voice.clearError}
            className="absolute top-10 right-0 z-50 w-max max-w-[220px] px-2.5 py-1.5 rounded-xl bg-rose-950/95 border border-rose-400/50 text-rose-100 text-[10px] font-semibold shadow-lg text-left"
          >
            {voice.error}
          </button>
        )}
      </div>
    );
  }

  let statusFull = 'Tunggu kawan';
  let statusShort = '1';
  let statusClasses = 'bg-amber-950/80 border-amber-400/40 text-amber-200';
  let dotClasses = 'bg-amber-400';

  if (voice.connectedPeers > 0) {
    statusFull = `Live (${voice.connectedPeers + 1})`;
    statusShort = `${voice.connectedPeers + 1}`;
    statusClasses = 'bg-emerald-900/90 border-emerald-300/45 text-emerald-100';
    dotClasses = 'bg-emerald-400';
  } else if (voice.otherVoicePeers > 0 && voice.hasFailedPeer) {
    statusFull = 'Gagal P2P (cuba WiFi)';
    statusShort = '!';
    statusClasses = 'bg-rose-950/90 border-rose-400/50 text-rose-200';
    dotClasses = 'bg-rose-400';
  } else if (voice.otherVoicePeers > 0) {
    statusFull = 'Menyambung...';
    statusShort = '...';
    statusClasses = 'bg-amber-950/85 border-amber-400/45 text-amber-200 animate-pulse';
    dotClasses = 'bg-amber-400 animate-ping';
  }

  return (
    <div className="relative flex items-center gap-1">
      {voice.needsTap && (
        <button
          type="button"
          onClick={() => voice.resumeAudio().catch(() => {})}
          className="h-8 px-2 rounded-lg bg-amber-400 text-slate-950 text-[10px] font-black flex items-center gap-1 animate-pulse cursor-pointer shrink-0"
        >
          <Volume2 className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Ketik untuk dengar suara</span>
        </button>
      )}

      {/* Live Connection Status Pill */}
      <span
        title={statusFull}
        aria-label={statusFull}
        className={[
          'h-8 px-2 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap',
          statusClasses,
        ].join(' ')}
      >
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClasses}`} />
        {compact ? (
          <>
            <span className="sm:hidden">{statusShort}</span>
            <span className="hidden sm:inline">{statusFull}</span>
          </>
        ) : (
          <span>{statusFull}</span>
        )}
      </span>

      {/* Mic / Listen-only Toggle */}
      <button
        type="button"
        disabled={voice.noMic}
        onClick={() => voice.toggleMute().catch(() => {})}
        aria-label={
          voice.noMic
            ? 'Mod dengar sahaja'
            : voice.muted
              ? 'Buka mikrofon'
              : 'Senyapkan mikrofon'
        }
        title={
          voice.noMic
            ? 'Mod dengar sahaja (tiada mikrofon)'
            : voice.muted
              ? 'Buka mikrofon'
              : 'Senyapkan mikrofon'
        }
        className={[
          'h-8 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1 transition shrink-0',
          compact ? 'w-8 sm:w-auto sm:px-2.5' : 'px-2.5',
          voice.noMic
            ? 'bg-slate-800/80 border-slate-500/40 text-slate-300 cursor-not-allowed'
            : voice.muted
              ? 'bg-rose-900/80 border-rose-400/50 text-rose-100 cursor-pointer'
              : voice.isSelfSpeaking
                ? 'bg-emerald-500 border-emerald-200 text-slate-950 ring-2 ring-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.85)] cursor-pointer'
                : 'bg-emerald-600/90 border-emerald-300/50 text-white cursor-pointer',
        ].join(' ')}
      >
        {voice.muted || voice.noMic ? (
          <MicOff className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Mic className="w-3.5 h-3.5 shrink-0" />
        )}
        {!compact && (
          <span>
            {voice.noMic ? 'Dengar Sahaja' : voice.muted ? 'Senyap' : 'Mikrofon'}
          </span>
        )}
      </button>

      {/* Leave Voice */}
      <button
        type="button"
        onClick={() => voice.leave().catch(() => {})}
        aria-label="Keluar sembang suara"
        title="Keluar sembang suara"
        className={[
          'h-8 rounded-lg bg-rose-600/85 hover:bg-rose-500 border border-rose-300/40 text-white text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer shrink-0',
          compact ? 'w-8 sm:w-auto sm:px-2.5' : 'px-2.5',
        ].join(' ')}
      >
        <PhoneOff className="w-3.5 h-3.5 shrink-0" />
        {!compact && <span>Tamat</span>}
      </button>

      {voice.error && (
        <button
          type="button"
          onClick={voice.clearError}
          className="absolute top-10 right-0 z-50 w-max max-w-[220px] px-2.5 py-1.5 rounded-xl bg-amber-950/95 border border-amber-400/50 text-amber-100 text-[10px] font-semibold shadow-lg text-left"
        >
          {voice.error}
        </button>
      )}
    </div>
  );
}
