/**
 * Sortie Fuel & Speed runtime — DOM wire-up.
 * Pure arithmetic lives in systems/sortieFuel.ts.
 */
import { loadBest, saveBest } from '@shared/storage/bestScore';
import {
  ROUND_SECONDS,
  formatClock,
  makeQuestion,
  nextKind,
  pointsForIndex,
  type SortieQuestion,
} from '../systems/sortieFuel';

export const SORTIE_BEST_KEY = 'flightDeckSortieBest';

export interface SortieHooks {
  onRunEnd?: (result: { score: number; best: number; isBest: boolean }) => void;
}

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Flight Deck missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/index.html.
  return el as unknown as T;
}

export interface SortieApi {
  start: () => void;
  resetBest: () => void;
  getScore: () => number;
  destroy: () => void;
}

export function mountSortieFuel(hooks: SortieHooks = {}): SortieApi {
  const scoreEl = must<HTMLElement>('fdSfScore');
  const correctEl = must<HTMLElement>('fdSfCorrect');
  const timeEl = must<HTMLElement>('fdSfTime');
  const timeStat = must<HTMLElement>('fdSfTimeStat');
  const bestEl = must<HTMLElement>('fdSfBest');
  const promptData = must<HTMLElement>('fdSfPromptData');
  const promptAsk = must<HTMLElement>('fdSfPromptAsk');
  const optionsEl = must<HTMLElement>('fdSfOptions');
  const statusEl = must<HTMLElement>('fdSfStatus');
  const startBtn = must<HTMLButtonElement>('fdSfStart');
  const resetBtn = must<HTMLButtonElement>('fdSfReset');

  let score = 0;
  let correctCount = 0;
  let questionIndex = 0;
  let best = loadBest(SORTIE_BEST_KEY);

  let question: SortieQuestion | null = null;
  let running = false;
  let locked = false;
  let secondsLeft = ROUND_SECONDS;

  let tickId: ReturnType<typeof setInterval> | null = null;
  let advanceId: ReturnType<typeof setTimeout> | null = null;

  function setStatus(text: string, tone: 'idle' | 'good' | 'bad' = 'idle'): void {
    statusEl.textContent = text;
    statusEl.classList.toggle('is-good', tone === 'good');
    statusEl.classList.toggle('is-bad', tone === 'bad');
  }

  function paint(): void {
    scoreEl.textContent = String(score);
    correctEl.textContent = String(correctCount);
    timeEl.textContent = formatClock(secondsLeft);
    bestEl.textContent = String(best);
    timeStat.classList.toggle('is-alert', running && secondsLeft <= 10);
  }

  function renderOptions(q: SortieQuestion): void {
    optionsEl.replaceChildren(
      ...q.options.map((value) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fd-option';
        btn.textContent = `${value} ${q.unit}`;
        btn.addEventListener('click', () => answerWith(value));
        return btn;
      }),
    );
  }

  function markOptions(chosen: number | null): void {
    if (!question) return;
    for (const btn of optionsEl.querySelectorAll<HTMLButtonElement>('button')) {
      btn.disabled = true;
      const value = Number(btn.textContent?.split(' ')[0]);
      if (value === question.answer) btn.classList.add('is-correct');
      else if (chosen !== null && value === chosen) btn.classList.add('is-wrong');
    }
  }

  function showQuestion(): void {
    if (!running) return;
    locked = false;
    question = makeQuestion(nextKind(questionIndex));
    promptData.textContent = question.prompt;
    promptAsk.textContent = question.ask;
    renderOptions(question);
    setStatus('', 'idle');
  }

  function answerWith(chosen: number): void {
    if (!running || locked || !question) return;
    locked = true;
    const correct = chosen === question.answer;

    if (correct) {
      const pts = pointsForIndex(questionIndex);
      score += pts;
      correctCount += 1;
      setStatus(`Correct · +${pts}`, 'good');
    } else {
      setStatus(`Incorrect — answer was ${question.answer} ${question.unit}`, 'bad');
    }

    markOptions(chosen);
    questionIndex += 1;
    paint();

    if (advanceId) clearTimeout(advanceId);
    advanceId = setTimeout(() => {
      advanceId = null;
      showQuestion();
    }, correct ? 420 : 800);
  }

  function start(): void {
    score = 0;
    correctCount = 0;
    questionIndex = 0;
    secondsLeft = ROUND_SECONDS;
    running = true;
    // NOTE: do not disable this button — it doubles as "Finish & Score", and a
    // disabled button never dispatches click.
    startBtn.textContent = 'Finish & Score';
    paint();
    showQuestion();

    if (tickId) clearInterval(tickId);
    tickId = setInterval(() => {
      if (!running) return;
      secondsLeft = Math.max(0, secondsLeft - 0.1);
      // Only re-render the clock text when the whole second changes.
      if (Math.abs(secondsLeft - Math.round(secondsLeft)) < 0.05) paint();
      if (secondsLeft <= 0) finish();
    }, 100);
  }

  function stop(): void {
    running = false;
    startBtn.textContent = 'Start Sortie';
    if (tickId) {
      clearInterval(tickId);
      tickId = null;
    }
    if (advanceId) {
      clearTimeout(advanceId);
      advanceId = null;
    }
  }

  function finish(): void {
    if (!running) return;
    stop();
    secondsLeft = 0;
    paint();
    markOptions(null);
    const isBest = score > best;
    if (isBest) best = saveBest(SORTIE_BEST_KEY, score);
    paint();
    setStatus(
      `Sortie complete — ${score} points · ${correctCount} correct${
        isBest ? ' · NEW BEST' : ''
      }`,
      isBest ? 'good' : 'idle',
    );
    hooks.onRunEnd?.({ score, best, isBest });
  }

  startBtn.addEventListener('click', () => {
    if (running) finish();
    else start();
  });

  resetBtn.addEventListener('click', () => {
    if (!window.confirm('Reset the Sortie best score?')) return;
    best = saveBest(SORTIE_BEST_KEY, 0);
    paint();
    setStatus('Best score reset.', 'idle');
  });

  // Idle state: show a worked example so the panel reads as a flight computer.
  const preview = makeQuestion('time');
  question = preview;
  promptData.textContent = preview.prompt;
  promptAsk.textContent = preview.ask;
  renderOptions(preview);
  paint();

  return {
    start,
    resetBest: () => {
      best = saveBest(SORTIE_BEST_KEY, 0);
      paint();
    },
    getScore: () => score,
    destroy: stop,
  };
}
