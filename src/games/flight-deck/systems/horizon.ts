/**
 * Horizon Multitask — pure rules for a two-channel CBAT-style drill.
 *
 * The candidate must hold two things at once for 45 seconds:
 *
 *   1. ATTITUDE — an artificial horizon drifts away from level at a changing
 *      rate. Correct it with a nudge before it sits outside the limit for too
 *      long, or the sortie ends.
 *   2. ALTITUDE — a readout oscillates around a target. Capture it while it is
 *      inside the tolerance band to bank points; a mistimed capture costs.
 *
 * The run escalates: drift speeds up, the altitude band narrows, and gusts
 * shove the horizon at intervals. Everything is deterministic given a seed so
 * a whole sortie can be replayed in tests.
 */

export const RUN_SECONDS = 45;

/** |attitude| beyond this is "out of limits". */
export const ATTITUDE_LIMIT = 30;
/**
 * Cumulative seconds out of limits before the run fails.
 * Generous enough to reward a correction made in reaction to the alarm, but
 * short enough that ignoring the horizon still ends the sortie.
 */
export const ATTITUDE_FAIL_SECONDS = 3.5;
/** Degrees added per corrective tap. */
export const ATTITUDE_NUDGE = 18;
/** Starting drift speed (deg/sec); rises with the difficulty ramp. */
export const ATTITUDE_DRIFT_PER_SEC = 13;
/** |attitude| within this counts as "holding level" and earns points. */
export const ATTITUDE_LEVEL_BAND = 8;
/** Seconds of level flight worth one point. */
export const LEVEL_POINTS_PER_SEC = 4;

export const ALT_TARGET = 30000;
export const ALT_SWING = 2600;
export const ALT_PERIOD_SEC = 6.5;
export const ALT_TOLERANCE = 900;

export const CAPTURE_POINTS = 10;
export const CAPTURE_COMBO_STEP = 2;
export const CAPTURE_COMBO_MAX = 6;
export const MISS_PENALTY = 5;
/** Capture within this fraction of the band width counts as perfect. */
export const PERFECT_FRACTION = 0.32;
export const PERFECT_BONUS = 8;

/** First gust time and the gap between them. */
export const GUST_FIRST_AT = 7;
export const GUST_EVERY = 8.5;
export const GUST_MIN_DEG = 14;
export const GUST_EXTRA_DEG = 12;

export type EndReason = 'time' | 'attitude' | 'none';

export interface Difficulty {
  driftPerSec: number;
  flipMin: number;
  flipMax: number;
  tolerance: number;
}

export interface MultitaskState {
  time: number;
  attitude: number;
  drift: -1 | 1;
  /** Time at which the drift direction flips next. */
  nextFlip: number;
  altitude: number;
  score: number;
  captures: number;
  misses: number;
  perfects: number;
  /** Consecutive captures, drives the bonus. */
  combo: number;
  bestCombo: number;
  /** Cumulative seconds spent outside the attitude limit. */
  outOfLimits: number;
  /** Number of gusts that have hit so far. */
  gusts: number;
  /** Time of the most recent gust, or -1. */
  lastGustAt: number;
  /** Next scheduled gust. */
  nextGust: number;
  ended: boolean;
  reason: EndReason;
}

export type Rng = () => number;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Difficulty at a point in the run. Ramps from gentle to busy. */
export function difficultyAt(time: number): Difficulty {
  const t = Math.min(1, Math.max(0, time / RUN_SECONDS));
  return {
    driftPerSec: ATTITUDE_DRIFT_PER_SEC + t * 9,
    flipMin: 1.2 - t * 0.5,
    flipMax: 2.4 - t * 1.0,
    tolerance: Math.round(ALT_TOLERANCE - t * 300),
  };
}

export function createMultitask(rng: Rng = Math.random): MultitaskState {
  return {
    time: 0,
    attitude: 0,
    drift: rng() < 0.5 ? -1 : 1,
    nextFlip: 1.2 + rng() * 1.2,
    altitude: altitudeAt(0),
    score: 0,
    captures: 0,
    misses: 0,
    perfects: 0,
    combo: 0,
    bestCombo: 0,
    outOfLimits: 0,
    gusts: 0,
    lastGustAt: -1,
    nextGust: GUST_FIRST_AT,
    ended: false,
    reason: 'none',
  };
}

/** Altitude readout at a given run time (deterministic sine). */
export function altitudeAt(time: number): number {
  return Math.round(
    ALT_TARGET + Math.sin((time / ALT_PERIOD_SEC) * Math.PI * 2) * ALT_SWING,
  );
}

/** True when the current altitude is inside the capture band. */
export function inAltitudeBand(altitude: number, tolerance = ALT_TOLERANCE): boolean {
  return Math.abs(altitude - ALT_TARGET) <= tolerance;
}

/** True when a capture lands close enough to the centre to be perfect. */
export function isPerfectCapture(altitude: number, tolerance = ALT_TOLERANCE): boolean {
  return Math.abs(altitude - ALT_TARGET) <= tolerance * PERFECT_FRACTION;
}

/** True when attitude is inside the "holding level" band. */
export function isLevel(attitude: number): boolean {
  return Math.abs(attitude) <= ATTITUDE_LEVEL_BAND;
}

/** True once attitude has left the permitted envelope. */
export function isOutOfLimits(attitude: number): boolean {
  return Math.abs(attitude) > ATTITUDE_LIMIT;
}

/** How close the horizon is to the limit, 0 (level) → 1 (on the edge). */
export function dangerFraction(attitude: number): number {
  return Math.min(1, Math.abs(attitude) / ATTITUDE_LIMIT);
}

/** Streak callout tiers, highest matching tier wins. */
export const STREAK_TIERS: ReadonlyArray<{ at: number; label: string }> = [
  { at: 8, label: 'ACE RUN' },
  { at: 6, label: 'ON THE NUMBERS' },
  { at: 4, label: 'LOCKED IN' },
  { at: 2, label: 'STEADY' },
];

export function streakLabel(combo: number): string {
  for (const tier of STREAK_TIERS) {
    if (combo >= tier.at) return tier.label;
  }
  return '';
}

/**
 * Advance the simulation by `dt` seconds. Pure: returns a new state and never
 * mutates the input.
 */
export function tick(
  state: MultitaskState,
  dt: number,
  rng: Rng = Math.random,
): MultitaskState {
  if (state.ended) return state;

  const time = state.time + dt;
  const difficulty = difficultyAt(time);

  // Drift direction flips on a schedule that tightens as the run goes on.
  let drift = state.drift;
  let nextFlip = state.nextFlip;
  if (time >= nextFlip) {
    drift = drift === 1 ? -1 : 1;
    nextFlip = time + difficulty.flipMin + rng() * (difficulty.flipMax - difficulty.flipMin);
  }

  let attitude = clamp(state.attitude + drift * difficulty.driftPerSec * dt, -60, 60);

  // Scheduled gusts shove the horizon and demand an immediate correction.
  let gusts = state.gusts;
  let lastGustAt = state.lastGustAt;
  let nextGust = state.nextGust;
  if (time >= nextGust) {
    const dir = rng() < 0.5 ? -1 : 1;
    attitude = clamp(attitude + dir * (GUST_MIN_DEG + rng() * GUST_EXTRA_DEG), -60, 60);
    gusts += 1;
    lastGustAt = time;
    nextGust = time + GUST_EVERY;
  }

  const altitude = altitudeAt(time);

  // Holding level pays continuously — the reward is attention, not taps.
  const levelBonus = isLevel(attitude) ? LEVEL_POINTS_PER_SEC * dt : 0;

  const outOfLimits = isOutOfLimits(attitude)
    ? state.outOfLimits + dt
    : state.outOfLimits;

  const failed = outOfLimits >= ATTITUDE_FAIL_SECONDS;
  const finished = time >= RUN_SECONDS;

  let reason: EndReason = 'none';
  if (failed) reason = 'attitude';
  else if (finished) reason = 'time';

  return {
    ...state,
    time,
    drift,
    nextFlip,
    attitude,
    altitude,
    score: state.score + levelBonus,
    outOfLimits,
    gusts,
    lastGustAt,
    nextGust,
    ended: failed || finished,
    reason,
  };
}

/** Apply a corrective tap. `dir` is -1 (left) or +1 (right). */
export function nudge(state: MultitaskState, dir: -1 | 1): MultitaskState {
  if (state.ended) return state;
  return {
    ...state,
    attitude: clamp(state.attitude + dir * ATTITUDE_NUDGE, -60, 60),
  };
}

export interface CaptureResult {
  state: MultitaskState;
  hit: boolean;
  perfect: boolean;
  points: number;
}

/** Attempt to capture the altitude readout. */
export function capture(state: MultitaskState): CaptureResult {
  if (state.ended) return { state, hit: false, perfect: false, points: 0 };

  const tolerance = difficultyAt(state.time).tolerance;

  if (inAltitudeBand(state.altitude, tolerance)) {
    const perfect = isPerfectCapture(state.altitude, tolerance);
    const comboBonus = Math.min(CAPTURE_COMBO_MAX, state.combo) * CAPTURE_COMBO_STEP;
    const points = CAPTURE_POINTS + comboBonus + (perfect ? PERFECT_BONUS : 0);
    const combo = state.combo + 1;
    return {
      hit: true,
      perfect,
      points,
      state: {
        ...state,
        score: state.score + points,
        captures: state.captures + 1,
        perfects: state.perfects + (perfect ? 1 : 0),
        combo,
        bestCombo: Math.max(state.bestCombo, combo),
      },
    };
  }

  const penalty = Math.min(MISS_PENALTY, Math.max(0, state.score));
  return {
    hit: false,
    perfect: false,
    points: -penalty,
    state: {
      ...state,
      score: Math.max(0, state.score - MISS_PENALTY),
      misses: state.misses + 1,
      combo: 0,
    },
  };
}

/** Final score, floored for display and leaderboard use. */
export function finalScore(state: MultitaskState): number {
  return Math.max(0, Math.floor(state.score));
}

/** Grade for the result screen. */
export function grade(state: MultitaskState): string {
  const score = finalScore(state);
  if (state.reason === 'attitude') return 'Lost the horizon';
  if (score >= 420) return 'Dual-channel ace';
  if (score >= 320) return 'Strong split attention';
  if (score >= 200) return 'Holding both — just';
  if (score >= 80) return 'One channel slipped';
  return 'Overloaded';
}
