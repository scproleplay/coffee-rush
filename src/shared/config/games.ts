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
  | 'sortie-fuel'
  // Flight Deck library placeholders — shown as "Coming Soon" cards only.
  | 'horizon-multitask'
  | 'memory-radar'
  // RAF Selection Prep modules
  | 'daa-quick-fire'
  | 'interview-sim'
  | 'fitness-test';

/**
 * Order in which a `GameDefinition` is shown in site-wide lists.
 * `squadron` games live on the RAF Flight Deck rather than the Coffee Arcade.
 */
export type GameSquadron = 'arcade' | 'flight-deck';

/** The four RAF Selection Prep sections on the Flight Deck hub. */
export type FlightDeckSection = 'cbat' | 'daa' | 'interview' | 'fitness';

/** Section order + copy for the hub. */
export const FLIGHT_DECK_SECTIONS: ReadonlyArray<{
  id: FlightDeckSection;
  title: string;
  code: string;
  blurb: string;
}> = [
  {
    id: 'cbat',
    title: 'CBAT',
    code: 'Pilot & Aircrew Aptitude',
    blurb: 'Computer-based aptitude battery: bearings, mental maths and multitasking.',
  },
  {
    id: 'daa',
    title: 'DAA',
    code: 'Defence Aptitude Assessment',
    blurb: 'Work rate, numerical and spatial reasoning under a hard clock.',
  },
  {
    id: 'interview',
    title: 'Fake Interview',
    code: 'OASC & Selection Simulator',
    blurb: 'Practise real OASC questions with a thinking timer and key points.',
  },
  {
    id: 'fitness',
    title: 'Mini Fitness Test',
    code: 'PJFT Standards & Timer',
    blurb: 'Know your 2.4km, press-up and sit-up targets, then test them.',
  },
];

export interface GameDefinition {
  id: GameId;
  name: string;
  emoji: string;
  tagline: string;
  /**
   * Where the card points. Active drills link to their own mission route;
   * coming-soon cards have no route (the button is disabled).
   */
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
  /**
   * 'active' drills have a playable route. 'coming-soon' cards are shown in
   * the Flight Deck library as a vote signal but cannot be launched.
   */
  status?: GameStatus;
  /** Which RAF Selection Prep section this card belongs to. */
  section?: FlightDeckSection;
}

export type GameStatus = 'active' | 'coming-soon';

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
  //
  // Cards are grouped into the four Selection Prep sections; the hub reads
  // `section` to build one grid per section.
  //
  // --- 1. CBAT (Pilot & Aircrew Aptitude) ---------------------------------
  {
    id: 'bearing-lock',
    name: 'Bearing Lock',
    emoji: '🧭',
    tagline: 'Read the radar. Call the bearing before the clock burns out.',
    href: '/flight-deck/bearing-lock/',
    engine: 'dom',
    platformReady: true,
    accent: '#10B981',
    squadron: 'flight-deck',
    cloudRanked: false,
    status: 'active',
    section: 'cbat',
  },
  {
    id: 'sortie-fuel',
    name: 'Sortie Fuel & Speed',
    emoji: '🛩️',
    tagline: 'Figure out time, distance and fuel burn under pressure.',
    href: '/flight-deck/sortie-fuel/',
    engine: 'dom',
    platformReady: true,
    accent: '#1D4ED8',
    squadron: 'flight-deck',
    cloudRanked: false,
    status: 'active',
    section: 'cbat',
  },
  {
    id: 'horizon-multitask',
    name: 'Horizon Multitask',
    emoji: '🌅',
    tagline: 'Track attitude and altitude together without losing either.',
    href: '/flight-deck/horizon/',
    engine: 'dom',
    platformReady: true,
    accent: '#10B981',
    squadron: 'flight-deck',
    cloudRanked: false,
    status: 'active',
    section: 'cbat',
  },
  {
    id: 'memory-radar',
    name: 'Memory Radar',
    emoji: '📡',
    tagline: 'Hold a sweep of blips in your head, then call them back.',
    href: '/flight-deck/memory-radar/',
    engine: 'dom',
    platformReady: true,
    accent: '#1D4ED8',
    squadron: 'flight-deck',
    cloudRanked: false,
    status: 'active',
    section: 'cbat',
  },

  // --- 2. DAA (Defence Aptitude Assessment) -------------------------------
  {
    id: 'daa-quick-fire',
    name: 'DAA Quick-Fire Trainer',
    emoji: '⚡',
    tagline: 'Work rate, numerical and spatial questions against a fast clock.',
    href: '/flight-deck/daa/',
    engine: 'dom',
    platformReady: true,
    accent: '#DC2626',
    squadron: 'flight-deck',
    cloudRanked: false,
    status: 'active',
    section: 'daa',
  },

  // --- 3. Fake Interview (OASC & Selection Simulator) --------------------
  {
    id: 'interview-sim',
    name: 'RAF Interview Simulator',
    emoji: '🎙️',
    tagline: 'Real OASC questions, a 30-second think, then the key points.',
    href: '/flight-deck/interview/',
    engine: 'dom',
    platformReady: true,
    accent: '#10B981',
    squadron: 'flight-deck',
    cloudRanked: false,
    status: 'active',
    section: 'interview',
  },

  // --- 4. Mini Fitness Test (PJFT Standards & Timer) ---------------------
  {
    id: 'fitness-test',
    name: 'RAF Fitness Test Prep',
    emoji: '🏃',
    tagline: 'Find your 2.4km, press-up and sit-up targets, then test them.',
    href: '/flight-deck/fitness/',
    engine: 'dom',
    platformReady: true,
    accent: '#1D4ED8',
    squadron: 'flight-deck',
    cloudRanked: false,
    status: 'active',
    section: 'fitness',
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

/** Cards for one Selection Prep section, in registry order. */
export function flightDeckSection(id: FlightDeckSection): GameDefinition[] {
  return FLIGHT_DECK_GAMES.filter((g) => g.section === id);
}

export function getGame(id: GameId): GameDefinition {
  const g = GAMES.find((x) => x.id === id);
  if (!g) throw new Error(`Unknown game: ${id}`);
  return g;
}
