/**
 * /flight-deck/memory-radar — Memory Radar mission page.
 */
import '@styles/ce-shared-chrome.css';
import '../flight-deck.css';

import { mountMemoryRadar } from '../ui/memoryRadarRuntime';
import { mountLeaderboardPanel } from '../ui/panels';

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Memory Radar page missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/memory-radar/index.html.
  return el as unknown as T;
}

const board = mountLeaderboardPanel(
  {
    list: must<HTMLElement>('fdLbList'),
    nickInput: must<HTMLInputElement>('fdLbNick'),
    submitBtn: must<HTMLButtonElement>('fdLbSubmit'),
    status: must<HTMLElement>('fdLbStatus'),
  },
  'memory-radar',
);

mountMemoryRadar({
  onRunEnd: ({ score, isBest }) => {
    board.offerScore('memory-radar', score, isBest);
  },
});
