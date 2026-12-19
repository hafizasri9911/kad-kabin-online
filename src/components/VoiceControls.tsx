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
  let canClickReconnect = false;

  if (voice.connectedPeers > 0) {
    const highPing = voice.avgRttMs !== null && voice.avgRttMs > 280;
    const rttText = voice.avgRttMs !== null ? ` • ${voice.avgRttMs}ms` : '';
    statusFull = `Live (${voice.connectedPeers + 1})${!compact ? rttText : ''}`;
    statusShort = `${voice.connectedPeers + 1}`;
    statusClasses = highPing
      ? 'bg-amber-950/90 border-amber-400/55 text-amber-200'
      : 'bg-emerald-900/90 border-emerald-300/45 text-emerald-100';
    dotClasses = highPing ? 'bg-amber-400' : 'bg-emerald-400';
  } else if (voice.otherVoicePeers > 0 && voice.hasFailedPeer) {
    statusFull = 'Gagal P2P • Cuba Lagi';
    statusShort = '↻';
    statusClasses = 'bg-rose-950/90 hover:bg-rose-900 border-rose-400/50 text-rose-200 cursor-pointer';
    dotClasses = 'bg-rose-400';
    canClickReconnect = true;
  } else if (voice.otherVoicePeers > 0) {
    statusFull = 'Menyambung...';
    statusShort = '...';
    statusClasses = 'bg-amber-950/85 hover:bg-amber-900 border-amber-400/45 text-amber-200 animate-pulse cursor-pointer';
    dotClasses = 'bg-amber-400 animate-ping';
    canClickReconnect = true;
  }

  return (
    <div className="relative flex items-center gap-1">
      {voice.needsTap && (
        <button
          type="button"
          onClick={() => voice.resumeAudio().catch(() => {})}
          className={[
            'px-2 rounded-lg bg-amber-400 text-slate-950 text-[10px] font-black flex items-center gap-1 animate-pulse cursor-pointer shrink-0',
            compact ? 'h-7 sm:h-8' : 'h-8',
          ].join(' ')}
        >
          <Volume2 className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Ketik untuk dengar suara</span>
        </button>
      )}

      {/* Live Connection Status Pill (clickable to force reconnect when stalled/failed) */}
      {canClickReconnect ? (
        <button
          type="button"
          onClick={() => voice.reconnect().catch(() => {})}
          title={`${statusFull} — Tekan untuk sambung semula`}
          aria-label={`${statusFull} — Tekan untuk sambung semula`}
          className={[
            'rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 shrink-0 whitespace-nowrap transition',
            compact ? 'h-7 sm:h-8 px-1.5 sm:px-2' : 'h-8 px-2 gap-1.5',
            statusClasses,
          ].join(' ')}
        >
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClasses}`} />
          {compact ? (
            <>
              <span className="md:hidden">{statusShort}</span>
              <span className="hidden md:inline">{statusFull}</span>
            </>
          ) : (
            <span>{statusFull}</span>
          )}
        </button>
      ) : (
        <span
          title={statusFull}
          aria-label={statusFull}
          className={[
            'rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 shrink-0 whitespace-nowrap',
            compact ? 'h-7 sm:h-8 px-1.5 sm:px-2' : 'h-8 px-2 gap-1.5',
            statusClasses,
          ].join(' ')}
        >
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClasses}`} />
          {compact ? (
            <>
              <span className="md:hidden">{statusShort}</span>
              <span className="hidden md:inline">{statusFull}</span>
            </>
          ) : (
            <span>{statusFull}</span>
          )}
        </span>
      )}

      {/* Loudspeaker Route Toggle */}
      <button
        type="button"
        disabled={voice.switchingSpeaker}
        onClick={() => voice.toggleLoudspeaker().catch(() => {})}
        aria-label={
          voice.forceLoudspeaker
            ? 'Speaker Anti-Echo Aktif (tekan untuk mod Earphone/Biasa)'
            : 'Mod Earphone/Biasa (tekan untuk Speaker Anti-Echo)'
        }
        title={
          voice.forceLoudspeaker
            ? 'Speaker Anti-Echo Aktif (tekan untuk mod Earphone/Biasa)'
            : 'Mod Earphone/Biasa (tekan untuk Speaker Anti-Echo)'
        }
        className={[
          'rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1 transition shrink-0 cursor-pointer disabled:opacity-50',
          compact ? 'h-7 w-7 sm:h-8 sm:w-8' : 'h-8 px-2.5',
          voice.forceLoudspeaker
            ? 'bg-amber-400 border-amber-200 text-slate-950 shadow-[0_0_10px_rgba(251,191,36,0.45)]'
            : 'bg-emerald-800/85 hover:bg-emerald-700 border-emerald-300/45 text-amber-200',
        ].join(' ')}
      >
        <Volume2 className="w-3.5 h-3.5 shrink-0" />
        {!compact && <span>Speaker</span>}
      </button>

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
          'rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1 transition shrink-0',
          compact ? 'h-7 w-7 sm:h-8 sm:w-8' : 'h-8 px-2.5',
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
          'rounded-lg bg-rose-600/85 hover:bg-rose-500 border border-rose-300/40 text-white text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer shrink-0',
          compact ? 'h-7 w-7 sm:h-8 sm:w-8' : 'h-8 px-2.5',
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
