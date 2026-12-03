/**
 * Shared Flight Deck board + poll wiring.
 *
 * The hub page and both drill pages need the same two panels. Keeping the
 * implementation here means the "one entry per name" rendering, the
 * pending-migration gate and the vote rules can only be fixed in one place.
 */
import {
  fetchTop100,
  leaderboardErrorMessage,
  submitScore,
  validateNickname,
} from '@shared/leaderboard/client';
import { renderLbRows, renderLbStatus } from '@shared/leaderboard/listView';
import { loadGuestNickname, saveGuestNickname } from '@shared/auth/session';
import { getGame, type GameId } from '@shared/config/games';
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
} from '../systems/poll';

/** Games that produce a leaderboard-eligible score. */
export type BoardGame =
  | 'bearing-lock'
  | 'sortie-fuel'
  | 'daa-quick-fire'
  | 'horizon-multitask'
  | 'memory-radar';

/**
 * `cloudRanked: false` means the leaderboard table's `game` CHECK has not been
 * widened to include this slug yet (see supabase/leaderboard_rls_fix.sql).
 * Until it is, submitting would be rejected by Postgres, so we keep saving
 * bests locally and say so plainly instead of failing silently.
 */
export function isCloudReady(game: BoardGame): boolean {
  return getGame(game).cloudRanked === true;
}

export interface LeaderboardPanelEls {
  list: HTMLElement;
  nickInput: HTMLInputElement;
  submitBtn: HTMLButtonElement;
  status: HTMLElement;
  /** Optional per-game tab buttons; omitted on drill pages. */
  tabs?: Partial<Record<BoardGame, HTMLButtonElement>>;
}

export interface LeaderboardPanelApi {
  setGame: (game: BoardGame) => Promise<void>;
  getGame: () => BoardGame;
  /** Offer a just-finished score for submission. */
  offerScore: (game: BoardGame, score: number, isBest: boolean) => void;
  destroy: () => void;
}

const PENDING_MIGRATION_MSG =
  'Squadron board activates once the flight-deck migration is applied. Local bests are saved.';

export function mountLeaderboardPanel(
  els: LeaderboardPanelEls,
  initial: BoardGame,
): LeaderboardPanelApi {
  let active: BoardGame = initial;
  let loadSeq = 0;
  const pending: Record<BoardGame, number> = {
    'bearing-lock': 0,
    'sortie-fuel': 0,
    'daa-quick-fire': 0,
    'horizon-multitask': 0,
    'memory-radar': 0,
  };

  const { list, nickInput, submitBtn, status } = els;

  function setStatus(text: string, tone: 'idle' | 'ok' | 'error' = 'idle'): void {
    status.textContent = text;
    status.classList.toggle('is-ok', tone === 'ok');
    status.classList.toggle('is-error', tone === 'error');
  }

  function paintTabs(): void {
    for (const [game, btn] of Object.entries(els.tabs ?? {})) {
      btn?.setAttribute('aria-pressed', String(game === active));
    }
  }

  async function load(): Promise<void> {
    const seq = ++loadSeq;
    list.setAttribute('aria-busy', 'true');
    renderLbStatus(list, 'Loading…', 'loading');

    if (!isCloudReady(active)) {
      renderLbStatus(list, PENDING_MIGRATION_MSG, 'empty');
      list.setAttribute('aria-busy', 'false');
      submitBtn.disabled = true;
      return;
    }

    submitBtn.disabled = false;
    const res = await fetchTop100(active as GameId);
    // Drop stale responses when the user switches tabs mid-flight.
    if (seq !== loadSeq) return;
    list.setAttribute('aria-busy', 'false');
    if (res.error) {
      renderLbStatus(list, leaderboardErrorMessage(res.error), 'error');
      return;
    }
    const nick = (nickInput.value || '').trim() || loadGuestNickname();
    renderLbRows(list, active as GameId, res.data, nick);
  }

  async function submit(): Promise<void> {
    const check = validateNickname(nickInput.value || '');
    if (!check.ok) {
      setStatus(check.message, 'error');
      return;
    }
    if (!isCloudReady(active)) {
      setStatus('Cloud board pending migration — best saved locally.', 'error');
      return;
    }
    const score = pending[active];
    if (score <= 0) {
      setStatus('Play a round first — nothing to submit yet.', 'error');
      return;
    }

    submitBtn.disabled = true;
    setStatus('Submitting…');
    const res = await submitScore({
      game: active as GameId,
      nickname: check.nickname,
      score,
    });
    submitBtn.disabled = false;

    if (!res.ok) {
      setStatus(leaderboardErrorMessage(res.error), 'error');
      return;
    }
    saveGuestNickname(check.nickname);
    setStatus(`✓ Submitted ${score} points.`, 'ok');
    await load();
  }

  submitBtn.addEventListener('click', () => {
    void submit();
  });

  for (const [game, btn] of Object.entries(els.tabs ?? {})) {
    btn?.addEventListener('click', () => {
      active = game as BoardGame;
      paintTabs();
      setStatus('');
      void load();
    });
  }

  const nick = loadGuestNickname();
  if (nick && !nickInput.value) nickInput.value = nick;

  paintTabs();
  void load();

  return {
    setGame: async (game) => {
      if (active === game) return;
      active = game;
      paintTabs();
      setStatus('');
      await load();
    },
    getGame: () => active,
    offerScore: (game, score, isBest) => {
      pending[game] = Math.max(pending[game], score);
      if (active !== game) {
        active = game;
        paintTabs();
      }
      setStatus(
        isBest
          ? `New personal best: ${score}. Ready to submit.`
          : `${score} points ready to submit.`,
        'ok',
      );
    },
    destroy: () => {
      loadSeq += 1;
    },
  };
}

/* -------------------------------------------------------------------- poll */

export interface PollPanelApi {
  paint: () => void;
}

export function mountPoll(optionsEl: HTMLElement, noteEl: HTMLElement): PollPanelApi {
  let state: PollState = read();

  function read(): PollState {
    try {
      return parsePollState(localStorage.getItem(POLL_STORAGE_KEY));
    } catch {
      return EMPTY_POLL;
    }
  }

  function write(next: PollState): void {
    try {
      localStorage.setItem(POLL_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* private mode / quota — the vote still works for this session */
    }
  }

  function paint(): void {
    const pct = votePercentages(state.counts as Record<PollOptionId, number>);

    optionsEl.replaceChildren(
      ...POLL_OPTIONS.map((option) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fd-vote';
        btn.setAttribute('aria-pressed', String(state.votedFor === option.id));

        const name = document.createElement('span');
        name.className = 'fd-vote-name';
        name.textContent = option.label;

        const count = document.createElement('span');
        count.className = 'fd-vote-count';
        const votes = state.counts[option.id] ?? 0;
        count.textContent = votes > 0 ? `${pct[option.id]}% · ${votes}` : 'Vote';

        btn.append(name, count);
        btn.addEventListener('click', () => {
          if (!isPollOptionId(option.id)) return;
          state = applyVote(state, option.id);
          write(state);
          paint();
        });
        return btn;
      }),
    );

    noteEl.textContent = state.votedFor
      ? 'Vote recorded. Click another option to change it.'
      : 'One vote per browser. Click again to change your vote.';
  }

  paint();
  return { paint };
}
