import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { lineBlocked, slide, wrapAngle, type AABB, type Circle } from './collision';
import { TUNE } from './tune';
import { shade, toonMaterial } from '../render/materials';

export interface Target {
  id: number;
  x: number;
  z: number;
  r: number;
  alive: boolean;
  grace: number;
  kind: 'slime' | 'boss' | 'beetle' | 'wisp';
}

export interface SwingHit {
  id: number;
  damage: number;
  dirX: number;
  dirZ: number;
}

export type PlayerState = 'free' | 'attack' | 'dodge' | 'dead';

export interface Player {
  x: number;
  z: number;
  yaw: number;
  hp: number;
  state: PlayerState;
  stateT: number;
  combo: number;
  comboQueue: boolean;
  iframes: number;
  flash: number;
  vx: number;
  vz: number;
  dodgeCd: number;
  attackYaw: number;
  dodgeX: number;
  dodgeZ: number;
  hitIds: Set<number>;
  root: THREE.Group;
  yawPivot: THREE.Group;
  sword: THREE.Group;
  shield: THREE.Mesh;
  swipe: THREE.Mesh;
  flashU: { value: number };
  age: number;
  legs: THREE.Mesh[];
  gait: number;
  speedMul: number;
  bonusDamage: number;
  maxHp: number;
}

export function createPlayer(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number): Player {
  const flashU = uniform(0);
  const fur = toonMaterial('#f29a4a', flashU);
  const belly = toonMaterial('#fff1dc', flashU);
  const ink = toonMaterial('#2c2430', flashU);
  const earIn = toonMaterial('#e07a6a', flashU);
  const blade = toonMaterial('#f4f0e6');
  const hilt = toonMaterial('#c9854a');

  const root = new THREE.Group();
  const yawPivot = new THREE.Group();
  root.add(yawPivot);

  const body = shade(new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), fur));
  body.scale.set(1, 0.82, 1.2);
  body.position.y = 0.4;
  const chest = shade(new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), belly));
  chest.scale.set(0.9, 0.7, 0.7);
  chest.position.set(0, 0.36, 0.16);
  const head = shade(new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), fur));
  head.position.set(0, 0.74, 0.28);
  const snout = shade(new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), belly));
  snout.scale.set(1, 0.8, 1.3);
  snout.position.set(0, 0.68, 0.48);
  const nose = shade(new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), ink));
  nose.position.set(0, 0.7, 0.58);
  const eyeGeo = new THREE.SphereGeometry(0.045, 8, 6);
  const eyeL = shade(new THREE.Mesh(eyeGeo, ink));
  const eyeR = shade(new THREE.Mesh(eyeGeo, ink));
  eyeL.position.set(-0.1, 0.8, 0.42);
  eyeR.position.set(0.1, 0.8, 0.42);
  const earGeo = new THREE.ConeGeometry(0.09, 0.28, 6);
  const earL = shade(new THREE.Mesh(earGeo, fur));
  const earR = shade(new THREE.Mesh(earGeo, fur));
  earL.position.set(-0.12, 0.98, 0.22);
  earR.position.set(0.12, 0.98, 0.22);
  earL.rotation.z = 0.25;
  earR.rotation.z = -0.25;
  const innerGeo = new THREE.ConeGeometry(0.045, 0.16, 5);
  const inL = shade(new THREE.Mesh(innerGeo, earIn));
  const inR = shade(new THREE.Mesh(innerGeo, earIn));
  inL.position.set(-0.12, 0.96, 0.26);
  inR.position.set(0.12, 0.96, 0.26);
  const tail = shade(new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), fur));
  tail.scale.set(1, 1, 1.7);
  tail.position.set(0, 0.48, -0.42);
  const tailTip = shade(new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), belly));
  tailTip.position.set(0, 0.52, -0.62);

  const legGeo = new THREE.BoxGeometry(0.08, 0.22, 0.08);
  legGeo.translate(0, -0.11, 0);
  const legs: THREE.Mesh[] = [];
  for (const [lx, ly, lz] of [
    [-0.12, 0.24, 0.16],
    [0.12, 0.24, 0.16],
    [-0.12, 0.22, -0.18],
    [0.12, 0.22, -0.18],
  ] as const) {
    const leg = shade(new THREE.Mesh(legGeo, fur));
    leg.position.set(lx, ly, lz);
    legs.push(leg);
  }

  const sword = new THREE.Group();
  const bladeMesh = shade(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.72), blade));
  bladeMesh.position.set(0.02, 0, 0.36);
  const guard = shade(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.08), hilt));
  const grip = shade(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.16), hilt));
  grip.position.z = -0.08;
  sword.add(bladeMesh, guard, grip);
  sword.position.set(0.22, 0.52, 0.2);

  const swipeMat = new THREE.MeshBasicNodeMaterial();
  swipeMat.transparent = true;
  swipeMat.depthWrite = false;
  swipeMat.opacity = 0.35;
  swipeMat.color = new THREE.Color('#fff4d4');
  const swipe = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), swipeMat);
  swipe.rotation.x = -Math.PI / 2;
  swipe.position.set(0, 0.08, 0.7);
  swipe.visible = false;
  sword.add(swipe);

  const shieldMat = new THREE.MeshBasicNodeMaterial();
  shieldMat.transparent = true;
  shieldMat.depthWrite = false;
  shieldMat.opacity = 0.0;
  shieldMat.color = new THREE.Color('#d7f4ff');
  const shield = new THREE.Mesh(new THREE.CircleGeometry(0.38, 16), shieldMat);
  shield.position.set(0, 0.55, 0.46);
  shield.visible = false;

  yawPivot.add(body, chest, head, snout, nose, eyeL, eyeR, earL, earR, inL, inR, tail, tailTip, sword, shield, ...legs);
  root.position.set(x, 0, z);
  scene.add(root);
  selected.push(root);

  return {
    x,
    z,
    yaw: Math.PI,
    hp: TUNE.maxHearts,
    maxHp: TUNE.maxHearts,
    state: 'free',
    stateT: 0,
    combo: 0,
    comboQueue: false,
    iframes: 0,
    flash: 0,
    vx: 0,
    vz: 0,
    dodgeCd: 0,
    attackYaw: Math.PI,
    dodgeX: 0,
    dodgeZ: -1,
    hitIds: new Set(),
    root,
    yawPivot,
    sword,
    shield,
    swipe,
    flashU,
    age: 0,
    legs,
    gait: 0,
    speedMul: 1,
    bonusDamage: 0,
  };
}

export function resetPlayer(player: Player, x: number, z: number): void {
  player.x = x;
  player.z = z;
  player.yaw = Math.PI;
  player.hp = player.maxHp;
  player.gait = 0;
  player.bonusDamage = 0;
  player.state = 'free';
  player.stateT = 0;
  player.combo = 0;
  player.comboQueue = false;
  player.iframes = 0;
  player.flash = 0;
  player.vx = 0;
  player.vz = 0;
  player.dodgeCd = 0;
  player.hitIds.clear();
  player.root.rotation.z = 0;
  player.root.visible = true;
  player.swipe.visible = false;
  player.shield.visible = false;
}

export interface PlayerInput {
  moveX: number;
  moveZ: number;
  aimX: number;
  aimZ: number;
  attack: boolean;
  attackHeld: boolean;
  dodge: boolean;
  block: boolean;
}

export interface PlayerStep {
  hits: SwingHit[];
  attacked: boolean;
  dodged: boolean;
}

/** Moves the fox and returns swings that connected this step. */
export function updatePlayer(
  player: Player,
  dt: number,
  input: PlayerInput,
  walls: readonly AABB[],
  blocks: readonly Circle[],
  targets: readonly Target[],
): PlayerStep {
  const hitsOut: SwingHit[] = [];
  let attacked = false;
  let dodged = false;
  if (player.state === 'dead') {
    player.root.rotation.z = THREE.MathUtils.damp(player.root.rotation.z, 1.15, 6, dt);
    sync(player);
    return { hits: hitsOut, attacked, dodged };
  }

  player.age += dt;
  player.gait = 0;
  player.iframes = Math.max(0, player.iframes - dt);
  player.flash = Math.max(0, player.flash - dt * 3.2);
  player.dodgeCd = Math.max(0, player.dodgeCd - dt);
  player.flashU.value = player.flash;

  const aimLen = Math.hypot(input.aimX, input.aimZ);
  if (player.state !== 'dodge' && player.state !== 'attack' && aimLen > 0.2) {
    player.yaw = Math.atan2(input.aimX, input.aimZ);
  }

  if (player.state === 'dodge') {
    player.stateT += dt;
    const moved = slide(player.x, player.z, TUNE.playerRadius, player.dodgeX * TUNE.rollSpeed * dt, player.dodgeZ * TUNE.rollSpeed * dt, walls, blocks);
    player.x = moved.x;
    player.z = moved.z;
    if (player.stateT >= TUNE.rollTime) player.state = 'free';
  } else if (player.state === 'attack') {
    const spec = TUNE.attacks[player.combo];
    player.stateT += dt;
    const u = player.stateT / spec.time;
    drift(player, input.moveX, input.moveZ, TUNE.playerSpeed * TUNE.attackMove * dt, walls, blocks);
    if (u >= spec.active[0] && u <= spec.active[1]) {
      collectHits(player, targets, spec.range, spec.arc, spec.damage, walls, blocks, hitsOut);
    }
    if ((input.attack || input.attackHeld) && u >= TUNE.comboQueueStart) player.comboQueue = true;
    if (input.dodge && u >= TUNE.dodgeCancel && player.dodgeCd <= 0) {
      beginDodge(player, input);
      dodged = true;
    } else if (player.stateT >= spec.time) {
      if (player.comboQueue) {
        player.combo = (player.combo + 1) % TUNE.attacks.length;
        beginAttack(player);
        attacked = true;
      } else {
        player.combo = 0;
        player.comboQueue = false;
        player.state = 'free';
        player.stateT = 0;
      }
    }
  } else {
    if (input.dodge && player.dodgeCd <= 0) {
      beginDodge(player, input);
      dodged = true;
    } else if (input.attack || input.attackHeld) {
      beginAttack(player);
      attacked = true;
    }
    else {
      const speed = (input.block ? TUNE.playerSpeed * TUNE.blockMove : TUNE.playerSpeed) * player.speedMul;
      const moving = Math.hypot(input.moveX, input.moveZ) > 0.08;
      if (moving) player.gait = input.block || player.speedMul < 0.95 ? 7.5 : 13;
      drift(player, input.moveX, input.moveZ, speed * dt, walls, blocks);
    }
  }

  knock(player, dt, walls, blocks);
  pose(player, input.block && player.state === 'free');
  sync(player);
  return { hits: hitsOut, attacked, dodged };
}

export function hurtPlayer(player: Player, damage: number, dirX: number, dirZ: number, blocked: boolean): boolean {
  if (player.state === 'dead' || player.iframes > 0) return false;
  if (blocked) return false;
  player.hp -= damage;
  player.iframes = TUNE.hurtIFrames;
  player.flash = 1;
  player.vx = dirX * 7;
  player.vz = dirZ * 7;
  if (player.state === 'attack') {
    player.state = 'free';
    player.combo = 0;
    player.comboQueue = false;
  }
  if (player.hp <= 0) {
    player.hp = 0;
    player.state = 'dead';
  }
  return true;
}

export function isBlocking(player: Player, fromX: number, fromZ: number, blocking: boolean): boolean {
  if (!blocking || player.state !== 'free') return false;
  const fx = Math.sin(player.yaw);
  const fz = Math.cos(player.yaw);
  const dx = fromX - player.x;
  const dz = fromZ - player.z;
  const len = Math.hypot(dx, dz) || 1;
  return fx * (dx / len) + fz * (dz / len) > 0.25;
}

function beginAttack(player: Player): void {
  player.state = 'attack';
  player.stateT = 0;
  player.comboQueue = false;
  player.attackYaw = player.yaw;
  player.hitIds.clear();
}

function beginDodge(player: Player, input: PlayerInput): void {
  const len = Math.hypot(input.moveX, input.moveZ);
  if (len > 0.1) {
    player.dodgeX = input.moveX / len;
    player.dodgeZ = input.moveZ / len;
  } else {
    player.dodgeX = Math.sin(player.yaw);
    player.dodgeZ = Math.cos(player.yaw);
  }
  player.yaw = Math.atan2(player.dodgeX, player.dodgeZ);
  player.state = 'dodge';
  player.stateT = 0;
  player.dodgeCd = TUNE.rollCooldown;
  player.iframes = Math.max(player.iframes, TUNE.rollIFrames);
  player.combo = 0;
  player.comboQueue = false;
  player.vx = 0;
  player.vz = 0;
}

function drift(player: Player, mx: number, mz: number, scale: number, walls: readonly AABB[], blocks: readonly Circle[]): void {
  const len = Math.hypot(mx, mz);
  if (len < 0.01 || scale <= 0) return;
  const moved = slide(player.x, player.z, TUNE.playerRadius, (mx / len) * scale, (mz / len) * scale, walls, blocks);
  player.x = moved.x;
  player.z = moved.z;
}

function knock(player: Player, dt: number, walls: readonly AABB[], blocks: readonly Circle[]): void {
  if (player.vx === 0 && player.vz === 0) return;
  const moved = slide(player.x, player.z, TUNE.playerRadius, player.vx * dt, player.vz * dt, walls, blocks);
  player.x = moved.x;
  player.z = moved.z;
  const damp = Math.exp(-TUNE.knockDecay * dt);
  player.vx *= damp;
  player.vz *= damp;
  if (Math.hypot(player.vx, player.vz) < 0.05) {
    player.vx = 0;
    player.vz = 0;
  }
}

function collectHits(
  player: Player,
  targets: readonly Target[],
  range: number,
  arc: number,
  damage: number,
  walls: readonly AABB[],
  blocks: readonly Circle[],
  out: SwingHit[],
): void {
  const fx = Math.sin(player.attackYaw);
  const fz = Math.cos(player.attackYaw);
  for (const target of targets) {
    if (!target.alive || target.grace > 0 || player.hitIds.has(target.id)) continue;
    const dx = target.x - player.x;
    const dz = target.z - player.z;
    const dist = Math.hypot(dx, dz);
    if (dist > range + target.r) continue;
    if (lineBlocked(player.x, player.z, target.x, target.z, walls, blocks)) continue;
    const ang = Math.atan2(dx, dz);
    if (Math.abs(wrapAngle(ang - player.attackYaw)) > arc * 0.5) continue;
    player.hitIds.add(target.id);
    const len = dist || 1;
    out.push({
      id: target.id,
      damage: damage + player.bonusDamage,
      dirX: dist === 0 ? fx : dx / len,
      dirZ: dist === 0 ? fz : dz / len,
    });
  }
}

function pose(player: Player, blocking: boolean): void {
  const spec = TUNE.attacks[player.combo] ?? TUNE.attacks[0];
  if (player.state === 'attack') {
    const u = Math.min(1, player.stateT / spec.time);
    const swing = u < 0.5 ? u * 2 : 1 - (u - 0.5) * 2;
    const side = player.combo % 2 === 0 ? 1 : -1;
    const spin = player.combo === 2 ? u * Math.PI * 2 : side * (-0.9 + 1.8 * swing);
    player.sword.rotation.y = spin;
    player.swipe.visible = u >= spec.active[0] && u <= spec.active[1];
    player.swipe.rotation.z = spin;
  } else {
    player.sword.rotation.y = 0.15;
    player.swipe.visible = false;
  }
  const amp = player.gait <= 0 ? 0 : player.gait > 10 ? 0.95 : 0.55;
  player.legs.forEach((leg, i) => {
    const phase = i === 0 || i === 3 ? 0 : Math.PI;
    leg.rotation.x = Math.sin(player.age * Math.max(player.gait, 1) + phase) * amp;
  });
  player.shield.visible = blocking;
  const mat = player.shield.material as THREE.MeshBasicNodeMaterial;
  mat.opacity = blocking ? 0.45 : 0;
  if (player.state === 'dodge') {
    const u = player.stateT / TUNE.rollTime;
    player.yawPivot.rotation.x = Math.sin(u * Math.PI) * 0.9;
    player.yawPivot.position.y = Math.sin(u * Math.PI) * 0.12;
  } else {
    player.yawPivot.rotation.x = 0;
    const bob = player.state === 'free' ? Math.sin(player.age * 9) * 0.04 : 0;
    player.yawPivot.position.y = bob;
  }
}

function sync(player: Player): void {
  player.root.position.set(player.x, 0, player.z);
  player.yawPivot.rotation.y = player.yaw;
}
