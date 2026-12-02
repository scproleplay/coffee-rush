/**
 * Sortie Fuel & Speed — pure rules. No DOM.
 *
 * Flight-computer drill: given two of {speed, distance, time} or a fuel-burn
 * figure, work out the third under a 60-second clock. All arithmetic is kept
 * here so the UI only formats and renders.
 *
 * Units: speed in knots, distance in nautical miles, time in minutes.
 * The identity used throughout is  time(min) = distance(NM) / speed(kt) * 60.
 */

export const ROUND_SECONDS = 60;
export const OPTION_COUNT = 4;

export type SortieKind = 'time' | 'distance' | 'speed' | 'fuel';

export interface SortieQuestion {
  kind: SortieKind;
  /** Prompt text shown to the player, e.g. "Speed 480 kt · Distance 120 NM". */
  prompt: string;
  /** What we're asking for, e.g. "Time in minutes?". */
  ask: string;
  /** Correct answer, rounded to a whole number. */
  answer: number;
  /** Suffix for rendering answers. */
  unit: string;
  /** Four options including the answer, shuffled. */
  options: number[];
}

export interface SortieInput {
  kind: SortieKind;
  speed: number;
  distance: number;
  burn: number;
  rng: () => number;
}

/** A spread of round, readable numbers keeps mental maths fair. */
const SPEEDS = [120, 180, 240, 300, 360, 420, 480, 540, 600] as const;
const DISTANCES = [30, 60, 90, 120, 180, 240, 300, 360, 480, 600] as const;
const BURNS = [4, 6, 8, 10, 12, 15] as const;

function pickFrom<T>(arr: readonly T[], rng: () => number): T {
  // Clamp: the rng is injectable, so a value >= 1 (or < 0) must not index out
  // of bounds and hand back `undefined`.
  const i = Math.min(arr.length - 1, Math.max(0, Math.floor(rng() * arr.length)));
  return arr[i]!;
}

/** time in minutes = distance / speed * 60 */
export function timeMinutes(distance: number, speed: number): number {
  if (speed <= 0) return 0;
  return Math.round((distance / speed) * 60);
}

/** distance = speed * time / 60 */
export function distanceNm(speed: number, minutes: number): number {
  return Math.round((speed * minutes) / 60);
}

/** fuel used = burn rate (per minute) * minutes */
export function fuelUsed(burnPerMin: number, minutes: number): number {
  return Math.round(burnPerMin * minutes);
}

/** Build four options around a correct answer. */
export function buildOptions(
  answer: number,
  rng: () => number = Math.random,
  spread = 0.35,
): number[] {
  // Guard: a non-finite answer (e.g. NaN from a bad upstream rng) would defeat
  // the Set-based dedupe below and spin forever, so normalise it first.
  if (!Number.isFinite(answer)) return [1, 2, 3, 4];

  const seen = new Set<number>([answer]);
  const options: number[] = [answer];
  let guard = 0;
  while (options.length < OPTION_COUNT && guard < 200) {
    guard += 1;
    // Vary the spread so answers are not all the same distance from the truth.
    const factor = 1 + (rng() * 2 - 1) * spread;
    const candidate = Math.max(1, Math.round(answer * factor));
    if (!Number.isFinite(candidate)) continue;
    if (seen.has(candidate)) continue;
    // Avoid a decoy that is trivially the answer ±0.
    if (Math.abs(candidate - answer) < Math.max(1, Math.round(answer * 0.02))) continue;
    seen.add(candidate);
    options.push(candidate);
  }
  // Fallback for very small answers where factor-space is tiny.
  let small = 1;
  while (options.length < OPTION_COUNT && small < 10_000) {
    const candidate = answer + small;
    if (!seen.has(candidate)) {
      seen.add(candidate);
      options.push(candidate);
    }
    small += 1;
  }
  return shuffle(options, rng);
}

function shuffle<T>(arr: readonly T[], rng: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    // Clamp j into [0, i]: an injected rng of exactly 1 would give i + 1,
    // and destructuring an out-of-range index appends `undefined` instead
    // of swapping (silently growing the array).
    const j = Math.min(i, Math.max(0, Math.floor(rng() * (i + 1))));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Generate one question of a given kind. */
export function makeQuestion(
  kind: SortieKind,
  rng: () => number = Math.random,
): SortieQuestion {
  const speed = pickFrom(SPEEDS, rng);
  const distance = pickFrom(DISTANCES, rng);

  if (kind === 'time') {
    const answer = timeMinutes(distance, speed);
    return {
      kind,
      prompt: `Speed ${speed} kt · Distance ${distance} NM`,
      ask: 'Time in minutes?',
      answer,
      unit: 'min',
      options: buildOptions(answer, rng),
    };
  }

  if (kind === 'distance') {
    // Pick a time that divides cleanly so the mental maths stays fair.
    const minutes = pickFrom([10, 15, 20, 30, 45] as const, rng);
    const answer = distanceNm(speed, minutes);
    return {
      kind,
      prompt: `Speed ${speed} kt · Time ${minutes} min`,
      ask: 'Distance in NM?',
      answer,
      unit: 'NM',
      options: buildOptions(answer, rng),
    };
  }

  if (kind === 'speed') {
    const minutes = pickFrom([10, 15, 20, 30] as const, rng);
    // Choose a distance that makes the speed a clean whole number.
    const answer = speed;
    const dist = distanceNm(answer, minutes);
    return {
      kind,
      prompt: `Distance ${dist} NM · Time ${minutes} min`,
      ask: 'Speed in knots?',
      answer,
      unit: 'kt',
      options: buildOptions(answer, rng),
    };
  }

  // fuel
  const burn = pickFrom(BURNS, rng);
  const minutes = pickFrom([10, 20, 30, 45, 60] as const, rng);
  const answer = fuelUsed(burn, minutes);
  return {
    kind,
    prompt: `Burn ${burn} kg/min · Time ${minutes} min`,
    ask: 'Fuel used in kg?',
    answer,
    unit: 'kg',
    options: buildOptions(answer, rng),
  };
}

const KIND_ORDER: SortieKind[] = ['time', 'distance', 'speed', 'fuel'];

/** Cycle through question types so no two rounds feel the same. */
export function nextKind(questionIndex: number): SortieKind {
  return KIND_ORDER[questionIndex % KIND_ORDER.length]!;
}

/** Points for a correct answer; later questions are worth slightly more. */
export function pointsForIndex(questionIndex: number): number {
  return 10 + Math.min(10, questionIndex * 2);
}

/** Clock format mm:ss for the round timer. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}
