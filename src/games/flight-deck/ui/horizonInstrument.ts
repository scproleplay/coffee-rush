/**
 * Artificial horizon instrument renderer.
 *
 * Extracted so the runtime holds game flow only, and so the drawing can be
 * reasoned about independently of the DOM wiring.
 */
import {
  ALT_TARGET,
  ATTITUDE_LIMIT,
  ATTITUDE_LEVEL_BAND,
  dangerFraction,
  inAltitudeBand,
  isOutOfLimits,
} from '../systems/horizon';

const SKY = '#1D4ED8';
const GROUND = '#6b4220';
const AMBER = '#ffd24a';
const RED = '#DC2626';
const GREEN = '#10B981';

export interface InstrumentFrame {
  attitude: number;
  altitude: number;
  tolerance: number;
  /** True while the run is live, so idle frames stay calm. */
  live: boolean;
}

/** Size the backing store to the element box at device pixel ratio. */
export function fitInstrument(canvas: HTMLCanvasElement): {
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

function drawAttitude(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  attitude: number,
): void {
  const cx = w / 2;
  const cy = h / 2;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((attitude * Math.PI) / 180);

  ctx.fillStyle = SKY;
  ctx.fillRect(-w, -h, w * 2, h);
  ctx.fillStyle = GROUND;
  ctx.fillRect(-w, 0, w * 2, h);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-w, 0);
  ctx.lineTo(w, 0);
  ctx.stroke();

  // Pitch ladder
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '10px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const mark of [-20, -10, 10, 20]) {
    const y = (mark / 60) * h;
    const half = mark % 20 === 0 ? w * 0.22 : w * 0.12;
    ctx.beginPath();
    ctx.moveTo(-half, y);
    ctx.lineTo(half, y);
    ctx.stroke();
    ctx.fillText(String(mark), -half - 4, y);
  }
  ctx.restore();
}

function drawEnvelope(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;
  ctx.strokeStyle = 'rgba(255,210,74,0.35)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(0, cy - 8);
  ctx.lineTo(cx, cy - 8);
  ctx.moveTo(cx, cy + 8);
  ctx.lineTo(w, cy + 8);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawAircraft(ctx: CanvasRenderingContext2D, w: number, h: number, attitude: number): void {
  const cx = w / 2;
  const cy = h / 2;
  ctx.strokeStyle = isOutOfLimits(attitude) ? RED : AMBER;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy);
  ctx.lineTo(cx - 12, cy);
  ctx.moveTo(cx + 12, cy);
  ctx.lineTo(cx + 34, cy);
  ctx.moveTo(cx, cy - 8);
  ctx.lineTo(cx, cy + 8);
  ctx.stroke();
}

function drawBandMarker(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  altitude: number,
  tolerance: number,
): void {
  const inBand = inAltitudeBand(altitude, tolerance);
  ctx.fillStyle = inBand ? GREEN : 'rgba(143,163,200,0.5)';
  ctx.fillRect(w - 10, h / 2 - 16, 6, 32);
}

function drawDanger(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  attitude: number,
): void {
  const danger = dangerFraction(attitude);
  if (danger > 0.6) {
    const alpha = (danger - 0.6) * 0.9;
    ctx.fillStyle = `rgba(220,38,38,${alpha.toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }
  if (isOutOfLimits(attitude)) {
    ctx.fillStyle = 'rgba(220,38,38,0.28)';
    ctx.fillRect(0, 0, w, h);
  }
}

/** Paint one frame of the instrument. */
export function drawInstrument(canvas: HTMLCanvasElement, frame: InstrumentFrame): void {
  const { ctx, w, h } = fitInstrument(canvas);
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);
  drawAttitude(ctx, w, h, frame.attitude);
  drawEnvelope(ctx, w, h);
  drawAircraft(ctx, w, h, frame.attitude);
  drawBandMarker(ctx, w, h, frame.altitude, frame.tolerance);
  if (frame.live) drawDanger(ctx, w, h, frame.attitude);
}

/** Exported for the legend in the page: the limit the pilot must stay within. */
export const INSTRUMENT_LIMITS = {
  limit: ATTITUDE_LIMIT,
  levelBand: ATTITUDE_LEVEL_BAND,
  target: ALT_TARGET,
} as const;
