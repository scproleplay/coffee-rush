/**
 * Three.js cockpit-out view for Horizon Multitask.
 *
 * Camera sits behind and above a procedural aircraft, looking forward. The
 * aircraft banks and pitches with the drill's attitude value, while its world
 * Y follows the altitude deviation, so the horizon visibly rises and falls.
 *
 * This replaces the flat 2D attitude indicator: the player now sees the plane
 * they are flying rather than an abstract horizon bar.
 */
import * as THREE from 'three';
import { createAircraft, type Aircraft, type AircraftPose } from './aircraft';

export interface FlightScene {
  /** Render one frame with the given attitude. */
  render: (pose: AircraftPose) => void;
  /** Resize the renderer to the canvas box. */
  resize: () => void;
  /** Toggle the visible horizon so idle frames look calm. */
  setLive: (live: boolean) => void;
  dispose: () => void;
}

const SKY_TOP = 0x0b132b;
const SKY_MID = 0x1d4ed8;
const HAZE = 0x8fb8e8;
const GROUND = 0x4a4030;
const GROUND_LINE = 0x6b4220;

export function createFlightScene(canvas: HTMLCanvasElement): FlightScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY_MID);
  scene.fog = new THREE.Fog(HAZE, 40, 220);

  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 600);
  // Chase position: behind, above and slightly to one side so the silhouette
  // reads — a dead-centre view hides the wings.
  const CAM_OFFSET = new THREE.Vector3(2.6, 2.0, 9.5);
  camera.position.copy(CAM_OFFSET);
  camera.lookAt(0, 0.4, -6);

  /* ------------------------------------------------------------------ lights */

  const hemi = new THREE.HemisphereLight(0xcfe4ff, GROUND_LINE, 1.15);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff2d0, 1.5);
  sun.position.set(-8, 14, -6);
  scene.add(sun);

  const rim = new THREE.DirectionalLight(0x7ec8ff, 0.5);
  rim.position.set(9, 4, 10);
  scene.add(rim);

  /* ------------------------------------------------------------------ world */

  // Ground plane, large enough to fill the lower view at any attitude.
  const groundGeo = new THREE.PlaneGeometry(1600, 1600, 1, 1);
  const groundMat = new THREE.MeshStandardMaterial({
    color: GROUND,
    roughness: 1,
    metalness: 0,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -6;
  scene.add(ground);

  // Grid lines on the ground so altitude changes are readable.
  const grid = new THREE.GridHelper(1600, 80, GROUND_LINE, 0x2a2418);
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.55;
  grid.position.y = -5.98;
  scene.add(grid);

  // A few cloud slabs for parallax — cheap boxes with soft edges.
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xdfe9f5,
    transparent: true,
    opacity: 0.55,
    roughness: 1,
  });
  const clouds: THREE.Mesh[] = [];
  for (let i = 0; i < 14; i++) {
    const geo = new THREE.BoxGeometry(
      10 + Math.random() * 16,
      0.8 + Math.random() * 0.8,
      6 + Math.random() * 10,
    );
    const cloud = new THREE.Mesh(geo, cloudMat);
    cloud.position.set(
      (Math.random() - 0.5) * 220,
      -2 + Math.random() * 22,
      -30 - Math.random() * 180,
    );
    scene.add(cloud);
    clouds.push(cloud);
  }

  /* --------------------------------------------------------------- aircraft */

  const aircraft: Aircraft = createAircraft();
  scene.add(aircraft.group);

  let live = false;
  let lastTs = 0;

  /* ------------------------------------------------------------------ loop */

  function resize(): void {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function render(pose: AircraftPose): void {
    const now = performance.now();
    const dt = lastTs ? Math.min((now - lastTs) / 1000, 0.05) : 0;
    lastTs = now;

    aircraft.update(dt, pose);

    // Altitude is expressed as a small world offset so the ground line moves.
    const altOffset = THREE.MathUtils.clamp((pose.altitude ?? 0) * 0.0009, -2.4, 2.4);
    aircraft.group.position.y = altOffset;

    // Camera eases toward the aircraft, staying behind it. Keeping the camera
    // mostly world-fixed means the player reads the bank against the horizon.
    const target = CAM_OFFSET.clone();
    target.x += pose.bankDeg * 0.018;
    target.y += pose.pitchDeg * 0.01 + altOffset * 0.55;
    camera.position.lerp(target, Math.min(1, dt * 3.5));
    camera.lookAt(0, 0.4 + altOffset * 0.6, -6);

    // Clouds drift toward the camera to sell forward motion.
    const speed = live ? 26 + pose.throttle * 34 : 3;
    for (const cloud of clouds) {
      cloud.position.z += speed * dt;
      if (cloud.position.z > 30) {
        cloud.position.z = -190 - Math.random() * 40;
        cloud.position.x = (Math.random() - 0.5) * 220;
        cloud.position.y = -2 + Math.random() * 22;
      }
    }

    renderer.render(scene, camera);
  }

  function setLive(next: boolean): void {
    live = next;
    scene.background = new THREE.Color(next ? SKY_MID : SKY_TOP);
  }

  function dispose(): void {
    aircraft.dispose();
    groundGeo.dispose();
    groundMat.dispose();
    renderer.dispose();
  }

  resize();
  return { render, resize, setLive, dispose };
}
