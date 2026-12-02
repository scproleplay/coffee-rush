/**
 * RAF Fitness Test Prep — standards lookup and countdown helpers.
 *
 * Targets model the RAF Fitness Test / PJFT structure: a 2.4 km run plus
 * press-ups and sit-ups, banded by age and sex. Figures are training targets
 * for practice, not an official pass/fail determination — the fitness test
 * used at any given point depends on role, entry route and current policy.
 */

export type Sex = 'male' | 'female';

export interface FitnessBand {
  /** Inclusive lower age bound. */
  minAge: number;
  /** Inclusive upper age bound (Infinity for the last band). */
  maxAge: number;
  runSeconds: number;
  pressUps: number;
  sitUps: number;
}

/** Age bands used across the RAF fitness matrix. */
export const AGE_BANDS: ReadonlyArray<{ minAge: number; maxAge: number; label: string }> = [
  { minAge: 15, maxAge: 24, label: '15–24' },
  { minAge: 25, maxAge: 29, label: '25–29' },
  { minAge: 30, maxAge: 34, label: '30–34' },
  { minAge: 35, maxAge: 39, label: '35–39' },
  { minAge: 40, maxAge: 44, label: '40–44' },
  { minAge: 45, maxAge: 49, label: '45–49' },
  { minAge: 50, maxAge: 54, label: '50–54' },
  { minAge: 55, maxAge: 99, label: '55+' },
];

/**
 * Practice targets. Run time tightens with youth; press-up and sit-up counts
 * relax with age. Both sexes share the same bands but different figures.
 */
export const STANDARDS: Record<Sex, readonly FitnessBand[]> = {
  male: [
    { minAge: 15, maxAge: 24, runSeconds: 690, pressUps: 20, sitUps: 35 },
    { minAge: 25, maxAge: 29, runSeconds: 720, pressUps: 19, sitUps: 34 },
    { minAge: 30, maxAge: 34, runSeconds: 750, pressUps: 18, sitUps: 33 },
    { minAge: 35, maxAge: 39, runSeconds: 780, pressUps: 17, sitUps: 32 },
    { minAge: 40, maxAge: 44, runSeconds: 810, pressUps: 16, sitUps: 31 },
    { minAge: 45, maxAge: 49, runSeconds: 855, pressUps: 15, sitUps: 30 },
    { minAge: 50, maxAge: 54, runSeconds: 900, pressUps: 14, sitUps: 29 },
    { minAge: 55, maxAge: 99, runSeconds: 960, pressUps: 13, sitUps: 28 },
  ],
  female: [
    { minAge: 15, maxAge: 24, runSeconds: 780, pressUps: 14, sitUps: 32 },
    { minAge: 25, maxAge: 29, runSeconds: 810, pressUps: 13, sitUps: 31 },
    { minAge: 30, maxAge: 34, runSeconds: 840, pressUps: 12, sitUps: 30 },
    { minAge: 35, maxAge: 39, runSeconds: 870, pressUps: 11, sitUps: 29 },
    { minAge: 40, maxAge: 44, runSeconds: 900, pressUps: 10, sitUps: 28 },
    { minAge: 45, maxAge: 49, runSeconds: 945, pressUps: 9, sitUps: 27 },
    { minAge: 50, maxAge: 54, runSeconds: 990, pressUps: 8, sitUps: 26 },
    { minAge: 55, maxAge: 99, runSeconds: 1050, pressUps: 7, sitUps: 25 },
  ],
};

/** Countdown length for the press-up / sit-up tests. */
export const REP_SECONDS = 60;

/** Oldest / youngest accepted for the selector. */
export const MIN_AGE = 15;
export const MAX_AGE = 65;

/**
 * Pick the standards band for an age. Returns null for an age outside the
 * supported range so the UI can say so rather than silently clamping.
 */
export function bandForAge(sex: Sex, age: number): FitnessBand | null {
  if (!Number.isFinite(age) || age < MIN_AGE || age > MAX_AGE) return null;
  const band = STANDARDS[sex].find((b) => age >= b.minAge && age <= b.maxAge);
  return band ?? null;
}

/** mm:ss for run targets. */
export function formatRunTime(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

/** mm:ss for a rep-test countdown (60s reads as 1:00). */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export interface RepResult {
  reps: number;
  target: number;
  met: boolean;
  /** Reps above or below target. */
  delta: number;
}

export function assessReps(reps: number, target: number): RepResult {
  const safe = Math.max(0, Math.floor(Number.isFinite(reps) ? reps : 0));
  return { reps: safe, target, met: safe >= target, delta: safe - target };
}

export interface RunResult {
  seconds: number;
  target: number;
  met: boolean;
  delta: number;
}

/** Faster is better for the run, so `met` means at or under target. */
export function assessRun(seconds: number, target: number): RunResult {
  const safe = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  return { seconds: safe, target, met: safe > 0 && safe <= target, delta: target - safe };
}

/** Parse "m:ss" or plain seconds into seconds; null when unparseable. */
export function parseRunInput(raw: string): number | null {
  const text = raw.trim();
  if (!text) return null;
  if (text.includes(':')) {
    const parts = text.split(':');
    if (parts.length !== 2) return null;
    const [m, s] = parts;
    // Reject blanks explicitly: Number('') is 0, so "11:" would otherwise
    // parse as a valid 11:00.
    if (m.trim() === '' || s.trim() === '') return null;
    const mins = Number(m);
    const secs = Number(s);
    if (!Number.isFinite(mins) || !Number.isFinite(secs)) return null;
    if (mins < 0 || secs < 0 || secs >= 60) return null;
    return Math.round(mins * 60 + secs);
  }
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}
