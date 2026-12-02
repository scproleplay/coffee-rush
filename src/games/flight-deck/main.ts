/**
 * /flight-deck entry — wires the two drills to the shared platform:
 * localStorage bests, the shared leaderboard client, and the poll widget.
 */
import '@styles/ce-shared-chrome.css';
import './flight-deck.css';

import {
  fetchTop100,
  leaderboardErrorMessage,
  submitScore,
  validateNickname,
} from '@shared/leaderboard/client';
import { renderLbRows, renderLbStatus } from '@shared/leaderboard/listView';
import { loadGuestNickname, saveGuestNickname } from '@shared/auth/session';
import { getGame, type GameId } from '@shared/config/games';
import { mountBearingLock } from './ui/bearingLockRuntime';
import { mountSortieFuel } from './ui/sortieFuelRuntime';
import {
  EMPTY_POLL,
  POLL_OPTIONS,
  POLL_STORAGE_KEY,
  applyVote,
  isPollOptionId,
  parsePollState,
  votePercentages,
  type PollOptionId,
  type PollState,
} from './systems/poll';

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Flight Deck missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/index.html.
  return el as unknown as T;
}

/* ------------------------------------------------------------------ config */

/**
 * `cloudRanked: false` means the leaderboard table's `game` CHECK has not been
 * widened to include this slug yet (see supabase/flight_deck_leaderboard.sql).
 * Until it is, submitting would be rejected by Postgres, so we still save the
 * best score locally and tell the player plainly instead of failing silently.
 */
const CLOUD_READY: Record<'bearing-lock' | 'sortie-fuel', boolean> = {
  'bearing-lock': getGame('bearing-lock').cloudRanked === true,
  'sortie-fuel': getGame('sortie-fuel').cloudRanked === true,
};

type BoardGame = 'bearing-lock' | 'sortie-fuel';

/* ------------------------------------------------------------------- state */

let activeBoard: BoardGame = 'bearing-lock';
/** Latest score available to submit, per drill. */
const pendingScore: Record<BoardGame, number> = {
  'bearing-lock': 0,
  'sortie-fuel': 0,
};

const lbList = must<HTMLElement>('fdLbList');
const lbNick = must<HTMLInputElement>('fdLbNick');
const lbSubmit = must<HTMLButtonElement>('fdLbSubmit');
const lbStatus = must<HTMLElement>('fdLbStatus');
const tabBearing = must<HTMLButtonElement>('fdLbTabBearing');
const tabSortie = must<HTMLButtonElement>('fdLbTabSortie');

/* -------------------------------------------------------------- leaderboard */

function setLbStatus(text: string, tone: 'idle' | 'ok' | 'error' = 'idle'): void {
  lbStatus.textContent = text;
  lbStatus.classList.toggle('is-ok', tone === 'ok');
  lbStatus.classList.toggle('is-error', tone === 'error');
}

function paintTabs(): void {
  tabBearing.setAttribute('aria-pressed', String(activeBoard === 'bearing-lock'));
  tabSortie.setAttribute('aria-pressed', String(activeBoard === 'sortie-fuel'));
}

async function loadBoard(game: BoardGame): Promise<void> {
  lbList.setAttribute('aria-busy', 'true');
  renderLbStatus(lbList, 'Loading…', 'loading');

  if (!CLOUD_READY[game]) {
    renderLbStatus(
      lbList,
      'Squadron board activates once the flight-deck migration is applied. Local bests are saved.',
      'empty',
    );
    lbList.setAttribute('aria-busy', 'false');
    lbSubmit.disabled = true;
    return;
  }

  lbSubmit.disabled = false;
  const res = await fetchTop100(game as GameId);
  lbList.setAttribute('aria-busy', 'false');
  if (res.error) {
    renderLbStatus(lbList, leaderboardErrorMessage(res.error), 'error');
    return;
  }
  const nick = (lbNick.value || '').trim() || loadGuestNickname();
  renderLbRows(lbList, game as GameId, res.data, nick);
}

async function submitPending(): Promise<void> {
  const nickCheck = validateNickname(lbNick.value || '');
  if (!nickCheck.ok) {
    setLbStatus(nickCheck.message, 'error');
    return;
  }
  if (!CLOUD_READY[activeBoard]) {
    setLbStatus('Cloud board pending migration — best saved locally.', 'error');
    return;
  }
  const score = pendingScore[activeBoard];
  if (score <= 0) {
    setLbStatus('Play a round first — nothing to submit yet.', 'error');
    return;
  }

  lbSubmit.disabled = true;
  setLbStatus('Submitting…', 'idle');
  const res = await submitScore({
    game: activeBoard as GameId,
    nickname: nickCheck.nickname,
    score,
  });
  lbSubmit.disabled = false;

  if (!res.ok) {
    setLbStatus(leaderboardErrorMessage(res.error), 'error');
    return;
  }
  saveGuestNickname(nickCheck.nickname);
  setLbStatus(`✓ Submitted ${score} points.`, 'ok');
  await loadBoard(activeBoard);
}

tabBearing.addEventListener('click', () => {
  activeBoard = 'bearing-lock';
  paintTabs();
  setLbStatus('', 'idle');
  void loadBoard(activeBoard);
});

tabSortie.addEventListener('click', () => {
  activeBoard = 'sortie-fuel';
  paintTabs();
  setLbStatus('', 'idle');
  void loadBoard(activeBoard);
});

lbSubmit.addEventListener('click', () => {
  void submitPending();
});

/* ------------------------------------------------------------------- games */

const bearing = mountBearingLock({
  onRunEnd: ({ score, isBest }) => {
    pendingScore['bearing-lock'] = Math.max(pendingScore['bearing-lock'], score);
    if (activeBoard !== 'bearing-lock') {
      activeBoard = 'bearing-lock';
      paintTabs();
    }
    setLbStatus(
      isBest ? `New personal best: ${score}. Ready to submit.` : `${score} points ready to submit.`,
      'ok',
    );
  },
});

const sortie = mountSortieFuel({
  onRunEnd: ({ score, isBest }) => {
    pendingScore['sortie-fuel'] = Math.max(pendingScore['sortie-fuel'], score);
    if (activeBoard !== 'sortie-fuel') {
      activeBoard = 'sortie-fuel';
      paintTabs();
    }
    setLbStatus(
      isBest ? `New personal best: ${score}. Ready to submit.` : `${score} points ready to submit.`,
      'ok',
    );
  },
});

/* -------------------------------------------------------------------- poll */

const pollEl = must<HTMLElement>('fdPollOptions');
const pollNote = must<HTMLElement>('fdPollNote');
let pollState: PollState = EMPTY_POLL;

function loadPoll(): PollState {
  try {
    return parsePollState(localStorage.getItem(POLL_STORAGE_KEY));
  } catch {
    return EMPTY_POLL;
  }
}

function savePoll(state: PollState): void {
  try {
    localStorage.setItem(POLL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* private mode / quota — voting still works for this session */
  }
}

function paintPoll(): void {
  const pct = votePercentages(pollState.counts as Record<PollOptionId, number>);

  pollEl.replaceChildren(
    ...POLL_OPTIONS.map((option) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fd-vote';
      const voted = pollState.votedFor === option.id;
      btn.setAttribute('aria-pressed', String(voted));

      const name = document.createElement('span');
      name.className = 'fd-vote-name';
      name.textContent = option.label;

      const count = document.createElement('span');
      count.className = 'fd-vote-count';
      const votes = pollState.counts[option.id] ?? 0;
      count.textContent = votes > 0 ? `${pct[option.id]}% · ${votes}` : 'Vote';

      btn.append(name, count);
      btn.addEventListener('click', () => castVote(option.id));
      return btn;
    }),
  );

  pollNote.textContent = pollState.votedFor
    ? 'Vote recorded. Click another option to change it.'
    : 'One vote per browser. Click again to change your vote.';
}

function castVote(option: PollOptionId): void {
  if (!isPollOptionId(option)) return;
  pollState = applyVote(pollState, option);
  savePoll(pollState);
  paintPoll();
}

/* ---------------------------------------------------------- header readout */

const sweepReadout = must<HTMLElement>('fdSweepReadout');
let sweepDeg = 0;
setInterval(() => {
  sweepDeg = (sweepDeg + 7) % 360;
  const d = new Date();
  const stamp = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  sweepReadout.textContent = `${String(sweepDeg).padStart(3, '0')}° / ${stamp}`;
}, 240);

/* --------------------------------------------------------------------- boot */

function boot(): void {
  const nick = loadGuestNickname();
  if (nick) lbNick.value = nick;

  pollState = loadPoll();
  paintPoll();
  paintTabs();
  void loadBoard(activeBoard);

  // Deep links: /flight-deck/#sortie-fuel should focus that drill's panel.
  const hash = window.location.hash.replace('#', '');
  if (hash === 'sortie-fuel' && hash !== activeBoard) {
    activeBoard = 'sortie-fuel';
    paintTabs();
    void loadBoard(activeBoard);
  }
  if (hash) {
    document.getElementById(hash)?.scrollIntoView({ block: 'start' });
  }
}

// Keep references alive for HMR / debugging; both are used above via closures.
void bearing;
void sortie;

boot();
