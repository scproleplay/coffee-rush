/**
 * Shared leaderboard list rendering.
 *
 * One implementation for all five games: DOM nodes + textContent only (no
 * innerHTML), so a nickname can never be interpreted as markup. This is the
 * one place that needs to agree with `bestPerPlayer()` about identity —
 * both use `playerKey()`.
 */
import {
  formatGameValue,
  playerKey,
  type LeaderboardGameId,
  type ScoreRow,
} from './client';

/** Replace a list's contents with a single status line. */
export function renderLbStatus(
  list: HTMLElement,
  message: string,
  kind: 'empty' | 'error' | 'loading',
): void {
  const li = document.createElement('li');
  li.className = kind === 'error' ? 'lb-error' : 'lb-empty';
  li.textContent = message;
  list.replaceChildren(li);
}

/**
 * Render the ranked board.
 *
 * `rows` must already be deduped/sorted by `fetchTop100()`. Ranking shown is
 * simply position, so "one entry per name" is visible to the player.
 */
export function renderLbRows(
  list: HTMLElement,
  game: LeaderboardGameId,
  rows: readonly ScoreRow[],
  currentNickname: string,
): void {
  if (!rows.length) {
    renderLbStatus(list, 'No scores yet. Be the first!', 'empty');
    return;
  }

  const me = playerKey(currentNickname);
  const items = rows.map((row, index) => {
    const li = document.createElement('li');
    if (me && playerKey(row.nickname) === me) li.className = 'is-you';

    const rank = document.createElement('span');
    rank.className = 'lb-rank';
    rank.textContent = `#${index + 1}`;

    const name = document.createElement('span');
    name.className = 'lb-name';
    name.textContent = row.nickname || '';

    const value = document.createElement('span');
    value.className = 'lb-value';
    value.textContent = formatGameValue(game, row);

    li.append(rank, name, value);
    return li;
  });

  list.replaceChildren(...items);
}
