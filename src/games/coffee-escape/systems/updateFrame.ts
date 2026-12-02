/**
 * Per-frame simulation + presentation side-effects (CE-local).
 * Pure rules stay in other systems; this mutates meshes/state for the loop.
 */
import * as THREE from 'three';
import {
  BEAN_INTERVAL_MAX,
  BEAN_INTERVAL_MIN,
  DOUBLE_JUMP_REACT_SEC,
  JUMP_VY,
  LANE_X,
  OBSTACLE_END_Z,
  PLAYER_HIT_D,
  PLAYER_HIT_H,
  PLAYER_HIT_W,
} from '../engine/constants';
import type { SectionId } from '../engine/sections';
import { sectionAtDistance, sectionLabel } from '../engine/sections';
import type { GameState } from '../engine/types';
import {
  OBSTACLE_KINDS,
  isObstacleKind,
} from '../entities/obstacleKinds';
import {
  beanRecyclePastCamera,
  blocksPlayerLane,
  canCollectBean,
} from './collisionLogic';
import {
  applyChaseBeanRelief,
  applyChaseHit,
  chaseProximity,
  chaseTierFromProximity,
  chaseTierLabel,
  isCaught,
  tickChase,
} from './chaseLogic';
import { advanceScore, nextBeanDelay, speedAtTime, tickBoost } from './pacingLogic';
import { burstSteamAt } from './spawnController';
import { consumeJumpBuffer } from './playerActions';
import {
  cupTiltX,
  doubleJumpScale,
  laneBank,
  tickJump,
  tickLaneMotion,
  tickRunAnim,
} from './playerMotion';
import { nextSpawnDelay } from './spawnLogic';

export interface UpdateFrameCtx {
  state: GameState;
  dt: number;
  // character
  cup: THREE.Group;
  armLGroup: THREE.Group;
  armRGroup: THREE.Group;
  legLGroup: THREE.Group;
  legRGroup: THREE.Group;
  steamGroup: THREE.Group;
  contactShadow: THREE.Mesh;
  // world
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  cameraBaseY: number;
  cameraBaseZ: number;
  /** Mutable env handle — floorTex/wallTex swap when the section changes. */
  env: {
    floorTex: THREE.CanvasTexture;
    wallTex: THREE.CanvasTexture;
    ceilingTex: THREE.CanvasTexture;
    pathTex?: THREE.CanvasTexture;
    decorItems: THREE.Object3D[];
    DECOR_SPACING: number;
    applySectionLook: (id: SectionId) => void;
  };
  boostGlow: THREE.Mesh;
  dustPool: Array<{
    mesh: THREE.Mesh;
    life: number;
    maxLife: number;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
  }>;
  // callbacks into runtime-owned helpers
  spawnNext: () => void;
  spawnBean: () => void;
  collectBean: (b: GameState['beans'][number]) => void;
  emitBoostParticle: () => void;
  onCrash: () => void;
  onSectionChange?: (id: SectionId, label: string) => void;
  /** Optional SFX (wired from runtime audio). */
  onHit?: () => void;
  onBean?: () => void;
  /** Jump that fired from the input buffer this frame (ground or double). */
  onBufferedJump?: (isDouble: boolean) => void;
  // DOM
  scoreEl: HTMLElement | null;
  boostFill: HTMLElement | null;
  boostHudFill: HTMLElement | null;
  boostBtn: HTMLElement | null;
  chaseFill: HTMLElement | null;
  chaseHud: HTMLElement | null;
  chaseLabel: HTMLElement | null;
  // scratch
  playerBox: THREE.Box3;
  obBox: THREE.Box3;
  tmpVec: THREE.Vector3;
}

/** Returns true if the run should continue (false after fatal crash this frame). */
export function updateFrame(ctx: UpdateFrameCtx): boolean {
  const { state, dt } = ctx;
  const tPrev = state.worldTime;
  state.worldTime += dt;
  state.speed = speedAtTime(state.worldTime);
  // Additive: accrue only the time delta so bean (+5) and boost smash (+1)
  // points added earlier this run are never overwritten or absorbed.
  state.score = advanceScore(state.score, state.worldTime, tPrev);

  // House-journey distance + section (shell look + obstacle bias)
  state.distance += state.speed * dt;
  const section = sectionAtDistance(state.distance);
  const sectionChanged = section.id !== state.sectionId;
  if (sectionChanged) {
    state.sectionId = section.id;
    state.sectionCycle = section.cycleIndex;
    ctx.env.applySectionLook(section.id);
    state.flash = Math.max(state.flash, 0.08);
    ctx.onSectionChange?.(section.id, sectionLabel(section.id));
  } else {
    state.sectionCycle = section.cycleIndex;
  }

  const p = state.player;
  const wasAirborne = !p.onGround;

  // Buffered jump (early double-jump swipe / pre-land press) — apply before physics
  const buffered = consumeJumpBuffer(state, dt);
  if (buffered.ok) {
    ctx.onBufferedJump?.(buffered.isDouble);
    if (buffered.isDouble) {
      state.flash = Math.max(state.flash, 0.06);
      (state as GameState & { _doubleJumpPuff?: boolean })._doubleJumpPuff = true;
    }
  }

  Object.assign(p, tickLaneMotion(p, dt, LANE_X));
  const jumped = tickJump(
    {
      y: p.y,
      vy: p.vy,
      onGround: p.onGround,
      airT: p.airT || 0,
      doubleBoostLeft: p.doubleBoostLeft || 0,
    },
    dt,
  );
  p.y = jumped.y;
  p.vy = jumped.vy;
  p.onGround = jumped.onGround;
  p.airT = jumped.airT;
  p.doubleBoostLeft = jumped.doubleBoostLeft ?? 0;
  // Reset double-jump budget on landing; clear react + boost
  if (p.onGround) {
    p.jumpsLeft = 2;
    p.doubleJumpReactT = 0;
    p.doubleBoostLeft = 0;
  } else if (wasAirborne && p.jumpsLeft > 2) {
    p.jumpsLeft = 2;
  }
  // Tick double-jump visual react (1 → 0) — smooth decay
  if (p.doubleJumpReactT > 0) {
    p.doubleJumpReactT = Math.max(0, p.doubleJumpReactT - dt / DOUBLE_JUMP_REACT_SEC);
  }
  p.runAnim = tickRunAnim(p.runAnim, dt, state.speed);

  // Soft steam puff when double jump fires
  const puffState = state as GameState & { _doubleJumpPuff?: boolean };
  if (puffState._doubleJumpPuff) {
    puffState._doubleJumpPuff = false;
    burstSteamAt(
      ctx.dustPool as unknown as Parameters<typeof burstSteamAt>[0],
      p.laneX,
      Math.max(0.2, p.y + 0.15),
      0,
      9,
    );
  }

  // Cup pose
  ctx.cup.position.x = p.laneX;
  const swing = Math.sin(p.runAnim) * 1.0;
  const bob = p.onGround ? Math.abs(Math.sin(p.runAnim * 2)) * 0.06 : 0;
  const react = p.doubleJumpReactT || 0;
  // Flip progress 0 at kick → 1 when react ends (smooth envelope)
  const flipProg = react > 0 ? 1 - Math.min(1, react) : 0;
  const flipWave = react > 0 ? Math.sin(flipProg * Math.PI) : 0; // 0→1→0
  ctx.armLGroup.rotation.x = swing;
  ctx.armRGroup.rotation.x = -swing;
  ctx.legLGroup.rotation.x = -swing * 0.7;
  ctx.legRGroup.rotation.x = swing * 0.7;
  if (!p.onGround) {
    // Air tuck from velocity + deeper tuck mid-flip (smooth, not snappy)
    const tuck = Math.min(0.7, Math.max(0, p.vy / JUMP_VY) * 0.5 + 0.18);
    const flipTuck = 0.55 * flipWave;
    ctx.legLGroup.rotation.x = -0.5 * tuck - 0.18 - flipTuck;
    ctx.legRGroup.rotation.x = -0.5 * tuck - 0.18 - flipTuck;
    ctx.armLGroup.rotation.x = -0.55 * tuck - 0.08 - flipTuck * 0.7;
    ctx.armRGroup.rotation.x = 0.55 * tuck + 0.08 + flipTuck * 0.7;
  }
  ctx.cup.rotation.x = cupTiltX(p.onGround, p.airT || 0, react);
  ctx.cup.rotation.z = laneBank(p.laneSwitchT, p.laneFromX, p.laneToX);
  // Soft non-uniform squash/stretch through the flip
  const sc = doubleJumpScale(react);
  ctx.cup.scale.set(sc.x, sc.y, sc.z);
  ctx.cup.position.y = p.y + bob + flipWave * 0.02;

  for (const child of ctx.steamGroup.children) {
    const ph = child.userData.phase || 0;
    const t = state.worldTime * 2 + ph;
    // Mild steam lift during double jump — not a jet engine
    const steamBoost = 1 + flipWave * 0.5;
    child.position.y = ((t * 0.4 * steamBoost) % 0.6) + 0.05 + flipWave * 0.05;
    child.position.x = (ph - 1) * 0.08 + Math.sin(t * 1.5) * 0.02;
    const k = 1 - (((t * 0.4) % 0.6) / 0.6);
    child.scale.setScalar((0.4 + k * 0.9) * (1 + flipWave * 0.18));
  }

  // Chase meter: passive creep / boost drain / i-frames (meter-only pressure — no 3D man)
  state.chase = tickChase(state.chase, dt, {
    boostActive: state.boost.active,
  });

  // Obstacles
  state.nextSpawn -= dt;
  if (state.nextSpawn <= 0) {
    ctx.spawnNext();
    state.nextSpawn = nextSpawnDelay(state.worldTime);
  }
  for (const o of state.obstacles) {
    if (!o.mesh.visible) continue;
    o.z += state.speed * dt;
    o.mesh.position.z = o.z;
    if (o.z > OBSTACLE_END_Z) o.mesh.visible = false;
  }

  // Collision — if the cup visibly touches an obstacle, it counts.
  // Uses world X for player + mesh X for obstacles so lane switches still hit.
  // Soft hits raise chase danger; boost still clears through.
  ctx.playerBox.setFromCenterAndSize(
    new THREE.Vector3(
      ctx.cup.position.x,
      Math.max(PLAYER_HIT_H * 0.45, ctx.cup.position.y + PLAYER_HIT_H * 0.45),
      ctx.cup.position.z,
    ),
    new THREE.Vector3(PLAYER_HIT_W, PLAYER_HIT_H, PLAYER_HIT_D),
  );
  for (const o of state.obstacles) {
    if (!o.mesh.visible) continue;
    // Only test nearby obstacles (cheap cull); don't require exact lane match
    // so a wide visual that overlaps the cup still registers.
    if (Math.abs(o.z) > 1.35) continue;

    const kindKey = typeof o.kind === 'string' ? o.kind : 'chair';
    const meta = isObstacleKind(kindKey) ? OBSTACLE_KINDS[kindKey] : null;
    const clearH = meta?.jumpHeight ?? 0.5;
    // Jump clear before box test
    if (p.y > clearH + 0.02) continue;

    // Full meta size — no shrink factor so mesh/hitbox match what you see
    const hitW = meta?.hitW ?? 1.2;
    const hitD = meta?.hitD ?? 0.95;
    const hitH = Math.max(0.32, clearH * 1.2);
    const cx = o.wide
      ? (() => {
          const a = o.lane === 0 ? 0 : o.lane === 2 ? 1 : o.lane;
          const b = o.lane === 0 ? 1 : o.lane === 2 ? 2 : Math.min(2, o.lane + 1);
          return ((LANE_X[a] ?? 0) + (LANE_X[b] ?? 0)) / 2;
        })()
      : (LANE_X[o.lane] ?? 0);
    // Prefer live mesh X (keeps hitbox under the visible prop)
    const ox = Number.isFinite(o.mesh.position.x) ? o.mesh.position.x : cx;
    ctx.obBox.setFromCenterAndSize(
      new THREE.Vector3(ox, hitH * 0.5, o.z),
      new THREE.Vector3(hitW, hitH, hitD),
    );
    if (!ctx.playerBox.intersectsBox(ctx.obBox)) continue;

    // Optional lane sanity: if neither current nor target lane is blocked and
    // X centers are far apart, skip (avoids false hits from huge wide boxes).
    const laneNear =
      blocksPlayerLane(o.lane, p.lane, !!o.wide) ||
      blocksPlayerLane(o.lane, p.targetLane, !!o.wide);
    if (!laneNear && Math.abs(ox - ctx.cup.position.x) > hitW * 0.55) continue;

    if (state.boost.active) {
      state.score += 1;
      state.flash = 0.15;
      o.lane = -1;
      o.mesh.visible = false;
      continue;
    }
    // Soft hit: bump chase danger, knock obstacle away, keep running
    const hit = applyChaseHit(state.chase);
    if (hit) {
      state.chase = hit;
      state.shake = Math.max(state.shake, 0.32);
      state.flash = Math.max(state.flash, 0.2);
      ctx.onHit?.();
    }
    o.lane = -1;
    o.mesh.visible = false;
    if (isCaught(state.chase)) {
      state.failReason = 'caught';
      state.shake = 0.45;
      state.flash = 0.25;
      state.gameOver = true;
      ctx.onCrash();
      return false;
    }
  }

  // Caught by passive creep / meter max (no obstacle this frame)
  if (isCaught(state.chase)) {
    state.failReason = 'caught';
    state.shake = 0.4;
    state.flash = 0.22;
    state.gameOver = true;
    ctx.onCrash();
    return false;
  }

  // World scroll — use active section textures from env handle
  const floorTex = ctx.env.floorTex;
  const wallTex = ctx.env.wallTex;
  const ceilingTex = ctx.env.ceilingTex;
  floorTex.offset.y = (state.worldTime * state.speed) / 4;
  if (wallTex) wallTex.offset.x = (state.worldTime * state.speed) / 6;
  ceilingTex.offset.y = (state.worldTime * state.speed) / 6;
  if (ctx.env.pathTex) {
    ctx.env.pathTex.offset.y = (state.worldTime * state.speed) / 5;
  }
  const decorRing = Math.max(
    1,
    ctx.env.decorItems.length * ctx.env.DECOR_SPACING,
  );
  for (const d of ctx.env.decorItems) {
    d.position.z += state.speed * dt;
    if (d.position.z > 8) {
      d.position.z -= decorRing;
    }
  }

  // Camera
  const bobAmp = state.boost.active ? 0.1 : 0.035;
  const bobFreq = state.boost.active ? 14 : 9;
  const camBob = Math.sin(state.worldTime * bobFreq) * bobAmp;
  ctx.camera.position.x +=
    (p.laneX * 0.45 - ctx.camera.position.x) * Math.min(1, dt * 8);
  ctx.camera.position.y = ctx.cameraBaseY + p.y * 0.4 + camBob;
  ctx.camera.position.z = ctx.cameraBaseZ;
  ctx.tmpVec.set(p.laneX * 0.2, 1.0 + p.y * 0.2 + camBob, -8);
  ctx.camera.lookAt(ctx.tmpVec);
  const targetFov = state.boost.active ? 78 : 70;
  ctx.camera.fov += (targetFov - ctx.camera.fov) * Math.min(1, dt * 4);
  ctx.camera.updateProjectionMatrix();
  if (state.shake > 0) {
    ctx.camera.position.x += (Math.random() - 0.5) * state.shake;
    ctx.camera.position.y += (Math.random() - 0.5) * state.shake;
  }
  state.shake = Math.max(0, state.shake - dt * 2.2);
  state.flash = Math.max(0, state.flash - dt * 3);

  // Shadow + boost glow
  const shadowScale = Math.max(0.4, 1 - p.y * 0.4);
  ctx.contactShadow.scale.set(shadowScale, shadowScale, 1);
  (ctx.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.42 * shadowScale;
  ctx.contactShadow.position.x = p.laneX;
  ctx.contactShadow.position.z = 0;
  ctx.boostGlow.position.set(p.laneX, 0.5 + p.y, 0);
  const glowTarget = state.boost.active
    ? 0.28 + 0.07 * Math.sin(state.worldTime * 8)
    : 0;
  const bgMat = ctx.boostGlow.material as THREE.MeshBasicMaterial;
  bgMat.opacity += (glowTarget - bgMat.opacity) * Math.min(1, dt * 6);
  if (state.boost.active) {
    ctx.scene.fog!.color.lerp(new THREE.Color(0x9ed5ff), Math.min(1, dt * 3));
  } else {
    ctx.scene.fog!.color.lerp(new THREE.Color(0xffd9a8), Math.min(1, dt * 3));
  }

  // Beans
  state.nextBean -= dt;
  if (state.nextBean <= 0) {
    ctx.spawnBean();
    state.nextBean = nextBeanDelay(BEAN_INTERVAL_MIN, BEAN_INTERVAL_MAX);
  }
  for (const b of state.beans) {
    if (!b.active) continue;
    b.z += state.speed * dt;
    b.rot += dt * 1.5;
    b.mesh.position.z = b.z;
    b.mesh.position.x = LANE_X[b.lane];
    b.mesh.position.y = b.y + Math.sin(b.rot * 1.2) * 0.06;
    b.mesh.rotation.y = b.rot;
    if (beanRecyclePastCamera(b.z)) {
      b.active = false;
      b.mesh.visible = false;
      continue;
    }
    if (
      canCollectBean({
        beanLane: b.lane,
        beanZ: b.z,
        playerLane: p.lane,
        playerY: p.y,
      })
    ) {
      // Caffeine buys distance from the man
      state.chase = applyChaseBeanRelief(state.chase);
      ctx.onBean?.();
      ctx.collectBean(b);
    }
  }

  // Motes / particles
  for (const m of state.motes) {
    m.position.y += Math.sin(state.worldTime * 0.7 + m.userData.phase) * 0.002;
    m.position.z += state.speed * dt * 0.6;
    if (m.position.z > 8) {
      m.position.z = -80 - Math.random() * 10;
      m.position.x = (Math.random() - 0.5) * 6;
    }
  }
  if (state.boost.active) {
    state.nextBoostParticle -= dt;
    if (state.nextBoostParticle <= 0) {
      ctx.emitBoostParticle();
      state.nextBoostParticle = 0.04;
    }
  }
  for (const bp of state.boostParticles) {
    if (bp.life <= 0) continue;
    bp.life -= dt;
    bp.mesh.position.y += (bp.vy || 0) * dt;
    bp.mesh.position.z += state.speed * dt * 0.3;
    const mat = bp.mesh.material as THREE.MeshBasicMaterial;
    mat.opacity = Math.max(0, (bp.life / bp.maxLife) * 0.8);
    bp.mesh.scale.setScalar(0.5 + (1 - bp.life / bp.maxLife) * 0.6);
    if (bp.life <= 0) bp.mesh.visible = false;
  }
  for (const d of ctx.dustPool) {
    if (d.life <= 0) continue;
    d.life -= dt;
    d.vy -= 5 * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.z += d.vz * dt;
    d.mesh.position.set(d.x, d.y, d.z);
    const mat = d.mesh.material as THREE.MeshBasicMaterial;
    mat.opacity = Math.max(0, d.life / d.maxLife);
    d.mesh.scale.setScalar(0.5 + (1 - d.life / d.maxLife) * 0.6);
    if (d.life <= 0) d.mesh.visible = false;
  }

  // Boost meter
  {
    const b = tickBoost(
      {
        active: state.boost.active,
        timer: state.boost.timer,
        meter: state.boost.meter,
        max: state.boost.max,
        cost: state.boost.cost,
        duration: state.boost.duration,
      },
      dt,
    );
    state.boost.active = b.active;
    state.boost.timer = b.timer;
    state.boost.meter = b.meter;
  }

  // Chase / danger meter HUD — Safe → He's coming → He's close → Caught
  const prox = chaseProximity(state.chase);
  const dangerPct = prox * 100;
  const tier =
    state.failReason === 'caught' || state.gameOver
      ? 'caught'
      : chaseTierFromProximity(prox);
  if (ctx.chaseFill) {
    ctx.chaseFill.style.width = `${dangerPct.toFixed(1)}%`;
  }
  if (ctx.chaseHud) {
    ctx.chaseHud.classList.toggle('is-safe', tier === 'safe');
    ctx.chaseHud.classList.toggle('is-coming', tier === 'coming');
    ctx.chaseHud.classList.toggle('is-mid', tier === 'coming');
    ctx.chaseHud.classList.toggle('is-hot', tier === 'close' || tier === 'caught');
    ctx.chaseHud.setAttribute('aria-valuenow', String(Math.round(dangerPct)));
    ctx.chaseHud.setAttribute('aria-label', `Chase danger: ${chaseTierLabel(tier)}`);
  }
  if (ctx.chaseLabel) {
    // Keep emoji prefix if present
    const face =
      tier === 'safe'
        ? '☕'
        : tier === 'coming'
          ? '😮‍💨'
          : tier === 'close'
            ? '😰'
            : '😱';
    ctx.chaseLabel.innerHTML = `<span class="ce-chase-face" aria-hidden="true">${face}</span> ${chaseTierLabel(tier)}`;
  }

  if (ctx.boostFill) {
    ctx.boostFill.style.height = `${(state.boost.meter / state.boost.max) * 100}%`;
  }
  if (ctx.boostHudFill) {
    ctx.boostHudFill.style.width = `${(state.boost.meter / state.boost.max) * 100}%`;
  }
  if (ctx.boostBtn) {
    ctx.boostBtn.classList.toggle('is-active', state.boost.active);
  }
  if (ctx.scoreEl) ctx.scoreEl.textContent = String(state.score);

  return true;
}
