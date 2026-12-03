/**
 * Lightweight WebAudio SFX for the Flight Deck drills.
 *
 * No external assets — every sound is an oscillator envelope. The context is
 * only created after a user gesture, so browsers never block it.
 */

export type FdSfx =
  | 'capture'
  | 'perfect'
  | 'miss'
  | 'gust'
  | 'warn'
  | 'start'
  | 'end'
  | 'newBest';

type Tone = {
  type?: OscillatorType;
  freq: number;
  freqEnd?: number;
  peak?: number;
  dur?: number;
  delay?: number;
};

const RECIPES: Record<FdSfx, Tone[]> = {
  // Rising two-note confirmation.
  capture: [
    { type: 'triangle', freq: 660, freqEnd: 760, peak: 0.16, dur: 0.08 },
    { type: 'triangle', freq: 990, freqEnd: 1100, peak: 0.14, dur: 0.1, delay: 0.07 },
  ],
  // Three-note flourish for a dead-centre hit.
  perfect: [
    { type: 'triangle', freq: 880, freqEnd: 990, peak: 0.16, dur: 0.07 },
    { type: 'triangle', freq: 1175, freqEnd: 1320, peak: 0.16, dur: 0.07, delay: 0.06 },
    { type: 'triangle', freq: 1568, freqEnd: 1760, peak: 0.16, dur: 0.12, delay: 0.12 },
  ],
  // Dull thud.
  miss: [{ type: 'sawtooth', freq: 220, freqEnd: 120, peak: 0.18, dur: 0.18 }],
  // Low rumble for a gust.
  gust: [{ type: 'sawtooth', freq: 140, freqEnd: 90, peak: 0.14, dur: 0.22 }],
  // Sharp warning blip.
  warn: [{ type: 'square', freq: 880, freqEnd: 660, peak: 0.1, dur: 0.07 }],
  start: [
    { type: 'sine', freq: 440, freqEnd: 660, peak: 0.12, dur: 0.12 },
    { type: 'sine', freq: 660, freqEnd: 880, peak: 0.12, dur: 0.12, delay: 0.12 },
  ],
  end: [{ type: 'sine', freq: 520, freqEnd: 260, peak: 0.16, dur: 0.3 }],
  newBest: [
    { type: 'triangle', freq: 880, peak: 0.15, dur: 0.09 },
    { type: 'triangle', freq: 1175, peak: 0.15, dur: 0.09, delay: 0.1 },
    { type: 'triangle', freq: 1568, peak: 0.18, dur: 0.2, delay: 0.2 },
  ],
};

export interface FdAudio {
  unlock: () => void;
  play: (sfx: FdSfx) => void;
  isMuted: () => boolean;
  setMuted: (muted: boolean) => void;
  toggle: () => boolean;
}

export function createFdAudio(storageKey = 'flightDeckAudioMuted'): FdAudio {
  let muted = readMuted(storageKey);
  let ctx: AudioContext | null = null;

  function readMuted(key: string): boolean {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  }

  function getCtx(): AudioContext | null {
    if (ctx) return ctx;
    try {
      // SAFETY: `webkitAudioContext` is a Safari-only global absent from the
      // DOM lib. The cast only widens the narrowed window type so the optional
      // lookup type-checks; the `if (!AC)` guard below rejects the undefined
      // case, so no unverified value escapes.
      const legacy = window as unknown as { webkitAudioContext?: typeof AudioContext };
      const AC = window.AudioContext || legacy.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function unlock(): void {
    const c = getCtx();
    if (c && c.state === 'suspended') {
      try {
        void c.resume();
      } catch {
        /* ignore */
      }
    }
  }

  function playOne(c: AudioContext, tone: Tone, now: number): void {
    const osc = c.createOscillator();
    const gain = c.createGain();
    const start = now + (tone.delay ?? 0);
    const dur = tone.dur ?? 0.1;
    const peak = tone.peak ?? 0.15;

    osc.type = tone.type ?? 'sine';
    osc.frequency.setValueAtTime(tone.freq, start);
    if (tone.freqEnd != null && tone.freqEnd !== tone.freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, tone.freqEnd), start + dur);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  function play(sfx: FdSfx): void {
    if (muted) return;
    const c = getCtx();
    if (!c) return;
    if (c.state === 'suspended') unlock();
    const now = c.currentTime;
    for (const tone of RECIPES[sfx]) playOne(c, tone, now);
  }

  return {
    unlock,
    play,
    isMuted: () => muted,
    setMuted: (next: boolean) => {
      muted = next;
      try {
        localStorage.setItem(storageKey, next ? '1' : '0');
      } catch {
        /* ignore */
      }
    },
    toggle: () => {
      const next = !muted;
      try {
        localStorage.setItem(storageKey, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      muted = next;
      return next;
    },
  };
}
