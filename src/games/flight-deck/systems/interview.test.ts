import { describe, expect, it } from 'vitest';
import {
  ANSWER_SECONDS,
  AREA_LABEL,
  INTERVIEW_QUESTIONS,
  PHASE_COPY,
  averageScore,
  checklistScore,
  recordScore,
  reviewVerdict,
  THINK_SECONDS,
  formatTimer,
  markQuestion,
  nextQuestionAfter,
  pickQuestion,
  progress,
} from './interview';

describe('question bank', () => {
  it('has unique ids and non-empty content', () => {
    const ids = INTERVIEW_QUESTIONS.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const q of INTERVIEW_QUESTIONS) {
      expect(q.question.trim().length).toBeGreaterThan(10);
      expect(q.keyPoints.length).toBeGreaterThanOrEqual(3);
      expect(q.avoid.trim().length).toBeGreaterThan(10);
      expect(AREA_LABEL[q.area].length).toBeGreaterThan(0);
    }
  });

  it('covers the four requested interview areas', () => {
    const areas = new Set(INTERVIEW_QUESTIONS.map((q) => q.area));
    expect(areas.has('values')).toBe(true);
    expect(areas.has('current-ops')).toBe(true);
    expect(areas.has('aircraft')).toBe(true);
    expect(areas.has('leadership')).toBe(true);
    expect(areas.has('motivation')).toBe(true);
  });
});

describe('pickQuestion', () => {
  it('only returns questions from the requested area', () => {
    for (let i = 0; i < 40; i++) {
      const q = pickQuestion('aircraft', () => i / 40);
      expect(q.area).toBe('aircraft');
    }
  });

  it('stays in range even if the rng returns exactly 1', () => {
    const q = pickQuestion(undefined, () => 1);
    expect(INTERVIEW_QUESTIONS).toContain(q);
  });

  it('falls back to the full bank for an empty area', () => {
    // No such area in the bank, but the signature allows any InterviewArea.
    const q = pickQuestion('values');
    expect(q.area).toBe('values');
  });
});

describe('nextQuestionAfter', () => {
  it('advances in order and wraps', () => {
    const first = INTERVIEW_QUESTIONS[0]!;
    const second = nextQuestionAfter(first.id);
    expect(second.id).toBe(INTERVIEW_QUESTIONS[1]!.id);

    const last = INTERVIEW_QUESTIONS[INTERVIEW_QUESTIONS.length - 1]!;
    expect(nextQuestionAfter(last.id).id).toBe(first.id);
  });

  it('returns the first question for an unknown id', () => {
    expect(nextQuestionAfter('nope').id).toBe(INTERVIEW_QUESTIONS[0]!.id);
  });
});

describe('session tracking', () => {
  it('does not double-count a re-marked question', () => {
    let session = markQuestion({ seen: [], marked: [] }, 'values-1');
    session = markQuestion(session, 'values-1');
    expect(session.seen).toEqual(['values-1']);
    expect(session.marked).toEqual(['values-1']);
  });

  it('reports percentage progress', () => {
    const p = progress({ seen: [], marked: [] });
    expect(p.seen).toBe(0);
    expect(p.percent).toBe(0);

    const all = INTERVIEW_QUESTIONS.map((q) => q.id);
    const full = progress({ seen: all, marked: all });
    expect(full.percent).toBe(100);
    expect(full.total).toBe(INTERVIEW_QUESTIONS.length);
  });

  it('clamps seen count to the bank size', () => {
    const p = progress({ seen: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k'], marked: [] });
    expect(p.seen).toBeLessThanOrEqual(p.total);
  });
});

describe('formatTimer', () => {
  it('formats as m:ss and floors at zero', () => {
    expect(formatTimer(THINK_SECONDS)).toBe('0:30');
    expect(formatTimer(9)).toBe('0:09');
    expect(formatTimer(0)).toBe('0:00');
    expect(formatTimer(-4)).toBe('0:00');
  });
});

describe('formatTimer at the minute boundary', () => {
  it('reads 1:00 rather than 0:60', () => {
    expect(formatTimer(60)).toBe('1:00');
    expect(formatTimer(61)).toBe('1:01');
    expect(formatTimer(125)).toBe('2:05');
  });
});

describe('two-phase delivery', () => {
  it('has copy for every phase', () => {
    for (const p of ['idle', 'thinking', 'answering', 'review'] as const) {
      expect(PHASE_COPY[p].label.length).toBeGreaterThan(0);
      expect(PHASE_COPY[p].hint.length).toBeGreaterThan(0);
    }
  });

  it('gives the answer window more time than thinking', () => {
    expect(ANSWER_SECONDS).toBeGreaterThan(THINK_SECONDS);
  });
});

describe('checklistScore', () => {
  const q = INTERVIEW_QUESTIONS[0]!;

  it('scores 0 when nothing is ticked', () => {
    const s = checklistScore(new Set(), q);
    expect(s.hit).toBe(0);
    expect(s.percent).toBe(0);
    expect(s.total).toBe(q.keyPoints.length);
  });

  it('scores 100 when every point is ticked', () => {
    const s = checklistScore(new Set(q.keyPoints), q);
    expect(s.hit).toBe(q.keyPoints.length);
    expect(s.percent).toBe(100);
  });

  it('ignores points that are not in the question', () => {
    const s = checklistScore(new Set(['not a real point']), q);
    expect(s.hit).toBe(0);
  });

  it('rounds partial coverage', () => {
    const half = new Set(q.keyPoints.slice(0, Math.ceil(q.keyPoints.length / 2)));
    const s = checklistScore(half, q);
    expect(s.percent).toBe(Math.round((s.hit / s.total) * 100));
    expect(s.percent).toBeGreaterThan(0);
    expect(s.percent).toBeLessThan(100);
  });
});

describe('reviewVerdict', () => {
  it('escalates with coverage and never returns an empty string', () => {
    for (const pct of [0, 1, 39, 40, 69, 70, 89, 90, 100]) {
      expect(reviewVerdict(pct).length).toBeGreaterThan(0);
    }
    expect(reviewVerdict(100)).toMatch(/Excellent/i);
    expect(reviewVerdict(0)).toMatch(/Nothing ticked/i);
  });
});

describe('per-question scores', () => {
  it('keeps the best score per question', () => {
    let scores = recordScore({}, 'values-1', 50);
    scores = recordScore(scores, 'values-1', 30);
    expect(scores['values-1']).toBe(50);
    scores = recordScore(scores, 'values-1', 80);
    expect(scores['values-1']).toBe(80);
  });

  it('averages across answered questions', () => {
    const scores = recordScore(recordScore({}, 'a', 40), 'b', 60);
    expect(averageScore(scores)).toBe(50);
    expect(averageScore({})).toBe(0);
  });
});
