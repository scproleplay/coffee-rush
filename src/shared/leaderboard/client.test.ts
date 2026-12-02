import { describe, expect, it } from 'vitest';
import {
  bestPerPlayer,
  compareRanked,
  leaderboardErrorMessage,
  LeaderboardError,
  validateNickname,
  type ScoreRow,
} from './client';

describe('validateNickname', () => {
  it('accepts valid nicks', () => {
    expect(validateNickname('  Ace_1  ')).toEqual({ ok: true, nickname: 'Ace_1' });
    expect(validateNickname('A')).toEqual({ ok: true, nickname: 'A' });
  });

  it('rejects empty, long, or illegal chars', () => {
    expect(validateNickname('').ok).toBe(false);
    expect(validateNickname('abcdefghijklm').ok).toBe(false);
    expect(validateNickname('bad@nick').ok).toBe(false);
    expect(validateNickname('hi!').ok).toBe(false);
  });
});

describe('compareRanked', () => {
  const row = (game: ScoreRow['game'], v: number, extra: Partial<ScoreRow> = {}): ScoreRow =>
    ({ game, nickname: 'p', ...extra, ...(game === 'reaction-timer'
      ? { reaction_time: v }
      : game === 'memory-match'
        ? { moves: v }
        : { score: v }) }) as ScoreRow;

  it('sorts high scores first for score games', () => {
    const a = row('coffee-rush', 10);
    const b = row('coffee-rush', 99);
    expect(compareRanked('coffee-rush', a, b)).toBeGreaterThan(0);
    expect(compareRanked('coffee-rush', b, a)).toBeLessThan(0);
  });

  it('sorts low times first for reaction timer', () => {
    const fast = row('reaction-timer', 180);
    const slow = row('reaction-timer', 400);
    expect(compareRanked('reaction-timer', fast, slow)).toBeLessThan(0);
  });

  it('breaks memory-match ties on time', () => {
    const quick = row('memory-match', 10, { time_seconds: 20000 });
    const slow = row('memory-match', 10, { time_seconds: 45000 });
    expect(compareRanked('memory-match', quick, slow)).toBeLessThan(0);
  });

  it('sorts null metrics last', () => {
    const withScore = row('coffee-rush', 5);
    const withoutScore = { game: 'coffee-rush', nickname: 'x', score: null } as ScoreRow;
    expect(compareRanked('coffee-rush', withScore, withoutScore)).toBeLessThan(0);
  });
});

describe('bestPerPlayer', () => {
  const score = (nickname: string, value: number, game: ScoreRow['game'] = 'coffee-rush'): ScoreRow =>
    ({ game, nickname, score: value }) as ScoreRow;

  it("keeps only each player's best score", () => {
    const rows = [score('Ace', 10), score('Ace', 99), score('Ace', 50), score('Bug', 20)];
    const result = bestPerPlayer('coffee-rush', rows);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ nickname: 'Ace', score: 99 });
    expect(result[1]).toMatchObject({ nickname: 'Bug', score: 20 });
  });

  it('treats nicknames case-insensitively and trims them', () => {
    const rows = [score('Ace', 10), score('  ace ', 40), score('ACE', 25)];
    const result = bestPerPlayer('coffee-rush', rows);
    expect(result).toHaveLength(1);
    expect(result[0]!.score).toBe(40);
  });

  it('keeps the lowest reaction time per player', () => {
    const rows: ScoreRow[] = [
      { game: 'reaction-timer', nickname: 'Zip', reaction_time: 250 },
      { game: 'reaction-timer', nickname: 'Zip', reaction_time: 190 },
      { game: 'reaction-timer', nickname: 'Slow', reaction_time: 500 },
    ];
    const result = bestPerPlayer('reaction-timer', rows);
    expect(result[0]).toMatchObject({ nickname: 'Zip', reaction_time: 190 });
  });

  it('drops rows with no usable nickname', () => {
    const rows = [score('', 50), score('Ok', 5)];
    expect(bestPerPlayer('coffee-rush', rows)).toHaveLength(1);
  });
});

describe('leaderboardErrorMessage', () => {
  it('hides raw fetch/TypeError text', () => {
    expect(leaderboardErrorMessage(new TypeError('Failed to fetch'))).toContain(
      'Local scores still work',
    );
    expect(
      leaderboardErrorMessage(new LeaderboardError('network', 'Failed to fetch')),
    ).toContain('Local scores still work');
  });

  it('keeps validation messages', () => {
    expect(
      leaderboardErrorMessage(new LeaderboardError('validation', 'Nickname must be 1–12 characters.')),
    ).toBe('Nickname must be 1–12 characters.');
  });
});
