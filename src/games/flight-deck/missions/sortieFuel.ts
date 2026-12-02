/**
 * /flight-deck/sortie-fuel — mission page for the Sortie Fuel & Speed drill.
 */
import '@styles/ce-shared-chrome.css';
import '../flight-deck.css';

import { mountSortieFuel } from '../ui/sortieFuelRuntime';
import { mountLeaderboardPanel } from '../ui/panels';
import { startSweepReadout } from '../ui/hud';

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Sortie page missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/sortie-fuel/index.html.
  return el as unknown as T;
}

const board = mountLeaderboardPanel(
  {
    list: must<HTMLElement>('fdLbList'),
    nickInput: must<HTMLInputElement>('fdLbNick'),
    submitBtn: must<HTMLButtonElement>('fdLbSubmit'),
    status: must<HTMLElement>('fdLbStatus'),
  },
  'sortie-fuel',
);

mountSortieFuel({
  onRunEnd: ({ score, isBest }) => {
    board.offerScore('sortie-fuel', score, isBest);
  },
});

const readout = document.getElementById('fdSweepReadout');
if (readout) startSweepReadout(readout);
