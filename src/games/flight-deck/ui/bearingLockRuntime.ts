/**
 * Bearing Lock runtime — DOM + canvas wire-up.
 * Pure rules live in systems/bearingLock.ts; drawing lives in ui/radar.ts.
 */
import { loadBest, saveBest } from '@shared/storage/bestScore';
import {
  BEARINGS,
  ROUND_SECONDS,
  blipForBearing,
  buildOptions,
  formatBearing,
  nextStreak,
  pointsForStreak,
  randomBearing,
  type Bearing,
  type Blip,
} from '../systems/bearingLock';
import { drawRadar } from '../ui/radar';

export const BEARING_BEST_KEY = 'flightDeckBearingLockBest';

/** Callbacks so the page can react to a finished run (leaderboard, etc). */
export interface BearingLockHooks {
  onRunEnd?: (result: { score: number; best: number; isBest: boolean }) => void;
}

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Flight Deck missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/index.html; each call site names
  // its own element type. A mismatch surfaces immediately as a runtime error.
  return el as unknown as T;
}

export interface BearingLockApi {
  start: () => void;
  resetBest: () => void;
  getScore: () => number;
  destroy: () => void;
}

export function mountBearingLock(hooks: BearingLockHooks = {}): BearingLockApi {
  const canvas = must<HTMLCanvasElement>('fdRadar');
  const optionsEl = must<HTMLElement>('fdBlOptions');
  const scoreEl = must<HTMLElement>('fdBlScore');
  const streakEl = must<HTMLElement>('fdBlStreak');
  const streakStat = must<HTMLElement>('fdBlStreakStat');
  const bestEl = must<HTMLElement>('fdBlBest');
  const roundEl = must<HTMLElement>('fdBlRound');
  const roundStat = must<HTMLElement>('fdBlRoundStat');
  const captionEl = must<HTMLElement>('fdBlCaption');
  const statusEl = must<HTMLElement>('fdBlStatus');
  const countdownEl = must<HTMLElement>('fdBlCountdown');
  const countdownBar = must<HTMLElement>('fdBlCountdownBar');
  const countdownFill = must<HTMLElement>('fdBlCountdownFill');
  const startBtn = must<HTMLButtonElement>('fdBlStart');
  const resetBtn = must<HTMLButtonElement>('fdBlReset');

  let score = 0;
  let streak = 0;
  let round = 0;
  let best = loadBest(BEARING_BEST_KEY);

  let answer: Bearing = 0;
  let blip: Blip | null = null;
  let options: number[] = [];
  let secondsLeft = ROUND_SECONDS;
  let running = false;
  let locked = false;

  let rafId = 0;
  let tickId: ReturnType<typeof setInterval> | null = null;
  let sweep = 0;
  let lastTs = 0;
  let ringProgressValue = 0;

  function setStatus(text: string, tone: 'idle' | 'good' | 'bad' = 'idle'): void {
    statusEl.textContent = text;
    statusEl.classList.toggle('is-good', tone === 'good');
    statusEl.classList.toggle('is-bad', tone === 'bad');
  }

  function paintStats(): void {
    scoreEl.textContent = String(score);
    streakEl.textContent = String(streak);
    bestEl.textContent = String(best);
    roundEl.textContent = String(Math.max(1, round));
    streakStat.classList.toggle('is-alert', streak >= 3);
    roundStat.classList.toggle('is-alert', secondsLeft <= 1.5 && running && !locked);
  }

  function paintCountdown(): void {
    const pct = Math.max(0, Math.min(1, secondsLeft / ROUND_SECONDS));
    ringProgressValue = pct;
    countdownEl.textContent = secondsLeft.toFixed(1);
    countdownFill.style.width = `${(pct * 100).toFixed(1)}%`;
    countdownFill.classList.toggle('is-low', pct < 0.34);
    countdownBar.setAttribute('aria-valuenow', String(Math.round(pct * 100)));
  }

  function renderOptions(): void {
    optionsEl.replaceChildren(
      ...options.map((value) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fd-option';
        btn.textContent = formatBearing(value);
        btn.setAttribute('aria-label', `Bearing ${formatBearing(value)} degrees`);
        btn.addEventListener('click', () => answerWith(value));
        return btn;
      }),
    );
  }

  function markOptions(correct: number, chosen: number | null): void {
    const buttons = [...optionsEl.querySelectorAll<HTMLButtonElement>('button')];
    for (const btn of buttons) {
      btn.disabled = true;
      const value = Number(btn.textContent);
      if (value === correct) btn.classList.add('is-correct');
      else if (chosen !== null && value === chosen) btn.classList.add('is-wrong');
    }
  }

  function newRound(): void {
    round += 1;
    locked = false;
    secondsLeft = ROUND_SECONDS;
    answer = randomBearing();
    blip = blipForBearing(answer);
    options = buildOptions(answer);
    captionEl.textContent = 'Identify the bearing of the target blip';
    renderOptions();
    paintStats();
    paintCountdown();
  }

  function endRoundTimedOut(): void {
    if (locked) return;
    locked = true;
    streak = nextStreak(streak, false);
    markOptions(answer, null);
    captionEl.textContent = `Time out — it was ${formatBearing(answer)}°`;
    setStatus(`Too slow. The bearing was ${formatBearing(answer)}°.`, 'bad');
    paintStats();
    window.setTimeout(() => {
      if (running) newRound();
    }, 1100);
  }

  function answerWith(chosen: number): void {
    if (!running || locked) return;
    locked = true;
    const correct = chosen === answer;
    streak = nextStreak(streak, correct);

    if (correct) {
      const pts = pointsForStreak(streak - 1);
      score += pts;
      captionEl.textContent = `${formatBearing(answer)}° confirmed · +${pts}`;
      setStatus(`Locked. +${pts} points.`, 'good');
    } else {
      captionEl.textContent = `Missed — it was ${formatBearing(answer)}°`;
      setStatus(`Wrong bearing. Correct was ${formatBearing(answer)}°.`, 'bad');
    }

    markOptions(answer, chosen);
    paintStats();

    window.setTimeout(() => {
      if (running) newRound();
    }, correct ? 650 : 1100);
  }

  function start(): void {
    score = 0;
    streak = 0;
    round = 0;
    running = true;
    // NOTE: do not disable this button — it is also the "Finish & Score"
    // control, and a disabled button never dispatches click.
    startBtn.textContent = 'Finish & Score';
    setStatus('Drill running — call the bearing.', 'idle');
    newRound();

    if (tickId) clearInterval(tickId);
    tickId = setInterval(() => {
      if (!running || locked) return;
      secondsLeft = Math.max(0, secondsLeft - 0.1);
      paintCountdown();
      if (secondsLeft <= 1.5) paintStats();
      if (secondsLeft <= 0) endRoundTimedOut();
    }, 100);

    lastTs = 0;
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }

  function stop(): void {
    running = false;
    startBtn.textContent = 'Start Drill';
    if (tickId) {
      clearInterval(tickId);
      tickId = null;
    }
    cancelAnimationFrame(rafId);
    rafId = 0;
  }

  function finish(): void {
    if (!running) return;
    stop();
    const isBest = score > best;
    if (isBest) {
      best = saveBest(BEARING_BEST_KEY, score);
    }
    paintStats();
    setStatus(
      `Drill complete — ${score} points${isBest ? ' · NEW BEST' : ''}.`,
      isBest ? 'good' : 'idle',
    );
    hooks.onRunEnd?.({ score, best, isBest });
  }

  function loop(ts: number): void {
    if (!running) return;
    const dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.05) : 0;
    lastTs = ts;
    sweep += dt * 2.2;
    drawRadar(canvas, {
      blip,
      progress: ringProgressValue,
      sweep,
      showBlip: true,
    });
    rafId = requestAnimationFrame(loop);
  }

  // A drill has no natural end other than the player stopping; expose Stop via
  // the same button so the run can be scored and submitted.
  startBtn.addEventListener('click', () => {
    if (running) finish();
    else start();
  });

  resetBtn.addEventListener('click', () => {
    if (!window.confirm('Reset the Bearing Lock best score?')) return;
    best = saveBest(BEARING_BEST_KEY, 0);
    paintStats();
    setStatus('Best score reset.', 'idle');
  });

  // Keep the button label honest about what a second click does.

  // Initial paint: show an idle scope so the panel is never blank.
  answer = BEARINGS[0]!;
  blip = blipForBearing(answer);
  options = buildOptions(answer);
  renderOptions();
  paintStats();
  paintCountdown();
  drawRadar(canvas, { blip, progress: 0, sweep: 0, showBlip: true });

  return {
    start,
    resetBest: () => {
      best = saveBest(BEARING_BEST_KEY, 0);
      paintStats();
    },
    getScore: () => score,
    destroy: () => {
      stop();
    },
  };
}
