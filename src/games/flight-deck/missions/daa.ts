/**
 * /flight-deck/daa — DAA Quick-Fire Trainer mission page.
 */
import '@styles/ce-shared-chrome.css';
import '../flight-deck.css';

import { mountDaa } from '../ui/daaRuntime';
import { mountLeaderboardPanel } from '../ui/panels';

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`DAA page missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/daa/index.html.
  return el as unknown as T;
}

const board = mountLeaderboardPanel(
  {
    list: must<HTMLElement>('fdLbList'),
    nickInput: must<HTMLInputElement>('fdLbNick'),
    submitBtn: must<HTMLButtonElement>('fdLbSubmit'),
    status: must<HTMLElement>('fdLbStatus'),
  },
  'daa-quick-fire',
);

mountDaa({
  onRunEnd: ({ score, isBest }) => {
    board.offerScore('daa-quick-fire', score, isBest);
  },
});
