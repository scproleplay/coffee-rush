/**
 * /flight-deck/horizon — Horizon Multitask mission page.
 */
import '@styles/ce-shared-chrome.css';
import '../flight-deck.css';

import { mountHorizon } from '../ui/horizonRuntime';
import { mountLeaderboardPanel } from '../ui/panels';

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Horizon page missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/horizon/index.html.
  return el as unknown as T;
}

const board = mountLeaderboardPanel(
  {
    list: must<HTMLElement>('fdLbList'),
    nickInput: must<HTMLInputElement>('fdLbNick'),
    submitBtn: must<HTMLButtonElement>('fdLbSubmit'),
    status: must<HTMLElement>('fdLbStatus'),
  },
  'horizon-multitask',
);

mountHorizon({
  onRunEnd: ({ score, isBest }) => {
    board.offerScore('horizon-multitask', score, isBest);
  },
});
