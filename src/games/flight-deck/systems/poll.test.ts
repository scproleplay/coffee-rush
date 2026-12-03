import { describe, expect, it } from 'vitest';
import {
  EMPTY_POLL,
  POLL_OPTIONS,
  applyVote,
  isPollOptionId,
  parsePollState,
  pollLeader,
  tallyVotes,
  votePercentages,
  type PollOptionId,
} from './poll';

describe('isPollOptionId', () => {
  it('accepts known ids and rejects anything else', () => {
    expect(isPollOptionId('intercept-math')).toBe(true);
    expect(isPollOptionId('approach-plates')).toBe(true);
    expect(isPollOptionId('intercept-math')).toBe(true);
    expect(isPollOptionId('nope')).toBe(false);
    expect(isPollOptionId(null)).toBe(false);
    expect(isPollOptionId(42)).toBe(false);
  });
});

describe('applyVote', () => {
  it('records a first vote', () => {
    const next = applyVote(EMPTY_POLL, 'approach-plates');
    expect(next.votedFor).toBe('approach-plates');
    expect(next.counts['approach-plates']).toBe(1);
  });

  it('does not double-count when the same option is clicked twice', () => {
    const once = applyVote(EMPTY_POLL, 'approach-plates');
    const twice = applyVote(once, 'approach-plates');
    expect(twice.counts['approach-plates']).toBe(1);
  });

  it('moves the vote instead of adding a second one', () => {
    const first = applyVote(EMPTY_POLL, 'approach-plates');
    const switched = applyVote(first, 'intercept-math');
    expect(switched.votedFor).toBe('intercept-math');
    expect(switched.counts['intercept-math']).toBe(1);
    // The withdrawn option should be gone entirely, not left at 0.
    expect(switched.counts['approach-plates']).toBeUndefined();
  });

  it('never mutates the input state', () => {
    const start = { votedFor: null, counts: { 'approach-plates': 3 } } as const;
    const snapshot = JSON.stringify(start);
    applyVote({ ...start, counts: { ...start.counts } }, 'intercept-math');
    expect(JSON.stringify(start)).toBe(snapshot);
  });

  it('always leaves exactly one vote per browser', () => {
    let state = EMPTY_POLL;
    const order: PollOptionId[] = [
      'intercept-math',
      'approach-plates',
      'intercept-math',
      'approach-plates',
      'intercept-math',
    ];
    for (const o of order) state = applyVote(state, o);
    const total = Object.values(state.counts).reduce<number>((a, b) => a + (b ?? 0), 0);
    expect(total).toBe(1);
    expect(state.votedFor).toBe('intercept-math');
  });
});

describe('parsePollState', () => {
  it('returns a clean state for null or junk', () => {
    expect(parsePollState(null)).toEqual(EMPTY_POLL);
    expect(parsePollState('not json')).toEqual(EMPTY_POLL);
    expect(parsePollState('null')).toEqual(EMPTY_POLL);
    expect(parsePollState('"a string"')).toEqual(EMPTY_POLL);
    expect(parsePollState('{"counts":"nope"}')).toEqual(EMPTY_POLL);
  });

  it('round-trips a valid state', () => {
    const state = applyVote(EMPTY_POLL, 'intercept-math');
    expect(parsePollState(JSON.stringify(state))).toEqual(state);
  });

  it('drops unknown option ids and invalid counts', () => {
    const parsed = parsePollState(
      JSON.stringify({
        votedFor: 'ghost-option',
        counts: {
          'approach-plates': 2,
          'ghost-option': 99,
          'intercept-math': -5,
          'comms-parse': 'lots',
        },
      }),
    );
    expect(parsed.votedFor).toBeNull();
    expect(parsed.counts).toEqual({ 'approach-plates': 2 });
  });

  it('floors fractional counts', () => {
    const parsed = parsePollState(JSON.stringify({ counts: { 'approach-plates': 2.9 } }));
    expect(parsed.counts['approach-plates']).toBe(2);
  });
});

describe('tallyVotes', () => {
  it('starts every option at zero', () => {
    const tally = tallyVotes({});
    for (const o of POLL_OPTIONS) expect(tally[o.id]).toBe(0);
  });

  it('sums across local and remote sources', () => {
    const tally = tallyVotes({ 'approach-plates': 2 }, { 'approach-plates': 3, 'intercept-math': 1 });
    expect(tally['approach-plates']).toBe(5);
    expect(tally['intercept-math']).toBe(1);
    expect(tally['comms-parse']).toBe(0);
  });

  it('ignores negative and non-finite counts', () => {
    const tally = tallyVotes({ 'approach-plates': -4, 'intercept-math': Number.NaN });
    expect(tally['approach-plates']).toBe(0);
    expect(tally['intercept-math']).toBe(0);
  });
});

describe('votePercentages', () => {
  it('returns zeroes when nobody has voted', () => {
    const pct = votePercentages(tallyVotes({}));
    for (const o of POLL_OPTIONS) expect(pct[o.id]).toBe(0);
  });

  it('computes rounded shares', () => {
    const pct = votePercentages(tallyVotes({ 'approach-plates': 1, 'intercept-math': 3 }));
    expect(pct['intercept-math']).toBe(75);
    expect(pct['approach-plates']).toBe(25);
    expect(pct['comms-parse']).toBe(0);
  });
});

describe('pollLeader', () => {
  it('returns null with no votes', () => {
    expect(pollLeader(tallyVotes({}))).toBeNull();
  });

  it('returns the highest-voted option', () => {
    expect(pollLeader(tallyVotes({ 'intercept-math': 1, 'approach-plates': 7 }))).toBe(
      'approach-plates',
    );
  });
});
