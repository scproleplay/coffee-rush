/**
 * /flight-deck/bearing-lock — mission page for the Bearing Lock drill.
 * The drill logic is mounted unchanged; this file only wires persistence and
 * the squadron board around it.
 */
import '@styles/ce-shared-chrome.css';
import '../flight-deck.css';

import { mountBearingLock } from '../ui/bearingLockRuntime';
import { mountLeaderboardPanel } from '../ui/panels';
import { startSweepReadout } from '../ui/hud';

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Bearing Lock page missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/bearing-lock/index.html.
  return el as unknown as T;
}

const board = mountLeaderboardPanel(
  {
    list: must<HTMLElement>('fdLbList'),
    nickInput: must<HTMLInputElement>('fdLbNick'),
    submitBtn: must<HTMLButtonElement>('fdLbSubmit'),
    status: must<HTMLElement>('fdLbStatus'),
  },
  'bearing-lock',
);

mountBearingLock({
  onRunEnd: ({ score, isBest }) => {
    board.offerScore('bearing-lock', score, isBest);
  },
});

// The mission header has no readout of its own; guard in case a page omits it.
const readout = document.getElementById('fdSweepReadout');
if (readout) startSweepReadout(readout);
