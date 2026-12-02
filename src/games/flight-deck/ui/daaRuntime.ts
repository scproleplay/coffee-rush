/**
 * DAA Quick-Fire Trainer runtime — DOM wire-up.
 * Question generation and scoring live in systems/daa.ts.
 */
import { loadBest, saveBest } from '@shared/storage/bestScore';
import {
  BATTERY_SIZE,
  CATEGORY_LABEL,
  QUESTION_SECONDS,
  categoryForIndex,
  makeQuestion,
  pointsForIndex,
  speedBonus,
  type DaaQuestion,
} from '../systems/daa';

export const DAA_BEST_KEY = 'flightDeckDaaBest';

export interface DaaHooks {
  onRunEnd?: (result: { score: number; best: number; isBest: boolean }) => void;
}

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`DAA page missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/daa/index.html.
  return el as unknown as T;
}

export function mountDaa(hooks: DaaHooks = {}): { destroy: () => void } {
  const scoreEl = must<HTMLElement>('daaScore');
  const bestEl = must<HTMLElement>('daaBest');
  const progressEl = must<HTMLElement>('daaProgress');
  const categoryEl = must<HTMLElement>('daaCategory');
  const promptEl = must<HTMLElement>('daaPrompt');
  const optionsEl = must<HTMLElement>('daaOptions');
  const statusEl = must<HTMLElement>('daaStatus');
  const explainEl = must<HTMLElement>('daaExplain');
  const timeEl = must<HTMLElement>('daaTime');
  const timeBar = must<HTMLElement>('daaTimeBar');
  const timeFill = must<HTMLElement>('daaTimeFill');
  const startBtn = must<HTMLButtonElement>('daaStart');
  const resetBtn = must<HTMLButtonElement>('daaReset');

  let score = 0;
  let best = loadBest(DAA_BEST_KEY);
  let index = 0;
  let question: DaaQuestion | null = null;
  let running = false;
  let locked = false;
  let secondsLeft = QUESTION_SECONDS;

  let tickId: ReturnType<typeof setInterval> | null = null;
  let advanceId: ReturnType<typeof setTimeout> | null = null;

  function setStatus(text: string, tone: 'idle' | 'good' | 'bad' = 'idle'): void {
    statusEl.textContent = text;
    statusEl.classList.toggle('is-good', tone === 'good');
    statusEl.classList.toggle('is-bad', tone === 'bad');
  }

  function paint(): void {
    scoreEl.textContent = String(score);
    bestEl.textContent = String(best);
    progressEl.textContent = `${Math.min(index + 1, BATTERY_SIZE)}/${BATTERY_SIZE}`;
    const pct = Math.max(0, Math.min(1, secondsLeft / QUESTION_SECONDS));
    timeEl.textContent = `${secondsLeft.toFixed(1)}s`;
    timeFill.style.width = `${(pct * 100).toFixed(1)}%`;
    timeFill.classList.toggle('is-low', pct < 0.34);
    timeBar.setAttribute('aria-valuenow', String(Math.round(pct * 100)));
  }

  function renderOptions(q: DaaQuestion): void {
    optionsEl.replaceChildren(
      ...q.options.map((value) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fd-option';
        btn.textContent = q.unit ? `${value} ${q.unit}` : String(value);
        btn.addEventListener('click', () => answerWith(value));
        return btn;
      }),
    );
  }

  function reveal(chosen: number | null): void {
    if (!question) return;
    for (const btn of optionsEl.querySelectorAll<HTMLButtonElement>('button')) {
      btn.disabled = true;
      const value = Number(btn.textContent?.split(' ')[0]);
      if (value === question.answer) btn.classList.add('is-correct');
      else if (chosen !== null && value === chosen) btn.classList.add('is-wrong');
    }
    explainEl.textContent = question.explain;
  }

  function nextQuestion(): void {
    if (!running) return;
    if (index >= BATTERY_SIZE) {
      finish();
      return;
    }
    locked = false;
    secondsLeft = QUESTION_SECONDS;
    const category = categoryForIndex(index);
    question = makeQuestion(category);
    categoryEl.textContent = CATEGORY_LABEL[category];
    promptEl.textContent = question.prompt;
    explainEl.textContent = '';
    setStatus('');
    renderOptions(question);
    paint();
  }

  function answerWith(chosen: number): void {
    if (!running || locked || !question) return;
    locked = true;
    const correct = chosen === question.answer;
    if (correct) {
      const pts = pointsForIndex(index) + speedBonus(secondsLeft);
      score += pts;
      setStatus(`Correct · +${pts}`, 'good');
    } else {
      setStatus(`Incorrect — answer was ${question.answer}`, 'bad');
    }
    reveal(chosen);
    paint();

    index += 1;
    if (advanceId) clearTimeout(advanceId);
    advanceId = setTimeout(() => {
      advanceId = null;
      nextQuestion();
    }, correct ? 700 : 1200);
  }

  function timeout(): void {
    if (locked || !question) return;
    locked = true;
    setStatus('Time up', 'bad');
    reveal(null);
    index += 1;
    if (advanceId) clearTimeout(advanceId);
    advanceId = setTimeout(() => {
      advanceId = null;
      nextQuestion();
    }, 1200);
  }

  function start(): void {
    score = 0;
    index = 0;
    secondsLeft = QUESTION_SECONDS;
    running = true;
    startBtn.textContent = 'Finish Battery';
    paint();
    nextQuestion();

    if (tickId) clearInterval(tickId);
    tickId = setInterval(() => {
      if (!running || locked) return;
      secondsLeft = Math.max(0, secondsLeft - 0.1);
      paint();
      if (secondsLeft <= 0) timeout();
    }, 100);
  }

  function stop(): void {
    running = false;
    startBtn.textContent = 'Start Battery';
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
    if (!running && index === 0) return;
    stop();
    const isBest = score > best;
    if (isBest) best = saveBest(DAA_BEST_KEY, score);
    paint();
    reveal(null);
    setStatus(
      `Battery complete — ${score} points${isBest ? ' · NEW BEST' : ''}`,
      isBest ? 'good' : 'idle',
    );
    hooks.onRunEnd?.({ score, best, isBest });
  }

  // Button doubles as finish control, so it must never be disabled.
  startBtn.addEventListener('click', () => {
    if (running) finish();
    else start();
  });

  resetBtn.addEventListener('click', () => {
    if (!window.confirm('Reset the DAA best score?')) return;
    best = saveBest(DAA_BEST_KEY, 0);
    paint();
    setStatus('Best score reset.');
  });

  // Idle preview so the panel is never blank.
  const preview = makeQuestion('work-rate');
  question = preview;
  categoryEl.textContent = CATEGORY_LABEL[preview.category];
  promptEl.textContent = preview.prompt;
  renderOptions(preview);
  paint();

  return {
    destroy: () => {
      stop();
    },
  };
}
