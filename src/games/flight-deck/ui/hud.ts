/**
 * Header radar readout shared by the hub and both mission pages.
 * Purely decorative, so it is a single interval with no teardown burden —
 * the pages are full documents that unload on navigation.
 */
export function startSweepReadout(el: HTMLElement): void {
  let deg = 0;
  setInterval(() => {
    deg = (deg + 7) % 360;
    const d = new Date();
    const stamp = `${String(d.getHours()).padStart(2, '0')}:${String(
      d.getMinutes(),
    ).padStart(2, '0')}`;
    el.textContent = `${String(deg).padStart(3, '0')}° / ${stamp}`;
  }, 240);
}
