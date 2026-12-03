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
 * Held in one small state object so a whole run can be replayed from a seed.
 */

export const RUN_SECONDS = 45;

/** |attitude| beyond this is "out of limits". */
export const ATTITUDE_LIMIT = 30;
/** Cumulative seconds out of limits before the run fails. */
export const ATTITUDE_FAIL_SECONDS = 2.5;
/** Degrees added per corrective tap. */
export const ATTITUDE_NUDGE = 18;
/** Base drift speed (deg/sec); the direction flips on a timer. */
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

export type EndReason = 'time' | 'attitude' | 'none';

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
  /** Consecutive captures, drives the bonus. */
  combo: number;
  /** Cumulative seconds spent outside the attitude limit. */
  outOfLimits: number;
  ended: boolean;
  reason: EndReason;
}

export type Rng = () => number;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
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
    combo: 0,
    outOfLimits: 0,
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
export function inAltitudeBand(altitude: number): boolean {
  return Math.abs(altitude - ALT_TARGET) <= ALT_TOLERANCE;
}

/** True when attitude is inside the "holding level" band. */
export function isLevel(attitude: number): boolean {
  return Math.abs(attitude) <= ATTITUDE_LEVEL_BAND;
}

/** True once attitude has left the permitted envelope. */
export function isOutOfLimits(attitude: number): boolean {
  return Math.abs(attitude) > ATTITUDE_LIMIT;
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

  // Drift direction flips on a schedule so the correction is never static.
  let drift = state.drift;
  let nextFlip = state.nextFlip;
  if (time >= nextFlip) {
    drift = drift === 1 ? -1 : 1;
    nextFlip = time + 1.2 + rng() * 1.2;
  }

  const attitude = clamp(
    state.attitude + drift * ATTITUDE_DRIFT_PER_SEC * dt,
    -60,
    60,
  );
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
  points: number;
}

/** Attempt to capture the altitude readout. */
export function capture(state: MultitaskState): CaptureResult {
  if (state.ended) return { state, hit: false, points: 0 };

  if (inAltitudeBand(state.altitude)) {
    const bonus = Math.min(CAPTURE_COMBO_MAX, state.combo) * CAPTURE_COMBO_STEP;
    const points = CAPTURE_POINTS + bonus;
    return {
      hit: true,
      points,
      state: {
        ...state,
        score: state.score + points,
        captures: state.captures + 1,
        combo: state.combo + 1,
      },
    };
  }

  const penalty = Math.min(MISS_PENALTY, Math.max(0, state.score));
  return {
    hit: false,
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
  if (score >= 320) return 'Dual-channel ace';
  if (score >= 240) return 'Strong split attention';
  if (score >= 150) return 'Holding both — just';
  if (score >= 60) return 'One channel slipped';
  return 'Overloaded';
}
