/**
 * Radar canvas renderer for Bearing Lock (flight-deck local).
 *
 * Draws a compass rose with the blip and an optional sweep. All geometry uses
 * the same bearing convention as `blipForBearing` (000 up, clockwise), so the
 * picture and the answer can never disagree.
 */
import { BEARINGS, formatBearing, type Blip } from '../systems/bearingLock';

export interface RadarFrame {
  blip: Blip | null;
  /** 0→1 countdown ring, drawn around the rim. */
  progress: number;
  /** Sweep rotation in radians (time-driven). */
  sweep: number;
  /** Dim the blip after an answer, to avoid giving the next one away. */
  showBlip: boolean;
}

const GREEN = '#10B981';
const GREEN_DIM = 'rgba(16, 185, 129, 0.35)';
const NIGHT = '#0B132B';
const BLUE = '#1D4ED8';
const RED = '#DC2626';
const INK_DIM = '#8FA3C8';

/** Size the backing store to the element's CSS box at device pixel ratio. */
export function fitCanvas(canvas: HTMLCanvasElement): {
  width: number;
  height: number;
  dpr: number;
} {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
    canvas.width = width * dpr;
    canvas.height = height * dpr;
  }
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { width, height, dpr };
}

export function drawRadar(canvas: HTMLCanvasElement, frame: RadarFrame): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { width, height } = fitCanvas(canvas);
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.max(1, Math.min(width, height) / 2 - 6);

  ctx.clearRect(0, 0, width, height);

  // Backdrop
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = NIGHT;
  ctx.fill();

  // Range rings
  ctx.strokeStyle = GREEN_DIM;
  ctx.lineWidth = 1;
  for (const f of [0.33, 0.66, 1]) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius * f, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Cross hairs
  ctx.beginPath();
  ctx.moveTo(cx - radius, cy);
  ctx.lineTo(cx + radius, cy);
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx, cy + radius);
  ctx.stroke();

  // Compass ticks + labels at the 8 cardinals
  ctx.fillStyle = INK_DIM;
  ctx.font = '600 10px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const b of BEARINGS) {
    const rad = (b * Math.PI) / 180;
    const inner = radius * 0.86;
    const outer = radius * 0.96;
    ctx.beginPath();
    ctx.strokeStyle = b % 90 === 0 ? GREEN : GREEN_DIM;
    ctx.moveTo(cx + Math.sin(rad) * inner, cy - Math.cos(rad) * inner);
    ctx.lineTo(cx + Math.sin(rad) * outer, cy - Math.cos(rad) * outer);
    ctx.stroke();

    const labelR = radius * 0.75;
    ctx.fillText(
      formatBearing(b),
      cx + Math.sin(rad) * labelR,
      cy - Math.cos(rad) * labelR,
    );
  }

  // Sweep
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  const sweepGrad = ctx.createLinearGradient(
    cx,
    cy,
    cx + Math.cos(frame.sweep) * radius,
    cy + Math.sin(frame.sweep) * radius,
  );
  sweepGrad.addColorStop(0, 'rgba(16,185,129,0.30)');
  sweepGrad.addColorStop(1, 'rgba(16,185,129,0)');
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, radius, frame.sweep, frame.sweep + 0.7);
  ctx.closePath();
  ctx.fillStyle = sweepGrad;
  ctx.fill();
  ctx.restore();

  // Blip
  if (frame.showBlip && frame.blip) {
    const bx = cx + frame.blip.x * radius;
    const by = cy + frame.blip.y * radius;

    // Glow
    const glow = ctx.createRadialGradient(bx, by, 0, bx, by, 22);
    glow.addColorStop(0, 'rgba(16,185,129,0.85)');
    glow.addColorStop(1, 'rgba(16,185,129,0)');
    ctx.beginPath();
    ctx.arc(bx, by, 22, 0, Math.PI * 2);
    ctx.fillStyle = glow;
    ctx.fill();

    // Core
    ctx.beginPath();
    ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = GREEN;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#eafff7';
    ctx.stroke();
  }

  // Countdown ring — turns red as the round runs out.
  if (frame.progress > 0 && frame.progress < 1) {
    ctx.beginPath();
    ctx.arc(
      cx,
      cy,
      radius - 2,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * frame.progress,
    );
    ctx.lineWidth = 3;
    ctx.strokeStyle = frame.progress < 0.34 ? RED : BLUE;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Centre pip
  ctx.beginPath();
  ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
  ctx.fillStyle = GREEN_DIM;
  ctx.fill();
}
