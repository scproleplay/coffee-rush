/**
 * /flight-deck — the hub. Dark HUD skin over an arcade-style card library.
 *
 * Clicking a card launches that drill's own mission page; the drills are not
 * mounted here. Only the leaderboard and poll live on the hub.
 */
import '@styles/ce-shared-chrome.css';
import './flight-deck.css';

import {
  FLIGHT_DECK_SECTIONS,
  flightDeckSection,
  type GameDefinition,
} from '@shared/config/games';
import { mountLeaderboardPanel, mountPoll } from './ui/panels';
import { startSweepReadout } from './ui/hud';

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Flight Deck hub missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/index.html.
  return el as unknown as T;
}

/* ------------------------------------------------------------ card grid */

function buildCard(game: GameDefinition): HTMLLIElement {
  const active = game.status !== 'coming-soon';

  const li = document.createElement('li');
  li.className = `fd-card ${active ? 'fd-card--active' : 'fd-card--coming'}`;
  li.style.setProperty('--card-accent', game.accent);

  const emoji = document.createElement('div');
  emoji.className = 'fd-card-emoji';
  emoji.setAttribute('aria-hidden', 'true');
  emoji.textContent = game.emoji;

  const name = document.createElement('h2');
  name.className = 'fd-card-name';
  name.textContent = game.name;

  const desc = document.createElement('p');
  desc.className = 'fd-card-desc';
  desc.textContent = game.tagline;

  const meta = document.createElement('div');
  meta.className = 'fd-card-meta';

  const status = document.createElement('span');
  status.className = `fd-pill ${active ? 'fd-pill--live' : 'fd-pill--soon'}`;
  status.textContent = active ? 'Active' : 'Coming Soon';
  meta.append(status);

  const moduleTag = document.createElement('span');
  moduleTag.className = 'fd-pill';
  moduleTag.textContent = active ? 'Playable' : 'Roadmap';
  meta.append(moduleTag);

  li.append(emoji, name, desc, meta);

  if (active && game.href) {
    const link = document.createElement('a');
    link.className = 'fd-card-btn';
    link.href = game.href;
    link.textContent = 'Launch Drill';
    link.setAttribute('aria-label', `Launch ${game.name}`);
    li.append(link);
  } else {
    // Disabled control: kept as a <button> so it is visibly a dead action,
    // not a link that goes nowhere.
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fd-card-btn';
    btn.disabled = true;
    btn.textContent = 'Coming Soon';
    btn.setAttribute('aria-disabled', 'true');
    li.append(btn);
  }

  return li;
}

/**
 * Build one sectioned block: heading row plus its own card grid.
 * Sections with no cards are skipped so a future edit cannot leave an
 * empty heading behind.
 */
function buildSection(
  title: string,
  code: string,
  blurb: string,
  cards: GameDefinition[],
): HTMLElement | null {
  if (!cards.length) return null;

  const wrap = document.createElement('section');
  wrap.className = 'fd-section';
  wrap.setAttribute('aria-label', `${title} — ${code}`);

  const head = document.createElement('div');
  head.className = 'fd-section-head';

  const h = document.createElement('h2');
  h.className = 'fd-section-title';
  h.textContent = title;

  const tag = document.createElement('span');
  tag.className = 'fd-section-code';
  tag.textContent = code;

  head.append(h, tag);

  const text = document.createElement('p');
  text.className = 'fd-section-blurb';
  text.textContent = blurb;

  const grid = document.createElement('ul');
  grid.className = 'fd-grid';
  grid.setAttribute('role', 'list');
  grid.append(...cards.map(buildCard));

  wrap.append(head, text, grid);
  return wrap;
}

function renderSections(): void {
  const root = must<HTMLElement>('fdSections');
  const blocks = FLIGHT_DECK_SECTIONS.map((section) =>
    buildSection(
      section.title,
      section.code,
      section.blurb,
      flightDeckSection(section.id),
    ),
  ).filter((n): n is HTMLElement => n !== null);

  root.replaceChildren(...blocks);
}


/* --------------------------------------------------------------- leaderboard */

function mountBoards(): void {
  mountLeaderboardPanel(
    {
      list: must<HTMLElement>('fdLbList'),
      nickInput: must<HTMLInputElement>('fdLbNick'),
      submitBtn: must<HTMLButtonElement>('fdLbSubmit'),
      status: must<HTMLElement>('fdLbStatus'),
      tabs: {
        'bearing-lock': must<HTMLButtonElement>('fdLbTabBearing'),
        'sortie-fuel': must<HTMLButtonElement>('fdLbTabSortie'),
        'daa-quick-fire': must<HTMLButtonElement>('fdLbTabDaa'),
      },
    },
    'bearing-lock',
  );
}

/* --------------------------------------------------------------------- boot */

function boot(): void {
  renderSections();
  mountBoards();
  mountPoll(must<HTMLElement>('fdPollOptions'), must<HTMLElement>('fdPollNote'));
  startSweepReadout(must<HTMLElement>('fdSweepReadout'));
}

boot();
