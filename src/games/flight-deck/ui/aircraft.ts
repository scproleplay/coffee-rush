/**
 * Procedural aircraft for Horizon Multitask — built entirely in Three.js.
 *
 * No external model file: every part is a primitive so the whole plane costs
 * a few kilobytes instead of a multi-megabyte .glb, works offline, and stays
 * editable in code. Proportions follow a generic single-engine trainer rather
 * than any specific airframe.
 *
 * The aircraft is a child of a "rig" group. The rig carries the world
 * attitude we want to show (bank + pitch); the mesh inside it only carries
 * cosmetic animation (prop spin, control-surface deflection).
 */

import * as THREE from 'three';

export interface Aircraft {
  /** Add this to the scene. */
  group: THREE.Group;
  /** Spin the propeller and animate control surfaces. */
  update: (dt: number, opts: AircraftPose) => void;
  dispose: () => void;
}

export interface AircraftPose {
  /** Degrees; positive = bank right. */
  bankDeg: number;
  /** Degrees; positive = nose up. */
  pitchDeg: number;
  /** Throttle 0..1 — drives prop speed and exhaust glow. */
  throttle: number;
  /**
   * Altitude in feet. The aircraft mesh itself does not use it — the scene
   * offsets the aircraft and camera by it so the horizon visibly moves.
   * Optional so callers that only care about attitude can omit it.
   */
  altitude?: number;
}

const SKIN = 0x9fb0c4;
const SKIN_DARK = 0x6d7d92;
const ROYAL_BLUE = 0x1d4ed8;
const COCKPIT_GLASS = 0x0b1d33;
const AMBER = 0xffd24a;
const RED = 0xdc2626;
const PROP = 0x1a1a1a;

export function createAircraft(): Aircraft {
  const group = new THREE.Group();

  // Cosmetic mesh lives inside the rig so attitude and animation don't fight.
  const mesh = new THREE.Group();
  group.add(mesh);

  const materials: THREE.Material[] = [];
  const disposables: Array<THREE.BufferGeometry> = [];

  function material(colour: number, opts: THREE.MeshStandardMaterialParameters = {}) {
    const m = new THREE.MeshStandardMaterial({ color: colour, ...opts });
    materials.push(m);
    return m;
  }

  const skin = material(SKIN, { metalness: 0.35, roughness: 0.55 });
  const skinDark = material(SKIN_DARK, { metalness: 0.4, roughness: 0.6 });
  const blue = material(ROYAL_BLUE, { metalness: 0.2, roughness: 0.5 });
  const glass = material(COCKPIT_GLASS, {
    metalness: 0.6,
    roughness: 0.15,
    transparent: true,
    opacity: 0.85,
  });
  const amber = material(AMBER, { emissive: AMBER, emissiveIntensity: 0.6 });
  const red = material(RED, { emissive: RED, emissiveIntensity: 0.5 });
  const propMat = material(PROP, { metalness: 0.5, roughness: 0.4 });

  function add(
    geometry: THREE.BufferGeometry,
    mat: THREE.Material,
    position: [number, number, number],
    rotation: [number, number, number] = [0, 0, 0],
    userId?: string,
  ): THREE.Mesh {
    disposables.push(geometry);
    const m = new THREE.Mesh(geometry, mat);
    m.position.set(...position);
    m.rotation.set(...rotation);
    if (userId) m.userData.role = userId;
    mesh.add(m);
    return m;
  }

  /* ------------------------------------------------------------- fuselage */

  // Tapered body: a cylinder rotated to point along -Z (forward).
  add(
    new THREE.CylinderGeometry(0.34, 0.22, 3.6, 16),
    skin,
    [0, 0, 0],
    [Math.PI / 2, 0, 0],
  );

  // Nose cone
  add(
    new THREE.ConeGeometry(0.34, 0.7, 16),
    skinDark,
    [0, 0, -2.15],
    [-Math.PI / 2, 0, 0],
  );

  // Tail cone
  add(
    new THREE.ConeGeometry(0.22, 0.6, 12),
    skinDark,
    [0, 0, 2.1],
    [Math.PI / 2, 0, 0],
  );

  /* ---------------------------------------------------------------- wings */

  // Main wing: thin box, slight dihedral applied by rotation.
  const wingGeo = new THREE.BoxGeometry(7.2, 0.1, 0.95);
  const wingLeftPivot = new THREE.Group();
  const wingRightPivot = new THREE.Group();
  wingLeftPivot.position.set(0, 0, -0.25);
  wingRightPivot.position.set(0, 0, -0.25);
  mesh.add(wingLeftPivot, wingRightPivot);

  disposables.push(wingGeo);
  const wingL = new THREE.Mesh(wingGeo, skin);
  wingL.position.set(-1.85, 0, 0);
  wingLeftPivot.add(wingL);

  const wingR = new THREE.Mesh(wingGeo, skin);
  wingR.position.set(1.85, 0, 0);
  wingRightPivot.add(wingR);

  // Dihedral: tip up a few degrees each side.
  wingLeftPivot.rotation.z = 0.06;
  wingRightPivot.rotation.z = -0.06;

  // Wingtip stripes (roundel blue, matching the HUD palette)
  const tipGeo = new THREE.BoxGeometry(0.5, 0.12, 0.97);
  disposables.push(tipGeo);
  const tipL = new THREE.Mesh(tipGeo, blue);
  tipL.position.set(-3.35, 0, 0);
  wingLeftPivot.add(tipL);
  const tipR = new THREE.Mesh(tipGeo, blue);
  tipR.position.set(3.35, 0, 0);
  wingRightPivot.add(tipR);

  // Navigation lights
  add(new THREE.SphereGeometry(0.07, 8, 8), red, [-3.6, 0.02, -0.25]);
  add(new THREE.SphereGeometry(0.07, 8, 8), amber, [3.6, 0.02, -0.25]);

  /* ------------------------------------------------------------ tailplane */

  // Horizontal stabiliser
  add(new THREE.BoxGeometry(2.6, 0.08, 0.6), skin, [0, 0.12, 1.85]);
  // Vertical fin
  add(new THREE.BoxGeometry(0.09, 0.85, 0.62), skin, [0, 0.5, 1.95]);
  // Fin flash
  add(new THREE.BoxGeometry(0.1, 0.26, 0.2), blue, [0, 0.62, 1.72]);

  /* --------------------------------------------------------------- canopy */

  // Tinted bubble
  const canopy = add(
    new THREE.SphereGeometry(0.36, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    glass,
    [0, 0.24, -0.55],
    [0, 0, 0],
  );
  canopy.scale.set(1, 0.85, 1.9);

  // A visible pilot head so the aircraft reads as occupied from behind.
  add(new THREE.SphereGeometry(0.13, 12, 10), material(0xd9b48f, { roughness: 0.8 }), [0, 0.3, -0.5]);
  add(new THREE.SphereGeometry(0.135, 12, 10), material(0x2b2b2b, { roughness: 0.9 }), [0, 0.36, -0.5]);

  /* ------------------------------------------------------------- propeller */

  const propHub = new THREE.Group();
  propHub.position.set(0, 0, -2.5);
  mesh.add(propHub);

  add(new THREE.ConeGeometry(0.12, 0.22, 12), skinDark, [0, 0, -2.6], [-Math.PI / 2, 0, 0]);

  const bladeGeo = new THREE.BoxGeometry(0.1, 1.5, 0.04);
  disposables.push(bladeGeo);
  const bladeA = new THREE.Mesh(bladeGeo, propMat);
  const bladeB = new THREE.Mesh(bladeGeo, propMat);
  bladeB.rotation.z = Math.PI / 2;
  propHub.add(bladeA, bladeB);

  // Spinner tip
  add(new THREE.SphereGeometry(0.1, 10, 8), amber, [0, 0, -2.62]);

  /* ----------------------------------------------------------- undercarriage */

  const strutGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.55, 8);
  const wheelGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.1, 12);
  const tyreGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.06, 12);
  disposables.push(strutGeo, wheelGeo, tyreGeo);

  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(strutGeo, skinDark);
    strut.position.set(side * 0.75, -0.34, -0.15);
    strut.rotation.z = side * 0.22;
    mesh.add(strut);

    const wheel = new THREE.Mesh(wheelGeo, propMat);
    wheel.position.set(side * 0.85, -0.62, -0.15);
    wheel.rotation.z = Math.PI / 2;
    mesh.add(wheel);

    const tyre = new THREE.Mesh(tyreGeo, material(0x111111, { roughness: 0.95 }));
    tyre.position.set(side * 0.85, -0.62, -0.15);
    tyre.rotation.z = Math.PI / 2;
    mesh.add(tyre);
  }

  // Tail wheel
  const tailWheel = new THREE.Mesh(wheelGeo, propMat);
  tailWheel.position.set(0, -0.28, 2.05);
  tailWheel.rotation.z = Math.PI / 2;
  tailWheel.scale.setScalar(0.6);
  mesh.add(tailWheel);

  /* --------------------------------------------------------- animation refs */

  let propAngle = 0;
  const exhaust = add(
    new THREE.SphereGeometry(0.08, 8, 8),
    material(0xff8800, { emissive: 0xff6600, emissiveIntensity: 0.8, transparent: true, opacity: 0.7 }),
    [0, -0.05, 1.6],
  );

  function update(dt: number, pose: AircraftPose): void {
    // Attitude: bank around Z (roll), pitch around X.
    group.rotation.z = (pose.bankDeg * Math.PI) / 180;
    group.rotation.x = (pose.pitchDeg * Math.PI) / 180;

    // Propeller speed follows throttle, with a visible idle.
    propAngle += dt * (8 + pose.throttle * 42);
    propHub.rotation.z = propAngle;

    // At high RPM the blades blur: fade them so they read as a disc.
    const blur = Math.min(0.75, pose.throttle * 0.9);
    for (const blade of [bladeA, bladeB]) {
      const mat = blade.material as THREE.MeshStandardMaterial;
      mat.transparent = blur > 0.05;
      mat.opacity = 1 - blur;
    }

    // Exhaust flicker
    const flicker = 0.5 + Math.random() * 0.5;
    exhaust.scale.setScalar(0.6 + pose.throttle * 0.9 * flicker);
    const exhaustMat = exhaust.material as THREE.MeshStandardMaterial;
    exhaustMat.opacity = 0.25 + pose.throttle * 0.55 * flicker;
  }

  function dispose(): void {
    for (const g of disposables) g.dispose();
    for (const m of materials) m.dispose();
  }

  return { group, update, dispose };
}
