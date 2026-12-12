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
            className="absolute top-10 right-0 z-50 w-max max-w-[210px] px-2.5 py-1.5 rounded-xl bg-rose-950/95 border border-rose-400/50 text-rose-100 text-[10px] font-semibold shadow-lg text-left"
          >
            {voice.error}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative flex items-center gap-1">
      {voice.needsTap && (
        <button
          type="button"
          onClick={() => voice.resumeAudio().catch(() => {})}
          className="h-8 px-2 rounded-lg bg-amber-400 text-slate-950 text-[10px] font-black flex items-center gap-1 animate-pulse cursor-pointer"
        >
          <Volume2 className="w-3.5 h-3.5" />
          <span>Ketik untuk dengar suara</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => voice.toggleMute().catch(() => {})}
        aria-label={voice.muted ? 'Buka mikrofon' : 'Senyapkan mikrofon'}
        title={voice.muted ? 'Buka mikrofon' : 'Senyapkan mikrofon'}
        className={[
          'h-8 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer',
          compact ? 'w-8 sm:w-auto sm:px-2.5' : 'px-2.5',
          voice.muted
            ? 'bg-rose-900/80 border-rose-400/50 text-rose-100'
            : 'bg-emerald-600/90 border-emerald-300/50 text-white',
        ].join(' ')}
      >
        {voice.muted ? (
          <MicOff className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Mic className="w-3.5 h-3.5 shrink-0" />
        )}
        {!compact && <span>{voice.muted ? 'Senyap' : 'Mikrofon'}</span>}
      </button>

      <button
        type="button"
        onClick={() => voice.leave().catch(() => {})}
        aria-label="Keluar sembang suara"
        title="Keluar sembang suara"
        className={[
          'h-8 rounded-lg bg-rose-600/85 hover:bg-rose-500 border border-rose-300/40 text-white text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer',
          compact ? 'w-8 sm:w-auto sm:px-2.5' : 'px-2.5',
        ].join(' ')}
      >
        <PhoneOff className="w-3.5 h-3.5 shrink-0" />
        {!compact && <span>Tamat</span>}
      </button>
    </div>
  );
}
