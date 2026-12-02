import { describe, expect, it } from 'vitest';
import {
  AGE_BANDS,
  GET_READY_SECONDS,
  WORKOUT_LABEL,
  WORKOUT_ORDER,
  emptyWorkout,
  markStep,
  nextStep,
  paceStatus,
  workoutSummary,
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

describe('guided workout', () => {
  it('starts empty with the run first', () => {
    const w = emptyWorkout();
    expect(nextStep(w)).toBe('run');
    expect(workoutSummary(w)).toEqual({ attempted: 0, passed: 0, complete: false });
  });

  it('advances in order and completes', () => {
    let w = emptyWorkout();
    w = markStep(w, 'run', 660, true);
    expect(nextStep(w)).toBe('press');
    w = markStep(w, 'press', 25, true);
    expect(nextStep(w)).toBe('sit');
    w = markStep(w, 'sit', 10, false);
    expect(nextStep(w)).toBeNull();
    expect(workoutSummary(w)).toEqual({ attempted: 3, passed: 2, complete: true });
  });

  it('does not mutate the previous state', () => {
    const before = emptyWorkout();
    const after = markStep(before, 'run', 600, true);
    expect(before.run.done).toBe(false);
    expect(after.run.done).toBe(true);
  });

  it('records the value and pass flag per step', () => {
    const w = markStep(emptyWorkout(), 'press', 12, false);
    expect(w.press).toEqual({ done: true, value: 12, passed: false });
  });
});

describe('paceStatus', () => {
  it('projects from the current rate', () => {
    // 10 reps in 15s → ~0.67/s → 45s left projects ~40 more → 50 total
    const p = paceStatus(10, 15, 45, 30);
    expect(p.projected).toBeGreaterThan(30);
    expect(p.onTrack).toBe(true);
    expect(p.needed).toBe(20);
  });

  it('flags falling behind the target', () => {
    const p = paceStatus(2, 30, 30, 30);
    expect(p.projected).toBeLessThan(30);
    expect(p.onTrack).toBe(false);
    expect(p.needed).toBe(28);
  });

  it('counts as on track once the target is reached', () => {
    const p = paceStatus(30, 10, 50, 30);
    expect(p.onTrack).toBe(true);
    expect(p.progress).toBe(1);
    expect(p.needed).toBe(0);
  });

  it('handles zero elapsed without dividing by zero', () => {
    const p = paceStatus(0, 0, 60, 20);
    expect(Number.isFinite(p.projected)).toBe(true);
    expect(p.progress).toBe(0);
  });

  it('caps progress at 1', () => {
    expect(paceStatus(99, 30, 30, 20).progress).toBe(1);
  });
});

describe('workout constants', () => {
  it('has a label for every step and a sensible ready countdown', () => {
    for (const id of WORKOUT_ORDER) {
      expect(WORKOUT_LABEL[id].length).toBeGreaterThan(0);
    }
    expect(GET_READY_SECONDS).toBeGreaterThan(0);
    expect(GET_READY_SECONDS).toBeLessThan(REP_SECONDS);
  });
});

describe('paceStatus early-sample guard', () => {
  it('does not extrapolate wildly in the first seconds', () => {
    // 2 taps in 2 seconds would otherwise project hundreds of reps.
    const p = paceStatus(2, 2, 58, 20);
    expect(p.projected).toBe(2);
    expect(p.onTrack).toBe(false);
  });

  it('projects once a usable sample exists', () => {
    const p = paceStatus(8, 10, 50, 20);
    // 0.8/s over 60s → ~48
    expect(p.projected).toBeGreaterThan(20);
    expect(p.onTrack).toBe(true);
  });

  it('clamps implausible tap rates', () => {
    // 100 taps in 10s = 10/s, clamped to 3/s → 3 * 60 = 180
    const p = paceStatus(100, 10, 50, 20);
    expect(p.projected).toBeLessThanOrEqual(180);
  });
});
