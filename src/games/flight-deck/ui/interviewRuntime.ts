/**
 * RAF Interview Simulator runtime — DOM wire-up.
 *
 * Two-phase drill: think (plan silently) → answer out loud → self-mark against
 * the model answer. The checklist is only revealed in the review phase, so the
 * candidate cannot read the answer before delivering it.
 */
import { createChecklist } from './checklist';
import {
  ANSWER_SECONDS,
  AREA_LABEL,
  INTERVIEW_AREAS,
  INTERVIEW_QUESTIONS,
  PHASE_COPY,
  THINK_SECONDS,
  averageScore,
  formatTimer,
  markQuestion,
  nextQuestionAfter,
  pickQuestion,
  progress,
  recordScore,
  reviewVerdict,
  type InterviewArea,
  type InterviewPhase,
  type InterviewQuestion,
  type InterviewScores,
  type InterviewSession,
} from '../systems/interview';

const SCORES_KEY = 'flightDeckInterviewScores';

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Interview page missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/interview/index.html.
  return el as unknown as T;
}

function loadScores(): InterviewScores {
  try {
    const raw = localStorage.getItem(SCORES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return {};
    const out: InterviewScores = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100) {
        out[k] = Math.round(v);
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveScores(scores: InterviewScores): void {
  try {
    localStorage.setItem(SCORES_KEY, JSON.stringify(scores));
  } catch {
    /* private mode */
  }
}

export function mountInterview(): { destroy: () => void } {
  const areaEl = must<HTMLElement>('intArea');
  const phaseEl = must<HTMLElement>('intPhase');
  const questionEl = must<HTMLElement>('intQuestion');
  const timerEl = must<HTMLElement>('intTimer');
  const timerBar = must<HTMLElement>('intTimerBar');
  const timerFill = must<HTMLElement>('intTimerFill');
  const statusEl = must<HTMLElement>('intStatus');
  const revealEl = must<HTMLElement>('intReveal');
  const keyPointsEl = must<HTMLElement>('intKeyPoints');
  const avoidEl = must<HTMLElement>('intAvoid');
  const progressEl = must<HTMLElement>('intProgress');
  const avgEl = must<HTMLElement>('intAverage');
  const scoreEl = must<HTMLElement>('intScore');
  const notesEl = must<HTMLTextAreaElement>('intNotes');
  const nextBtn = must<HTMLButtonElement>('intNext');
  const startBtn = must<HTMLButtonElement>('intStartThinking');
  const revealBtn = must<HTMLButtonElement>('intRevealBtn');
  const randomBtn = must<HTMLButtonElement>('intRandom');
  const areaFilter = must<HTMLSelectElement>('intAreaFilter');
  const phaseLabelEl = document.getElementById('intPhaseLabel');

  /** The countdown bar label tracks which clock is running. */
  const PHASE_BAR_LABEL: Record<InterviewPhase, string> = {
    idle: 'Thinking time',
    thinking: 'Thinking time',
    answering: 'Answer time',
    review: 'Review',
  };

  let current: InterviewQuestion = pickQuestion();
  let session: InterviewSession = { seen: [], marked: [] };
  let scores: InterviewScores = loadScores();
  let ticked = new Set<string>();
  let phase: InterviewPhase = 'idle';
  let secondsLeft = THINK_SECONDS;
  let phaseTotal = THINK_SECONDS;
  let tickId: ReturnType<typeof setInterval> | null = null;

  function setStatus(text: string, tone: 'idle' | 'good' | 'bad' = 'idle'): void {
    statusEl.textContent = text;
    statusEl.classList.toggle('is-good', tone === 'good');
    statusEl.classList.toggle('is-bad', tone === 'bad');
  }

  function paintProgress(): void {
    const p = progress(session);
    progressEl.textContent = `${p.seen}/${p.total} · ${p.percent}%`;
    const avg = averageScore(scores);
    avgEl.textContent = `${avg}%`;
  }

  function paintPhase(): void {
    phaseEl.textContent = PHASE_COPY[phase].label;
    phaseEl.dataset.phase = phase;
    if (phaseLabelEl) phaseLabelEl.textContent = PHASE_BAR_LABEL[phase];
    setStatus(PHASE_COPY[phase].hint);
    startBtn.textContent =
      phase === 'thinking' ? 'Restart Think' : phase === 'answering' ? 'Skip to Review' : 'Start Thinking';
    revealBtn.hidden = phase !== 'answering';
  }

  function paintTimer(): void {
    const pct = phaseTotal > 0 ? Math.max(0, Math.min(1, secondsLeft / phaseTotal)) : 0;
    timerEl.textContent = formatTimer(secondsLeft);
    timerFill.style.width = `${(pct * 100).toFixed(1)}%`;
    timerFill.classList.toggle('is-low', pct < 0.34);
    timerBar.setAttribute('aria-valuenow', String(Math.round(pct * 100)));
  }

  function stopTimer(): void {
    if (tickId) {
      clearInterval(tickId);
      tickId = null;
    }
  }

  function runPhase(next: InterviewPhase, seconds: number): void {
    stopTimer();
    phase = next;
    secondsLeft = seconds;
    phaseTotal = seconds;
    paintPhase();
    paintTimer();

    tickId = setInterval(() => {
      secondsLeft = Math.max(0, secondsLeft - 0.1);
      paintTimer();
      if (secondsLeft <= 0) advancePhase();
    }, 100);
  }

  /** thinking → answering → review */
  function advancePhase(): void {
    if (phase === 'thinking') {
      runPhase('answering', ANSWER_SECONDS);
    } else if (phase === 'answering') {
      stopTimer();
      enterReview();
    } else {
      stopTimer();
    }
  }

  function enterReview(): void {
    phase = 'review';
    paintPhase();
    secondsLeft = 0;
    paintTimer();
    renderChecklist();
    revealEl.hidden = false;
  }

  const checklist = createChecklist({
    list: keyPointsEl,
    avoid: avoidEl,
    scoreEl,
    onChange: (result) => {
      if (phase === 'review') {
        setStatus(
          reviewVerdict(result.percent),
          result.percent >= 70 ? 'good' : result.percent > 0 ? 'idle' : 'bad',
        );
      }
      scores = recordScore(scores, current.id, result.percent);
      saveScores(scores);
      paintProgress();
    },
  });

  /** Render the checklist only at review time. */
  function renderChecklist(): void {
    checklist.render(current, ticked);
  }

  function renderQuestion(q: InterviewQuestion): void {
    current = q;
    ticked = new Set();
    areaEl.textContent = AREA_LABEL[q.area];
    questionEl.textContent = q.question;
    revealEl.hidden = true;
    checklist.clear();
    avoidEl.textContent = '';
    scoreEl.textContent = '—';
    session = markQuestion(session, q.id);
    paintProgress();
    stopTimer();
    phase = 'idle';
    secondsLeft = THINK_SECONDS;
    phaseTotal = THINK_SECONDS;
    paintPhase();
    paintTimer();
  }

  /* --------------------------------------------------------------- events */

  startBtn.addEventListener('click', () => {
    if (phase === 'answering') {
      stopTimer();
      enterReview();
      return;
    }
    runPhase('thinking', THINK_SECONDS);
  });

  revealBtn.addEventListener('click', () => {
    stopTimer();
    enterReview();
  });

  nextBtn.addEventListener('click', () => {
    const area = areaFilter.value as InterviewArea | '';
    renderQuestion(
      area ? pickQuestion(area, Math.random) : nextQuestionAfter(current.id),
    );
  });

  randomBtn.addEventListener('click', () => {
    const area = areaFilter.value as InterviewArea | '';
    renderQuestion(pickQuestion(area || undefined, Math.random));
  });

  areaFilter.addEventListener('change', () => {
    const area = areaFilter.value as InterviewArea | '';
    renderQuestion(pickQuestion(area || undefined, Math.random));
  });

  // Keep the drafted answer as a local note, never sent anywhere.
  notesEl.addEventListener('input', () => {
    paintProgress();
  });

  /* ----------------------------------------------------------------- boot */

  areaFilter.replaceChildren(
    ...[
      Object.assign(document.createElement('option'), { value: '', textContent: 'All areas' }),
      ...INTERVIEW_AREAS.map((a) =>
        Object.assign(document.createElement('option'), { value: a, textContent: AREA_LABEL[a] }),
      ),
    ],
  );

  void INTERVIEW_QUESTIONS;
  renderQuestion(current);

  return {
    destroy: () => stopTimer(),
  };
}
