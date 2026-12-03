/**
 * Horizon Multitask runtime — DOM + canvas wire-up.
 * All simulation lives in systems/horizon.ts.
 */
import { loadBest, saveBest } from '@shared/storage/bestScore';
import {
  ALT_TARGET,
  RUN_SECONDS,
  altitudeAt,
  capture,
  createMultitask,
  finalScore,
  grade,
  inAltitudeBand,
  isLevel,
  isOutOfLimits,
  nudge,
  tick,
  type MultitaskState,
} from '../systems/horizon';

export const HORIZON_BEST_KEY = 'flightDeckHorizonBest';

export interface HorizonHooks {
  onRunEnd?: (r: { score: number; best: number; isBest: boolean }) => void;
}

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Horizon page missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/horizon/index.html.
  return el as unknown as T;
}

export function mountHorizon(hooks: HorizonHooks = {}): { destroy: () => void } {
  const horizonCanvas = must<HTMLCanvasElement>('hmHorizon');
  const scoreEl = must<HTMLElement>('hmScore');
  const bestEl = must<HTMLElement>('hmBest');
  const timeEl = must<HTMLElement>('hmTime');
  const altEl = must<HTMLElement>('hmAltitude');
  const altBar = must<HTMLElement>('hmAltBar');
  const altFill = must<HTMLElement>('hmAltFill');
  const statusEl = must<HTMLElement>('hmStatus');
  const comboEl = must<HTMLElement>('hmCombo');
  const startBtn = must<HTMLButtonElement>('hmStart');
  const resetBtn = must<HTMLButtonElement>('hmReset');
  const leftBtn = must<HTMLButtonElement>('hmLeft');
  const rightBtn = must<HTMLButtonElement>('hmRight');
  const capBtn = must<HTMLButtonElement>('hmCapture');

  let best = loadBest(HORIZON_BEST_KEY);
  let state: MultitaskState = createMultitask();
  let running = false;
  let rafId = 0;
  let lastTs = 0;

  function setStatus(text: string, tone: 'idle' | 'good' | 'bad' = 'idle'): void {
    statusEl.textContent = text;
    statusEl.classList.toggle('is-good', tone === 'good');
    statusEl.classList.toggle('is-bad', tone === 'bad');
  }

  /** Redraw the artificial horizon at the current attitude. */
  function drawHorizon(): void {
    const ctx = horizonCanvas.getContext('2d');
    if (!ctx) return;

    const rect = horizonCanvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (horizonCanvas.width !== w * dpr || horizonCanvas.height !== h * dpr) {
      horizonCanvas.width = w * dpr;
      horizonCanvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cy = h / 2;
    const cx = w / 2;
    const rad = (state.attitude * Math.PI) / 180;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rad);

    // Sky and ground, oversized so rotation never reveals an edge.
    ctx.fillStyle = '#1D4ED8';
    ctx.fillRect(-w, -h, w * 2, h);
    ctx.fillStyle = '#6b4220';
    ctx.fillRect(-w, 0, w * 2, h);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.lineTo(w, 0);
    ctx.stroke();

    // Pitch ladder
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '10px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const mark of [-20, -10, 10, 20]) {
      const y = (mark / 60) * h;
      const half = mark % 20 === 0 ? w * 0.22 : w * 0.12;
      ctx.beginPath();
      ctx.moveTo(-half, y);
      ctx.lineTo(half, y);
      ctx.stroke();
      ctx.fillText(String(mark), -half - 4, y);
    }
    ctx.restore();

    // Fixed aircraft symbol
    ctx.strokeStyle = '#ffd24a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 34, cy);
    ctx.lineTo(cx - 12, cy);
    ctx.moveTo(cx + 12, cy);
    ctx.lineTo(cx + 34, cy);
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx, cy + 8);
    ctx.stroke();

    // Warning tint outside the envelope
    if (isOutOfLimits(state.attitude)) {
      ctx.fillStyle = 'rgba(220,38,38,0.22)';
      ctx.fillRect(0, 0, w, h);
    }
  }

  function paint(): void {
    scoreEl.textContent = String(finalScore(state));
    bestEl.textContent = String(best);
    timeEl.textContent = `${Math.max(0, RUN_SECONDS - state.time).toFixed(1)}s`;
    altEl.textContent = `${Math.round(state.altitude).toLocaleString()} ft`;
    comboEl.textContent = `x${state.combo}`;

    const band = inAltitudeBand(state.altitude);
    altFill.style.width = `${band ? 100 : Math.max(6, 100 - Math.abs(state.altitude - ALT_TARGET) / 60)}%`;
    altFill.classList.toggle('is-low', !band);
    altBar.setAttribute('aria-valuenow', String(Math.round(state.altitude)));

    const level = isLevel(state.attitude);
    if (running) {
      if (isOutOfLimits(state.attitude)) {
        setStatus('Horizon out of limits — correct now!', 'bad');
      } else if (level && band) {
        setStatus('Both channels held — capture!', 'good');
      } else if (level) {
        setStatus('Horizon level — wait for the altitude band.');
      } else {
        setStatus('Correct the horizon.', 'idle');
      }
    }

    drawHorizon();
  }

  function loop(ts: number): void {
    if (!running) return;
    const dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.05) : 0;
    lastTs = ts;
    state = tick(state, dt);
    paint();
    if (state.ended) {
      finish();
      return;
    }
    rafId = requestAnimationFrame(loop);
  }

  function start(): void {
    state = createMultitask();
    running = true;
    lastTs = 0;
    startBtn.textContent = 'Abort';
    leftBtn.disabled = false;
    rightBtn.disabled = false;
    capBtn.disabled = false;
    paint();
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }

  function stop(): void {
    running = false;
    cancelAnimationFrame(rafId);
    rafId = 0;
    leftBtn.disabled = true;
    rightBtn.disabled = true;
    capBtn.disabled = true;
    startBtn.textContent = 'Start Drill';
  }

  function finish(): void {
    stop();
    const score = finalScore(state);
    const isBest = score > best;
    if (isBest) best = saveBest(HORIZON_BEST_KEY, score);
    paint();
    setStatus(`${grade(state)} — ${score} points${isBest ? ' · NEW BEST' : ''}`, isBest ? 'good' : 'idle');
    hooks.onRunEnd?.({ score, best, isBest });
  }

  startBtn.addEventListener('click', () => {
    if (running) finish();
    else start();
  });

  resetBtn.addEventListener('click', () => {
    if (!window.confirm('Reset the Horizon Multitask best score?')) return;
    best = saveBest(HORIZON_BEST_KEY, 0);
    paint();
    setStatus('Best score reset.');
  });

  leftBtn.addEventListener('click', () => {
    if (!running) return;
    state = nudge(state, -1);
    paint();
  });

  rightBtn.addEventListener('click', () => {
    if (!running) return;
    state = nudge(state, 1);
    paint();
  });

  capBtn.addEventListener('click', () => {
    if (!running) return;
    const r = capture(state);
    state = r.state;
    setStatus(
      r.hit ? `Captured +${r.points}` : `Missed — ${Math.abs(r.points)} points lost`,
      r.hit ? 'good' : 'bad',
    );
    paint();
  });

  // Keyboard: arrows correct, space captures.
  const onKey = (e: KeyboardEvent): void => {
    if (!running) return;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      e.preventDefault();
      state = nudge(state, -1);
      paint();
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      e.preventDefault();
      state = nudge(state, 1);
      paint();
    } else if (e.code === 'Space') {
      e.preventDefault();
      const r = capture(state);
      state = r.state;
      paint();
    }
  };
  window.addEventListener('keydown', onKey);

  // Idle paint so the instrument is visible before the first run.
  leftBtn.disabled = true;
  rightBtn.disabled = true;
  capBtn.disabled = true;
  paint();
  setStatus('Hold the horizon level and capture the altitude band.');

  void altitudeAt;

  return {
    destroy: () => {
      stop();
      window.removeEventListener('keydown', onKey);
    },
  };
}
