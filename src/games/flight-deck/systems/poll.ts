/**
 * "Next game" poll — 1-click, no comments, one vote per browser.
 *
 * Votes are stored locally so the widget works offline. `tallyVotes` merges
 * local counts with any remote counts (the same shape), so this can move to a
 * backend table later without touching the UI.
 */

export const POLL_STORAGE_KEY = 'codecup-flight-deck-poll-v1';

export const POLL_OPTIONS = [
  // Horizon Multitask and Memory Radar graduated from this poll to built
  // drills, so the vote now offers what is genuinely not yet built.
  { id: 'intercept-math', label: 'Intercept Math' },
  { id: 'approach-plates', label: 'Approach Plates' },
  { id: 'comms-parse', label: 'Comms Parse' },
] as const;

export type PollOptionId = (typeof POLL_OPTIONS)[number]['id'];

export interface PollState {
  /** The option this browser voted for, if any. */
  votedFor: PollOptionId | null;
  /** Local vote counts by option. */
  counts: Partial<Record<PollOptionId, number>>;
}

export const EMPTY_POLL: PollState = { votedFor: null, counts: {} };

export function isPollOptionId(v: unknown): v is PollOptionId {
  return POLL_OPTIONS.some((o) => o.id === v);
}

/** Parse persisted state defensively — a corrupt blob must not break the page. */
export function parsePollState(raw: string | null): PollState {
  if (!raw) return EMPTY_POLL;
  try {
    const data = JSON.parse(raw) as unknown;
    if (typeof data !== 'object' || data === null) return EMPTY_POLL;
    const obj = data as Record<string, unknown>;
    const votedFor = isPollOptionId(obj.votedFor) ? obj.votedFor : null;
    const counts: Partial<Record<PollOptionId, number>> = {};
    if (typeof obj.counts === 'object' && obj.counts !== null) {
      for (const [key, value] of Object.entries(obj.counts as Record<string, unknown>)) {
        if (!isPollOptionId(key)) continue;
        if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;
        counts[key] = Math.floor(value);
      }
    }
    return { votedFor, counts };
  } catch {
    return EMPTY_POLL;
  }
}

/**
 * Record a vote. Voting again switches the choice rather than adding a second
 * vote, so the tally stays "one per browser".
 */
export function applyVote(state: PollState, option: PollOptionId): PollState {
  const counts: Partial<Record<PollOptionId, number>> = { ...state.counts };
  if (state.votedFor) {
    // Withdraw the previous vote first.
    const prev = counts[state.votedFor] ?? 0;
    if (prev > 0) counts[state.votedFor] = prev - 1;
    if (counts[state.votedFor] === 0) delete counts[state.votedFor];
  }
  counts[option] = (counts[option] ?? 0) + 1;
  return { votedFor: option, counts };
}

/** Sum counts across sources (local + remote). */
export function tallyVotes(
  ...sources: ReadonlyArray<Partial<Record<PollOptionId, number>>>
): Record<PollOptionId, number> {
  const total = Object.fromEntries(
    POLL_OPTIONS.map((o) => [o.id, 0]),
  ) as Record<PollOptionId, number>;
  for (const source of sources) {
    for (const o of POLL_OPTIONS) {
      const n = source[o.id];
      if (typeof n === 'number' && Number.isFinite(n) && n > 0) {
        total[o.id] += Math.floor(n);
      }
    }
  }
  return total;
}

/** Percentage share per option, rounded — used for the bar widths. */
export function votePercentages(
  tally: Record<PollOptionId, number>,
): Record<PollOptionId, number> {
  const sum = POLL_OPTIONS.reduce((acc, o) => acc + (tally[o.id] ?? 0), 0);
  const out = {} as Record<PollOptionId, number>;
  for (const o of POLL_OPTIONS) {
    out[o.id] = sum === 0 ? 0 : Math.round(((tally[o.id] ?? 0) / sum) * 100);
  }
  return out;
}

/** Highest-voted option, or null when nobody has voted. */
export function pollLeader(
  tally: Record<PollOptionId, number>,
): PollOptionId | null {
  let best: PollOptionId | null = null;
  let bestCount = 0;
  for (const o of POLL_OPTIONS) {
    const n = tally[o.id] ?? 0;
    if (n > bestCount) {
      best = o.id;
      bestCount = n;
    }
  }
  return best;
}
