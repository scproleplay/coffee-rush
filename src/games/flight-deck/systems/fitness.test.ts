import { describe, expect, it } from 'vitest';
import {
  AGE_BANDS,
  MAX_AGE,
  MIN_AGE,
  REP_SECONDS,
  STANDARDS,
  assessReps,
  assessRun,
  bandForAge,
  formatCountdown,
  formatRunTime,
  parseRunInput,
} from './fitness';

describe('standards tables', () => {
  it('cover the whole supported age range for both sexes', () => {
    for (const sex of ['male', 'female'] as const) {
      const bands = STANDARDS[sex];
      for (let age = MIN_AGE; age <= MAX_AGE; age++) {
        expect(bandForAge(sex, age)).not.toBeNull();
      }
      expect(bands.length).toBe(AGE_BANDS.length);
    }
  });

  it('have contiguous, non-overlapping age bands', () => {
    for (const sex of ['male', 'female'] as const) {
      const bands = STANDARDS[sex];
      expect(bands[0]!.minAge).toBe(MIN_AGE);
      for (let i = 1; i < bands.length; i++) {
        expect(bands[i]!.minAge).toBe(bands[i - 1]!.maxAge + 1);
      }
      expect(bands[bands.length - 1]!.maxAge).toBeGreaterThanOrEqual(MAX_AGE);
    }
  });

  it('gets easier with age and is stricter for the younger band', () => {
    for (const sex of ['male', 'female'] as const) {
      const bands = STANDARDS[sex];
      for (let i = 1; i < bands.length; i++) {
        expect(bands[i]!.runSeconds).toBeGreaterThanOrEqual(bands[i - 1]!.runSeconds);
        expect(bands[i]!.pressUps).toBeLessThanOrEqual(bands[i - 1]!.pressUps);
        expect(bands[i]!.sitUps).toBeLessThanOrEqual(bands[i - 1]!.sitUps);
      }
    }
  });

  it('all targets are positive and sane', () => {
    for (const sex of ['male', 'female'] as const) {
      for (const b of STANDARDS[sex]) {
        expect(b.runSeconds).toBeGreaterThan(300);
        expect(b.runSeconds).toBeLessThan(1800);
        expect(b.pressUps).toBeGreaterThan(0);
        expect(b.sitUps).toBeGreaterThan(0);
      }
    }
  });
});

describe('bandForAge', () => {
  it('rejects ages outside the supported range', () => {
    expect(bandForAge('male', MIN_AGE - 1)).toBeNull();
    expect(bandForAge('male', MAX_AGE + 1)).toBeNull();
    expect(bandForAge('male', Number.NaN)).toBeNull();
  });

  it('picks the band containing the age', () => {
    expect(bandForAge('male', 22)).toMatchObject({ minAge: 15, maxAge: 24 });
    expect(bandForAge('male', 24)).toMatchObject({ minAge: 15, maxAge: 24 });
    expect(bandForAge('male', 25)).toMatchObject({ minAge: 25, maxAge: 29 });
  });
});

describe('formatting', () => {
  it('formats run times as m:ss', () => {
    expect(formatRunTime(690)).toBe('11:30');
    expect(formatRunTime(780)).toBe('13:00');
    expect(formatRunTime(0)).toBe('0:00');
  });

  it('formats the rep countdown', () => {
    expect(formatCountdown(REP_SECONDS)).toBe('1:00');
    expect(formatCountdown(59)).toBe('0:59');
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(-3)).toBe('0:00');
  });
});

describe('parseRunInput', () => {
  it('parses m:ss', () => {
    expect(parseRunInput('11:30')).toBe(690);
    expect(parseRunInput(' 13:00 ')).toBe(780);
  });

  it('parses plain seconds', () => {
    expect(parseRunInput('690')).toBe(690);
  });

  it('rejects junk and impossible values', () => {
    expect(parseRunInput('')).toBeNull();
    expect(parseRunInput('abc')).toBeNull();
    expect(parseRunInput('11:99')).toBeNull();
    expect(parseRunInput('-5')).toBeNull();
    expect(parseRunInput('11:')).toBeNull();
  });
});

describe('assessment', () => {
  it('counts reps against the target', () => {
    expect(assessReps(20, 20)).toMatchObject({ met: true, delta: 0 });
    expect(assessReps(25, 20)).toMatchObject({ met: true, delta: 5 });
    expect(assessReps(19, 20)).toMatchObject({ met: false, delta: -1 });
  });

  it('floors negative or invalid reps at zero', () => {
    expect(assessReps(-4, 20).reps).toBe(0);
    expect(assessReps(Number.NaN, 20).reps).toBe(0);
  });

  it('treats a faster run as a pass and a zero time as invalid', () => {
    expect(assessRun(680, 690)).toMatchObject({ met: true, delta: 10 });
    expect(assessRun(690, 690).met).toBe(true);
    expect(assessRun(700, 690)).toMatchObject({ met: false, delta: -10 });
    expect(assessRun(0, 690).met).toBe(false);
  });
});
