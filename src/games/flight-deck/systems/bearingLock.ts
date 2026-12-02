/**
 * Bearing Lock — pure rules. No DOM, no canvas.
 *
 * CBAT-style pilot aptitude: a radar blip sits at some bearing and the player
 * calls it from four options before a short countdown expires.
 *
 * Convention: bearing 000 is straight up (north) and increases clockwise, so
 * 090 = east, 180 = south, 270 = west. The same convention drives both the
 * canvas drawing and the answer maths, so they cannot drift apart.
 */

export const BEARINGS = [0, 45, 90, 135, 180, 225, 270, 315] as const;
export type Bearing = (typeof BEARINGS)[number];

export const ROUND_SECONDS = 5;
export const OPTION_COUNT = 4;

/** Points by current streak (0-based). Streaks are the whole game. */
export const STREAK_POINTS = [10, 15, 20, 30, 40] as const;

/** Radar is drawn in a 4:4 square; a blip inside this radius reads cleanly. */
export const BLIP_RADIUS = 0.78;

export interface Blip {
  /** Bearing in whole degrees, 000–359. */
  bearing: number;
  /** Screen position, normalised so 0,0 is the centre and 1 is the edge. */
  x: number;
  y: number;
}

/** Normalise any angle into 0–359 whole degrees. */
export function normalizeBearing(deg: number): number {
  const wrapped = Math.round(deg) % 360;
  return wrapped < 0 ? wrapped + 360 : wrapped;
}

/**
 * Place a blip on the radar for a bearing.
 * x = sin, y = -cos keeps 000 up and makes the increase clockwise on screen.
 */
export function blipForBearing(
  bearing: number,
  radius = BLIP_RADIUS,
): Blip {
  const deg = normalizeBearing(bearing);
  const rad = (deg * Math.PI) / 180;
  return {
    bearing: deg,
    x: Math.sin(rad) * radius,
    y: -Math.cos(rad) * radius,
  };
}

/** Random bearing on the 8 compass points. Injected RNG keeps tests honest. */
export function randomBearing(rng: () => number = Math.random): Bearing {
  // Clamp: an injected rng returning exactly 1 would index past the end
  // (Math.random never does, but the rng parameter is part of the contract).
  const i = Math.min(BEARINGS.length - 1, Math.floor(rng() * BEARINGS.length));
  return BEARINGS[Math.max(0, i)]!;
}

/** Random whole-hex blob angle 000–359 (used for the optional decoy). */
export function randomBearingDegrees(rng: () => number = Math.random): number {
  return normalizeBearing(Math.floor(rng() * 360));
}

/**
 * Build the four answer options: the true bearing plus three distinct
 * decoys from the compass set, shuffled.
 */
export function buildOptions(
  answer: number,
  rng: () => number = Math.random,
): number[] {
  const target = normalizeBearing(answer);
  const pool = BEARINGS.filter((b) => b !== target);
  const decoys: number[] = [];
  const available = [...pool];
  while (decoys.length < OPTION_COUNT - 1 && available.length > 0) {
    const i = Math.floor(rng() * available.length);
    decoys.push(available.splice(i, 1)[0]!);
  }
  return shuffle([target, ...decoys], rng);
}

/** Fisher–Yates. Returns a new array so callers can't mutate the input. */
export function shuffle<T>(arr: readonly T[], rng: () => number = Math.random): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    // Clamp j into [0, i]: an injected rng of exactly 1 would give i + 1, and
    // destructuring an out-of-range index appends `undefined` rather than
    // swapping, silently growing the array.
    const j = Math.min(i, Math.max(0, Math.floor(rng() * (i + 1))));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Points awarded for answering at the current streak. */
export function pointsForStreak(streak: number): number {
  const i = Math.max(0, streak);
  return STREAK_POINTS[Math.min(i, STREAK_POINTS.length - 1)]!;
}

/** After an answer: streak survives only when correct. */
export function nextStreak(streak: number, correct: boolean): number {
  return correct ? streak + 1 : 0;
}

/** `000` style three-digit display. */
export function formatBearing(deg: number): string {
  return String(normalizeBearing(deg)).padStart(3, '0');
}

/** Rounds left in the countdown as a 0→1 ring fraction. */
export function countdownFraction(secondsLeft: number, total = ROUND_SECONDS): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(1, secondsLeft / total));
}
