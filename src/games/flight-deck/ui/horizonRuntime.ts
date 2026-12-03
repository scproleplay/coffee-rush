/**
 * Horizon Multitask runtime — DOM + canvas wire-up.
 * Simulation lives in systems/horizon.ts; sounds in ui/audio.ts.
 */
import * as THREE from 'three';
import { loadBest, saveBest } from '@shared/storage/bestScore';
import { createFdAudio } from './audio';
import { createFlightScene, type FlightScene } from './flightScene';
import {
  ALT_TARGET,
  GUST_FIRST_AT,
  RUN_SECONDS,
  capture,
  createMultitask,
  difficultyAt,
  finalScore,
  grade,
  inAltitudeBand,
  isLevel,
  isOutOfLimits,
  isPerfectCapture,
  nudge,
  streakLabel,
  tick,
  type MultitaskState,
} from '../systems/horizon';

export const HORIZON_BEST_KEY = 'flightDeckHorizonBest';

const COUNTDOWN_STEP_MS = 700;

export interface HorizonHooks {
  onRunEnd?: (r: { score: number; best: number; isBest: boolean }) => void;
}

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Horizon page missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/horizon/index.html.
  return el as unknown as T;
}

function optional<T extends Element>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

type Phase = 'idle' | 'countdown' | 'flying' | 'done';

export function mountHorizon(hooks: HorizonHooks = {}): { destroy: () => void } {
  const canvas = must<HTMLCanvasElement>('hmHorizon');
  const wrap = optional<HTMLElement>('hmWrap');
  const scoreEl = must<HTMLElement>('hmScore');
  const bestEl = must<HTMLElement>('hmBest');
  const timeEl = must<HTMLElement>('hmTime');
  const altEl = must<HTMLElement>('hmAltitude');
  const altBar = must<HTMLElement>('hmAltBar');
  const altFill = must<HTMLElement>('hmAltFill');
  const statusEl = must<HTMLElement>('hmStatus');
  const comboEl = must<HTMLElement>('hmCombo');
  const streakEl = optional<HTMLElement>('hmStreak');
  const gustEl = optional<HTMLElement>('hmGust');
  const popupsEl = optional<HTMLElement>('hmPopups');
  const countdownEl = optional<HTMLElement>('hmCountdown');
  const muteBtn = optional<HTMLButtonElement>('hmMute');
  const startBtn = must<HTMLButtonElement>('hmStart');
  const resetBtn = must<HTMLButtonElement>('hmReset');
  const leftBtn = must<HTMLButtonElement>('hmLeft');
  const rightBtn = must<HTMLButtonElement>('hmRight');
  const capBtn = must<HTMLButtonElement>('hmCapture');

  const audio = createFdAudio();

  let flightScene: FlightScene | null = null;
  try {
    flightScene = createFlightScene(canvas);
  } catch {
    // WebGL unavailable — the drill still runs, just without the 3D view.
    flightScene = null;
  }

  let best = loadBest(HORIZON_BEST_KEY);
  let state: MultitaskState = createMultitask();
  let phase: Phase = 'idle';
  let rafId = 0;
  let lastTs = 0;
  let countdownTimers: ReturnType<typeof setTimeout>[] = [];
  let warnedOut = false;

  /* ------------------------------------------------------------- feedback */

  function setStatus(text: string, tone: 'idle' | 'good' | 'bad' = 'idle'): void {
    statusEl.textContent = text;
    statusEl.classList.toggle('is-good', tone === 'good');
    statusEl.classList.toggle('is-bad', tone === 'bad');
  }

  /** Floating score text over the instrument. */
  function popup(text: string, tone: 'good' | 'perfect' | 'bad'): void {
    if (!popupsEl) return;
    const el = document.createElement('span');
    el.className = `fd-popup fd-popup--${tone}`;
    el.textContent = text;
    // Slight horizontal scatter so rapid hits do not stack invisibly.
    el.style.left = `${44 + Math.random() * 12}%`;
    popupsEl.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  function shake(strength: number): void {
    if (!wrap) return;
    wrap.classList.remove('is-shaking', 'is-shaking-hard');
    void wrap.offsetWidth; // restart the animation
    wrap.classList.add(strength > 0.5 ? 'is-shaking-hard' : 'is-shaking');
  }

  function paintMute(): void {
    if (!muteBtn) return;
    const muted = audio.isMuted();
    muteBtn.textContent = muted ? '🔇 Muted' : '🔊 Sound';
    muteBtn.setAttribute('aria-pressed', String(muted));
  }

  /* --------------------------------------------------------------- canvas */

  /**
   * Render the 3D view. The aircraft banks with `attitude`, and its nose
   * pitches with the altitude deviation so the two channels read visually.
   */
  function draw(): void {
    if (!flightScene) return;
    const altDelta = state.altitude - ALT_TARGET;
    flightScene.render({
      bankDeg: -state.attitude,
      pitchDeg: THREE.MathUtils.clamp(altDelta / 60, -12, 12),
      throttle: phase === 'flying' ? 1 : 0.15,
      altitude: altDelta,
    });
  }

  /* ---------------------------------------------------------------- paint */

  function paint(): void {
    const diff = difficultyAt(state.time);
    const band = inAltitudeBand(state.altitude, diff.tolerance);
    const perfect = isPerfectCapture(state.altitude, diff.tolerance);

    scoreEl.textContent = String(finalScore(state));
    bestEl.textContent = String(best);
    timeEl.textContent = `${Math.max(0, RUN_SECONDS - state.time).toFixed(1)}s`;
    altEl.textContent = `${Math.round(state.altitude).toLocaleString()} ft`;
    comboEl.textContent = `x${state.combo}`;

    // Band meter: full inside the band, and a highlight at dead centre.
    if (perfect) {
      altFill.style.width = '100%';
      altFill.classList.remove('is-low');
      altFill.classList.add('is-perfect');
    } else if (band) {
      altFill.style.width = '78%';
      altFill.classList.remove('is-low', 'is-perfect');
    } else {
      const off = Math.abs(state.altitude - ALT_TARGET);
      altFill.style.width = `${Math.max(4, 60 - off / 60)}%`;
      altFill.classList.add('is-low');
      altFill.classList.remove('is-perfect');
    }
    altBar.setAttribute('aria-valuenow', String(Math.round(state.altitude)));

    if (streakEl) {
      const label = streakLabel(state.combo);
      streakEl.textContent = label;
      streakEl.classList.toggle('is-on', label !== '');
    }

    if (gustEl) {
      const untilGust = state.nextGust - state.time;
      const imminent = phase === 'flying' && untilGust <= 2;
      gustEl.textContent = imminent ? `GUST IN ${Math.max(0, untilGust).toFixed(1)}s` : '';
      gustEl.classList.toggle('is-armed', imminent);
    }

    if (phase === 'flying') {
      if (isOutOfLimits(state.attitude)) {
        setStatus('Out of limits — correct now!', 'bad');
      } else if (isLevel(state.attitude) && perfect) {
        setStatus('Dead centre — capture!', 'good');
      } else if (isLevel(state.attitude) && band) {
        setStatus('In the band — capture!', 'good');
      } else if (isLevel(state.attitude)) {
        setStatus('Level held. Wait for the band.');
      } else if (band) {
        setStatus('Band open — level the horizon.');
      } else {
        setStatus('Correct the horizon.');
      }
    }

    draw();
  }

  /* ----------------------------------------------------------------- loop */

  function loop(ts: number): void {
    if (phase !== 'flying') return;
    const dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.05) : 0;
    lastTs = ts;

    const before = state;
    state = tick(state, dt);

    // Gust feedback.
    if (state.gusts > before.gusts) {
      audio.play('gust');
      shake(0.7);
      popup('GUST', 'bad');
    }

    // Entering / leaving the limit warns once rather than every frame.
    const out = isOutOfLimits(state.attitude);
    if (out && !warnedOut) {
      audio.play('warn');
      warnedOut = true;
    } else if (!out) {
      warnedOut = false;
    }

    paint();

    if (state.ended) {
      finish();
      return;
    }
    rafId = requestAnimationFrame(loop);
  }

  /* --------------------------------------------------------------- phases */

  function clearCountdown(): void {
    for (const t of countdownTimers) clearTimeout(t);
    countdownTimers = [];
  }

  function start(): void {
    if (phase === 'countdown' || phase === 'flying') return;
    audio.unlock();
    state = createMultitask();
    phase = 'countdown';
    lastTs = 0;
    warnedOut = false;
    startBtn.textContent = 'Abort';
    leftBtn.disabled = true;
    rightBtn.disabled = true;
    capBtn.disabled = true;
    paint();

    // 3-2-1-GO, then fly.
    const steps = ['3', '2', '1', 'GO'];
    clearCountdown();
    steps.forEach((label, i) => {
      countdownTimers.push(
        setTimeout(() => {
          if (phase !== 'countdown') return;
          if (countdownEl) {
            countdownEl.hidden = false;
            countdownEl.textContent = label;
            countdownEl.classList.remove('is-go');
            void countdownEl.offsetWidth;
            countdownEl.classList.add('is-show');
            if (label === 'GO') countdownEl.classList.add('is-go');
          }
          audio.play(label === 'GO' ? 'start' : 'warn');
          if (label === 'GO') {
            countdownTimers.push(
              setTimeout(() => {
                if (countdownEl) countdownEl.hidden = true;
              }, 450),
            );
            beginFlying();
          }
        }, i * COUNTDOWN_STEP_MS),
      );
    });
  }

  function beginFlying(): void {
    if (phase !== 'countdown') return;
    phase = 'flying';
    flightScene?.setLive(true);
    lastTs = 0;
    leftBtn.disabled = false;
    rightBtn.disabled = false;
    capBtn.disabled = false;
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }

  function stop(): void {
    clearCountdown();
    cancelAnimationFrame(rafId);
    rafId = 0;
    leftBtn.disabled = true;
    rightBtn.disabled = true;
    capBtn.disabled = true;
    if (countdownEl) countdownEl.hidden = true;
  }

  function finish(): void {
    stop();
    phase = 'done';
    const score = finalScore(state);
    const isBest = score > best;
    if (isBest) best = saveBest(HORIZON_BEST_KEY, score);
    paint();
    startBtn.textContent = 'Fly Again';
    audio.play(isBest ? 'newBest' : 'end');
    setStatus(
      `${grade(state)} — ${score} pts · best combo x${state.bestCombo}${
        isBest ? ' · NEW BEST' : ''
      }`,
      isBest ? 'good' : 'idle',
    );
    if (streakEl) streakEl.textContent = '';
    if (gustEl) gustEl.textContent = '';
    hooks.onRunEnd?.({ score, best, isBest });
  }

  /* --------------------------------------------------------------- inputs */

  function doNudge(dir: -1 | 1): void {
    if (phase !== 'flying') return;
    state = nudge(state, dir);
    paint();
  }

  function doCapture(): void {
    if (phase !== 'flying') return;
    const before = state;
    const r = capture(state);
    state = r.state;

    if (r.hit) {
      audio.play(r.perfect ? 'perfect' : 'capture');
      popup(r.perfect ? `PERFECT +${r.points}` : `+${r.points}`, r.perfect ? 'perfect' : 'good');
      if (r.perfect) shake(0.35);
      if (state.combo > before.combo) {
        const label = streakLabel(state.combo);
        if (label && streakLabel(before.combo) !== label) {
          popup(label, 'perfect');
        }
      }
    } else {
      audio.play('miss');
      popup(`−${Math.abs(r.points)}`, 'bad');
      shake(0.5);
    }
    paint();
  }

  startBtn.addEventListener('click', () => {
    if (phase === 'flying' || phase === 'countdown') finish();
    else start();
  });

  resetBtn.addEventListener('click', () => {
    if (!window.confirm('Reset the Horizon Multitask best score?')) return;
    best = saveBest(HORIZON_BEST_KEY, 0);
    paint();
    setStatus('Best score reset.');
  });

  leftBtn.addEventListener('click', () => doNudge(-1));
  rightBtn.addEventListener('click', () => doNudge(1));
  capBtn.addEventListener('click', () => doCapture());

  muteBtn?.addEventListener('click', () => {
    audio.unlock();
    audio.toggle();
    paintMute();
  });

  const onKey = (e: KeyboardEvent): void => {
    if (phase !== 'flying') return;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      e.preventDefault();
      doNudge(-1);
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      e.preventDefault();
      doNudge(1);
    } else if (e.code === 'Space') {
      e.preventDefault();
      doCapture();
    }
  };
  window.addEventListener('keydown', onKey);

  /* ----------------------------------------------------------------- boot */

  leftBtn.disabled = true;
  rightBtn.disabled = true;
  capBtn.disabled = true;
  paintMute();
  paint();
  setStatus(`Hold the horizon and hit the band. Gusts start at ${GUST_FIRST_AT}s.`);


  return {
    destroy: () => {
      stop();
      window.removeEventListener('keydown', onKey);
      flightScene?.dispose();
    },
  };
}
