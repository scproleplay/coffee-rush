/**
 * Memory Radar — pure rules for a spatial working-memory drill.
 *
 * A radar sweep lights a set of blips for a short exposure, then blanks. The
 * candidate must recall which sectors held blips. Exposure shortens and the
 * blip count grows as the run progresses, so it tests capacity under load
 * rather than reaction speed.
 */

/** Radar is divided into this many equal sectors. */
export const SECTORS = 12;
/** Each sector is this many degrees wide. */
export const SECTOR_DEGREES = 360 / SECTORS;

export const START_BLIPS = 3;
export const MAX_BLIPS = 7;
/** Exposure time shrinks from this to MIN_EXPOSURE as rounds advance. */
export const START_EXPOSURE_MS = 1600;
export const MIN_EXPOSURE_MS = 650;
/** How much each round shortens the exposure. */
export const EXPOSURE_STEP_MS = 140;
/** Total rounds in a run. */
export const TOTAL_ROUNDS = 12;
/** Lives — a wrong recall costs one. */
export const START_LIVES = 3;

export const POINTS_PER_HIT = 20;
export const POINTS_PER_ROUND = 40;
export const WRONG_PENALTY = 1;

export type Rng = () => number;

export interface RadarRound {
  /** Sectors holding a blip this round. */
  targets: number[];
  /** Blip count for this round. */
  blipCount: number;
  /** How long the blips stay lit, in ms. */
  exposureMs: number;
}

export interface RadarState {
  round: number;
  lives: number;
  score: number;
  hits: number;
  misses: number;
  /** Sectors selected so far in the current recall phase. */
  selection: number[];
  ended: boolean;
}

export function createRadar(): RadarState {
  return {
    round: 1,
    lives: START_LIVES,
    score: 0,
    hits: 0,
    misses: 0,
    selection: [],
    ended: false,
  };
}

/** Blip count for a 1-based round. */
export function blipsForRound(round: number): number {
  const extra = Math.floor((Math.max(1, round) - 1) / 3);
  return Math.min(MAX_BLIPS, START_BLIPS + extra);
}

/** Exposure for a 1-based round, in ms. */
export function exposureForRound(round: number): number {
  const raw = START_EXPOSURE_MS - (Math.max(1, round) - 1) * EXPOSURE_STEP_MS;
  return Math.max(MIN_EXPOSURE_MS, raw);
}

/** Pick `count` distinct sectors. Injected rng keeps this testable. */
export function pickTargets(count: number, rng: Rng = Math.random): number[] {
  const wanted = Math.min(SECTORS, Math.max(0, Math.floor(count)));
  const pool = Array.from({ length: SECTORS }, (_, i) => i);
  const out: number[] = [];
  while (out.length < wanted && pool.length > 0) {
    const i = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
    out.push(pool.splice(i, 1)[0]!);
  }
  return out;
}

export function makeRound(round: number, rng: Rng = Math.random): RadarRound {
  const blipCount = blipsForRound(round);
  return {
    targets: pickTargets(blipCount, rng),
    blipCount,
    exposureMs: exposureForRound(round),
  };
}

/** Toggle a sector in the current selection. */
export function toggleSelection(state: RadarState, sector: number): RadarState {
  if (state.ended) return state;
  if (sector < 0 || sector >= SECTORS) return state;
  const has = state.selection.includes(sector);
  return {
    ...state,
    selection: has
      ? state.selection.filter((s) => s !== sector)
      : [...state.selection, sector],
  };
}

/**
 * Score the current selection against the round's targets.
 *
 * A perfect recall pays POINTS_PER_ROUND plus POINTS_PER_HIT per blip; any
 * wrong sector costs a life and nothing else. Returns a new state with the
 * selection cleared, ready for the next round.
 */
export function submitSelection(
  state: RadarState,
  round: RadarRound,
): { state: RadarState; correct: boolean; gained: number } {
  if (state.ended) return { state, correct: false, gained: 0 };

  const selected = new Set(state.selection);
  const targets = new Set(round.targets);

  let allFound = selected.size === targets.size;
  for (const t of targets) {
    if (!selected.has(t)) {
      allFound = false;
      break;
    }
  }

  if (allFound) {
    const gained = POINTS_PER_ROUND + POINTS_PER_HIT * targets.size;
    return {
      correct: true,
      gained,
      state: {
        ...state,
        score: state.score + gained,
        hits: state.hits + targets.size,
        round: state.round + 1,
        selection: [],
        ended: state.round >= TOTAL_ROUNDS,
      },
    };
  }

  const lives = state.lives - WRONG_PENALTY;
  return {
    correct: false,
    gained: 0,
    state: {
      ...state,
      lives,
      misses: state.misses + 1,
      round: state.round + 1,
      selection: [],
      ended: lives <= 0 || state.round >= TOTAL_ROUNDS,
    },
  };
}

export function finalScore(state: RadarState): number {
  return Math.max(0, Math.floor(state.score));
}

/** Fraction of sectors recalled correctly across the run. */
export function accuracy(state: RadarState): number {
  const attempted = state.hits + state.misses;
  return attempted === 0 ? 0 : Math.round((state.hits / attempted) * 100);
}

export function grade(state: RadarState): string {
  const score = finalScore(state);
  if (state.lives <= 0) return 'Radar picture lost';
  if (score >= 900) return 'Photographic recall';
  if (score >= 600) return 'Excellent working memory';
  if (score >= 350) return 'Solid recall';
  if (score >= 150) return 'Building capacity';
  return 'Keep at it';
}

/** Sector index for a point on the radar, given its offset from centre. */
export function sectorForPoint(dx: number, dy: number): number {
  // 0° is straight up and sectors run clockwise, matching the bearing games.
  const deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
  const normalised = ((deg % 360) + 360) % 360;
  return Math.min(SECTORS - 1, Math.floor(normalised / SECTOR_DEGREES));
}

/** Centre angle of a sector, in degrees clockwise from north. */
export function sectorCenterDegrees(sector: number): number {
  const clamped = Math.min(SECTORS - 1, Math.max(0, Math.floor(sector)));
  return clamped * SECTOR_DEGREES;
}
