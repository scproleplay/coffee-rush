import { describe, expect, it } from 'vitest';
import {
  OPTION_COUNT,
  buildOptions,
  distanceNm,
  formatClock,
  fuelUsed,
  makeQuestion,
  nextKind,
  pointsForIndex,
  timeMinutes,
  type SortieKind,
} from './sortieFuel';

function seq(...values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length]!;
}

describe('flight maths', () => {
  it('time = distance / speed * 60', () => {
    expect(timeMinutes(120, 480)).toBe(15);
    expect(timeMinutes(60, 120)).toBe(30);
    expect(timeMinutes(0, 200)).toBe(0);
  });

  it('guards against a zero speed', () => {
    expect(timeMinutes(100, 0)).toBe(0);
  });

  it('distance = speed * time / 60', () => {
    expect(distanceNm(480, 15)).toBe(120);
    expect(distanceNm(300, 30)).toBe(150);
  });

  it('fuel = burn per minute * minutes', () => {
    expect(fuelUsed(10, 30)).toBe(300);
    expect(fuelUsed(6, 20)).toBe(120);
  });
});

describe('buildOptions', () => {
  it('returns four unique options containing the answer', () => {
    for (const answer of [1, 7, 15, 120, 480, 3600]) {
      const options = buildOptions(answer, seq(0.2, 0.8, 0.5));
      expect(options).toHaveLength(OPTION_COUNT);
      expect(options).toContain(answer);
      expect(new Set(options).size).toBe(OPTION_COUNT);
    }
  });

  it('produces positive distractors only', () => {
    const options = buildOptions(4, seq(0.1, 0.9));
    for (const o of options) expect(o).toBeGreaterThan(0);
  });
});

describe('makeQuestion', () => {
  const kinds: SortieKind[] = ['time', 'distance', 'speed', 'fuel'];

  it.each(kinds)('%s questions are internally consistent', (kind) => {
    for (let i = 0; i < 60; i++) {
      const q = makeQuestion(kind, seq(i / 60, (i * 7) / 60, (i * 13) / 60));
      expect(q.kind).toBe(kind);
      expect(q.options).toHaveLength(OPTION_COUNT);
      expect(q.options).toContain(q.answer);
      expect(q.answer).toBeGreaterThan(0);
      expect(q.prompt.length).toBeGreaterThan(0);
      expect(q.ask.length).toBeGreaterThan(0);
    }
  });

  it('a time question matches its own prompt numbers', () => {
    for (let i = 0; i < 40; i++) {
      const q = makeQuestion('time', seq(i / 40, (i * 3) / 40, (i * 5) / 40));
      const m = /Speed (\d+) kt · Distance (\d+) NM/.exec(q.prompt);
      expect(m).not.toBeNull();
      const [, speed, distance] = m!;
      expect(q.answer).toBe(timeMinutes(Number(distance), Number(speed)));
    }
  });

  it('a fuel question matches its own prompt numbers', () => {
    for (let i = 0; i < 40; i++) {
      const q = makeQuestion('fuel', seq(i / 40, (i * 3) / 40, (i * 5) / 40));
      const m = /Burn (\d+) kg\/min · Time (\d+) min/.exec(q.prompt);
      expect(m).not.toBeNull();
      const [, burn, minutes] = m!;
      expect(q.answer).toBe(fuelUsed(Number(burn), Number(minutes)));
    }
  });
});

describe('pacing', () => {
  it('cycles question kinds', () => {
    expect(nextKind(0)).toBe('time');
    expect(nextKind(1)).toBe('distance');
    expect(nextKind(2)).toBe('speed');
    expect(nextKind(3)).toBe('fuel');
    expect(nextKind(4)).toBe('time');
  });

  it('points grow with progress but stay bounded', () => {
    expect(pointsForIndex(0)).toBe(10);
    expect(pointsForIndex(3)).toBeGreaterThan(pointsForIndex(0));
    expect(pointsForIndex(999)).toBe(20);
  });
});

describe('formatClock', () => {
  it('formats mm:ss', () => {
    expect(formatClock(60)).toBe('1:00');
    expect(formatClock(9)).toBe('0:09');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-3)).toBe('0:00');
  });
});
