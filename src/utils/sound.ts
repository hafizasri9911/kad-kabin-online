const SOUND_PREF_KEY = 'kabin_sound_enabled';

class SoundManager {
  private ctx: AudioContext | null = null;
  private enabled: boolean;

  constructor() {
    try {
      const saved = localStorage.getItem(SOUND_PREF_KEY);
      this.enabled = saved === null ? true : saved === 'true';
    } catch {
      this.enabled = true;
    }
    this.attachLifecycleUnlock();
  }

  private attachLifecycleUnlock(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const resumeIfNeeded = () => {
      if (this.enabled && this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        resumeIfNeeded();
      }
    });
    window.addEventListener('pageshow', resumeIfNeeded);
    window.addEventListener('pointerdown', resumeIfNeeded, { passive: true });
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(next: boolean): void {
    this.enabled = next;
    try {
      localStorage.setItem(SOUND_PREF_KEY, String(next));
    } catch {
      // Ignore storage error in restricted modes
    }
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.08,
    delay = 0,
    endFreq?: number
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noiseBurst(durationSec: number, filterFreq: number, gainPeak: number, delay = 0): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const sampleRate = ctx.sampleRate;
    const frameCount = Math.max(1, Math.floor(sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 1.1;

    const now = ctx.currentTime + delay;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    source.start(now);
    source.stop(now + durationSec + 0.01);
  }

  snap(delay = 0): void {
    this.noiseBurst(0.04, 2500, 0.14, delay);
  }

  select(): void {
    this.tone(540, 0.055, 'triangle', 0.045, 0, 660);
  }

  play(): void {
    this.snap(0);
    this.tone(240, 0.08, 'triangle', 0.07, 0, 140);
  }

  shuffle(): void {
    const bursts = 9;
    for (let i = 0; i < bursts; i++) {
      const delay = i * 0.062;
      const freq = 2000 + (i % 3) * 350;
      this.noiseBurst(0.036, freq, 0.09, delay);
    }
  }

  turn(): void {
    this.tone(587.33, 0.08, 'sine', 0.05, 0);
    this.tone(880, 0.12, 'sine', 0.055, 0.075);
  }

  potong(): void {
    this.snap(0);
    this.tone(320, 0.14, 'sawtooth', 0.09, 0, 130);
    this.tone(220, 0.22, 'triangle', 0.1, 0.08, 95);
  }

  discard(): void {
    this.tone(360, 0.08, 'sine', 0.05, 0, 520);
    this.tone(520, 0.1, 'sine', 0.05, 0.06, 680);
  }

  safe(): void {
    this.tone(523.25, 0.12, 'triangle', 0.08, 0);
    this.tone(659.25, 0.12, 'triangle', 0.08, 0.09);
    this.tone(783.99, 0.22, 'triangle', 0.09, 0.18);
  }

  kabin(): void {
    this.tone(293.66, 0.18, 'sawtooth', 0.07, 0, 261.63);
    this.tone(233.08, 0.28, 'sawtooth', 0.07, 0.16, 174.61);
  }

  emoji(): void {
    this.tone(680, 0.055, 'sine', 0.05, 0, 920);
  }
}

export const sound = new SoundManager();
