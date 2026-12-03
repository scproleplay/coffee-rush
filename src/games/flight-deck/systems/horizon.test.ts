import { describe, expect, it } from 'vitest';
import {
  ALT_TARGET,
  ALT_TOLERANCE,
  ATTITUDE_FAIL_SECONDS,
  ATTITUDE_LIMIT,
  ATTITUDE_NUDGE,
  CAPTURE_COMBO_MAX,
  GUST_FIRST_AT,
  CAPTURE_COMBO_STEP,
  CAPTURE_POINTS,
  PERFECT_BONUS,
  RUN_SECONDS,
  altitudeAt,
  dangerFraction,
  difficultyAt,
  isPerfectCapture,
  streakLabel,
  capture,
  createMultitask,
  finalScore,
  grade,
  inAltitudeBand,
  isLevel,
  isOutOfLimits,
  nudge,
  tick,
  type MultitaskState,
} from './horizon';

function seq(...values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length]!;
}

/** Advance a state by `seconds` in fixed steps. */
function run(state: MultitaskState, seconds: number, rng = seq(0.5)): MultitaskState {
  let s = state;
  const dt = 1 / 60;
  for (let t = 0; t < seconds && !s.ended; t += dt) {
    s = tick(s, dt, rng);
  }
  return s;
}

describe('altitude model', () => {
  it('oscillates around the target', () => {
    expect(altitudeAt(0)).toBe(ALT_TARGET);
    expect(altitudeAt(1.625)).toBeGreaterThan(ALT_TARGET);
    expect(altitudeAt(4.875)).toBeLessThan(ALT_TARGET);
  });

  it('is deterministic', () => {
    expect(altitudeAt(3.3)).toBe(altitudeAt(3.3));
  });

  it('reports the band honestly', () => {
    expect(inAltitudeBand(ALT_TARGET)).toBe(true);
    expect(inAltitudeBand(ALT_TARGET + 5000)).toBe(false);
  });
});

describe('attitude helpers', () => {
  it('treats small angles as level and large as out of limits', () => {
    expect(isLevel(0)).toBe(true);
    expect(isLevel(7)).toBe(true);
    expect(isLevel(12)).toBe(false);

    expect(isOutOfLimits(ATTITUDE_LIMIT)).toBe(false);
    expect(isOutOfLimits(ATTITUDE_LIMIT + 1)).toBe(true);
  });
});

describe('createMultitask', () => {
  it('starts level, unscored and running', () => {
    const s = createMultitask(seq(0.9));
    expect(s.attitude).toBe(0);
    expect(s.score).toBe(0);
    expect(s.ended).toBe(false);
    expect(s.reason).toBe('none');
  });

  it('picks a drift direction from the rng', () => {
    expect(createMultitask(seq(0.1)).drift).toBe(-1);
    expect(createMultitask(seq(0.9)).drift).toBe(1);
  });
});

describe('tick', () => {
  it('does not mutate the input state', () => {
    const s = createMultitask(seq(0.5));
    const before = JSON.stringify(s);
    tick(s, 1, seq(0.5));
    expect(JSON.stringify(s)).toBe(before);
    expect(before).toBeTruthy();
  });

  it('drifts the attitude away from level', () => {
    const s = tick(createMultitask(seq(0.9)), 0.5, seq(0.9));
    expect(Math.abs(s.attitude)).toBeGreaterThan(0);
  });

  it('pays points while the horizon is held level', () => {
    const start = { ...createMultitask(seq(0.5)), attitude: 0 };
    const next = tick(start, 0.5, seq(0.5));
    expect(next.score).toBeGreaterThan(0);
  });

  it('ends the run once out of limits for long enough', () => {
    // Force it outside and hold it there.
    let s: MultitaskState = { ...createMultitask(seq(0.9)), attitude: 59 };
    s = run(s, ATTITUDE_FAIL_SECONDS + 0.5);
    expect(s.ended).toBe(true);
    expect(s.reason).toBe('attitude');
  });

  it('ends on the clock at RUN_SECONDS', () => {
    // Keep correcting so attitude never fails.
    let s = createMultitask(seq(0.9));
    const dt = 1 / 60;
    for (let t = 0; t < RUN_SECONDS + 2 && !s.ended; t += dt) {
      s = tick(s, dt, seq(0.9));
      if (Math.abs(s.attitude) > 20) s = nudge(s, s.attitude > 0 ? -1 : 1);
    }
    expect(s.ended).toBe(true);
    expect(s.reason).toBe('time');
    expect(s.time).toBeGreaterThanOrEqual(RUN_SECONDS);
  });

  it('freezes once ended', () => {
    const ended: MultitaskState = { ...createMultitask(seq(0.5)), ended: true };
    expect(tick(ended, 1, seq(0.5))).toBe(ended);
  });
});

describe('nudge', () => {
  it('moves the horizon in the requested direction', () => {
    const s = createMultitask(seq(0.5));
    expect(nudge(s, 1).attitude).toBe(ATTITUDE_NUDGE);
    expect(nudge(s, -1).attitude).toBe(-ATTITUDE_NUDGE);
  });

  it('clamps instead of running away', () => {
    const extreme: MultitaskState = { ...createMultitask(seq(0.5)), attitude: 58 };
    expect(nudge(extreme, 1).attitude).toBeLessThanOrEqual(60);
  });

  it('ignores nudges after the run ends', () => {
    const ended: MultitaskState = { ...createMultitask(seq(0.5)), ended: true };
    expect(nudge(ended, 1)).toBe(ended);
  });
});

describe('capture', () => {
  it('scores when the altitude is inside the band', () => {
    const inBand: MultitaskState = {
      ...createMultitask(seq(0.5)),
      altitude: ALT_TARGET,
      combo: 0,
    };
    const r = capture(inBand);
    expect(r.hit).toBe(true);
    // Dead centre counts as a perfect capture, so it pays the bonus on top.
    expect(r.perfect).toBe(true);
    expect(r.points).toBe(CAPTURE_POINTS + PERFECT_BONUS);
    expect(r.state.captures).toBe(1);
    expect(r.state.perfects).toBe(1);
    expect(r.state.combo).toBe(1);
  });

  it('pays a rising combo bonus and caps it', () => {
    let s: MultitaskState = { ...createMultitask(seq(0.5)), altitude: ALT_TARGET };
    let last = 0;
    for (let i = 0; i < 8; i++) {
      const r = capture({ ...s, altitude: ALT_TARGET });
      expect(r.hit).toBe(true);
      if (i > 0) expect(r.points).toBeGreaterThanOrEqual(last);
      last = r.points;
      s = r.state;
    }
    // Capped combo means the bonus stops growing.
    expect(last).toBeLessThanOrEqual(CAPTURE_POINTS + CAPTURE_COMBO_MAX * CAPTURE_COMBO_STEP + PERFECT_BONUS);
  });

  it('penalises a mistimed capture and resets the combo', () => {
    const off: MultitaskState = {
      ...createMultitask(seq(0.5)),
      altitude: ALT_TARGET + 10000,
      score: 100,
      combo: 4,
    };
    const r = capture(off);
    expect(r.hit).toBe(false);
    expect(r.state.score).toBeLessThan(off.score);
    expect(r.state.combo).toBe(0);
    expect(r.state.misses).toBe(1);
  });

  it('never drives the score below zero', () => {
    const off: MultitaskState = {
      ...createMultitask(seq(0.5)),
      altitude: ALT_TARGET + 10000,
      score: 2,
    };
    expect(capture(off).state.score).toBe(0);
  });

  it('does nothing after the run ends', () => {
    const ended: MultitaskState = { ...createMultitask(seq(0.5)), ended: true };
    expect(capture(ended).hit).toBe(false);
  });
});

describe('scoring', () => {
  it('floors and clamps the final score', () => {
    expect(finalScore({ ...createMultitask(seq(0.5)), score: 12.7 })).toBe(12);
    expect(finalScore({ ...createMultitask(seq(0.5)), score: -40 })).toBe(0);
  });

  it('grades a lost horizon distinctly', () => {
    const lost: MultitaskState = { ...createMultitask(seq(0.5)), reason: 'attitude' };
    expect(grade(lost)).toMatch(/horizon/i);
  });

  it('grades scale with score', () => {
    const at = (score: number) => grade({ ...createMultitask(seq(0.5)), score });
    expect(at(450)).toMatch(/ace/i);
    expect(at(340)).toMatch(/strong/i);
    expect(at(0)).toMatch(/overload/i);
  });
});

describe('difficulty ramp', () => {
  it('speeds up drift and tightens the band over the run', () => {
    const start = difficultyAt(0);
    const end = difficultyAt(RUN_SECONDS);
    expect(end.driftPerSec).toBeGreaterThan(start.driftPerSec);
    expect(end.tolerance).toBeLessThan(start.tolerance);
    expect(end.flipMax).toBeLessThan(start.flipMax);
  });

  it('clamps outside the run window', () => {
    expect(difficultyAt(-10)).toEqual(difficultyAt(0));
    expect(difficultyAt(RUN_SECONDS * 3)).toEqual(difficultyAt(RUN_SECONDS));
  });
});

describe('gusts', () => {
  it('schedules the first gust at the configured time', () => {
    const s = createMultitask(seq(0.5));
    expect(s.nextGust).toBe(GUST_FIRST_AT);
    expect(s.gusts).toBe(0);
  });

  it('fires a gust and records when it hit', () => {
    // Jump close to the first gust and step over it.
    let s: MultitaskState = { ...createMultitask(seq(0.2)), time: GUST_FIRST_AT - 0.1 };
    for (let i = 0; i < 20 && s.gusts === 0; i++) {
      s = tick(s, 1 / 60, seq(0.2));
    }
    expect(s.gusts).toBeGreaterThan(0);
    expect(s.lastGustAt).toBeGreaterThanOrEqual(GUST_FIRST_AT - 0.2);
    expect(s.nextGust).toBeGreaterThan(s.lastGustAt);
  });

  it('shoves the horizon further than the drift alone', () => {
    let s: MultitaskState = { ...createMultitask(seq(0.2)), time: GUST_FIRST_AT - 0.05, attitude: 0 };
    const before = Math.abs(s.attitude);
    for (let i = 0; i < 6; i++) s = tick(s, 1 / 60, seq(0.2));
    expect(Math.abs(s.attitude)).toBeGreaterThan(before);
  });
});

describe('perfect captures', () => {
  it('isPerfectCapture is stricter than just being in band', () => {
    expect(isPerfectCapture(ALT_TARGET)).toBe(true);
    const insideBandButNotCentre = ALT_TARGET + ALT_TOLERANCE * 0.6;
    expect(inAltitudeBand(insideBandButNotCentre)).toBe(true);
    expect(isPerfectCapture(insideBandButNotCentre)).toBe(false);
  });

  it('pays the perfect bonus and counts it', () => {
    const s: MultitaskState = { ...createMultitask(seq(0.5)), altitude: ALT_TARGET };
    const r = capture(s);
    expect(r.perfect).toBe(true);
    expect(r.points).toBe(CAPTURE_POINTS + PERFECT_BONUS);
    expect(r.state.perfects).toBe(1);
  });

  it('does not pay the perfect bonus for an edge hit', () => {
    const edge: MultitaskState = {
      ...createMultitask(seq(0.5)),
      altitude: ALT_TARGET + ALT_TOLERANCE * 0.7,
    };
    const r = capture(edge);
    expect(r.hit).toBe(true);
    expect(r.perfect).toBe(false);
    expect(r.points).toBe(CAPTURE_POINTS);
  });
});

describe('streaks', () => {
  it('tracks the best combo across the run', () => {
    let s: MultitaskState = { ...createMultitask(seq(0.5)) };
    for (let i = 0; i < 5; i++) {
      s = capture({ ...s, altitude: ALT_TARGET }).state;
    }
    expect(s.bestCombo).toBe(5);
    // A miss resets the current combo but not the best.
    s = capture({ ...s, altitude: ALT_TARGET + 99999 }).state;
    expect(s.combo).toBe(0);
    expect(s.bestCombo).toBe(5);
  });

  it('labels tiers in order and returns empty below the first', () => {
    expect(streakLabel(0)).toBe('');
    expect(streakLabel(1)).toBe('');
    expect(streakLabel(2)).not.toBe('');
    expect(streakLabel(4)).not.toBe('');
    expect(streakLabel(9)).toBe('ACE RUN');
  });
});

describe('dangerFraction', () => {
  it('is 0 at level and 1 at the limit', () => {
    expect(dangerFraction(0)).toBe(0);
    expect(dangerFraction(ATTITUDE_LIMIT)).toBe(1);
    expect(dangerFraction(-ATTITUDE_LIMIT / 2)).toBeCloseTo(0.5, 6);
  });
});
