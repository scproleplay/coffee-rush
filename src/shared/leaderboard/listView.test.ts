import { beforeEach, describe, expect, it } from 'vitest';
import { bestPerPlayer, playerKey, type ScoreRow } from './client';
import { renderLbRows, renderLbStatus } from './listView';

function list(): HTMLElement {
  document.body.innerHTML = '<ol id="lb"></ol>';
  return document.getElementById('lb') as HTMLElement;
}

const row = (nickname: string, score: number, id = nickname + score): ScoreRow => ({
  id,
  game: 'coffee-rush',
  nickname,
  score,
  created_at: '2024-01-01T00:00:00Z',
});

describe('playerKey', () => {
  it('normalises case and surrounding whitespace', () => {
    expect(playerKey('Ace')).toBe('ace');
    expect(playerKey('  ACE  ')).toBe('ace');
    expect(playerKey(null)).toBe('');
    expect(playerKey(undefined)).toBe('');
  });
});

describe('bestPerPlayer tie-breaking', () => {
  it('is deterministic when the metric is identical', () => {
    const rows: ScoreRow[] = [
      { ...row('Ace', 100, 'b'), created_at: '2024-01-02T00:00:00Z' },
      { ...row('Ace', 100, 'a'), created_at: '2024-01-01T00:00:00Z' },
      { ...row('Ace', 100, 'c'), created_at: '2024-01-01T00:00:00Z' },
    ];
    const first = bestPerPlayer('coffee-rush', rows);
    const second = bestPerPlayer('coffee-rush', [...rows].reverse());
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    // Earliest created_at wins, then lowest id — same row either input order.
    expect(first[0]!.id).toBe(second[0]!.id);
    expect(first[0]!.id).toBe('a');
  });
});

describe('renderLbRows', () => {
  let el: HTMLElement;
  beforeEach(() => {
    el = list();
  });

  it('renders one row per player with rank, name and value', () => {
    renderLbRows(el, 'coffee-rush', [row('Ace', 900), row('Bug', 300)], 'Ace');
    const items = [...el.querySelectorAll('li')];
    expect(items).toHaveLength(2);
    expect(items[0]!.textContent).toContain('#1');
    expect(items[0]!.textContent).toContain('Ace');
    expect(items[0]!.textContent).toContain('900');
    expect(items[1]!.textContent).toContain('#2');
  });

  it('marks the current player case-insensitively', () => {
    renderLbRows(el, 'coffee-rush', [row('Ace', 900)], '  ACE ');
    expect(el.querySelector('li')!.className).toBe('is-you');
  });

  it('does not mark anyone when no nickname is known', () => {
    renderLbRows(el, 'coffee-rush', [row('Ace', 900)], '');
    expect(el.querySelector('li')!.className).toBe('');
  });

  it('treats a nickname as text, never markup', () => {
    const hostile = '<img src=x onerror=alert(1)>';
    // Bypass validateNickname to prove the renderer itself is safe.
    renderLbRows(el, 'coffee-rush', [row(hostile, 1)], '');
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('li')!.textContent).toContain(hostile);
  });

  it('shows the empty state', () => {
    renderLbRows(el, 'coffee-rush', [], 'Ace');
    expect(el.textContent).toContain('Be the first');
    expect(el.querySelectorAll('li')).toHaveLength(1);
  });
});

describe('renderLbStatus', () => {
  it('uses lb-error for errors and lb-empty otherwise', () => {
    const el = list();
    renderLbStatus(el, 'boom', 'error');
    expect(el.querySelector('li')!.className).toBe('lb-error');
    renderLbStatus(el, 'loading', 'loading');
    expect(el.querySelector('li')!.className).toBe('lb-empty');
  });
});
