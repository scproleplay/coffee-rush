/**
 * Memory Radar runtime — canvas + DOM wire-up.
 * Rules live in systems/memoryRadar.ts.
 */
import { loadBest, saveBest } from '@shared/storage/bestScore';
import { drawScope } from './radarScope';
import {
  SECTORS,
  TOTAL_ROUNDS,
  accuracy,
  createRadar,
  finalScore,
  grade,
  makeRound,
  sectorForPoint,
  submitSelection,
  toggleSelection,
  type RadarRound,
  type RadarState,
} from '../systems/memoryRadar';

export const MEMORY_RADAR_BEST_KEY = 'flightDeckMemoryRadarBest';

export interface MemoryRadarHooks {
  onRunEnd?: (r: { score: number; best: number; isBest: boolean }) => void;
}

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Memory Radar page missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/memory-radar/index.html.
  return el as unknown as T;
}

type Phase = 'idle' | 'show' | 'recall' | 'reveal' | 'done';

export function mountMemoryRadar(
  hooks: MemoryRadarHooks = {},
): { destroy: () => void } {
  const canvas = must<HTMLCanvasElement>('mrRadar');
  const scoreEl = must<HTMLElement>('mrScore');
  const bestEl = must<HTMLElement>('mrBest');
  const roundEl = must<HTMLElement>('mrRound');
  const livesEl = must<HTMLElement>('mrLives');
  const statusEl = must<HTMLElement>('mrStatus');
  const phaseEl = must<HTMLElement>('mrPhase');
  const timerEl = must<HTMLElement>('mrTimer');
  const startBtn = must<HTMLButtonElement>('mrStart');
  const submitBtn = must<HTMLButtonElement>('mrSubmit');
  const resetBtn = must<HTMLButtonElement>('mrReset');

  let best = loadBest(MEMORY_RADAR_BEST_KEY);
  let state: RadarState = createRadar();
  let round: RadarRound = makeRound(1);
  let phase: Phase = 'idle';
  let msLeft = 0;
  let tickId: ReturnType<typeof setInterval> | null = null;

  function setStatus(text: string, tone: 'idle' | 'good' | 'bad' = 'idle'): void {
    statusEl.textContent = text;
    statusEl.classList.toggle('is-good', tone === 'good');
    statusEl.classList.toggle('is-bad', tone === 'bad');
  }

  function stopTick(): void {
    if (tickId) {
      clearInterval(tickId);
      tickId = null;
    }
  }

  /** Draw the scope via the shared renderer. */
  function draw(): void {
    drawScope(canvas, {
      phase,
      targets: round.targets,
      selection: state.selection,
    });
  }

  function paint(): void {
    scoreEl.textContent = String(finalScore(state));
    bestEl.textContent = String(best);
    roundEl.textContent = `${Math.min(state.round, TOTAL_ROUNDS)}/${TOTAL_ROUNDS}`;
    livesEl.textContent = '♥'.repeat(Math.max(0, state.lives)) || '—';
    timerEl.textContent = msLeft > 0 ? `${(msLeft / 1000).toFixed(1)}s` : '—';

    const copy: Record<Phase, string> = {
      idle: 'Ready',
      show: 'Memorise',
      recall: 'Recall',
      reveal: 'Result',
      done: 'Complete',
    };
    phaseEl.textContent = copy[phase];

    submitBtn.disabled = phase !== 'recall';
    draw();
  }

  function beginExposure(): void {
    if (state.ended) {
      finish();
      return;
    }
    round = makeRound(state.round);
    state = { ...state, selection: [] };
    phase = 'show';
    msLeft = round.exposureMs;
    setStatus(`Memorise ${round.blipCount} blips…`);
    paint();
    stopTick();
    tickId = setInterval(() => {
      msLeft = Math.max(0, msLeft - 100);
      paint();
      if (msLeft <= 0) beginRecall();
    }, 100);
  }

  function beginRecall(): void {
    stopTick();
    phase = 'recall';
    setStatus('Tap the sectors that held blips, then submit.');
    paint();
  }

  function submit(): void {
    if (phase !== 'recall') return;
    const result = submitSelection(state, round);
    state = result.state;
    phase = 'reveal';
    setStatus(
      result.correct
        ? `Correct — +${result.gained}`
        : `Wrong — ${round.targets.length} blip(s) on the scope`,
      result.correct ? 'good' : 'bad',
    );
    paint();

    setTimeout(() => {
      if (state.ended) finish();
      else beginExposure();
    }, 1100);
  }

  function start(): void {
    state = createRadar();
    phase = 'idle';
    startBtn.textContent = 'Restart';
    beginExposure();
  }

  function stop(): void {
    stopTick();
  }

  function finish(): void {
    stop();
    phase = 'done';
    const score = finalScore(state);
    const isBest = score > best;
    if (isBest) best = saveBest(MEMORY_RADAR_BEST_KEY, score);
    paint();
    setStatus(
      `${grade(state)} — ${score} points · ${accuracy(state)}% recall${
        isBest ? ' · NEW BEST' : ''
      }`,
      isBest ? 'good' : 'idle',
    );
    startBtn.textContent = 'Start Drill';
    hooks.onRunEnd?.({ score, best, isBest });
  }

  // Click the scope to toggle a sector.
  canvas.addEventListener('click', (e) => {
    if (phase !== 'recall') return;
    const rect = canvas.getBoundingClientRect();
    const dx = e.clientX - rect.left - rect.width / 2;
    const dy = e.clientY - rect.top - rect.height / 2;
    if (Math.hypot(dx, dy) < 12) return; // ignore the centre pip
    state = toggleSelection(state, sectorForPoint(dx, dy));
    paint();
  });

  // Keyboard fallback for the same action.
  canvas.addEventListener('keydown', (e) => {
    if (phase !== 'recall') return;
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= SECTORS) {
      e.preventDefault();
      state = toggleSelection(state, n - 1);
      paint();
    }
  });

  startBtn.addEventListener('click', start);
  submitBtn.addEventListener('click', submit);
  resetBtn.addEventListener('click', () => {
    if (!window.confirm('Reset the Memory Radar best score?')) return;
    best = saveBest(MEMORY_RADAR_BEST_KEY, 0);
    paint();
    setStatus('Best score reset.');
  });

  // Idle paint so the scope is never blank.
  paint();
  setStatus('Press Start to light the blips.');

  return {
    destroy: () => stopTick(),
  };
}
