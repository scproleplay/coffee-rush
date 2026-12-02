/**
 * Registry of every CodeCup game.
 * Auth, leaderboards, home shell, and future seasons all read from here.
 * Adding a game = one entry + a module under src/games — not a new architecture.
 */
export type GameEngine = 'three' | 'phaser' | 'pixi' | 'dom' | 'godot' | 'unity';

export type GameId =
  | 'coffee-rush'
  | 'reaction-timer'
  | 'memory-match'
  | 'math-rush'
  | 'coffee-escape'
  | 'bearing-lock'
  | 'sortie-fuel';

/**
 * Order in which a `GameDefinition` is shown in site-wide lists.
 * `squadron` games live on the RAF Flight Deck rather than the Coffee Arcade.
 */
export type GameSquadron = 'arcade' | 'flight-deck';

export interface GameDefinition {
  id: GameId;
  name: string;
  emoji: string;
  tagline: string;
  /** Public path in the Vite multi-page app */
  href: string;
  engine: GameEngine;
  /** true when the Vite/TS module is the live entry */
  platformReady: boolean;
  featured?: boolean;
  accent: string;
  /** Which themed collection this game belongs to. Defaults to 'arcade'. */
  squadron?: GameSquadron;
  /**
   * Safe to submit to a leaderboard whose `game` CHECK has not yet been
   * widened to include this id. False means: save locally, and only submit
   * to the cloud when the migration in supabase/ has been applied.
   */
  cloudRanked?: boolean;
}

export const GAMES: GameDefinition[] = [
  {
    id: 'coffee-rush',
    name: 'Coffee Rush',
    emoji: '☕',
    tagline: 'Catch coffee cups before time runs out.',
    href: '/coffee-rush/',
    engine: 'dom',
    platformReady: true,
    featured: true,
    accent: '#ff5a1f',
  },
  {
    id: 'reaction-timer',
    name: 'Reaction Timer',
    emoji: '⚡',
    tagline: 'Wait for green, then tap as fast as you can.',
    href: '/reaction-timer/',
    engine: 'dom',
    platformReady: true,
    accent: '#ffb000',
  },
  {
    id: 'memory-match',
    name: 'Memory Match',
    emoji: '🧠',
    tagline: 'Match all pairs in as few moves as possible.',
    href: '/memory-match/',
    engine: 'dom',
    platformReady: true,
    accent: '#7c5cff',
  },
  {
    id: 'math-rush',
    name: 'Math Rush',
    emoji: '➕',
    tagline: 'Solve as many problems as you can in 60 seconds.',
    href: '/math-rush/',
    engine: 'dom',
    platformReady: true,
    accent: '#2ecc71',
  },
  {
    id: 'coffee-escape',
    name: 'Coffee Escape',
    emoji: '☕🏃',
    tagline: 'Sprint the hallway. Jump. Boost. Don’t get caught.',
    href: '/coffee-escape/',
    engine: 'three',
    platformReady: true,
    accent: '#ff8800',
  },
  // --- RAF Flight Deck -----------------------------------------------------
  // `cloudRanked: false` until the migration in supabase/ is applied. The
  // leaderboard table's `game` CHECK is currently limited to the five arcade
  // slugs, so a submission with these ids would be rejected by Postgres.
  {
    id: 'bearing-lock',
    name: 'Bearing Lock',
    emoji: '🧭',
    tagline: 'Read the radar. Call the bearing before the clock burns out.',
    href: '/flight-deck/#bearing-lock',
    engine: 'dom',
    platformReady: true,
    accent: '#10B981',
    squadron: 'flight-deck',
    cloudRanked: false,
  },
  {
    id: 'sortie-fuel',
    name: 'Sortie Fuel & Speed',
    emoji: '🛩️',
    tagline: 'Figure out time, distance and fuel burn under pressure.',
    href: '/flight-deck/#sortie-fuel',
    engine: 'dom',
    platformReady: true,
    accent: '#1D4ED8',
    squadron: 'flight-deck',
    cloudRanked: false,
  },
];

/** Games shown on the Coffee Arcade home grid. */
export const ARCADE_GAMES: GameDefinition[] = GAMES.filter(
  (g) => (g.squadron ?? 'arcade') === 'arcade',
);

/** Games shown on /flight-deck. */
export const FLIGHT_DECK_GAMES: GameDefinition[] = GAMES.filter(
  (g) => g.squadron === 'flight-deck',
);

export function getGame(id: GameId): GameDefinition {
  const g = GAMES.find((x) => x.id === id);
  if (!g) throw new Error(`Unknown game: ${id}`);
  return g;
}
