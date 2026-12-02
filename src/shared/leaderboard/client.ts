import type { SupabaseClient } from '@supabase/supabase-js';
import { isSupabaseConfigured } from '../config/env';
import type { GameId } from '../config/games';
import { getSupabase } from '../supabase/client';
import { validateNickname } from '../auth/nickname';

export type LeaderboardGameId = GameId;

export interface ScoreRow {
  id?: string;
  game: LeaderboardGameId;
  nickname: string;
  score?: number | null;
  reaction_time?: number | null;
  moves?: number | null;
  time_seconds?: number | null;
  user_id?: string | null;
  created_at?: string;
}

export interface SubmitScorePayload {
  game: LeaderboardGameId;
  nickname: string;
  score?: number;
  reactionTime?: number;
  moves?: number;
  timeSeconds?: number;
  /** Phase B: attach authenticated user */
  userId?: string;
}

export { validateNickname } from '../auth/nickname';

export type LeaderboardErrorCode =
  | 'not_configured'
  | 'network'
  | 'server'
  | 'validation';

export class LeaderboardError extends Error {
  readonly code: LeaderboardErrorCode;

  constructor(code: LeaderboardErrorCode, message: string) {
    super(message);
    this.name = 'LeaderboardError';
    this.code = code;
  }
}

/** Stable user-facing copy when the cloud leaderboard cannot be reached. */
export const LEADERBOARD_UNAVAILABLE_MSG =
  'Online leaderboards are temporarily unavailable. Local scores still work.';

/** User-facing copy for leaderboard failures (shell + games). Never surface raw TypeErrors. */
export function leaderboardErrorMessage(err: unknown): string {
  if (err instanceof LeaderboardError) {
    switch (err.code) {
      case 'not_configured':
        return LEADERBOARD_UNAVAILABLE_MSG;
      case 'network':
        return LEADERBOARD_UNAVAILABLE_MSG;
      case 'validation':
        // Keep validation specific (nickname rules, etc.)
        return err.message;
      case 'server':
        return LEADERBOARD_UNAVAILABLE_MSG;
      default:
        return LEADERBOARD_UNAVAILABLE_MSG;
    }
  }
  if (err instanceof Error && err.message) {
    const m = err.message.toLowerCase();
    if (
      m.includes('fetch') ||
      m.includes('network') ||
      m.includes('failed to fetch') ||
      m.includes('typeerror') ||
      m.includes('load failed') ||
      m.includes('supabase')
    ) {
      return LEADERBOARD_UNAVAILABLE_MSG;
    }
    // Avoid leaking raw exception text to players
    return LEADERBOARD_UNAVAILABLE_MSG;
  }
  return LEADERBOARD_UNAVAILABLE_MSG;
}

function getClient(): SupabaseClient {
  const client = getSupabase();
  if (!client) {
    throw new LeaderboardError(
      'not_configured',
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (local .env and Vercel project env).',
    );
  }
  return client;
}

/**
 * Ranking rule per game. Single source of truth for both the SQL `order()`
 * and the client-side best-per-player reduction.
 */
export interface RankRule {
  column: 'score' | 'reaction_time' | 'moves';
  direction: 'asc' | 'desc';
  secondary?: 'time_seconds';
}

export const RANK_RULES: Record<LeaderboardGameId, RankRule> = {
  'coffee-rush': { column: 'score', direction: 'desc' },
  'math-rush': { column: 'score', direction: 'desc' },
  'coffee-escape': { column: 'score', direction: 'desc' },
  'reaction-timer': { column: 'reaction_time', direction: 'asc' },
  'memory-match': { column: 'moves', direction: 'asc', secondary: 'time_seconds' },
  // RAF Flight Deck — both rank on points.
  'bearing-lock': { column: 'score', direction: 'desc' },
  'sortie-fuel': { column: 'score', direction: 'desc' },
  // Coming-soon library cards share the points shape so the leaderboard shell
  // can render a tab for them without a special case.
  'horizon-multitask': { column: 'score', direction: 'desc' },
  'memory-radar': { column: 'score', direction: 'desc' },
  // RAF Selection Prep modules.
  'daa-quick-fire': { column: 'score', direction: 'desc' },
  'interview-sim': { column: 'score', direction: 'desc' },
  'fitness-test': { column: 'score', direction: 'desc' },
};

/** How many rows to pull so dedupe can still fill a top-100 board. */
const FETCH_ROWS = 500;
export const LEADERBOARD_LIMIT = 100;

function getSort(game: LeaderboardGameId): {
  column: string;
  ascending: boolean;
  secondary?: { column: string; ascending: boolean };
  nullsFilter?: string;
} {
  const rule = RANK_RULES[game];
  const ascending = rule.direction === 'asc';
  return {
    column: rule.column,
    ascending,
    secondary: rule.secondary
      ? { column: rule.secondary, ascending: true }
      : undefined,
    // Reaction times of null can't be ranked — the column is required anyway.
    nullsFilter: rule.column === 'reaction_time' ? rule.column : undefined,
  };
}

function numeric(row: ScoreRow, column: keyof ScoreRow): number | null {
  const v = row[column];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Compare two rows for a game's board. Nulls always sort last. */
export function compareRanked(game: LeaderboardGameId, a: ScoreRow, b: ScoreRow): number {
  const rule = RANK_RULES[game];
  const av = numeric(a, rule.column);
  const bv = numeric(b, rule.column);
  if (av === null && bv === null) return 0;
  if (av === null) return 1;
  if (bv === null) return -1;
  if (av !== bv) return (av - bv) * (rule.direction === 'asc' ? 1 : -1);

  if (rule.secondary) {
    const as = numeric(a, rule.secondary);
    const bs = numeric(b, rule.secondary);
    if (as === null && bs === null) return 0;
    if (as === null) return 1;
    if (bs === null) return -1;
    if (as !== bs) return as - bs;
  }
  return 0;
}

/**
 * Canonical identity key for a leaderboard row.
 *
 * The board is **one entry per name**, so nickname is the identity — matched
 * case-insensitively and trimmed so "Ace", "ace" and " ace " are one player.
 * This is the single place that normalisation lives; the "is this me?"
 * highlight in every game must use it too, or the highlight disagrees with
 * the board it is rendered from.
 *
 * Consequence by design: two different people picking the same nickname share
 * one entry. Nicknames are not accounts.
 */
export function playerKey(nickname: string | null | undefined): string {
  return (nickname ?? '').trim().toLowerCase();
}

/**
 * Collapse a sorted board to one row per player — each player's own best.
 *
 * Every submission is stored, so without this a single player who played ten
 * times would occupy ten of the top-100 slots. Ties in the metric are broken
 * deterministically by earliest `created_at`, then by `id`, so the duplicated
 * row that survives does not change between reloads.
 */
export function bestPerPlayer(
  game: LeaderboardGameId,
  rows: readonly ScoreRow[],
): ScoreRow[] {
  const sorted = [...rows].sort((a, b) => {
    const byMetric = compareRanked(game, a, b);
    if (byMetric !== 0) return byMetric;
    const at = a.created_at ?? '';
    const bt = b.created_at ?? '';
    if (at !== bt) return at < bt ? -1 : 1;
    return String(a.id ?? '').localeCompare(String(b.id ?? ''));
  });

  const best = new Map<string, ScoreRow>();
  for (const row of sorted) {
    const key = playerKey(row.nickname);
    if (!key) continue;
    if (!best.has(key)) best.set(key, row);
  }
  return [...best.values()];
}

function toLeaderboardError(err: unknown): LeaderboardError {
  if (err instanceof LeaderboardError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  if (
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('load failed') ||
    lower.includes('fetch')
  ) {
    return new LeaderboardError('network', msg);
  }
  return new LeaderboardError('server', msg || 'Leaderboard request failed.');
}

export async function fetchTop100(game: LeaderboardGameId): Promise<{
  data: ScoreRow[];
  error: LeaderboardError | null;
}> {
  try {
    if (!isSupabaseConfigured()) {
      return {
        data: [],
        error: new LeaderboardError(
          'not_configured',
          'Supabase env vars missing in this build.',
        ),
      };
    }
    const sort = getSort(game);
    const sb = getClient();
    let query = sb
      .from('leaderboard_scores')
      .select('*')
      .eq('game', game)
      .limit(FETCH_ROWS);
    if (sort.nullsFilter) {
      query = query.not(sort.nullsFilter, 'is', null);
    }
    query = query.order(sort.column, { ascending: sort.ascending });
    if (sort.secondary) {
      query = query.order(sort.secondary.column, { ascending: sort.secondary.ascending });
    }
    const { data, error } = await query;
    if (error) {
      return { data: [], error: new LeaderboardError('server', error.message) };
    }
    const rows = bestPerPlayer(game, (data as ScoreRow[]) || []);
    return { data: rows.slice(0, LEADERBOARD_LIMIT), error: null };
  } catch (err) {
    return { data: [], error: toLeaderboardError(err) };
  }
}

export async function submitScore(payload: SubmitScorePayload): Promise<{
  ok: boolean;
  error: LeaderboardError | null;
}> {
  try {
    if (!isSupabaseConfigured()) {
      return {
        ok: false,
        error: new LeaderboardError(
          'not_configured',
          'Supabase env vars missing in this build.',
        ),
      };
    }
    const nickCheck = validateNickname(payload.nickname || '');
    if (!nickCheck.ok) {
      return {
        ok: false,
        error: new LeaderboardError('validation', nickCheck.message),
      };
    }
    // "One entry per name" only holds if the stored spelling is stable.
    // validateNickname() already trims; collapsing inner runs of spaces stops
    // "Ace  One" and "Ace One" from becoming two silently-different keys.
    const nickname = nickCheck.nickname.replace(/ {2,}/g, ' ');
    const row: ScoreRow = {
      game: payload.game,
      nickname,
    };
    if (typeof payload.score === 'number' && Number.isFinite(payload.score)) {
      row.score = payload.score;
    }
    if (typeof payload.reactionTime === 'number' && Number.isFinite(payload.reactionTime)) {
      row.reaction_time = payload.reactionTime;
    }
    if (typeof payload.moves === 'number' && Number.isFinite(payload.moves)) {
      row.moves = payload.moves;
    }
    if (typeof payload.timeSeconds === 'number' && Number.isFinite(payload.timeSeconds)) {
      row.time_seconds = payload.timeSeconds;
    }
    const sb = getClient();
    // Prefer explicit payload.userId; else attach logged-in session user.
    let uid = payload.userId;
    if (!uid) {
      try {
        const { data } = await sb.auth.getSession();
        uid = data.session?.user?.id;
      } catch {
        /* guest */
      }
    }
    if (uid) row.user_id = uid;

    const { error } = await sb.from('leaderboard_scores').insert([row]);
    if (error) {
      return { ok: false, error: new LeaderboardError('server', error.message) };
    }
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: toLeaderboardError(err) };
  }
}

export function formatGameValue(game: LeaderboardGameId, row: ScoreRow): string {
  if (game === 'coffee-rush' || game === 'math-rush' || game === 'coffee-escape') {
    return row.score == null ? '—' : String(row.score);
  }
  if (game === 'reaction-timer') {
    return row.reaction_time == null ? '—' : `${row.reaction_time} ms`;
  }
  if (game === 'memory-match') {
    const moves =
      row.moves == null ? '—' : `${row.moves} ${row.moves === 1 ? 'move' : 'moves'}`;
    const t =
      row.time_seconds == null ? '' : ` · ${formatTimeSeconds(row.time_seconds)}`;
    return moves + t;
  }
  return '—';
}

function formatTimeSeconds(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
}
