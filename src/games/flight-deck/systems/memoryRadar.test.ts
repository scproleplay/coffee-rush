import { describe, expect, it } from 'vitest';
import {
  MAX_BLIPS,
  MIN_EXPOSURE_MS,
  POINTS_PER_HIT,
  POINTS_PER_ROUND,
  SECTORS,
  SECTOR_DEGREES,
  START_BLIPS,
  START_EXPOSURE_MS,
  START_LIVES,
  TOTAL_ROUNDS,
  accuracy,
  blipsForRound,
  createRadar,
  exposureForRound,
  finalScore,
  grade,
  makeRound,
  pickTargets,
  sectorCenterDegrees,
  sectorForPoint,
  submitSelection,
  toggleSelection,
  type RadarRound,
  type RadarState,
} from './memoryRadar';

function seq(...values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length]!;
}

describe('difficulty curve', () => {
  it('starts at the configured blip count and caps out', () => {
    expect(blipsForRound(1)).toBe(START_BLIPS);
    expect(blipsForRound(4)).toBe(START_BLIPS + 1);
    expect(blipsForRound(999)).toBe(MAX_BLIPS);
  });

  it('shrinks exposure but never below the floor', () => {
    expect(exposureForRound(1)).toBe(START_EXPOSURE_MS);
    expect(exposureForRound(2)).toBeLessThan(START_EXPOSURE_MS);
    expect(exposureForRound(999)).toBe(MIN_EXPOSURE_MS);
  });

  it('never asks for more blips than sectors', () => {
    expect(blipsForRound(9999)).toBeLessThanOrEqual(SECTORS);
  });
});

describe('pickTargets', () => {
  it('returns distinct sectors within range', () => {
    for (let i = 0; i < 40; i++) {
      const targets = pickTargets(5, seq(i / 40, (i * 3) / 40, (i * 7) / 40));
      expect(targets).toHaveLength(5);
      expect(new Set(targets).size).toBe(5);
      for (const t of targets) {
        expect(t).toBeGreaterThanOrEqual(0);
        expect(t).toBeLessThan(SECTORS);
      }
    }
  });

  it('survives an rng of exactly 1 without hanging', () => {
    const targets = pickTargets(4, () => 1);
    expect(targets).toHaveLength(4);
    expect(new Set(targets).size).toBe(4);
  });

  it('clamps an over-large request to the sector count', () => {
    expect(pickTargets(SECTORS + 10, seq(0.3))).toHaveLength(SECTORS);
  });

  it('handles zero', () => {
    expect(pickTargets(0, seq(0.5))).toEqual([]);
  });
});

describe('makeRound', () => {
  it('produces a consistent round', () => {
    for (let r = 1; r <= TOTAL_ROUNDS; r++) {
      const round = makeRound(r, seq(0.11, 0.42, 0.73));
      expect(round.blipCount).toBe(blipsForRound(r));
      expect(round.targets).toHaveLength(round.blipCount);
      expect(round.exposureMs).toBe(exposureForRound(r));
    }
  });
});

describe('toggleSelection', () => {
  it('adds then removes a sector', () => {
    const s = createRadar();
    const a = toggleSelection(s, 3);
    expect(a.selection).toEqual([3]);
    const b = toggleSelection(a, 3);
    expect(b.selection).toEqual([]);
  });

  it('ignores out-of-range sectors', () => {
    const s = createRadar();
    expect(toggleSelection(s, -1)).toBe(s);
    expect(toggleSelection(s, SECTORS)).toBe(s);
  });

  it('does not mutate the input', () => {
    const s = createRadar();
    toggleSelection(s, 1);
    expect(s.selection).toEqual([]);
  });
});

describe('submitSelection', () => {
  const round = (targets: number[]): RadarRound => ({
    targets,
    blipCount: targets.length,
    exposureMs: 1000,
  });

  it('pays base plus per-blip on a perfect recall', () => {
    const s: RadarState = { ...createRadar(), selection: [1, 5] };
    const r = submitSelection(s, round([1, 5]));
    expect(r.correct).toBe(true);
    expect(r.gained).toBe(POINTS_PER_ROUND + POINTS_PER_HIT * 2);
    expect(r.state.score).toBe(r.gained);
    expect(r.state.round).toBe(2);
    expect(r.state.selection).toEqual([]);
  });

  it('rejects a partial recall and costs a life', () => {
    const s: RadarState = { ...createRadar(), selection: [1] };
    const r = submitSelection(s, round([1, 5]));
    expect(r.correct).toBe(false);
    expect(r.state.lives).toBe(START_LIVES - 1);
    expect(r.state.misses).toBe(1);
  });

  it('rejects extra sectors even when all targets are found', () => {
    const s: RadarState = { ...createRadar(), selection: [1, 5, 9] };
    const r = submitSelection(s, round([1, 5]));
    expect(r.correct).toBe(false);
  });

  it('ends the run when lives run out', () => {
    let s: RadarState = { ...createRadar(), lives: 1, selection: [0] };
    const r = submitSelection(s, round([7]));
    s = r.state;
    expect(s.lives).toBe(0);
    expect(s.ended).toBe(true);
  });

  it('ends the run after the final round', () => {
    const s: RadarState = {
      ...createRadar(),
      round: TOTAL_ROUNDS,
      selection: [2],
    };
    const r = submitSelection(s, round([2]));
    expect(r.correct).toBe(true);
    expect(r.state.ended).toBe(true);
  });

  it('clears the selection every round', () => {
    const s: RadarState = { ...createRadar(), selection: [3] };
    expect(submitSelection(s, round([3])).state.selection).toEqual([]);
  });
});

describe('reporting', () => {
  it('computes accuracy from hits and misses', () => {
    const s: RadarState = { ...createRadar(), hits: 14, misses: 2 };
    expect(accuracy(s)).toBe(Math.round((14 / 16) * 100));
    expect(accuracy(createRadar())).toBe(0);
  });

  it('floors the final score', () => {
    expect(finalScore({ ...createRadar(), score: 99.9 })).toBe(99);
    expect(finalScore({ ...createRadar(), score: -5 })).toBe(0);
  });

  it('grades a lost picture distinctly and scales otherwise', () => {
    expect(grade({ ...createRadar(), lives: 0 })).toMatch(/lost/i);
    const at = (score: number) => grade({ ...createRadar(), score });
    expect(at(1000)).toMatch(/photographic/i);
    expect(at(0)).toMatch(/keep/i);
  });
});

describe('sector geometry', () => {
  it('maps north to sector 0 and east to a quarter turn', () => {
    expect(sectorForPoint(0, -1)).toBe(0);
    expect(sectorForPoint(1, 0)).toBe(Math.round(90 / SECTOR_DEGREES) % SECTORS);
  });

  it('runs clockwise', () => {
    expect(sectorForPoint(0, 1)).toBe(SECTORS / 2);
  });

  it('never returns an out-of-range sector', () => {
    for (let deg = 0; deg < 360; deg += 5) {
      const rad = (deg * Math.PI) / 180;
      const s = sectorForPoint(Math.sin(rad), -Math.cos(rad));
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThan(SECTORS);
    }
  });

  it('sector centres are spaced evenly', () => {
    for (let i = 0; i < SECTORS; i++) {
      expect(sectorCenterDegrees(i)).toBe(i * SECTOR_DEGREES);
    }
    expect(sectorCenterDegrees(-3)).toBe(0);
    expect(sectorCenterDegrees(999)).toBe((SECTORS - 1) * SECTOR_DEGREES);
  });
});
