/**
 * DAA Quick-Fire Trainer — pure question generation and scoring.
 *
 * Mirrors the Defence Aptitude Assessment style: a mixed battery of
 *   - work rate      (how many tasks in a window)
 *   - numerical      (percentages, ratios, averages, sequences)
 *   - spatial        (rotations, nets, mechanical advantage)
 * under a hard per-question clock. Everything here is deterministic given an
 * injected RNG so the battery can be unit tested.
 */

export type DaaCategory = 'work-rate' | 'numerical' | 'spatial';

export const DAA_CATEGORIES: readonly DaaCategory[] = [
  'work-rate',
  'numerical',
  'spatial',
] as const;

export const CATEGORY_LABEL: Record<DaaCategory, string> = {
  'work-rate': 'Work Rate',
  numerical: 'Numerical',
  spatial: 'Spatial & Mechanical',
};

/** Seconds allowed per question. Short by design — it is a pace drill. */
export const QUESTION_SECONDS = 12;
/** Total questions in a battery. */
export const BATTERY_SIZE = 18;

export interface DaaQuestion {
  category: DaaCategory;
  prompt: string;
  options: number[];
  answer: number;
  /** Shown after answering. */
  explain: string;
  unit?: string;
}

type Rng = () => number;

function int(min: number, max: number, rng: Rng): number {
  // Clamp: the RNG is injectable, so a value of exactly 1 must not yield max+1
  // (which would index past arrays like the compass-value list and give
  // `undefined`, poisoning the answer and the option builder).
  const span = max - min + 1;
  const raw = Math.floor(rng() * span);
  return min + Math.min(span - 1, Math.max(0, raw));
}

/** Safe indexed pick, so no caller can read past the end of a list. */
function at<T>(arr: readonly T[], i: number): T {
  const idx = Math.min(arr.length - 1, Math.max(0, Math.floor(i)));
  return arr[idx]!;
}

function shuffle<T>(arr: readonly T[], rng: Rng): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.max(0, Math.floor(rng() * (i + 1))));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Four unique options including the answer. */
export function buildOptions(answer: number, rng: Rng, spread = 0.4): number[] {
  if (!Number.isFinite(answer)) return [1, 2, 3, 4];
  const seen = new Set<number>([answer]);
  const options = [answer];
  let guard = 0;
  while (options.length < 4 && guard < 200) {
    guard += 1;
    const factor = 1 + (rng() * 2 - 1) * spread;
    const candidate = Math.max(1, Math.round(answer * factor));
    if (!Number.isFinite(candidate) || seen.has(candidate)) continue;
    if (Math.abs(candidate - answer) < Math.max(1, Math.round(Math.abs(answer) * 0.02))) {
      continue;
    }
    seen.add(candidate);
    options.push(candidate);
  }
  let step = 1;
  while (options.length < 4 && step < 10_000) {
    const candidate = answer + step;
    if (!seen.has(candidate)) {
      seen.add(candidate);
      options.push(candidate);
    }
    step += 1;
  }
  return shuffle(options, rng);
}

/* ------------------------------------------------------------- work rate */

/**
 * Work-rate items: "N tasks in T minutes — how many in W minutes?"
 * Numbers are chosen so the answer is a whole number.
 */
export function makeWorkRate(rng: Rng): DaaQuestion {
  const perMin = int(2, 9, rng);
  const minutes = int(4, 12, rng);
  const tasks = perMin * minutes;
  const askMinutes = int(2, minutes - 1 > 1 ? minutes - 1 : 2, rng);
  const answer = perMin * askMinutes;
  return {
    category: 'work-rate',
    prompt: `An operator completes ${tasks} items in ${minutes} minutes. Working at the same rate, how many in ${askMinutes} minutes?`,
    options: buildOptions(answer, rng),
    answer,
    explain: `${tasks} ÷ ${minutes} = ${perMin} per minute, × ${askMinutes} = ${answer}.`,
    unit: 'items',
  };
}

/* ------------------------------------------------------------- numerical */

export function makeNumerical(rng: Rng): DaaQuestion {
  const kind = int(0, 3, rng);

  if (kind === 0) {
    const base = int(20, 240, rng);
    const pct = at([5, 10, 15, 20, 25, 40], int(0, 5, rng));
    const answer = Math.round((base * pct) / 100);
    return {
      category: 'numerical',
      prompt: `What is ${pct}% of ${base}?`,
      options: buildOptions(answer, rng),
      answer,
      explain: `${base} × ${pct} ÷ 100 = ${answer}.`,
    };
  }

  if (kind === 1) {
    const perPerson = int(2, 14, rng);
    const people = int(3, 12, rng);
    const rounds = perPerson * people;
    return {
      category: 'numerical',
      prompt: `A unit has ${rounds} rounds for ${people} personnel. How many rounds per person?`,
      options: buildOptions(perPerson, rng),
      answer: perPerson,
      explain: `${rounds} ÷ ${people} = ${perPerson}.`,
      unit: 'rounds',
    };
  }

  if (kind === 2) {
    const start = int(2, 12, rng);
    const step = int(2, 9, rng);
    const seq = [start, start + step, start + step * 2, start + step * 3];
    const answer = start + step * 4;
    return {
      category: 'numerical',
      prompt: `What comes next: ${seq.join(', ')}, …?`,
      options: buildOptions(answer, rng),
      answer,
      explain: `The sequence rises by ${step} each time, so ${seq[3]} + ${step} = ${answer}.`,
    };
  }

  const a = int(12, 90, rng);
  const b = int(12, 90, rng);
  const c = int(12, 90, rng);
  const answer = Math.round((a + b + c) / 3);
  return {
    category: 'numerical',
    prompt: `Three sorties last ${a}, ${b} and ${c} minutes. What is the average?`,
    options: buildOptions(answer, rng),
    answer,
    explain: `(${a} + ${b} + ${c}) ÷ 3 = ${answer}.`,
    unit: 'min',
  };
}

/* --------------------------------------------------------------- spatial */

/**
 * Spatial items are described in text so they work without images, but they
 * test the same mental-rotation / mechanical-reasoning skill.
 */
export function makeSpatial(rng: Rng): DaaQuestion {
  const kind = int(0, 2, rng);

  if (kind === 0) {
    // Clock-face rotation
    const start = at([90, 180, 270], int(0, 2, rng));
    const turn = at([90, 180, 270], int(0, 2, rng));
    const dir = rng() < 0.5 ? 'clockwise' : 'anticlockwise';
    const answer =
      dir === 'clockwise' ? (start + turn) % 360 : ((start - turn) % 360 + 360) % 360;
    const display = answer === 0 ? 360 : answer;
    return {
      category: 'spatial',
      prompt: `A heading of ${start}° is turned ${turn}° ${dir}. What is the new heading?`,
      options: buildOptions(display, rng, 0.5),
      answer: display,
      explain: `${start}° ${dir === 'clockwise' ? '+' : '−'} ${turn}° = ${display}°.`,
      unit: '°',
    };
  }

  if (kind === 1) {
    // Lever mechanical advantage: effort = load / (arm ratio)
    const load = int(2, 12, rng) * 10;
    const ratio = int(2, 5, rng);
    const answer = Math.round(load / ratio);
    return {
      category: 'spatial',
      prompt: `A lever has an effort arm ${ratio}× the load arm. What effort lifts a ${load} kg load?`,
      options: buildOptions(answer, rng),
      answer,
      explain: `Mechanical advantage ${ratio}, so effort = ${load} ÷ ${ratio} = ${answer} kg.`,
      unit: 'kg',
    };
  }

  // Folded cube / net reasoning expressed as face counting
  const total = 6;
  const shown = int(2, 4, rng);
  const answer = total - shown;
  return {
    category: 'spatial',
    prompt: `A cube net shows ${shown} faces on one half. How many faces are on the other half?`,
    options: buildOptions(answer, rng, 0.5),
    answer,
    explain: `A cube has 6 faces, so 6 − ${shown} = ${answer}.`,
    unit: 'faces',
  };
}

/* --------------------------------------------------------------- battery */

export function makeQuestion(category: DaaCategory, rng: Rng = Math.random): DaaQuestion {
  switch (category) {
    case 'work-rate':
      return makeWorkRate(rng);
    case 'numerical':
      return makeNumerical(rng);
    case 'spatial':
      return makeSpatial(rng);
  }
}

/** Categories cycle so a battery covers all three evenly. */
export function categoryForIndex(index: number): DaaCategory {
  return DAA_CATEGORIES[index % DAA_CATEGORIES.length]!;
}

/** Points per correct answer; later questions are worth a little more. */
export function pointsForIndex(index: number): number {
  return 10 + Math.min(20, Math.floor(index / 3) * 5);
}

/** Speed bonus: faster answers score more, floored at half. */
export function speedBonus(secondsLeft: number, total = QUESTION_SECONDS): number {
  if (total <= 0) return 0;
  const ratio = Math.max(0, Math.min(1, secondsLeft / total));
  return Math.round(pointsForIndex(0) * ratio);
}

export function formatSeconds(value: number): string {
  return `${Math.max(0, value).toFixed(1)}s`;
}
