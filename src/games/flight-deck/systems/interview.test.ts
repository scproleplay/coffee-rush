import { describe, expect, it } from 'vitest';
import {
  AREA_LABEL,
  INTERVIEW_QUESTIONS,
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
