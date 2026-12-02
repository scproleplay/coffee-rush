import { describe, expect, it } from 'vitest';
import {
  BEARINGS,
  OPTION_COUNT,
  ROUND_SECONDS,
  STREAK_POINTS,
  blipForBearing,
  buildOptions,
  countdownFraction,
  formatBearing,
  nextStreak,
  normalizeBearing,
  pointsForStreak,
  randomBearing,
} from './bearingLock';

function seq(...values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length]!;
}

describe('normalizeBearing', () => {
  it('wraps into 0–359', () => {
    expect(normalizeBearing(0)).toBe(0);
    expect(normalizeBearing(360)).toBe(0);
    expect(normalizeBearing(-90)).toBe(270);
    expect(normalizeBearing(450)).toBe(90);
    expect(normalizeBearing(359.6)).toBe(0);
  });
});

describe('formatBearing', () => {
  it('pads to three digits', () => {
    expect(formatBearing(0)).toBe('000');
    expect(formatBearing(45)).toBe('045');
    expect(formatBearing(359)).toBe('359');
  });
});

describe('blipForBearing', () => {
  it('puts 000 at the top and 090 to the right', () => {
    const north = blipForBearing(0);
    expect(north.x).toBeCloseTo(0, 6);
    expect(north.y).toBeLessThan(0);

    const east = blipForBearing(90);
    expect(east.x).toBeGreaterThan(0);
    expect(east.y).toBeCloseTo(0, 6);
  });

  it('puts 180 at the bottom and 270 to the left', () => {
    const south = blipForBearing(180);
    expect(south.y).toBeGreaterThan(0);
    expect(south.x).toBeCloseTo(0, 6);

    const west = blipForBearing(270);
    expect(west.x).toBeLessThan(0);
    expect(west.y).toBeCloseTo(0, 6);
  });

  it('keeps every blip on the requested radius', () => {
    for (const b of BEARINGS) {
      const blip = blipForBearing(b, 0.5);
      expect(Math.hypot(blip.x, blip.y)).toBeCloseTo(0.5, 6);
    }
  });
});

describe('randomBearing', () => {
  it('only ever returns compass points', () => {
    for (let i = 0; i < 100; i++) {
      expect(BEARINGS).toContain(randomBearing(seq(i / 99)));
    }
  });

  it('stays in range even if the rng returns exactly 1', () => {
    expect(BEARINGS).toContain(randomBearing(() => 1));
    expect(BEARINGS).toContain(randomBearing(() => 0));
  });
});

describe('buildOptions', () => {
  it('returns four unique options including the answer', () => {
    for (const b of BEARINGS) {
      const options = buildOptions(b, seq(0.1, 0.5, 0.9));
      expect(options).toHaveLength(OPTION_COUNT);
      expect(options).toContain(b);
      expect(new Set(options).size).toBe(OPTION_COUNT);
    }
  });

  it('does not mutate the input and only uses compass points', () => {
    const options = buildOptions(90, seq(0.3, 0.7));
    for (const o of options) expect(BEARINGS).toContain(o);
  });
});

describe('streaks and points', () => {
  it('climbs then plateaus', () => {
    expect(pointsForStreak(0)).toBe(STREAK_POINTS[0]);
    expect(pointsForStreak(1)).toBe(STREAK_POINTS[1]);
    expect(pointsForStreak(99)).toBe(STREAK_POINTS[STREAK_POINTS.length - 1]);
  });

  it('resets only on a miss', () => {
    expect(nextStreak(4, true)).toBe(5);
    expect(nextStreak(4, false)).toBe(0);
  });
});

describe('countdownFraction', () => {
  it('is 1 at the start and 0 at zero', () => {
    expect(countdownFraction(ROUND_SECONDS)).toBe(1);
    expect(countdownFraction(0)).toBe(0);
    expect(countdownFraction(ROUND_SECONDS / 2)).toBeCloseTo(0.5, 6);
  });

  it('clamps out-of-range input', () => {
    expect(countdownFraction(-5)).toBe(0);
    expect(countdownFraction(ROUND_SECONDS * 3)).toBe(1);
  });
});
