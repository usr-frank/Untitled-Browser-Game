import * as THREE from 'three/webgpu';
import type { UniformNode } from 'three/webgpu';
import { uniform, vec3 } from 'three/tsl';
import { foeHits, foeSlide as slide, hits, lineBlocked, type AABB, type Circle } from './collision';
import { POISE_MAX, TUNE } from './tune';
import { emissiveCrystalMaterial, ringMaterial, shade, toonMaterial, windMaterial } from '../render/materials';
import type { AtmosphereUniforms } from '../render/moods';
import type { BuildState } from './charms';
import type { Player, SwingHit } from './player';
import { checkBlock, hurtPlayer } from './player';
import { absorbNewFoeHit, animateNewFoe, canDamageNewFoe, isNewFoe, removeNewFoe, updateFoeShield, updateNewFoe } from './foes2';
import { animateWildFoe, beginWildDefeat, isWildFoe, tickWildDefeats, updateWildFoe } from './foes3';

export type EnemyKind = 'slime' | 'beetle' | 'sprite' | 'boss' | 'lurker' | 'moth' | 'snapper' | 'wisp' | 'keeper' | 'thornling' | 'mole' | 'stag' | 'glowcap' | 'bumble' | 'toad' | 'newt' | 'hare' | 'cricket' | 'hart';

export interface Actor {
  id: number;
  kind: EnemyKind;
  gen: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  yaw: number;
  state: 'idle' | 'chase' | 'telegraph' | 'attack' | 'recover' | 'stunned';
  stateT: number;
  pattern: 'slam' | 'charge' | 'volley';
  flash: number;
  grace: number;
  alive: boolean;
  r: number;
  aggro: boolean;
  phase2: boolean;
  summoned: boolean;
  struck: boolean;
  // Status effects from Charms
  burnTimer: number;
  burnTick: number;
  chillTimer: number;
  poise: number;
  poiseMax: number;
  poiseIdle: number;
  /** Seconds this stun lasts. 0 uses the beetle wall-crash window. */
  stunFor: number;
  root: THREE.Group;
  body: THREE.Group;
  ring: THREE.Mesh;
  ringFill: UniformNode<'float', number>;
  lane: THREE.Mesh;
  flashU: UniformNode<'float', number>;
  statusTintU: UniformNode<'color', THREE.Color>;
  statusMixU: UniformNode<'float', number>;
  age: number;
  elite?: boolean;
}

export interface Projectile {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  r: number;
  friendly: boolean;
  damage: number;
  life: number;
  mesh: THREE.Mesh;
  colorHex: string;
}

export interface EnemyHooks {
  onSplit: (x: number, z: number) => void;
  onDie: (actor: Actor) => void;
  onBossHit: (ratio: number) => void;
  onRoar: (x: number, z: number) => void;
  onBlock: () => void;
  onParry: (x: number, z: number, attacker?: Actor) => void;
  onDeflect: (x: number, z: number) => void;
  onSteamBurst: (x: number, z: number) => void;
  onLightning: (fromX: number, fromZ: number, toX: number, toZ: number) => void;
  onStun: (actor: Actor) => void;
  onBreak: (actor: Actor) => void;
  onPlayerDamage?: (damage: number) => void;
  sparks: (x: number, y: number, z: number, n?: number, hex?: string) => void;
  ring: (x: number, z: number, r: number, hex?: string, dur?: number) => void;
}

let nextId = 1;
let currentTeleScale = 1;
let currentDamageScale = 1;
let damageFraction = 0;

export function setTeleScale(scale: number): void {
  currentTeleScale = Number.isFinite(scale) ? Math.min(4, Math.max(0.25, scale)) : 1;
}

export function setFoeDamageScale(scale: number): void {
  currentDamageScale = Number.isFinite(scale) ? Math.min(3, Math.max(0.01, scale)) : 1;
}

function teleSeconds(base: number): number {
  return base * currentTeleScale;
}

function scaledPlayerDamage(base: number): number {
  damageFraction += Math.max(0, base) * currentDamageScale;
  const damage = Math.floor(damageFraction + 1e-9);
  damageFraction = Math.max(0, damageFraction - damage);
  return damage;
}

export function living(actors: readonly Actor[]): Actor[] {
  return actors.filter((a) => a.alive);
}

export function spawnProjectile(
  scene: THREE.Scene,
  list: Projectile[],
  opts: {
    x: number;
    z: number;
    vx: number;
    vz: number;
    r?: number;
    friendly: boolean;
    damage: number;
    life?: number;
    colorHex: string;
  },
): Projectile {
  const r = opts.r ?? TUNE.sprite.orbRadius;
  const mat = emissiveCrystalMaterial(opts.colorHex, opts.colorHex, 5.0);
  const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(r, 1), mat);
  mesh.position.set(opts.x, 0.56, opts.z);
  scene.add(mesh);
  const proj: Projectile = {
    id: nextId++,
    x: opts.x,
    z: opts.z,
    vx: opts.vx,
    vz: opts.vz,
    r,
    friendly: opts.friendly,
    damage: opts.damage,
    life: opts.life ?? 2.6,
    mesh,
    colorHex: opts.colorHex,
  };
  list.push(proj);
  return proj;
}

export function clearProjectiles(scene: THREE.Scene, list: Projectile[]): void {
  for (const p of list) scene.remove(p.mesh);
  list.length = 0;
}

export function spawnSlime(
  scene: THREE.Scene,
  selected: THREE.Object3D[],
  x: number,
  z: number,
  gen: number,
  atmo: AtmosphereUniforms,
): Actor {
  const g = Math.min(2, Math.max(0, gen));
  const radius = TUNE.slime.radius[g];
  const flashU = uniform(0);
  const statusTintU = uniform(new THREE.Color('#ff8a4c'));
  const statusMixU = uniform(0);
  const fill = uniform(0);

  const colors = ['#66cfa8', '#88e0b6', '#cbf5e0'];
  const mat = toonMaterial(colors[g], { flash: flashU, tint: statusTintU, tintMix: statusMixU, rim: 0.42, atmo });
  const root = new THREE.Group();
  const body = new THREE.Group();
  const dome = shade(new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), mat));
  body.add(dome);
  const eyeGeo = new THREE.SphereGeometry(0.16, 8, 6);
  const ink = toonMaterial('#243028', { atmo });
  const eyeL = shade(new THREE.Mesh(eyeGeo, ink));
  const eyeR = shade(new THREE.Mesh(eyeGeo, ink));
  eyeL.position.set(-0.32, 0.28, 0.78);
  eyeR.position.set(0.32, 0.28, 0.78);
  body.add(eyeL, eyeR);
  body.scale.setScalar(radius);
  body.position.y = radius;
  root.add(body);
  root.position.set(x, 0, z);
  scene.add(root);
  selected.push(root);

  const ring = new THREE.Mesh(new THREE.CircleGeometry(1, 28), ringMaterial('#ff8866', fill, atmo));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  ring.visible = false;
  ring.renderOrder = 2;
  scene.add(ring);

  const lane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ring.material);
  lane.visible = false;
  scene.add(lane);

  return {
    id: nextId++,
    kind: 'slime',
    gen: g,
    x,
    z,
    vx: 0,
    vz: 0,
    hp: TUNE.slime.hp[g],
    maxHp: TUNE.slime.hp[g],
    yaw: 0,
    state: 'idle',
    stateT: 0,
    pattern: 'slam',
    flash: 0,
    grace: 0.32,
    alive: true,
    r: radius,
    aggro: false,
    phase2: false,
    summoned: false,
    struck: false,
    burnTimer: 0,
    burnTick: 0,
    chillTimer: 0,
    poise: 0,
    poiseMax: 0,
    poiseIdle: 0,
    stunFor: 0,
    root,
    body,
    ring,
    ringFill: fill,
    lane,
    flashU,
    statusTintU,
    statusMixU,
    age: Math.random() * 4,
  };
}

/** Reed Lurker: burrows until the fox is close, then rises with a long ring telegraph and lunges. */
export function spawnLurker(
  scene: THREE.Scene,
  selected: THREE.Object3D[],
  x: number,
  z: number,
  atmo: AtmosphereUniforms,
): Actor {
  const flashU = uniform(0);
  const statusTintU = uniform(new THREE.Color('#ff8a4c'));
  const statusMixU = uniform(0);
  const fill = uniform(0);
  const hide = toonMaterial('#3d4a38', { flash: flashU, tint: statusTintU, tintMix: statusMixU, rim: 0.35, atmo });
  const reed = toonMaterial('#7d9a55', { flash: flashU, rim: 0.28, atmo });
  const eyeMat = toonMaterial('#f2e7a8', { atmo });

  const root = new THREE.Group();
  const body = new THREE.Group();
  const grub = shade(new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.55, 4, 8), hide));
  grub.rotation.z = Math.PI / 2;
  grub.position.y = 0.28;
  body.add(grub);
  for (let i = 0; i < 5; i++) {
    const stalk = shade(new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.72, 5), reed), false);
    const a = (i / 5) * Math.PI * 2;
    stalk.position.set(Math.cos(a) * 0.28, 0.62, Math.sin(a) * 0.28);
    stalk.rotation.z = Math.cos(a) * 0.25;
    body.add(stalk);
  }
  const eye = shade(new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), eyeMat), false);
  eye.position.set(0, 0.34, 0.38);
  body.add(eye);
  root.add(body);
  root.position.set(x, 0, z);
  scene.add(root);
  selected.push(root);

  const ring = new THREE.Mesh(new THREE.CircleGeometry(1, 28), ringMaterial('#d6ff7a', fill, atmo));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  ring.visible = false;
  ring.renderOrder = 2;
  scene.add(ring);

  const lane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ring.material);
  lane.visible = false;
  scene.add(lane);

  return {
    id: nextId++,
    kind: 'lurker',
    gen: 0,
    x,
    z,
    vx: 0,
    vz: 0,
    hp: TUNE.lurker.hp,
    maxHp: TUNE.lurker.hp,
    yaw: 0,
    state: 'idle',
    stateT: 0,
    pattern: 'slam',
    flash: 0,
    grace: 0.4,
    alive: true,
    r: TUNE.lurker.radius,
    aggro: false,
    phase2: false,
    summoned: false,
    struck: false,
    burnTimer: 0,
    burnTick: 0,
    chillTimer: 0,
    poise: 0,
    poiseMax: 0,
    poiseIdle: 0,
    stunFor: 0,
    root,
    body,
    ring,
    ringFill: fill,
    lane,
    flashU,
    statusTintU,
    statusMixU,
    age: Math.random() * 4,
  };
}

function finishActor(
  kind: EnemyKind,
  x: number,
  z: number,
  hp: number,
  r: number,
  root: THREE.Group,
  body: THREE.Group,
  ring: THREE.Mesh,
  ringFill: UniformNode<'float', number>,
  lane: THREE.Mesh,
  flashU: UniformNode<'float', number>,
  statusTintU: UniformNode<'color', THREE.Color>,
  statusMixU: UniformNode<'float', number>,
): Actor {
  return {
    id: nextId++,
    kind,
    gen: 0,
    x,
    z,
    vx: 0,
    vz: 0,
    hp,
    maxHp: hp,
    yaw: 0,
    state: 'idle',
    stateT: 0,
    pattern: 'slam',
    flash: 0,
    grace: 0.35,
    alive: true,
    r,
    aggro: false,
    phase2: false,
    summoned: false,
    struck: false,
    burnTimer: 0,
    burnTick: 0,
    chillTimer: 0,
    poise: 0,
    poiseMax: 0,
    poiseIdle: 0,
    stunFor: 0,
    root,
    body,
    ring,
    ringFill,
    lane,
    flashU,
    statusTintU,
    statusMixU,
    age: Math.random() * 4,
  };
}

function ringAndLane(scene: THREE.Scene, hex: string, atmo: AtmosphereUniforms, fill: UniformNode<'float', number>): { ring: THREE.Mesh; lane: THREE.Mesh } {
  const ring = new THREE.Mesh(new THREE.CircleGeometry(1, 28), ringMaterial(hex, fill, atmo));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  ring.visible = false;
  ring.renderOrder = 2;
  scene.add(ring);
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1), ring.material);
  lane.rotation.x = -Math.PI / 2;
  lane.visible = false;
  lane.renderOrder = 2;
  scene.add(lane);
  return { ring, lane };
}

/** Lantern moth: rises, fills a ring, then dives. Dodge or parry the dive. */
export function spawnMoth(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number, atmo: AtmosphereUniforms): Actor {
  const flashU = uniform(0);
  const statusTintU = uniform(new THREE.Color('#ff8a4c'));
  const statusMixU = uniform(0);
  const fill = uniform(0);
  const bodyMat = toonMaterial('#f4e2a8', { flash: flashU, tint: statusTintU, tintMix: statusMixU, rim: 0.45, atmo });
  const wingMat = toonMaterial('#ffe9b0', { flash: flashU, rim: 0.3, atmo });
  const root = new THREE.Group();
  const body = new THREE.Group();
  const core = shade(new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), bodyMat), false);
  core.position.y = 0.7;
  const wingL = shade(new THREE.Mesh(new THREE.CircleGeometry(0.28, 3), wingMat), false);
  const wingR = wingL.clone();
  wingL.position.set(-0.28, 0.74, 0);
  wingR.position.set(0.28, 0.74, 0);
  body.add(core, wingL, wingR);
  root.add(body);
  root.position.set(x, 0, z);
  scene.add(root);
  selected.push(root);
  const marks = ringAndLane(scene, '#ffe7a0', atmo, fill);
  return finishActor('moth', x, z, TUNE.moth.hp, TUNE.moth.radius, root, body, marks.ring, fill, marks.lane, flashU, statusTintU, statusMixU);
}

/** Soil snapper: paints a circle, then erupts. Step out, or burrow through the i-frames. */
export function spawnSnapper(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number, atmo: AtmosphereUniforms): Actor {
  const flashU = uniform(0);
  const statusTintU = uniform(new THREE.Color('#ff8a4c'));
  const statusMixU = uniform(0);
  const fill = uniform(0);
  const hide = toonMaterial('#6a5344', { flash: flashU, tint: statusTintU, tintMix: statusMixU, rim: 0.2, atmo });
  const root = new THREE.Group();
  const body = new THREE.Group();
  const dome = shade(new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8), hide));
  dome.scale.y = 0.45;
  dome.position.y = 0.16;
  body.add(dome);
  root.add(body);
  root.position.set(x, 0, z);
  scene.add(root);
  selected.push(root);
  const marks = ringAndLane(scene, '#e7a15a', atmo, fill);
  return finishActor('snapper', x, z, TUNE.snapper.hp, TUNE.snapper.radius, root, body, marks.ring, fill, marks.lane, flashU, statusTintU, statusMixU);
}

/** Gale wisp: lays a wind lane, then gusts. Sidestep, or glide so the gust misses. */
export function spawnWisp(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number, atmo: AtmosphereUniforms): Actor {
  const flashU = uniform(0);
  const statusTintU = uniform(new THREE.Color('#ff8a4c'));
  const statusMixU = uniform(0);
  const fill = uniform(0);
  const root = new THREE.Group();
  const body = new THREE.Group();
  const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), emissiveCrystalMaterial('#d7fff6', '#8ef0ff', 2.2));
  orb.position.y = 0.85;
  body.add(orb);
  root.add(body);
  root.position.set(x, 0, z);
  scene.add(root);
  selected.push(root);
  const marks = ringAndLane(scene, '#bff7ff', atmo, fill);
  return finishActor('wisp', x, z, TUNE.wisp.hp, TUNE.wisp.radius, root, body, marks.ring, fill, marks.lane, flashU, statusTintU, statusMixU);
}

/** Gloam Keeper. Hold Foxfire Sight during the slam tell to stagger it. */
export function spawnKeeper(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number, atmo: AtmosphereUniforms): Actor {
  const flashU = uniform(0);
  const statusTintU = uniform(new THREE.Color('#ff8a4c'));
  const statusMixU = uniform(0);
  const fill = uniform(0);
  const hide = toonMaterial('#3a3558', { flash: flashU, tint: statusTintU, tintMix: statusMixU, rim: 0.4, atmo });
  const antler = toonMaterial('#c8b7e6', { flash: flashU, rim: 0.3, atmo });
  const root = new THREE.Group();
  const body = new THREE.Group();
  const torso = shade(new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.7, 4, 8), hide));
  torso.position.y = 0.85;
  const hornL = shade(new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.55, 5), antler), false);
  const hornR = hornL.clone();
  hornL.position.set(-0.22, 1.45, 0);
  hornR.position.set(0.22, 1.45, 0);
  hornL.rotation.z = 0.4;
  hornR.rotation.z = -0.4;
  const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), emissiveCrystalMaterial('#c9b6ff', '#8d7cff', 2.4));
  lamp.position.set(0, 1.15, 0.36);
  body.add(torso, hornL, hornR, lamp);
  root.add(body);
  root.position.set(x, 0, z);
  scene.add(root);
  selected.push(root);
  const marks = ringAndLane(scene, '#c9b6ff', atmo, fill);
  return finishActor('keeper', x, z, TUNE.keeper.hp, TUNE.keeper.radius, root, body, marks.ring, fill, marks.lane, flashU, statusTintU, statusMixU);
}

/** Armored forest beetle: telegraphs a bright lane charge; flips stunned on wall-slam or Parry! */
export function spawnBeetle(
  scene: THREE.Scene,
  selected: THREE.Object3D[],
  x: number,
  z: number,
  atmo: AtmosphereUniforms,
): Actor {
  const flashU = uniform(0);
  const statusTintU = uniform(new THREE.Color('#ff8a4c'));
  const statusMixU = uniform(0);
  const fill = uniform(0);

  const shellMat = toonMaterial('#5876b8', { flash: flashU, tint: statusTintU, tintMix: statusMixU, rim: 0.5, atmo });
  const hornMat = toonMaterial('#f2c46d', { flash: flashU, rim: 0.4, atmo });
  const bellyMat = toonMaterial('#353954', { flash: flashU, atmo });

  const root = new THREE.Group();
  const body = new THREE.Group();

  const shell = shade(new THREE.Mesh(new THREE.SphereGeometry(0.56, 16, 12), shellMat));
  shell.scale.set(1.0, 0.72, 1.28);
  shell.position.y = 0.42;
  const seam = shade(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 1.15), bellyMat));
  seam.position.set(0, 0.5, -0.05);
  const head = shade(new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), bellyMat));
  head.position.set(0, 0.32, 0.58);
  const horn = shade(new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.45, 6), hornMat));
  horn.rotation.x = Math.PI * 0.35;
  horn.position.set(0, 0.44, 0.88);
  const eyeGeo = new THREE.SphereGeometry(0.065, 6, 5);
  const eyeMat = emissiveCrystalMaterial('#ffdd66', '#ffaa22', 3.0);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.18, 0.38, 0.74);
  eyeR.position.set(0.18, 0.38, 0.74);
  body.add(shell, seam, head, horn, eyeL, eyeR);
  root.add(body);
  root.position.set(x, 0, z);
  scene.add(root);
  selected.push(root);

  const ring = new THREE.Mesh(new THREE.CircleGeometry(1, 24), ringMaterial('#ff964f', fill, atmo));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  ring.visible = false;
  scene.add(ring);

  const laneMat = new THREE.MeshStandardNodeMaterial({
    transparent: true,
    depthWrite: false,
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  laneMat.colorNode = vec3(0, 0, 0);
  laneMat.emissiveNode = uniform(new THREE.Color('#ff7a3b')).mul(1.1);
  laneMat.opacity = 0.45;
  const laneGeo = new THREE.PlaneGeometry(1.05, 4.6);
  laneGeo.rotateX(-Math.PI / 2);
  laneGeo.translate(0, 0.06, 2.3);
  const lane = new THREE.Mesh(laneGeo, laneMat);
  lane.visible = false;
  lane.renderOrder = 2;
  scene.add(lane);

  return {
    id: nextId++,
    kind: 'beetle',
    gen: 0,
    x,
    z,
    vx: 0,
    vz: 0,
    hp: TUNE.beetle.hp,
    maxHp: TUNE.beetle.hp,
    yaw: 0,
    state: 'idle',
    stateT: 0,
    pattern: 'charge',
    flash: 0,
    grace: 0.35,
    alive: true,
    r: TUNE.beetle.radius,
    aggro: false,
    phase2: false,
    summoned: false,
    struck: false,
    burnTimer: 0,
    burnTick: 0,
    chillTimer: 0,
    poise: 0,
    poiseMax: 0,
    poiseIdle: 0,
    stunFor: 0,
    root,
    body,
    ring,
    ringFill: fill,
    lane,
    flashU,
    statusTintU,
    statusMixU,
    age: Math.random() * 4,
  };
}

/** Ranged hovering mushroom spirit firing glowing, sword-deflectable spore orbs. */
export function spawnSprite(
  scene: THREE.Scene,
  selected: THREE.Object3D[],
  x: number,
  z: number,
  atmo: AtmosphereUniforms,
): Actor {
  const flashU = uniform(0);
  const statusTintU = uniform(new THREE.Color('#ff8a4c'));
  const statusMixU = uniform(0);
  const fill = uniform(0);

  const capMat = toonMaterial('#e8789a', { flash: flashU, tint: statusTintU, tintMix: statusMixU, rim: 0.48, atmo });
  const stemMat = toonMaterial('#fff0dc', { flash: flashU, rim: 0.25, atmo });
  const spotMat = emissiveCrystalMaterial('#ffe8a6', '#ffd25c', 2.8);

  const root = new THREE.Group();
  const body = new THREE.Group();
  const stem = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.44, 10), stemMat));
  stem.position.y = 0.56;
  const cap = shade(new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.38, 12), capMat));
  cap.position.y = 0.9;
  const glowOrb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), spotMat);
  glowOrb.position.set(0, 0.65, 0.22);
  body.add(stem, cap, glowOrb);
  root.add(body);
  root.position.set(x, 0, z);
  scene.add(root);
  selected.push(root);

  const ring = new THREE.Mesh(new THREE.CircleGeometry(1, 28), ringMaterial('#ff72c4', fill, atmo));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  ring.visible = false;
  ring.renderOrder = 2;
  scene.add(ring);

  const lane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ring.material);
  lane.visible = false;
  scene.add(lane);

  return {
    id: nextId++,
    kind: 'sprite',
    gen: 0,
    x,
    z,
    vx: 0,
    vz: 0,
    hp: TUNE.sprite.hp,
    maxHp: TUNE.sprite.hp,
    yaw: 0,
    state: 'idle',
    stateT: 0,
    pattern: 'volley',
    flash: 0,
    grace: 0.35,
    alive: true,
    r: TUNE.sprite.radius,
    aggro: false,
    phase2: false,
    summoned: false,
    struck: false,
    burnTimer: 0,
    burnTick: 0,
    chillTimer: 0,
    poise: 0,
    poiseMax: 0,
    poiseIdle: 0,
    stunFor: 0,
    root,
    body,
    ring,
    ringFill: fill,
    lane,
    flashU,
    statusTintU,
    statusMixU,
    age: Math.random() * 4,
  };
}

/** The Moss Warden mini-boss with swaying blossom crown & 3 readable attack patterns. */
export function spawnBoss(
  scene: THREE.Scene,
  selected: THREE.Object3D[],
  x: number,
  z: number,
  atmo: AtmosphereUniforms,
): Actor {
  const flashU = uniform(0);
  const statusTintU = uniform(new THREE.Color('#ff8a4c'));
  const statusMixU = uniform(0);
  const fill = uniform(0);

  const mat = toonMaterial('#c298d6', { flash: flashU, tint: statusTintU, tintMix: statusMixU, rim: 0.45, atmo });
  const root = new THREE.Group();
  const body = new THREE.Group();
  const dome = shade(new THREE.Mesh(new THREE.SphereGeometry(1, 22, 16), mat));
  body.add(dome);

  const belly = shade(new THREE.Mesh(new THREE.SphereGeometry(0.56, 12, 10), toonMaterial('#f2d8f8', { flash: flashU, atmo })));
  belly.position.set(0, -0.05, 0.56);
  body.add(belly);

  const eyeGeo = new THREE.SphereGeometry(0.13, 8, 6);
  const eyeMat = emissiveCrystalMaterial('#ffe27a', '#ffbb33', 2.4);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.28, 0.22, 0.84);
  eyeR.position.set(0.28, 0.22, 0.84);
  body.add(eyeL, eyeR);

  const crown = new THREE.Group();
  const petalGeo = new THREE.ConeGeometry(0.16, 0.4, 5);
  petalGeo.translate(0, 0.2, 0);
  const petalMat = windMaterial('#f8b2ca', 0.52, uniform(0), atmo);
  for (let i = 0; i < 6; i++) {
    const petal = shade(new THREE.Mesh(petalGeo, petalMat));
    const a = (i / 6) * Math.PI * 2;
    petal.position.set(Math.cos(a) * 0.36, 0.82, Math.sin(a) * 0.36);
    petal.rotation.z = Math.cos(a) * 0.36;
    crown.add(petal);
  }
  const coreGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), emissiveCrystalMaterial('#9effd0', '#58f0b0', 3.0));
  coreGem.position.y = 0.96;
  crown.add(coreGem);
  body.add(crown);

  body.scale.set(TUNE.boss.radius * 1.15, TUNE.boss.radius * 0.95, TUNE.boss.radius * 1.15);
  body.position.y = TUNE.boss.radius * 0.95;
  root.add(body);
  root.position.set(x, 0, z);
  scene.add(root);
  selected.push(root);

  const ring = new THREE.Mesh(new THREE.CircleGeometry(1, 36), ringMaterial('#ee5e50', fill, atmo));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  ring.visible = false;
  ring.renderOrder = 2;
  scene.add(ring);

  const laneMat = new THREE.MeshStandardNodeMaterial({
    transparent: true,
    depthWrite: false,
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  laneMat.colorNode = vec3(0, 0, 0);
  laneMat.emissiveNode = uniform(new THREE.Color('#ff5e4d')).mul(1.1);
  laneMat.opacity = 0.42;
  const laneGeo = new THREE.PlaneGeometry(1.25, 4.6);
  laneGeo.rotateX(-Math.PI / 2);
  laneGeo.translate(0, 0.06, 2.3);
  const lane = new THREE.Mesh(laneGeo, laneMat);
  lane.visible = false;
  lane.renderOrder = 2;
  scene.add(lane);

  return {
    id: nextId++,
    kind: 'boss',
    gen: 0,
    x,
    z,
    vx: 0,
    vz: 0,
    hp: TUNE.boss.hp,
    maxHp: TUNE.boss.hp,
    yaw: 0,
    state: 'idle',
    stateT: 0,
    pattern: 'slam',
    flash: 0,
    grace: 0.4,
    alive: true,
    r: TUNE.boss.radius,
    aggro: false,
    phase2: false,
    summoned: false,
    struck: false,
    burnTimer: 0,
    burnTick: 0,
    chillTimer: 0,
    poise: 0,
    poiseMax: 0,
    poiseIdle: 0,
    stunFor: 0,
    root,
    body,
    ring,
    ringFill: fill,
    lane,
    flashU,
    statusTintU,
    statusMixU,
    age: 0,
  };
}

export function removeActor(actor: Actor, scene: THREE.Scene, selected: THREE.Object3D[]): void {
  removeNewFoe(actor);
  actor.alive = false;
  scene.remove(actor.root);
  scene.remove(actor.ring);
  scene.remove(actor.lane);
  const i = selected.indexOf(actor.root);
  if (i >= 0) selected.splice(i, 1);
}

function ensurePoise(actor: Actor): void {
  if (actor.poiseMax <= 0) actor.poiseMax = POISE_MAX[actor.kind] ?? 4;
}

/** Emptying poise opens a punish window. Already-stunned foes just take the hit. */
function addPoise(actor: Actor, amount: number, hooks: EnemyHooks): boolean {
  if (!actor.alive || amount <= 0 || actor.state === 'stunned') return false;
  ensurePoise(actor);
  actor.poise = Math.min(actor.poiseMax, actor.poise + amount);
  actor.poiseIdle = 0;
  if (actor.poise < actor.poiseMax - 0.001) return false;
  actor.poise = 0;
  actor.state = 'stunned';
  actor.stateT = 0;
  actor.stunFor = actor.kind === 'keeper' || actor.kind === 'boss' || actor.kind === 'hart' ? TUNE.keeperBreak : TUNE.breakTime;
  actor.flash = 1;
  actor.ring.visible = false;
  actor.lane.visible = false;
  hooks.onBreak(actor);
  hooks.sparks(actor.x, actor.r + 0.2, actor.z, 12, '#ffe27a');
  return true;
}

export function applyDamageToActor(
  actor: Actor,
  damage: number,
  dirX: number,
  dirZ: number,
  actors: Actor[],
  spawned: Actor[],
  scene: THREE.Scene,
  selected: THREE.Object3D[],
  hooks: EnemyHooks,
  atmo: AtmosphereUniforms,
  sparkHex = '#fff3cf',
  poiseGain = 0,
  knockMul = 1,
): { killed: boolean; bossDead: boolean; broke: boolean } {
  if (!actor.alive || absorbNewFoeHit(actor, hooks)) return { killed: false, bossDead: false, broke: false };
  const stunBonus = actor.state === 'stunned' ? 2 : 1;
  actor.flash = 1;
  actor.hp -= damage * stunBonus;
  const knock = (actor.kind === 'boss' ? TUNE.bossKnock : TUNE.knockback) * knockMul;
  actor.vx += dirX * knock;
  actor.vz += dirZ * knock;
  const broke = addPoise(actor, poiseGain, hooks);
  hooks.sparks(actor.x, actor.r, actor.z, actor.kind === 'boss' ? 9 : 6, sparkHex);
  if (actor.kind === 'boss') hooks.onBossHit(Math.max(0, actor.hp / actor.maxHp));

  if (actor.hp <= 0) {
    if (isWildFoe(actor)) {
      hooks.onDie(actor);
      hooks.sparks(actor.x, actor.r + 0.2, actor.z, 14, sparkHex);
      beginWildDefeat(actor, scene, selected);
      return { killed: true, bossDead: false, broke };
    }
    if (actor.kind === 'slime' && actor.gen < 2 && living(actors).length + spawned.length < TUNE.slime.splitCap) {
      split(actor, scene, selected, spawned, hooks, atmo);
      return { killed: true, bossDead: false, broke };
    }
    const bossDead = actor.kind === 'boss';
    hooks.onDie(actor);
    hooks.sparks(actor.x, actor.r, actor.z, bossDead ? 20 : 12, sparkHex);
    removeActor(actor, scene, selected);
    return { killed: true, bossDead, broke };
  }
  return { killed: false, bossDead: false, broke };
}

function tunedHit(actor: Actor, hit: SwingHit): { damage: number; poise: number; knock: number } {
  let damage = hit.damage;
  let poise = hit.poise;
  const w = hit.weight;
  if (hit.marked) {
    poise *= 1.7;
    damage *= 1.15;
  }
  if (actor.kind === 'moth') {
    if (w === 'light' || w === 'dash') poise *= 1.65;
    if (w === 'heavy' || w === 'charged') poise *= 0.6;
  } else if (actor.kind === 'snapper') {
    if (w === 'light') {
      poise *= 0.35;
      damage *= 0.7;
    }
    if (w === 'heavy' || w === 'charged' || w === 'upper') poise *= 1.85;
  } else if (actor.kind === 'wisp') {
    if (w === 'glide' || w === 'light') poise *= 1.7;
    if (w === 'heavy' || w === 'charged') poise *= 0.55;
  } else if (actor.kind === 'keeper') {
    if (w === 'heavy' || w === 'charged') poise *= 1.35;
  } else if (actor.kind === 'beetle') {
    if (w === 'heavy' || w === 'charged' || w === 'dash') poise *= 1.5;
  } else if (actor.kind === 'lurker' && hit.finisher) {
    poise *= 1.4;
  } else if (actor.kind === 'toad') {
    if (w === 'light') {
      poise *= 0.4;
      damage *= 0.75;
    }
    if (w === 'heavy' || w === 'charged' || w === 'upper') poise *= 1.7;
  } else if (actor.kind === 'hare') {
    if (w === 'heavy' || w === 'charged') poise *= 1.4;
  } else if (actor.kind === 'hart') {
    if (w === 'heavy' || w === 'charged') poise *= 1.35;
  } else if (actor.kind === 'newt' && (w === 'light' || w === 'dash')) {
    poise *= 1.25;
  }
  return { damage, poise, knock: hit.knock };
}

export function updateEnemies(
  actors: Actor[],
  projectiles: Projectile[],
  player: Player,
  walls: readonly AABB[],
  blocks: readonly Circle[],
  dt: number,
  blocking: boolean,
  scene: THREE.Scene,
  selected: THREE.Object3D[],
  hooks: EnemyHooks,
  hitsIn: readonly SwingHit[],
  build: BuildState,
  atmo: AtmosphereUniforms,
  iFrameMul: number,
  swingActive: boolean,
): { playerHit: boolean; bossDead: boolean; spawned: Actor[]; kills: number; breaks: number } {
  const spawned: Actor[] = [];
  let playerHit = false;
  let bossDead = false;
  let kills = 0;
  let breaks = 0;
  const byId = new Map(actors.map((a) => [a.id, a]));
  const newFoeCtx = { actors, projectiles, player, walls, blocks, blocking, scene, hooks, iFrameMul, spawnProjectile, strike };

  // Apply melee hits + Charm status & synergy procs
  for (const hit of hitsIn) {
    const actor = byId.get(hit.id);
    if (!actor || !actor.alive || absorbNewFoeHit(actor, hooks)) continue;

    // Sunfire Edge ignite + Steam Burst duo synergy
    if (build.has('sunfire')) {
      if (build.hasSynergy('steam_burst') && actor.chillTimer > 0) {
        actor.chillTimer = 0;
        hooks.onSteamBurst(actor.x, actor.z);
        hooks.ring(actor.x, actor.z, 2.8, '#ffb4dc', 0.36);
        hooks.sparks(actor.x, 0.7, actor.z, 14, '#ffb4dc');
        const res = applyDamageToActor(actor, 3, hit.dirX, hit.dirZ, actors, spawned, scene, selected, hooks, atmo, '#ffb4dc');
        if (res.killed) kills++;
        if (res.bossDead) bossDead = true;
      } else {
        actor.burnTimer = 3.2;
      }
    }

    const tuned = tunedHit(actor, hit);
    const res = applyDamageToActor(
      actor,
      tuned.damage,
      hit.dirX,
      hit.dirZ,
      actors,
      spawned,
      scene,
      selected,
      hooks,
      atmo,
      build.bladeColor(),
      tuned.poise,
      tuned.knock,
    );
    if (res.killed) kills++;
    if (res.bossDead) bossDead = true;
    if (res.broke) breaks++;

    // Storm Crest chains on a string finisher (LLL, tail, launcher, charged, glide, uppercut).
    if (build.has('storm') && hit.finisher && !hit.isDashStrike) {
      const chainRes = triggerChainLightning(actor.x, actor.z, actor.id, actors, spawned, scene, selected, hooks, atmo, 3);
      kills += chainRes.kills;
      if (chainRes.bossDead) bossDead = true;
    }
  }

  // Update projectiles (enemy spore orbs + friendly deflected/whirlwind waves)
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.mesh.position.set(p.x, 0.56, p.z);
    p.mesh.rotation.y += dt * 7;
    p.mesh.rotation.x += dt * 4;

    let remove = p.life <= 0 || hits(p.x, p.z, p.r * 0.7, walls, blocks);

    if (!remove && !p.friendly && player.state !== 'dead') {
      const dx = p.x - player.x;
      const dz = p.z - player.z;
      const d = Math.hypot(dx, dz);

      // Deflect enemy orb with active sword swing!
      if (swingActive && d < 1.85) {
        p.friendly = true;
        p.vx = -p.vx * 1.45;
        p.vz = -p.vz * 1.45;
        p.damage = 2;
        p.life = 2.0;
        hooks.onDeflect(p.x, p.z);
        hooks.sparks(p.x, 0.6, p.z, 8, '#9effd8');
      } else if (d < p.r + TUNE.playerRadius) {
        const blk = checkBlock(player, p.x, p.z, blocking);
        if (blk === 'parry') {
          p.friendly = true;
          p.vx = -p.vx * 1.6;
          p.vz = -p.vz * 1.6;
          p.damage = 3;
          p.life = 2.2;
          hooks.onParry(p.x, p.z);
        } else if (blk === 'block') {
          hooks.onBlock();
          hooks.sparks(p.x, 0.6, p.z, 6, '#b6eeff');
          remove = true;
        } else {
          const len = d || 1;
          if (player.iframes > 0) continue;
          const damage = scaledPlayerDamage(p.damage);
          if (damage <= 0) {
            remove = true;
          } else {
            const landed = hurtPlayer(player, damage, -dx / len, -dz / len, false, iFrameMul);
            if (landed) {
              playerHit = true;
              hooks.onPlayerDamage?.(damage);
              hooks.sparks(player.x, 0.6, player.z, 7, '#ff72c4');
              remove = true;
            }
          }
        }
      }
    } else if (!remove && p.friendly) {
      for (const a of actors) {
        if (!a.alive || !canDamageNewFoe(a)) continue;
        if (Math.hypot(p.x - a.x, p.z - a.z) < p.r + a.r) {
          const len = Math.hypot(p.vx, p.vz) || 1;
          const res = applyDamageToActor(
            a,
            p.damage,
            p.vx / len,
            p.vz / len,
            actors,
            spawned,
            scene,
            selected,
            hooks,
            atmo,
            p.colorHex,
          );
          if (res.killed) kills++;
          if (res.bossDead) bossDead = true;
          remove = true;
          break;
        }
      }
    }

    if (remove) {
      scene.remove(p.mesh);
      projectiles.splice(i, 1);
    }
  }

  // Update each living enemy
  const alive = actors.filter((a) => a.alive);
  for (const actor of alive) {
    if (!actor.alive) continue;
    actor.age += dt;
    updateFoeShield(actor, dt);
    ensurePoise(actor);
    if (actor.state !== 'stunned' && actor.poise > 0) {
      actor.poiseIdle += dt;
      if (actor.poiseIdle > 0.55) actor.poise = Math.max(0, actor.poise - TUNE.poiseDecay * dt);
    }
    actor.grace = Math.max(0, actor.grace - dt);
    actor.flash = Math.max(0, actor.flash - dt * 3.5);
    actor.flashU.value = actor.flash;

    // Burn & Chill status ticks
    if (actor.chillTimer > 0) actor.chillTimer = Math.max(0, actor.chillTimer - dt);
    if (actor.burnTimer > 0) {
      actor.burnTimer = Math.max(0, actor.burnTimer - dt);
      actor.burnTick += dt;
      if (actor.burnTick >= 0.85) {
        actor.burnTick = 0;
        const res = applyDamageToActor(actor, 1, 0, 0, actors, spawned, scene, selected, hooks, atmo, '#ff8a4c');
        if (res.killed) {
          kills++;
          if (res.bossDead) bossDead = true;
          continue;
        }
      }
    }

    // Visual status tint
    if (actor.state === 'stunned') {
      actor.statusTintU.value.set('#ffe27a');
      actor.statusMixU.value = 0.45;
    } else if (actor.burnTimer > 0) {
      actor.statusTintU.value.set('#ff8844');
      actor.statusMixU.value = 0.42;
    } else if (actor.chillTimer > 0) {
      actor.statusTintU.value.set('#7be2ff');
      actor.statusMixU.value = 0.45;
    } else if (actor.elite) {
      actor.statusTintU.value.set('#ffd76a');
      actor.statusMixU.value = 0.34;
    } else {
      actor.statusMixU.value = 0;
    }

    const slowMul = actor.chillTimer > 0 ? 0.56 : 1;
    if (actor.kind === 'thornling') {
      actor.vx = 0;
      actor.vz = 0;
    } else {
      const damp = Math.exp(-TUNE.knockDecay * dt);
      const moved = slide(actor.x, actor.z, actor.r * 0.85, actor.vx * dt, actor.vz * dt, walls, blocks);
      actor.x = moved.x;
      actor.z = moved.z;
      actor.vx *= damp;
      actor.vz *= damp;
    }

    if (player.state === 'dead') {
      actor.state = 'idle';
      actor.ring.visible = false;
      actor.lane.visible = false;
    } else if (actor.state === 'stunned') {
      actor.ring.visible = false;
      actor.lane.visible = false;
      actor.stateT += dt;
      const stunFor = actor.stunFor > 0 ? actor.stunFor : TUNE.beetle.stunTime;
      if (actor.stateT >= stunFor) {
        actor.state = 'chase';
        actor.stateT = 0;
        actor.stunFor = 0;
      }
    } else if (isNewFoe(actor)) {
      const hit = updateNewFoe(actor, dt * slowMul, newFoeCtx);
      playerHit = playerHit || hit;
    } else if (isWildFoe(actor)) {
      const hit = updateWildFoe(actor, dt * slowMul, newFoeCtx);
      playerHit = playerHit || hit;
    } else if (actor.kind === 'boss') {
      const hit = updateBoss(actor, projectiles, player, walls, blocks, dt * slowMul, blocking, scene, selected, spawned, hooks, atmo, iFrameMul);
      playerHit = playerHit || hit;
    } else if (actor.kind === 'beetle') {
      const hit = updateBeetle(actor, player, walls, blocks, dt * slowMul, blocking, hooks, iFrameMul);
      playerHit = playerHit || hit;
    } else if (actor.kind === 'sprite') {
      updateSprite(actor, projectiles, player, walls, blocks, dt * slowMul, scene);
    } else if (actor.kind === 'lurker') {
      const hit = updateLurker(actor, player, walls, blocks, dt * slowMul, blocking, hooks, iFrameMul);
      playerHit = playerHit || hit;
    } else if (actor.kind === 'moth') {
      const hit = updateMoth(actor, player, walls, blocks, dt * slowMul, blocking, hooks, iFrameMul);
      playerHit = playerHit || hit;
    } else if (actor.kind === 'snapper') {
      const hit = updateSnapper(actor, player, dt * slowMul, hooks, iFrameMul);
      playerHit = playerHit || hit;
    } else if (actor.kind === 'wisp') {
      const hit = updateWisp(actor, player, dt * slowMul, hooks, iFrameMul);
      playerHit = playerHit || hit;
    } else if (actor.kind === 'keeper') {
      const hit = updateKeeper(actor, player, dt * slowMul, hooks, iFrameMul);
      playerHit = playerHit || hit;
    } else {
      const hit = updateSlime(actor, player, walls, blocks, dt * slowMul, blocking, hooks, iFrameMul);
      playerHit = playerHit || hit;
    }

    if (actor.kind !== 'thornling') separate(actor, alive, walls, blocks);
    poseActor(actor);
    if (actor.alive && canDamageNewFoe(actor) && actor.poise > 0.25 && actor.state !== 'telegraph' && actor.state !== 'stunned') {
      actor.ring.visible = true;
      actor.ring.position.set(actor.x, 0.05, actor.z);
      actor.ring.scale.setScalar(actor.r + 0.28);
      actor.ringFill.value = actor.poise / Math.max(0.01, actor.poiseMax);
    }
  }

  tickWildDefeats(dt);
  return { playerHit, bossDead, spawned, kills, breaks };
}

export function triggerChainLightning(
  originX: number,
  originZ: number,
  skipId: number,
  actors: Actor[],
  spawned: Actor[],
  scene: THREE.Scene,
  selected: THREE.Object3D[],
  hooks: EnemyHooks,
  atmo: AtmosphereUniforms,
  maxTargets: number,
): { kills: number; bossDead: boolean } {
  const candidates = actors
    .filter((a) => a.alive && a.id !== skipId && Math.hypot(a.x - originX, a.z - originZ) < 6.8)
    .sort((a, b) => Math.hypot(a.x - originX, a.z - originZ) - Math.hypot(b.x - originX, b.z - originZ))
    .slice(0, maxTargets);

  let kills = 0;
  let bossDead = false;
  let px = originX;
  let pz = originZ;
  for (const target of candidates) {
    hooks.onLightning(px, pz, target.x, target.z);
    const res = applyDamageToActor(target, 1, 0, 0, actors, spawned, scene, selected, hooks, atmo, '#d8b0ff');
    if (res.killed) kills++;
    if (res.bossDead) bossDead = true;
    px = target.x;
    pz = target.z;
  }
  return { kills, bossDead };
}

function split(
  actor: Actor,
  scene: THREE.Scene,
  selected: THREE.Object3D[],
  spawned: Actor[],
  hooks: EnemyHooks,
  atmo: AtmosphereUniforms,
): void {
  const side = actor.id % 2 === 0 ? 1 : -1;
  const px = -Math.sin(actor.yaw) * side;
  const pz = Math.cos(actor.yaw) * side;
  for (const sign of [-1, 1]) {
    const child = spawnSlime(scene, selected, actor.x + px * sign * 0.45, actor.z + pz * sign * 0.45, actor.gen + 1, atmo);
    child.vx = px * sign * 2.2;
    child.vz = pz * sign * 2.2;
    child.grace = 0.36;
    spawned.push(child);
  }
  hooks.onSplit(actor.x, actor.z);
  removeActor(actor, scene, selected);
}

function placeRing(actor: Actor, radius: number, fill: number): void {
  actor.ring.visible = true;
  actor.ring.position.set(actor.lane.position.x || actor.x, 0.06, actor.lane.position.z || actor.z);
  actor.ring.scale.setScalar(radius);
  actor.ringFill.value = fill;
}

function updateMoth(
  actor: Actor,
  player: Player,
  walls: readonly AABB[],
  blocks: readonly Circle[],
  dt: number,
  blocking: boolean,
  hooks: EnemyHooks,
  iFrameMul: number,
): boolean {
  const dx = player.x - actor.x;
  const dz = player.z - actor.z;
  const dist = Math.hypot(dx, dz);
  actor.yaw = Math.atan2(dx, dz);
  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.ring.visible = false;
    if (dist < TUNE.moth.aggro) actor.aggro = true;
    if (!actor.aggro) return false;
    if (dist > 1.6) {
      const step = slide(actor.x, actor.z, actor.r, (dx / dist) * 2.4 * dt, (dz / dist) * 2.4 * dt, walls, blocks);
      actor.x = step.x;
      actor.z = step.z;
    }
    actor.stateT += dt;
    if (dist < 3.4 && actor.stateT > 0.45) {
      actor.state = 'telegraph';
      actor.stateT = 0;
      actor.struck = false;
      actor.lane.position.set(actor.x, 0.06, actor.z);
    }
    return false;
  }
  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    placeRing(actor, 0.9, actor.stateT / teleSeconds(TUNE.moth.telegraph));
    if (actor.stateT >= teleSeconds(TUNE.moth.telegraph)) {
      actor.state = 'attack';
      actor.stateT = 0;
      hooks.sparks(actor.x, 0.8, actor.z, 6, '#ffe7a0');
    }
    return false;
  }
  if (actor.state === 'attack') {
    actor.stateT += dt;
    actor.ring.visible = false;
    const step = slide(
      actor.x,
      actor.z,
      actor.r,
      Math.sin(actor.yaw) * TUNE.moth.diveSpeed * dt,
      Math.cos(actor.yaw) * TUNE.moth.diveSpeed * dt,
      walls,
      blocks,
    );
    actor.x = step.x;
    actor.z = step.z;
    const hit = touchPlayer(actor, player, blocking, TUNE.moth.damage, hooks, walls, blocks, iFrameMul);
    if (actor.stateT >= TUNE.moth.dive) {
      actor.state = 'recover';
      actor.stateT = 0;
    }
    return hit;
  }
  actor.stateT += dt;
  if (actor.stateT >= TUNE.moth.recover) {
    actor.state = 'chase';
    actor.stateT = 0;
  }
  return false;
}

function updateSnapper(
  actor: Actor,
  player: Player,
  dt: number,
  hooks: EnemyHooks,
  iFrameMul: number,
): boolean {
  const dist = Math.hypot(player.x - actor.x, player.z - actor.z);
  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.ring.visible = false;
    if (dist < TUNE.snapper.aggro) {
      actor.aggro = true;
      actor.state = 'telegraph';
      actor.stateT = 0;
      actor.struck = false;
      actor.lane.position.set(player.x, 0.06, player.z);
    }
    return false;
  }
  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    placeRing(actor, TUNE.snapper.burst, actor.stateT / teleSeconds(TUNE.snapper.telegraph));
    if (actor.stateT >= teleSeconds(TUNE.snapper.telegraph)) {
      actor.state = 'attack';
      actor.stateT = 0;
      hooks.sparks(actor.lane.position.x, 0.3, actor.lane.position.z, 8, '#e7a15a');
    }
    return false;
  }
  if (actor.state === 'attack') {
    actor.ring.visible = false;
    const d = Math.hypot(player.x - actor.lane.position.x, player.z - actor.lane.position.z);
    let hit = false;
    if (!actor.struck && d < TUNE.snapper.burst) {
      actor.struck = true;
      const dx = player.x - actor.x;
      const dz = player.z - actor.z;
      const len = Math.hypot(dx, dz) || 1;
      hit = strike(actor, player, false, TUNE.snapper.damage, hooks, iFrameMul);
      void len;
    }
    actor.state = 'recover';
    actor.stateT = 0;
    return hit;
  }
  actor.stateT += dt;
  if (actor.stateT >= TUNE.snapper.recover) {
    actor.state = 'idle';
    actor.stateT = 0;
  }
  return false;
}

function updateWisp(
  actor: Actor,
  player: Player,
  dt: number,
  hooks: EnemyHooks,
  iFrameMul: number,
): boolean {
  const dx = player.x - actor.x;
  const dz = player.z - actor.z;
  const dist = Math.hypot(dx, dz) || 1;
  actor.yaw = Math.atan2(dx, dz);
  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.lane.visible = false;
    if (dist < TUNE.wisp.aggro) actor.aggro = true;
    if (!actor.aggro) return false;
    actor.stateT += dt;
    if (dist < TUNE.wisp.reach + 0.4 && actor.stateT > 0.35) {
      actor.state = 'telegraph';
      actor.stateT = 0;
      actor.struck = false;
    }
    return false;
  }
  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    const grow = 0.4 + (actor.stateT / teleSeconds(TUNE.wisp.telegraph)) * TUNE.wisp.reach;
    actor.lane.visible = true;
    actor.lane.scale.set(1, grow, 1);
    actor.lane.position.set(actor.x + Math.sin(actor.yaw) * grow * 0.5, 0.07, actor.z + Math.cos(actor.yaw) * grow * 0.5);
    actor.lane.rotation.z = -actor.yaw;
    if (actor.stateT >= teleSeconds(TUNE.wisp.telegraph)) {
      actor.state = 'attack';
      actor.stateT = 0;
      actor.lane.visible = false;
    }
    return false;
  }
  if (actor.state === 'attack') {
    const nx = dx / dist;
    const nz = dz / dist;
    const dot = Math.sin(actor.yaw) * nx + Math.cos(actor.yaw) * nz;
    let hit = false;
    if (!actor.struck && player.state !== 'glide' && dist < TUNE.wisp.reach && dot > 0.72) {
      actor.struck = true;
      player.vx += Math.sin(actor.yaw) * 9;
      player.vz += Math.cos(actor.yaw) * 9;
      hit = strike(actor, player, false, TUNE.wisp.damage, hooks, iFrameMul);
      hooks.sparks(player.x, 0.6, player.z, 6, '#bff7ff');
    } else if (player.state === 'glide') {
      hooks.sparks(actor.x, 0.8, actor.z, 4, '#e7fff8');
    }
    actor.state = 'recover';
    actor.stateT = 0;
    return hit;
  }
  actor.stateT += dt;
  if (actor.stateT >= 0.55) {
    actor.state = 'chase';
    actor.stateT = 0;
  }
  return false;
}

function updateKeeper(
  actor: Actor,
  player: Player,
  dt: number,
  hooks: EnemyHooks,
  iFrameMul: number,
): boolean {
  const dx = player.x - actor.x;
  const dz = player.z - actor.z;
  const dist = Math.hypot(dx, dz);
  if (dist < TUNE.keeper.aggro) actor.aggro = true;
  if (!actor.aggro) return false;
  const fast = actor.hp < actor.maxHp * 0.5;
  if (!actor.phase2 && fast) {
    actor.phase2 = true;
    hooks.onRoar(actor.x, actor.z);
  }
  const tell = teleSeconds(TUNE.keeper.telegraph) * (fast ? 0.8 : 1);
  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.ring.visible = false;
    actor.stateT += dt;
    if (dist < 5.5 && actor.stateT > 0.4) {
      actor.state = 'telegraph';
      actor.stateT = 0;
      actor.struck = false;
      actor.lane.position.set(actor.x, 0.06, actor.z);
    }
    return false;
  }
  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    placeRing(actor, TUNE.keeper.slam, actor.stateT / tell);
    if (player.sightHeld && actor.stateT > tell * 0.35) {
      actor.state = 'stunned';
      actor.stateT = 0;
      actor.stunFor = TUNE.keeperBreak;
      actor.poise = 0;
      actor.ring.visible = false;
      hooks.onBreak(actor);
      hooks.sparks(actor.x, 1.1, actor.z, 10, '#fff1c4');
      return false;
    }
    if (actor.stateT >= tell) {
      actor.state = 'attack';
      actor.stateT = 0;
      actor.ring.visible = false;
    }
    return false;
  }
  if (actor.state === 'attack') {
    const d = Math.hypot(player.x - actor.x, player.z - actor.z);
    let hit = false;
    if (!actor.struck && d < TUNE.keeper.slam) {
      actor.struck = true;
      hit = strike(actor, player, false, TUNE.keeper.damage, hooks, iFrameMul);
      hooks.sparks(actor.x, 0.4, actor.z, 8, '#c9b6ff');
    }
    actor.state = 'recover';
    actor.stateT = 0;
    return hit;
  }
  actor.stateT += dt;
  if (actor.stateT >= 0.7) {
    actor.state = 'chase';
    actor.stateT = 0;
  }
  return false;
}

function updateLurker(
  actor: Actor,
  player: Player,
  walls: readonly AABB[],
  blocks: readonly Circle[],
  dt: number,
  blocking: boolean,
  hooks: EnemyHooks,
  iFrameMul: number,
): boolean {
  const dx = player.x - actor.x;
  const dz = player.z - actor.z;
  const dist = Math.hypot(dx, dz) || 1;
  if (dist < TUNE.lurker.aggro && player.z > 16) actor.aggro = true;
  actor.ring.visible = actor.state === 'telegraph';

  if (!actor.aggro || player.state === 'dead') {
    actor.state = 'idle';
    actor.ring.visible = false;
    return false;
  }

  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.yaw = Math.atan2(dx, dz);
    const step = slide(actor.x, actor.z, actor.r * 0.85, (dx / dist) * 1.55 * dt, (dz / dist) * 1.55 * dt, walls, blocks);
    actor.x = step.x;
    actor.z = step.z;
    actor.state = 'chase';
    const inReach = dist < TUNE.lurker.reach + actor.r + TUNE.playerRadius;
    const clear = !lineBlocked(actor.x, actor.z, player.x, player.z, walls, blocks);
    if (inReach && clear) {
      actor.state = 'telegraph';
      actor.stateT = 0;
      actor.struck = false;
    }
    return false;
  }

  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    actor.yaw = Math.atan2(dx, dz);
    actor.ringFill.value = Math.min(1, actor.stateT / teleSeconds(TUNE.lurker.telegraph));
    actor.ring.scale.setScalar(actor.r + 1.15);
    if (actor.stateT >= teleSeconds(TUNE.lurker.telegraph)) {
      actor.state = 'attack';
      actor.stateT = 0;
      actor.struck = false;
    }
    return false;
  }

  if (actor.state === 'attack') {
    actor.stateT += dt;
    const step = slide(
      actor.x,
      actor.z,
      actor.r * 0.85,
      Math.sin(actor.yaw) * TUNE.lurker.lungeSpeed * dt,
      Math.cos(actor.yaw) * TUNE.lurker.lungeSpeed * dt,
      walls,
      blocks,
    );
    actor.x = step.x;
    actor.z = step.z;
    const hit = touchPlayer(actor, player, blocking, TUNE.lurker.damage, hooks, walls, blocks, iFrameMul);
    if (actor.stateT >= TUNE.lurker.lunge) {
      actor.state = 'recover';
      actor.stateT = 0;
    }
    return hit;
  }

  actor.stateT += dt;
  if (actor.stateT >= TUNE.lurker.recover) actor.state = 'chase';
  return false;
}

function updateSlime(
  actor: Actor,
  player: Player,
  walls: readonly AABB[],
  blocks: readonly Circle[],
  dt: number,
  blocking: boolean,
  hooks: EnemyHooks,
  iFrameMul: number,
): boolean {
  const dx = player.x - actor.x;
  const dz = player.z - actor.z;
  const dist = Math.hypot(dx, dz) || 1;
  if (dist < TUNE.slime.aggro) actor.aggro = true;
  const speed = TUNE.slime.speed[actor.gen];
  actor.ring.visible = actor.state === 'telegraph';

  if (!actor.aggro || player.state === 'dead') {
    actor.state = 'idle';
    return false;
  }

  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.yaw = Math.atan2(dx, dz);
    const step = slide(actor.x, actor.z, actor.r * 0.85, (dx / dist) * speed * dt, (dz / dist) * speed * dt, walls, blocks);
    actor.x = step.x;
    actor.z = step.z;
    actor.state = 'chase';
    const inReach = dist < TUNE.slime.reach + actor.r + TUNE.playerRadius;
    const clear = !lineBlocked(actor.x, actor.z, player.x, player.z, walls, blocks);
    if (inReach && clear) {
      actor.state = 'telegraph';
      actor.stateT = 0;
    }
    return false;
  }

  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    actor.yaw = Math.atan2(dx, dz);
    actor.ringFill.value = Math.min(1, actor.stateT / teleSeconds(TUNE.slime.telegraph));
    actor.ring.scale.setScalar(actor.r + 0.85);
    if (actor.stateT >= teleSeconds(TUNE.slime.telegraph)) {
      actor.state = 'attack';
      actor.stateT = 0;
      actor.struck = false;
    }
    return false;
  }

  if (actor.state === 'attack') {
    actor.stateT += dt;
    const step = slide(
      actor.x,
      actor.z,
      actor.r * 0.85,
      Math.sin(actor.yaw) * TUNE.slime.lungeSpeed * dt,
      Math.cos(actor.yaw) * TUNE.slime.lungeSpeed * dt,
      walls,
      blocks,
    );
    actor.x = step.x;
    actor.z = step.z;
    const hit = touchPlayer(actor, player, blocking, 1, hooks, walls, blocks, iFrameMul);
    if (actor.stateT >= TUNE.slime.lunge) {
      actor.state = 'recover';
      actor.stateT = 0;
    }
    return hit;
  }

  actor.stateT += dt;
  if (actor.stateT >= TUNE.slime.recover) actor.state = 'chase';
  return false;
}

function updateBeetle(
  actor: Actor,
  player: Player,
  walls: readonly AABB[],
  blocks: readonly Circle[],
  dt: number,
  blocking: boolean,
  hooks: EnemyHooks,
  iFrameMul: number,
): boolean {
  const dx = player.x - actor.x;
  const dz = player.z - actor.z;
  const dist = Math.hypot(dx, dz) || 1;
  if (dist < TUNE.beetle.aggro) actor.aggro = true;
  actor.ring.visible = false;
  actor.lane.visible = actor.state === 'telegraph';

  if (!actor.aggro) return false;

  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.yaw = Math.atan2(dx, dz);
    const step = slide(actor.x, actor.z, actor.r * 0.85, (dx / dist) * TUNE.beetle.speed * dt, (dz / dist) * TUNE.beetle.speed * dt, walls, blocks);
    actor.x = step.x;
    actor.z = step.z;
    actor.state = 'chase';
    if (dist < TUNE.beetle.reach && !lineBlocked(actor.x, actor.z, player.x, player.z, walls, blocks)) {
      actor.state = 'telegraph';
      actor.stateT = 0;
    }
    return false;
  }

  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    if (actor.stateT < teleSeconds(TUNE.beetle.telegraph) * 0.72) {
      actor.yaw = Math.atan2(dx, dz);
    }
    const grow = Math.max(0.1, Math.min(1, actor.stateT / teleSeconds(TUNE.beetle.telegraph)));
    actor.lane.scale.set(1, 1, grow);
    actor.lane.position.set(actor.x, 0, actor.z);
    actor.lane.rotation.y = actor.yaw;
    if (actor.stateT >= teleSeconds(TUNE.beetle.telegraph)) {
      actor.state = 'attack';
      actor.stateT = 0;
      actor.struck = false;
      actor.lane.visible = false;
    }
    return false;
  }

  if (actor.state === 'attack') {
    actor.stateT += dt;
    const vx = Math.sin(actor.yaw) * TUNE.beetle.chargeSpeed * dt;
    const vz = Math.cos(actor.yaw) * TUNE.beetle.chargeSpeed * dt;
    const nextX = actor.x + vx;
    const nextZ = actor.z + vz;
    if (hits(nextX, nextZ, actor.r * 0.9, walls, blocks)) {
      // Wall crash -> flipped stunned!
      actor.state = 'stunned';
      actor.stateT = 0;
      actor.vx = -Math.sin(actor.yaw) * 3.5;
      actor.vz = -Math.cos(actor.yaw) * 3.5;
      hooks.onStun(actor);
      hooks.sparks(actor.x, 0.5, actor.z, 10, '#ffe27a');
      return false;
    }
    const step = slide(actor.x, actor.z, actor.r * 0.9, vx, vz, walls, blocks);
    actor.x = step.x;
    actor.z = step.z;
    const hit = touchPlayer(actor, player, blocking, TUNE.beetle.damage, hooks, walls, blocks, iFrameMul);
    if (actor.stateT >= TUNE.beetle.chargeTime) {
      actor.state = 'recover';
      actor.stateT = 0;
    }
    return hit;
  }

  actor.stateT += dt;
  if (actor.stateT >= TUNE.beetle.recover) actor.state = 'chase';
  return false;
}

function updateSprite(
  actor: Actor,
  projectiles: Projectile[],
  player: Player,
  walls: readonly AABB[],
  blocks: readonly Circle[],
  dt: number,
  scene: THREE.Scene,
): void {
  const dx = player.x - actor.x;
  const dz = player.z - actor.z;
  const dist = Math.hypot(dx, dz) || 1;
  if (dist < TUNE.sprite.aggro) actor.aggro = true;
  actor.ring.visible = actor.state === 'telegraph';

  if (!actor.aggro) return;

  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.yaw = Math.atan2(dx, dz);
    // Strafe & keep preferred firing distance
    let mx = 0;
    let mz = 0;
    if (dist < TUNE.sprite.preferredDist - 1.2) {
      mx = -(dx / dist);
      mz = -(dz / dist);
    } else if (dist > TUNE.sprite.preferredDist + 1.5) {
      mx = dx / dist;
      mz = dz / dist;
    } else {
      const side = actor.id % 2 === 0 ? 1 : -1;
      mx = (-dz / dist) * side * 0.7;
      mz = (dx / dist) * side * 0.7;
    }
    const step = slide(actor.x, actor.z, actor.r * 0.85, mx * TUNE.sprite.speed * dt, mz * TUNE.sprite.speed * dt, walls, blocks);
    actor.x = step.x;
    actor.z = step.z;
    actor.state = 'chase';
    actor.stateT += dt;
    if (actor.stateT >= 0.7 && dist < TUNE.sprite.aggro && !lineBlocked(actor.x, actor.z, player.x, player.z, walls, blocks)) {
      actor.state = 'telegraph';
      actor.stateT = 0;
    }
    return;
  }

  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    actor.yaw = Math.atan2(dx, dz);
    actor.ringFill.value = Math.min(1, actor.stateT / teleSeconds(TUNE.sprite.telegraph));
    actor.ring.scale.setScalar(0.95);
    if (actor.stateT >= teleSeconds(TUNE.sprite.telegraph)) {
      spawnProjectile(scene, projectiles, {
        x: actor.x + Math.sin(actor.yaw) * 0.5,
        z: actor.z + Math.cos(actor.yaw) * 0.5,
        vx: Math.sin(actor.yaw) * TUNE.sprite.orbSpeed,
        vz: Math.cos(actor.yaw) * TUNE.sprite.orbSpeed,
        friendly: false,
        damage: TUNE.sprite.orbDamage,
        colorHex: '#ff72c4',
      });
      actor.state = 'recover';
      actor.stateT = 0;
    }
    return;
  }

  actor.stateT += dt;
  if (actor.stateT >= TUNE.sprite.recover) {
    actor.state = 'chase';
    actor.stateT = 0;
  }
}

function updateBoss(
  actor: Actor,
  projectiles: Projectile[],
  player: Player,
  walls: readonly AABB[],
  blocks: readonly Circle[],
  dt: number,
  blocking: boolean,
  scene: THREE.Scene,
  selected: THREE.Object3D[],
  spawned: Actor[],
  hooks: EnemyHooks,
  atmo: AtmosphereUniforms,
  iFrameMul: number,
): boolean {
  const dx = player.x - actor.x;
  const dz = player.z - actor.z;
  const inArena = player.z < -12.2;
  if (inArena && !actor.aggro) {
    actor.aggro = true;
    hooks.onRoar(actor.x, actor.z);
  }
  if (!actor.aggro) {
    actor.ring.visible = false;
    actor.lane.visible = false;
    return false;
  }

  if (!actor.phase2 && actor.hp <= actor.maxHp * 0.55) {
    actor.phase2 = true;
    if (!actor.summoned) {
      actor.summoned = true;
      for (const sign of [-1, 1]) {
        const child = spawnSlime(scene, selected, actor.x + sign * 1.6, actor.z + 0.9, 2, atmo);
        child.grace = 0.45;
        spawned.push(child);
      }
      hooks.onSplit(actor.x, actor.z);
      hooks.ring(actor.x, actor.z, 4.2, '#f4b6c8', 0.48);
    }
  }

  const fast = actor.phase2 ? 0.84 : 1;
  actor.ring.visible = false;
  actor.lane.visible = false;

  if (actor.state === 'idle') {
    actor.pattern = 'slam';
    actor.state = 'telegraph';
    actor.stateT = 0;
    actor.yaw = Math.atan2(dx, dz);
    return false;
  }

  if (actor.state === 'chase') {
    if (actor.pattern === 'slam') actor.pattern = 'charge';
    else if (actor.pattern === 'charge') actor.pattern = actor.phase2 ? 'volley' : 'slam';
    else actor.pattern = 'slam';
    actor.state = 'telegraph';
    actor.stateT = 0;
    actor.yaw = Math.atan2(dx, dz);
    return false;
  }

  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    actor.yaw = Math.atan2(player.x - actor.x, player.z - actor.z);
    if (actor.pattern === 'slam') {
      const tell = teleSeconds(TUNE.boss.slamTell) * fast;
      actor.ring.visible = true;
      actor.ringFill.value = Math.min(1, actor.stateT / tell);
      const radius = actor.phase2 ? TUNE.boss.slamRadius + 0.35 : TUNE.boss.slamRadius;
      actor.ring.scale.setScalar(radius);
      if (actor.stateT >= tell) {
        actor.state = 'attack';
        actor.stateT = 0;
        hooks.ring(actor.x, actor.z, radius, '#ff8e7a', 0.35);
        const d = Math.hypot(player.x - actor.x, player.z - actor.z);
        if (d < radius + TUNE.playerRadius * 0.4 && !lineBlocked(actor.x, actor.z, player.x, player.z, walls, blocks)) {
          return strike(actor, player, blocking, TUNE.boss.slamDamage, hooks, iFrameMul);
        }
      }
    } else if (actor.pattern === 'charge') {
      const tell = teleSeconds(TUNE.boss.chargeTell) * fast;
      actor.lane.visible = true;
      const grow = Math.max(0.08, Math.min(1, actor.stateT / tell));
      actor.lane.scale.set(1, 1, grow);
      actor.lane.position.set(actor.x, 0, actor.z);
      actor.lane.rotation.y = actor.yaw;
      if (actor.stateT >= tell) {
        actor.state = 'attack';
        actor.stateT = 0;
        actor.struck = false;
        actor.lane.visible = false;
      }
    } else {
      // Phase 2 Spore Volley (3 deflectable orbs)
      const tell = teleSeconds(TUNE.boss.volleyTell) * fast;
      actor.ring.visible = true;
      actor.ringFill.value = Math.min(1, actor.stateT / tell);
      actor.ring.scale.setScalar(1.9);
      if (actor.stateT >= tell) {
        for (const spread of [-0.36, 0, 0.36]) {
          const ang = actor.yaw + spread;
          spawnProjectile(scene, projectiles, {
            x: actor.x + Math.sin(ang) * 1.1,
            z: actor.z + Math.cos(ang) * 1.1,
            vx: Math.sin(ang) * (TUNE.sprite.orbSpeed * 0.95),
            vz: Math.cos(ang) * (TUNE.sprite.orbSpeed * 0.95),
            r: 0.32,
            friendly: false,
            damage: 1,
            colorHex: '#f490d8',
          });
        }
        actor.state = 'recover';
        actor.stateT = 0;
      }
    }
    return false;
  }

  if (actor.state === 'attack') {
    actor.stateT += dt;
    if (actor.pattern === 'charge') {
      const step = slide(
        actor.x,
        actor.z,
        actor.r * 0.9,
        Math.sin(actor.yaw) * TUNE.boss.chargeSpeed * dt,
        Math.cos(actor.yaw) * TUNE.boss.chargeSpeed * dt,
        walls,
        blocks,
      );
      actor.x = step.x;
      actor.z = step.z;
      const hit = touchPlayer(actor, player, blocking, TUNE.boss.chargeDamage, hooks, walls, blocks, iFrameMul);
      if (actor.stateT >= TUNE.boss.chargeTime) {
        actor.state = 'recover';
        actor.stateT = 0;
      }
      clampArena(actor);
      return hit;
    }
    if (actor.stateT >= 0.14) {
      actor.state = 'recover';
      actor.stateT = 0;
    }
    return false;
  }

  actor.stateT += dt;
  if (actor.stateT >= TUNE.boss.recover * fast) actor.state = 'chase';
  clampArena(actor);
  return false;
}

function strike(
  actor: Actor,
  player: Player,
  blocking: boolean,
  damage: number,
  hooks: EnemyHooks,
  iFrameMul: number,
): boolean {
  actor.struck = true;
  const dx = player.x - actor.x;
  const dz = player.z - actor.z;
  const len = Math.hypot(dx, dz) || 1;
  const blk = checkBlock(player, actor.x, actor.z, blocking);
  if (blk === 'parry') {
    actor.vx = (-dx / len) * 6.5;
    actor.vz = (-dz / len) * 6.5;
    if (actor.kind === 'beetle') {
      actor.state = 'stunned';
      actor.stateT = 0;
      actor.stunFor = TUNE.beetle.stunTime;
      hooks.onStun(actor);
    }
    addPoise(actor, TUNE.poiseParry, hooks);
    hooks.onParry(player.x, player.z, actor);
    return false;
  }
  if (blk === 'block') {
    addPoise(actor, TUNE.poiseBlock, hooks);
    hooks.onBlock();
    hooks.sparks(player.x, 0.6, player.z, 5, '#b6eeff');
    return false;
  }
  if (player.state === 'dead' || player.iframes > 0) return false;
  const scaled = scaledPlayerDamage(damage);
  if (scaled <= 0) return false;
  const landed = hurtPlayer(player, scaled, dx / len, dz / len, false, iFrameMul);
  if (landed) {
    hooks.onPlayerDamage?.(scaled);
    hooks.sparks(player.x, 0.7, player.z, 8, '#ff7d6b');
  }
  return landed;
}

function touchPlayer(
  actor: Actor,
  player: Player,
  blocking: boolean,
  damage: number,
  hooks: EnemyHooks,
  walls: readonly AABB[],
  blocks: readonly Circle[],
  iFrameMul: number,
): boolean {
  if (actor.struck) return false;
  if (lineBlocked(actor.x, actor.z, player.x, player.z, walls, blocks)) return false;
  const dx = player.x - actor.x;
  const dz = player.z - actor.z;
  const reach = actor.r + TUNE.playerRadius * 0.85;
  if (dx * dx + dz * dz > reach * reach) return false;
  return strike(actor, player, blocking, damage, hooks, iFrameMul);
}

function clampArena(actor: Actor): void {
  actor.x = THREE.MathUtils.clamp(actor.x, -6.5, 6.5);
  actor.z = THREE.MathUtils.clamp(actor.z, -21.4, -13.1);
}

function separate(actor: Actor, others: readonly Actor[], walls: readonly AABB[], blocks: readonly Circle[]): void {
  for (const other of others) {
    if (other === actor || !other.alive) continue;
    const dx = actor.x - other.x;
    const dz = actor.z - other.z;
    const min = (actor.r + other.r) * 0.78;
    const d2 = dx * dx + dz * dz;
    if (d2 > 0.0001 && d2 < min * min) {
      const d = Math.sqrt(d2);
      const push = (min - d) * 0.35;
      const nx = actor.x + (dx / d) * push;
      const nz = actor.z + (dz / d) * push;
      if (!foeHits(nx, nz, actor.r * 0.7, walls, blocks)) {
        actor.x = nx;
        actor.z = nz;
      }
    }
  }
}

function poseActor(actor: Actor): void {
  const squash = actor.state === 'telegraph' ? 0.74 : actor.state === 'attack' ? 1.18 : 1;
  const bob = Math.sin(actor.age * (actor.kind === 'boss' ? 2.4 : actor.kind === 'sprite' ? 4.2 : 4.8)) * 0.065;

  if (isNewFoe(actor)) {
    animateNewFoe(actor, actor.age);
  } else if (isWildFoe(actor)) {
    animateWildFoe(actor);
  } else if (actor.kind === 'slime') {
    actor.body.scale.set(actor.r * (1.5 - squash * 0.5), actor.r * squash, actor.r);
    actor.body.position.y = actor.r * squash + bob;
  } else if (actor.kind === 'boss') {
    actor.body.scale.set(
      TUNE.boss.radius * 1.15 * (squash > 1 ? 0.92 : 1),
      TUNE.boss.radius * 0.95 * squash,
      TUNE.boss.radius * 1.15,
    );
    actor.body.position.y = actor.r * squash + bob;
  } else if (actor.kind === 'beetle') {
    // Flip beetle upside down and wobble when stunned!
    actor.body.rotation.z = actor.state === 'stunned' ? Math.PI + Math.sin(actor.age * 24) * 0.14 : 0;
    actor.body.position.y = actor.state === 'stunned' ? 0.78 : Math.abs(bob) * 0.6;
  } else if (actor.kind === 'moth') {
    actor.body.position.y = 0.15 + bob * 3;
    actor.body.rotation.z = Math.sin(actor.age * 8) * 0.2;
  } else if (actor.kind === 'snapper') {
    const rise = actor.state === 'telegraph' ? actor.stateT * 0.4 : actor.state === 'attack' ? 0.55 : 0.05;
    actor.body.position.y = rise;
    actor.body.scale.y = actor.state === 'attack' ? 1.4 : 0.7;
  } else if (actor.kind === 'wisp') {
    actor.body.position.y = 0.2 + bob * 2;
    actor.body.rotation.y = actor.age * 1.4;
  } else if (actor.kind === 'keeper') {
    actor.body.position.y = bob * 0.4;
    actor.body.scale.setScalar(actor.state === 'telegraph' ? 1.06 : 1);
  } else if (actor.kind === 'lurker') {
    const buried = actor.state === 'idle' || actor.state === 'chase';
    const rise = buried ? 0.16 : actor.state === 'telegraph' ? 0.42 + Math.min(1, actor.stateT / teleSeconds(TUNE.lurker.telegraph)) * 0.7 : 1.05;
    actor.body.position.y = (rise - 0.55) * 0.85;
    actor.body.rotation.z = actor.state === 'stunned' ? Math.sin(actor.age * 18) * 0.35 : 0;
  } else {
    // Hovering Spore Sprite
    actor.body.position.y = 0.25 + bob * 2.2;
    actor.body.rotation.z = Math.sin(actor.age * 2.8) * 0.08;
  }

  actor.root.position.set(actor.x, 0, actor.z);
  actor.root.rotation.y = actor.yaw;
  actor.ring.position.set(actor.x, 0.06, actor.z);
}

export function resetIdSequence(): void {
  nextId = 1;
}
