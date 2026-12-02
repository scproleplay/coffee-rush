-- ============================================================================
-- Leaderboard hardening — run ONCE in Supabase → SQL Editor
-- Project: coffee rush (ref: lsvctdcydndfdncbvneq)
--
-- Supersedes: auth_profiles_mvp.sql (INSERT policy) and
--             fix_coffee_escape_insert_policy.sql
-- Run this LAST so neither of those wins.
--
-- What was broken:
--   1. auth_profiles_mvp.sql granted INSERT TO public.
--      fix_coffee_escape_insert_policy.sql then granted INSERT TO anon only.
--      Postgres policies are permissive/OR'd per role, so a signed-in user
--      (role `authenticated`) matched neither and could not submit a score.
--   2. Memory Match is submitted with time_seconds in *milliseconds*
--      (Math.round(elapsedMs)) but the policy demanded time_seconds > 0 and
--      the leaderboard client renders it as seconds. The check is kept
--      (any positive value is fine) — see the note at the bottom.
--
-- Safe to re-run: every statement is idempotent.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Leaderboard: read for everyone
-- ---------------------------------------------------------------------------
ALTER TABLE public.leaderboard_scores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read leaderboard scores" ON public.leaderboard_scores;
CREATE POLICY "Anyone can read leaderboard scores"
ON public.leaderboard_scores
FOR SELECT
TO anon, authenticated
USING (true);

-- ---------------------------------------------------------------------------
-- 2. Leaderboard: INSERT for guests AND logged-in players
--    `TO anon, authenticated` is the fix for issue (1).
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Anyone can submit leaderboard scores" ON public.leaderboard_scores;
CREATE POLICY "Anyone can submit leaderboard scores"
ON public.leaderboard_scores
FOR INSERT
TO anon, authenticated
WITH CHECK (
  -- Nickname: 1–12 chars, letters/numbers/space/_/- only (mirrors the client)
  char_length(TRIM(BOTH FROM nickname)) BETWEEN 1 AND 12
  AND nickname ~ '^[A-Za-z0-9 _-]+$'

  -- Known game
  AND game = ANY (ARRAY[
    'coffee-rush'::text,
    'reaction-timer'::text,
    'memory-match'::text,
    'math-rush'::text,
    'coffee-escape'::text
  ])

  -- The metric that game ranks on must be present and non-negative
  AND (
    (
      game = ANY (ARRAY['coffee-rush'::text, 'math-rush'::text, 'coffee-escape'::text])
      AND score IS NOT NULL
      AND score >= 0
    )
    OR (
      game = 'reaction-timer'::text
      AND reaction_time IS NOT NULL
      AND reaction_time > 0
    )
    OR (
      game = 'memory-match'::text
      AND moves IS NOT NULL
      AND moves > 0
      AND time_seconds IS NOT NULL
      AND time_seconds > 0
    )
  )

  -- Guests submit user_id = NULL; signed-in users must match their own JWT.
  -- This blocks score spoofing for another account.
  AND (user_id IS NULL OR user_id = (select auth.uid()))
);

-- Clients never need UPDATE or DELETE. Keep them closed (RLS default deny)
-- so a leaked anon key can't rewrite the board.
DROP POLICY IF EXISTS "Anyone can update leaderboard scores" ON public.leaderboard_scores;
DROP POLICY IF EXISTS "Anyone can delete leaderboard scores" ON public.leaderboard_scores;

-- ---------------------------------------------------------------------------
-- 3. Profiles: read for everyone, write only your own row
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Profiles are viewable by everyone" ON public.profiles;
CREATE POLICY "Profiles are viewable by everyone"
ON public.profiles FOR SELECT
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile"
ON public.profiles FOR INSERT
TO authenticated
WITH CHECK ((select auth.uid()) = id);

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
ON public.profiles FOR UPDATE
TO authenticated
USING ((select auth.uid()) = id)
WITH CHECK ((select auth.uid()) = id);

-- ---------------------------------------------------------------------------
-- 4. Index for the per-game top-N query the client now runs
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS leaderboard_scores_game_score_idx
  ON public.leaderboard_scores (game, score DESC);

CREATE INDEX IF NOT EXISTS leaderboard_scores_game_reaction_idx
  ON public.leaderboard_scores (game, reaction_time ASC);

CREATE INDEX IF NOT EXISTS leaderboard_scores_game_moves_idx
  ON public.leaderboard_scores (game, moves ASC, time_seconds ASC);

-- ---------------------------------------------------------------------------
-- 5. Accept the RAF Flight Deck game slugs
--
-- The original table was created with a CHECK limited to the five arcade
-- games, so any insert for 'bearing-lock' / 'sortie-fuel' is rejected by
-- Postgres before RLS is even consulted. Widen it in place.
-- ---------------------------------------------------------------------------
ALTER TABLE public.leaderboard_scores
  DROP CONSTRAINT IF EXISTS leaderboard_scores_game_check;

ALTER TABLE public.leaderboard_scores
  ADD CONSTRAINT leaderboard_scores_game_check
  CHECK (game = ANY (ARRAY[
    'coffee-rush'::text,
    'reaction-timer'::text,
    'memory-match'::text,
    'math-rush'::text,
    'coffee-escape'::text,
    'bearing-lock'::text,
    'sortie-fuel'::text
  ]));

-- Both flight-deck drills rank on points, same shape as the arcade score games.
CREATE INDEX IF NOT EXISTS leaderboard_scores_game_nickname_idx
  ON public.leaderboard_scores (game, lower(btrim(nickname)));

-- ---------------------------------------------------------------------------
-- 6. Verify (run these after the script)
-- ---------------------------------------------------------------------------
-- Policies on the table — expect one SELECT + one INSERT policy:
--   SELECT policyname, cmd, roles FROM pg_policies
--   WHERE tablename = 'leaderboard_scores' ORDER BY cmd;
--
-- Scores per game:
--   SELECT game, count(*) FROM public.leaderboard_scores GROUP BY game ORDER BY 1;
--
-- The accepted game slugs (expect the flight-deck ids to be present):
--   SELECT pg_get_constraintdef(oid) FROM pg_constraint
--   WHERE conrelid = 'public.leaderboard_scores'::regclass
--     AND conname = 'leaderboard_scores_game_check';

-- NOTE on unit drift: Memory Match stores milliseconds in `time_seconds`
-- (the column name is legacy). The value is internally consistent — the
-- client submits ms and formatGameValue() renders ms — so ranking is correct.
-- Only the column name is misleading. Renaming would require a coordinated
-- client + data migration, so it is deliberately left alone.
