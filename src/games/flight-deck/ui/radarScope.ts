/**
 * Radar scope renderer for Memory Radar.
 *
 * Pure drawing: takes a snapshot of what should be on screen and paints it.
 * Extracted from the runtime so the conductor holds game flow only, and so the
 * geometry can be reasoned about (and tested) independently.
 */
import { SECTORS, SECTOR_DEGREES } from '../systems/memoryRadar';

const GREEN = '#10B981';
const GREEN_DIM = 'rgba(16,185,129,0.35)';
const GREEN_FAINT = 'rgba(16,185,129,0.22)';
const NIGHT = '#0B132B';
const BLUE = '#1D4ED8';
const RED = '#DC2626';

export type ScopePhase = 'idle' | 'show' | 'recall' | 'reveal' | 'done';

export interface ScopeFrame {
  phase: ScopePhase;
  targets: readonly number[];
  selection: readonly number[];
}

/** Size the backing store to the element's CSS box at device pixel ratio. */
export function fitScope(canvas: HTMLCanvasElement): {
  ctx: CanvasRenderingContext2D | null;
  w: number;
  h: number;
} {
  const ctx = canvas.getContext('2d');
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function drawRings(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.strokeStyle = GREEN_DIM;
  ctx.lineWidth = 1;
  for (const f of [0.33, 0.66, 1]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * f, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawDividers(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.strokeStyle = GREEN_FAINT;
  for (let i = 0; i < SECTORS; i++) {
    const rad = ((i * SECTOR_DEGREES - SECTOR_DEGREES / 2) * Math.PI) / 180;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(rad) * r, cy - Math.cos(rad) * r);
    ctx.stroke();
  }
}

/** Angular bounds of one sector, in radians, with north at -90°. */
export function sectorArc(sector: number): { start: number; end: number } {
  const startDeg = sector * SECTOR_DEGREES - SECTOR_DEGREES / 2;
  return {
    start: ((startDeg - 90) * Math.PI) / 180,
    end: ((startDeg + SECTOR_DEGREES - 90) * Math.PI) / 180,
  };
}

function fillSector(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  sector: number,
  colour: string,
): void {
  const { start, end } = sectorArc(sector);
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r, start, end);
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
}

function drawBlip(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  sector: number,
): void {
  const rad = (sector * SECTOR_DEGREES * Math.PI) / 180;
  const bx = cx + Math.sin(rad) * r * 0.7;
  const by = cy - Math.cos(rad) * r * 0.7;

  const glow = ctx.createRadialGradient(bx, by, 0, bx, by, 20);
  glow.addColorStop(0, 'rgba(16,185,129,0.9)');
  glow.addColorStop(1, 'rgba(16,185,129,0)');
  ctx.beginPath();
  ctx.arc(bx, by, 20, 0, Math.PI * 2);
  ctx.fillStyle = glow;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(bx, by, 6, 0, Math.PI * 2);
  ctx.fillStyle = GREEN;
  ctx.fill();
  ctx.strokeStyle = '#eafff7';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** Paint one frame of the scope. */
export function drawScope(canvas: HTMLCanvasElement, frame: ScopeFrame): void {
  const { ctx, w, h } = fitScope(canvas);
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);

  const cx = w / 2;
  const cy = h / 2;
  const r = Math.max(1, Math.min(w, h) / 2 - 6);

  // Dark scope face so the green reads as a radar, not a flat page.
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = NIGHT;
  ctx.fill();

  drawRings(ctx, cx, cy, r);
  drawDividers(ctx, cx, cy, r);

  const selected = new Set(frame.selection);
  const targets = new Set(frame.targets);

  if (frame.phase === 'recall') {
    for (const s of selected) fillSector(ctx, cx, cy, r, s, 'rgba(29,78,216,0.45)');
  }

  if (frame.phase === 'reveal') {
    for (let i = 0; i < SECTORS; i++) {
      const isTarget = targets.has(i);
      const picked = selected.has(i);
      if (!isTarget && !picked) continue;
      fillSector(ctx, cx, cy, r, i, isTarget ? 'rgba(16,185,129,0.45)' : 'rgba(220,38,38,0.35)');
    }
  }

  if (frame.phase === 'show') {
    for (const t of frame.targets) drawBlip(ctx, cx, cy, r, t);
  }

  // Centre pip
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(16,185,129,0.6)';
  ctx.fill();

  // Colour constants are exported for callers that need to match the scope.
  void BLUE;
  void RED;
}
