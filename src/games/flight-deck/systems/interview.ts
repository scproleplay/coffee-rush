/**
 * RAF Interview Simulator — question bank, timers and scoring.
 *
 * Questions follow the areas OASC (Officer and Aircrew Selection Centre)
 * actually probes: RAF values and ethos, current operations, aircraft and
 * equipment, leadership, motivation and training. Each has a thinking timer
 * and a checklist of points a strong answer should touch.
 *
 * This is a practice aid, not official material. Answers are prompts for
 * reflection — nothing here is scored for correctness.
 */

export type InterviewArea =
  | 'values'
  | 'current-ops'
  | 'aircraft'
  | 'leadership'
  | 'motivation';

export const AREA_LABEL: Record<InterviewArea, string> = {
  values: 'RAF Values & Ethos',
  'current-ops': 'Current Operations',
  aircraft: 'Aircraft & Equipment',
  leadership: 'Leadership & Teamwork',
  motivation: 'Motivation & Training',
};

/** Seconds of thinking time before the key points are revealed. */
export const THINK_SECONDS = 30;

export interface InterviewQuestion {
  id: string;
  area: InterviewArea;
  question: string;
  /** Points a strong answer should hit. */
  keyPoints: string[];
  /** Common pitfall to avoid. */
  avoid: string;
}

export const INTERVIEW_QUESTIONS: readonly InterviewQuestion[] = [
  {
    id: 'values-1',
    area: 'values',
    question: 'What are the RAF core values, and what does one of them mean to you?',
    keyPoints: [
      'Name them: Respect, Integrity, Service and Excellence (RISE).',
      'Pick one and give a concrete personal example, not a definition.',
      'Link it to a time you held a standard when it was inconvenient.',
      'Show you understand values are how the Service operates, not a slogan.',
    ],
    avoid: 'Reciting all four with no personal example — interviewers probe for evidence.',
  },
  {
    id: 'values-2',
    area: 'values',
    question: 'Give an example of when you showed integrity under pressure.',
    keyPoints: [
      'Use STAR: Situation, Task, Action, Result.',
      'Make the cost of honesty visible — what you risked by doing it right.',
      'State what you would do differently.',
      'Tie it back to why it matters in a military context (trust, airworthiness).',
    ],
    avoid: 'A trivial example, or one where honesty had no downside.',
  },
  {
    id: 'current-ops-1',
    area: 'current-ops',
    question: 'What operations is the RAF involved in at the moment, and why?',
    keyPoints: [
      'Name at least two standing commitments and where they are.',
      'Distinguish deterrence, defence and humanitarian assistance.',
      'Explain the strategic reason, not just the place name.',
      'Show you read updates rather than memorised one event.',
    ],
    avoid: 'Naming a single operation and stopping — breadth signals genuine interest.',
  },
  {
    id: 'current-ops-2',
    area: 'current-ops',
    question: 'What does integrated deterrence mean for the RAF?',
    keyPoints: [
      'Working across domains: air, land, sea, space and cyber.',
      'Alliances — NATO, Five Eyes — and interoperability.',
      'Deterrence is credible capability plus willingness to use it.',
      'Link to a specific RAF contribution (ISR, QRA, space, cyber).',
    ],
    avoid: 'Treating it as a buzzword with no domain or alliance detail.',
  },
  {
    id: 'aircraft-1',
    area: 'aircraft',
    question: 'Name an RAF aircraft and explain what role it performs.',
    keyPoints: [
      'Pick one you can discuss in depth rather than listing many.',
      'Role: air defence, strike, ISTAR, transport, rotary or training.',
      'Key capability detail (sensor, range, payload, crew).',
      'Where it has operated or what it replaced.',
    ],
    avoid: 'Listing five types superficially — depth beats breadth here.',
  },
  {
    id: 'aircraft-2',
    area: 'aircraft',
    question: 'Why does the RAF operate a mix of crewed and uncrewed systems?',
    keyPoints: [
      'Endurance and persistence for ISR.',
      'Crewed platforms for judgement, dynamic tasking and contested airspace.',
      'Cost and risk balance — attritable versus exquisite.',
      'Ethical and legal frameworks that apply to uncrewed employment.',
    ],
    avoid: 'Framing it as uncrewed replacing crewed — it is a complementary mix.',
  },
  {
    id: 'leadership-1',
    area: 'leadership',
    question: 'Tell me about a time you led a team through a difficult situation.',
    keyPoints: [
      'STAR structure with a clear result.',
      'What you actually did: decided, delegated, communicated.',
      'How you handled a dissenting or underperforming team member.',
      'What you learned and applied afterwards.',
    ],
    avoid: 'Describing the team’s success without isolating your own actions.',
  },
  {
    id: 'leadership-2',
    area: 'leadership',
    question: 'How would you handle a subordinate who consistently underperforms?',
    keyPoints: [
      'Start with a private, specific conversation — not public correction.',
      'Diagnose: capability, clarity of task, or motivation.',
      'Agree measurable actions, review dates and support offered.',
      'Escalate through the chain when standards or safety require it.',
    ],
    avoid: 'Jumping straight to disciplinary action, or avoiding the issue entirely.',
  },
  {
    id: 'motivation-1',
    area: 'motivation',
    question: 'Why the RAF, and why this role specifically?',
    keyPoints: [
      'Connect personal motivation to the role’s actual daily work.',
      'Show understanding of the training pipeline and its demands.',
      'Acknowledge the commitment and restrictions honestly.',
      'Evidence: visits, conversations, reading, cadets, sports, study.',
    ],
    avoid: 'Generic “I want to serve my country” with no role-specific detail.',
  },
  {
    id: 'motivation-2',
    area: 'motivation',
    question: 'What will you find hardest during training, and how will you manage it?',
    keyPoints: [
      'Name a genuine difficulty rather than a humblebrag.',
      'Concrete coping strategy with evidence you have used it before.',
      'Show you understand the phase of training it will hit.',
      'Support available: chain of command, peers, welfare.',
    ],
    avoid: 'Claiming nothing will be hard, or giving a rehearsed non-answer.',
  },
] as const;

/** Random question, optionally from one area. Injected RNG for tests. */
export function pickQuestion(
  area?: InterviewArea,
  rng: () => number = Math.random,
): InterviewQuestion {
  const pool = area
    ? INTERVIEW_QUESTIONS.filter((q) => q.area === area)
    : INTERVIEW_QUESTIONS;
  const list = pool.length ? pool : INTERVIEW_QUESTIONS;
  const i = Math.min(list.length - 1, Math.max(0, Math.floor(rng() * list.length)));
  return list[i]!;
}

/** Next question in the bank after the given id, wrapping. */
export function nextQuestionAfter(id: string): InterviewQuestion {
  const i = INTERVIEW_QUESTIONS.findIndex((q) => q.id === id);
  if (i < 0) return INTERVIEW_QUESTIONS[0]!;
  return INTERVIEW_QUESTIONS[(i + 1) % INTERVIEW_QUESTIONS.length]!;
}

/** Self-assessment tally used to show progress across a session. */
export interface InterviewSession {
  seen: string[];
  marked: string[];
}

export function markQuestion(session: InterviewSession, id: string): InterviewSession {
  return {
    seen: session.seen.includes(id) ? session.seen : [...session.seen, id],
    marked: session.marked.includes(id) ? session.marked : [...session.marked, id],
  };
}

export function progress(session: InterviewSession): {
  seen: number;
  total: number;
  percent: number;
} {
  const total = INTERVIEW_QUESTIONS.length;
  const seen = Math.min(total, session.seen.length);
  return { seen, total, percent: total === 0 ? 0 : Math.round((seen / total) * 100) };
}

/** mm:ss for the countdown (60s reads as 1:00, not 0:60). */
export function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

/* ---------------------------------------------------------------------------
 * Two-phase delivery
 *
 * Real OASC practice is: hear the question, think, then ANSWER OUT LOUD for a
 * fixed window, and only then compare against the model answer. The simulator
 * models both phases so the timer is a drill rather than decoration.
 * ------------------------------------------------------------------------- */

export type InterviewPhase = 'idle' | 'thinking' | 'answering' | 'review';

/** Seconds to deliver the answer once thinking time expires. */
export const ANSWER_SECONDS = 90;

export const PHASE_COPY: Record<InterviewPhase, { label: string; hint: string }> = {
  idle: {
    label: 'Ready',
    hint: 'Read the question, then start the clock.',
  },
  thinking: {
    label: 'Thinking',
    hint: 'Plan your structure — do not speak yet.',
  },
  answering: {
    label: 'Answer out loud',
    hint: 'Speak your answer now. The key points stay hidden until you review.',
  },
  review: {
    label: 'Review',
    hint: 'Check which points you actually covered.',
  },
};

/**
 * Self-marking score: how many of the model answer's key points the candidate
 * ticked, as a percentage. A candidate who ticks everything scores 100.
 */
export function checklistScore(ticked: ReadonlySet<string>, question: InterviewQuestion): {
  hit: number;
  total: number;
  percent: number;
} {
  const total = question.keyPoints.length;
  let hit = 0;
  for (const point of question.keyPoints) {
    if (ticked.has(point)) hit += 1;
  }
  return { hit, total, percent: total === 0 ? 0 : Math.round((hit / total) * 100) };
}

/** Coaching line based on how much of the checklist was covered. */
export function reviewVerdict(percent: number): string {
  if (percent >= 90) return 'Excellent — that would hold up at OASC.';
  if (percent >= 70) return 'Strong. Tighten the points you missed.';
  if (percent >= 40) return 'Workable answer, but you left evidence on the table.';
  if (percent >= 1) return 'Thin. Rehearse this one again out loud.';
  return 'Nothing ticked — speak the answer before reviewing next time.';
}

/** Per-question best score, so a session can show improvement. */
export type InterviewScores = Record<string, number>;

export function recordScore(
  scores: InterviewScores,
  id: string,
  percent: number,
): InterviewScores {
  const prev = scores[id] ?? 0;
  return { ...scores, [id]: Math.max(prev, Math.round(percent)) };
}

export function averageScore(scores: InterviewScores): number {
  const values = Object.values(scores);
  if (!values.length) return 0;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

/** Areas present in the bank, useful for the area filter control. */
export const INTERVIEW_AREAS = Object.keys(AREA_LABEL) as InterviewArea[];
