import { describe, expect, it } from 'vitest';
import {
  BATTERY_SIZE,
  CATEGORY_LABEL,
  DAA_CATEGORIES,
  QUESTION_SECONDS,
  buildOptions,
  categoryForIndex,
  makeQuestion,
  makeNumerical,
  makeSpatial,
  makeWorkRate,
  pointsForIndex,
  speedBonus,
} from './daa';

function seq(...values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length]!;
}

describe('buildOptions', () => {
  it('returns four unique options including the answer', () => {
    for (const answer of [1, 7, 15, 120, 480, 3600]) {
      const options = buildOptions(answer, seq(0.2, 0.8, 0.5));
      expect(options).toHaveLength(4);
      expect(options).toContain(answer);
      expect(new Set(options).size).toBe(4);
    }
  });

  it('survives an rng that returns exactly 1 without hanging', () => {
    const options = buildOptions(42, () => 1);
    expect(options).toHaveLength(4);
    expect(new Set(options).size).toBe(4);
  });

  it('handles a non-finite answer', () => {
    expect(buildOptions(Number.NaN, seq(0.5))).toHaveLength(4);
  });

  it('only returns positive distractors', () => {
    for (const o of buildOptions(3, seq(0.1, 0.9))) expect(o).toBeGreaterThan(0);
  });
});

describe('work rate', () => {
  it('is internally consistent', () => {
    for (let i = 0; i < 80; i++) {
      const q = makeWorkRate(seq(i / 80, (i * 3) / 80, (i * 7) / 80));
      const m = /completes (\d+) items in (\d+) minutes.*in (\d+) minutes/.exec(q.prompt);
      expect(m).not.toBeNull();
      const [, items, minutes, ask] = m!;
      const expected = Math.round((Number(items) / Number(minutes)) * Number(ask));
      expect(q.answer).toBe(expected);
      expect(q.options).toContain(q.answer);
    }
  });
});

describe('numerical', () => {
  it('always has a positive answer with the correct option present', () => {
    for (let i = 0; i < 120; i++) {
      const q = makeNumerical(seq(i / 120, (i * 5) / 120, (i * 11) / 120, (i * 13) / 120));
      expect(Number.isFinite(q.answer)).toBe(true);
      expect(q.answer).toBeGreaterThan(0);
      expect(q.options).toHaveLength(4);
      expect(q.options).toContain(q.answer);
      expect(q.explain.length).toBeGreaterThan(0);
    }
  });

  it('percentage items are arithmetically right', () => {
    for (let i = 0; i < 40; i++) {
      const q = makeNumerical(seq(0, i / 40, 0));
      const m = /What is (\d+)% of (\d+)/.exec(q.prompt);
      if (!m) continue;
      expect(q.answer).toBe(Math.round((Number(m[2]) * Number(m[1])) / 100));
    }
  });
});

describe('spatial', () => {
  it('always resolves to a positive option set', () => {
    for (let i = 0; i < 120; i++) {
      const q = makeSpatial(seq(i / 120, (i * 3) / 120, (i * 7) / 120));
      expect(q.category).toBe('spatial');
      expect(q.options).toContain(q.answer);
      expect(q.answer).toBeGreaterThan(0);
    }
  });

  it('compass turns wrap correctly', () => {
    // rng 0 → kind 0, start 90, turn 90, dir clockwise → 180
    const q = makeSpatial(seq(0, 0, 0, 0.9));
    if (/heading of/.test(q.prompt)) {
      expect(q.answer).toBeGreaterThanOrEqual(1);
      expect(q.answer).toBeLessThanOrEqual(360);
    }
  });
});

describe('battery', () => {
  it('cycles through all three categories', () => {
    expect(categoryForIndex(0)).toBe('work-rate');
    expect(categoryForIndex(1)).toBe('numerical');
    expect(categoryForIndex(2)).toBe('spatial');
    expect(categoryForIndex(3)).toBe('work-rate');
  });

  it('every category is reachable and labelled', () => {
    for (const c of DAA_CATEGORIES) {
      const q = makeQuestion(c);
      expect(q.category).toBe(c);
      expect(CATEGORY_LABEL[c].length).toBeGreaterThan(0);
    }
  });

  it('points grow but stay bounded', () => {
    expect(pointsForIndex(0)).toBe(10);
    expect(pointsForIndex(6)).toBeGreaterThan(pointsForIndex(0));
    expect(pointsForIndex(999)).toBe(30);
  });

  it('speed bonus scales with time left and never goes negative', () => {
    expect(speedBonus(QUESTION_SECONDS)).toBe(pointsForIndex(0));
    expect(speedBonus(0)).toBe(0);
    expect(speedBonus(-5)).toBe(0);
    expect(speedBonus(QUESTION_SECONDS * 5)).toBe(pointsForIndex(0));
  });

  it('battery size is a multiple of the category count', () => {
    expect(BATTERY_SIZE % DAA_CATEGORIES.length).toBe(0);
  });
});
