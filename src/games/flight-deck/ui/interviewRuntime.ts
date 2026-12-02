/**
 * RAF Interview Simulator runtime — DOM wire-up.
 * Question bank and scoring helpers live in systems/interview.ts.
 */
import {
  AREA_LABEL,
  INTERVIEW_QUESTIONS,
  THINK_SECONDS,
  formatTimer,
  markQuestion,
  nextQuestionAfter,
  pickQuestion,
  progress,
  type InterviewQuestion,
  type InterviewSession,
} from '../systems/interview';

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Interview page missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/interview/index.html.
  return el as unknown as T;
}

export function mountInterview(): { destroy: () => void } {
  const areaEl = must<HTMLElement>('intArea');
  const questionEl = must<HTMLElement>('intQuestion');
  const timerEl = must<HTMLElement>('intTimer');
  const timerBar = must<HTMLElement>('intTimerBar');
  const timerFill = must<HTMLElement>('intTimerFill');
  const statusEl = must<HTMLElement>('intStatus');
  const revealEl = must<HTMLElement>('intReveal');
  const keyPointsEl = must<HTMLElement>('intKeyPoints');
  const avoidEl = must<HTMLElement>('intAvoid');
  const progressEl = must<HTMLElement>('intProgress');
  const nextBtn = must<HTMLButtonElement>('intNext');
  const revealBtn = must<HTMLButtonElement>('intRevealBtn');
  const randomBtn = must<HTMLButtonElement>('intRandom');

  let current: InterviewQuestion = pickQuestion();
  let session: InterviewSession = { seen: [], marked: [] };
  let secondsLeft = THINK_SECONDS;
  let tickId: ReturnType<typeof setInterval> | null = null;
  let running = false;

  function setStatus(text: string, tone: 'idle' | 'good' = 'idle'): void {
    statusEl.textContent = text;
    statusEl.classList.toggle('is-good', tone === 'good');
  }

  function paintProgress(): void {
    const p = progress(session);
    progressEl.textContent = `${p.seen}/${p.total} covered · ${p.percent}%`;
  }

  function paintTimer(): void {
    const pct = Math.max(0, Math.min(1, secondsLeft / THINK_SECONDS));
    timerEl.textContent = formatTimer(secondsLeft);
    timerFill.style.width = `${(pct * 100).toFixed(1)}%`;
    timerFill.classList.toggle('is-low', pct < 0.34);
    timerBar.setAttribute('aria-valuenow', String(Math.round(pct * 100)));
  }

  function showKeyPoints(): void {
    keyPointsEl.replaceChildren(
      ...current.keyPoints.map((point) => {
        const li = document.createElement('li');
        li.textContent = point;
        return li;
      }),
    );
    avoidEl.textContent = `Watch out: ${current.avoid}`;
    revealEl.hidden = false;
    revealBtn.hidden = true;
  }

  function stopTimer(): void {
    running = false;
    if (tickId) {
      clearInterval(tickId);
      tickId = null;
    }
  }

  function startTimer(): void {
    stopTimer();
    running = true;
    secondsLeft = THINK_SECONDS;
    paintTimer();
    setStatus('Thinking time — 30 seconds');
    tickId = setInterval(() => {
      if (!running) return;
      secondsLeft = Math.max(0, secondsLeft - 0.1);
      paintTimer();
      if (secondsLeft <= 0) {
        stopTimer();
        setStatus('Time up — compare against the key points.', 'good');
        showKeyPoints();
      }
    }, 100);
  }

  function renderQuestion(q: InterviewQuestion, restartTimer: boolean): void {
    current = q;
    areaEl.textContent = AREA_LABEL[q.area];
    questionEl.textContent = q.question;
    keyPointsEl.replaceChildren();
    avoidEl.textContent = '';
    revealEl.hidden = true;
    revealBtn.hidden = false;
    session = markQuestion(session, q.id);
    paintProgress();
    if (restartTimer) startTimer();
    else {
      secondsLeft = THINK_SECONDS;
      paintTimer();
    }
  }

  revealBtn.addEventListener('click', () => {
    stopTimer();
    showKeyPoints();
    setStatus('Key points revealed.');
  });

  nextBtn.addEventListener('click', () => {
    renderQuestion(nextQuestionAfter(current.id), true);
  });

  randomBtn.addEventListener('click', () => {
    renderQuestion(pickQuestion(undefined, Math.random), true);
  });

  // Idle state: question shown, timer not running until the user starts.
  areaEl.textContent = AREA_LABEL[current.area];
  questionEl.textContent = current.question;
  paintTimer();
  paintProgress();
  setStatus('Press Start Thinking when you are ready.');

  // Start the clock on first interaction with the card so the page is calm
  // until the user engages.
  const startBtn = document.getElementById('intStartThinking');
  if (startBtn) startBtn.addEventListener('click', () => startTimer());

  void INTERVIEW_QUESTIONS;

  return {
    destroy: () => stopTimer(),
  };
}
