import * as THREE from 'three/webgpu';
import type { UniformNode } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { foeSlide as slide, hits, lineBlocked, type AABB, type Circle } from './collision';
import { foeSpec, type FoeSpec } from './bestiary';
import { emissiveCrystalMaterial, ringMaterial, shade, toonMaterial } from '../render/materials';
import type { AtmosphereUniforms } from '../render/moods';
import type { Actor, EnemyHooks, Projectile, spawnProjectile } from './enemies';
import type { Player } from './player';

export type NewFoeKind = 'thornling' | 'mole' | 'stag' | 'glowcap';

export interface NewFoeContext {
  actors: Actor[];
  projectiles: Projectile[];
  player: Player;
  walls: readonly AABB[];
  blocks: readonly Circle[];
  blocking: boolean;
  scene: THREE.Scene;
  hooks: EnemyHooks;
  iFrameMul: number;
  spawnProjectile: typeof spawnProjectile;
  strike: (actor: Actor, player: Player, blocking: boolean, damage: number, hooks: EnemyHooks, iFrameMul: number) => boolean;
}

interface FoeRig {
  kind: NewFoeKind;
  spec: FoeSpec;
  x: number;
  z: number;
  root: THREE.Group;
  body: THREE.Group;
  flashU: UniformNode<'float', number>;
  statusTintU: UniformNode<'color', THREE.Color>;
  statusMixU: UniformNode<'float', number>;
  ringFill: UniformNode<'float', number>;
}

interface FoeData {
  targetX: number;
  targetZ: number;
  targetLocked: boolean;
  shield: number;
  shieldT: number;
  bubble: THREE.Mesh | null;
  visual: THREE.Object3D | null;
  aux: THREE.Object3D | null;
}

const THORNLING_SPEC = foeSpec('thornling');
const MOLE_SPEC = foeSpec('mole');
const STAG_SPEC = foeSpec('stag');
const GLOWCAP_SPEC = foeSpec('glowcap');
const THORN_FAN = [-0.3, 0, 0.3] as const;
const ringGeometry = new THREE.CircleGeometry(1, 24);
const laneGeometry = new THREE.PlaneGeometry(1, 1);
laneGeometry.rotateX(-Math.PI / 2);
const thornBulbGeometry = new THREE.DodecahedronGeometry(0.46, 0);
const thornSpikeGeometry = new THREE.ConeGeometry(0.09, 0.55, 5);
const thornCoreGeometry = new THREE.OctahedronGeometry(0.18, 0);
const moleMoundGeometry = new THREE.SphereGeometry(0.55, 9, 5);
const moleBodyGeometry = new THREE.CapsuleGeometry(0.28, 0.42, 3, 6);
const moleSnoutGeometry = new THREE.ConeGeometry(0.18, 0.32, 6);
const eyeGeometry = new THREE.SphereGeometry(0.055, 5, 4);
const stagTorsoGeometry = new THREE.DodecahedronGeometry(0.55, 0);
const stagHeadGeometry = new THREE.DodecahedronGeometry(0.3, 0);
const stagLegGeometry = new THREE.CylinderGeometry(0.09, 0.12, 0.65, 5);
const stagAntlerGeometry = new THREE.ConeGeometry(0.07, 0.55, 5);
const glowStemGeometry = new THREE.CylinderGeometry(0.17, 0.23, 0.55, 7);
const glowCapGeometry = new THREE.SphereGeometry(0.52, 10, 5);
const glowSpotGeometry = new THREE.DodecahedronGeometry(0.07, 0);
const bubbleGeometry = new THREE.SphereGeometry(1, 12, 8);
const bubbleMaterial = new THREE.MeshStandardNodeMaterial({
  color: '#b9ffe2',
  emissive: '#58cfa8',
  emissiveIntensity: 0.65,
  transparent: true,
  opacity: 0.24,
  depthWrite: false,
  roughness: 0.35,
  metalness: 0,
  flatShading: true,
  side: THREE.DoubleSide,
});
const arrowShape = new THREE.Shape();
arrowShape.moveTo(-0.42, 0);
arrowShape.lineTo(0.42, 0);
arrowShape.lineTo(0.42, 4.7);
arrowShape.lineTo(0.85, 4.7);
arrowShape.lineTo(0, 6.1);
arrowShape.lineTo(-0.85, 4.7);
arrowShape.lineTo(-0.42, 4.7);
arrowShape.closePath();
const stagArrowGeometry = new THREE.ShapeGeometry(arrowShape);
stagArrowGeometry.rotateX(Math.PI / 2);
const states = new WeakMap<Actor, FoeData>();
let nextNewFoeId = 100000;
let currentTeleScale = 1;

export function setTeleScale(scale: number): void {
  currentTeleScale = Number.isFinite(scale) ? Math.min(4, Math.max(0.25, scale)) : 1;
}

function teleSeconds(base: number): number {
  return base * currentTeleScale;
}

function tintHex(spec: FoeSpec): string {
  return `#${spec.tint.toString(16).padStart(6, '0')}`;
}

function beginFoe(kind: NewFoeKind, x: number, z: number): FoeRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  root.position.set(x, 0, z);
  return {
    kind,
    spec: foeSpec(kind),
    x,
    z,
    root,
    body,
    flashU: uniform(0),
    statusTintU: uniform(new THREE.Color('#ff8a4c')),
    statusMixU: uniform(0),
    ringFill: uniform(0),
  };
}

function foeMaterial(hex: string, rig: FoeRig, atmo: AtmosphereUniforms, rim = 0.3): THREE.MeshToonNodeMaterial {
  const mat = toonMaterial(hex, {
    flash: rig.flashU,
    tint: rig.statusTintU,
    tintMix: rig.statusMixU,
    rim,
    atmo,
  });
  return mat;
}

function finishFoe(scene: THREE.Scene, selected: THREE.Object3D[], rig: FoeRig, atmo: AtmosphereUniforms): Actor {
  scene.add(rig.root);
  selected.push(rig.root);
  const ring = new THREE.Mesh(ringGeometry, ringMaterial(tintHex(rig.spec), rig.ringFill, atmo));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  ring.visible = false;
  ring.renderOrder = 2;
  scene.add(ring);
  let lane: THREE.Mesh;
  if (rig.kind === 'stag') {
    const laneMat = new THREE.MeshStandardNodeMaterial({
      color: '#e5ef9a',
      emissive: '#b7d968',
      emissiveIntensity: 1.1,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    lane = new THREE.Mesh(stagArrowGeometry, laneMat);
    lane.renderOrder = 2;
  } else {
    lane = new THREE.Mesh(laneGeometry, ring.material);
    lane.visible = false;
  }
  scene.add(lane);
  const pattern: Actor['pattern'] = rig.kind === 'thornling' ? 'volley' : rig.kind === 'stag' ? 'charge' : 'slam';
  const actor: Actor = {
    id: nextNewFoeId++,
    kind: rig.kind,
    gen: 0,
    x: rig.x,
    z: rig.z,
    vx: 0,
    vz: 0,
    hp: rig.spec.hp,
    maxHp: rig.spec.hp,
    yaw: 0,
    state: 'idle',
    stateT: 0,
    pattern,
    flash: 0,
    grace: 0.35,
    alive: true,
    r: rig.spec.radius,
    aggro: false,
    phase2: false,
    summoned: false,
    struck: false,
    burnTimer: 0,
    burnTick: 0,
    chillTimer: 0,
    poise: 0,
    poiseMax: rig.spec.poise,
    poiseIdle: 0,
    stunFor: 0,
    root: rig.root,
    body: rig.body,
    ring,
    ringFill: rig.ringFill,
    lane,
    flashU: rig.flashU,
    statusTintU: rig.statusTintU,
    statusMixU: rig.statusMixU,
    age: Math.random() * 4,
  };
  states.set(actor, {
    targetX: rig.x,
    targetZ: rig.z,
    targetLocked: false,
    shield: 0,
    shieldT: 0,
    bubble: null,
    visual: null,
    aux: null,
  });
  return actor;
}

function dataFor(actor: Actor): FoeData {
  const existing = states.get(actor);
  if (existing) return existing;
  const created: FoeData = {
    targetX: actor.x,
    targetZ: actor.z,
    targetLocked: false,
    shield: 0,
    shieldT: 0,
    bubble: null,
    visual: null,
    aux: null,
  };
  states.set(actor, created);
  return created;
}

export function isNewFoe(actor: Actor): boolean {
  return actor.kind === 'thornling' || actor.kind === 'mole' || actor.kind === 'stag' || actor.kind === 'glowcap';
}

export function canDamageNewFoe(actor: Actor): boolean {
  return actor.kind !== 'mole' || (actor.state !== 'idle' && actor.state !== 'chase' && actor.state !== 'telegraph');
}

export function absorbNewFoeHit(actor: Actor, hooks: EnemyHooks): boolean {
  if (!canDamageNewFoe(actor)) {
    hooks.sparks(actor.x, 0.18, actor.z, 4, '#c48a62');
    return true;
  }
  const data = states.get(actor);
  if (!data || data.shield <= 0 || data.shieldT <= 0) return false;
  data.shield = 0;
  data.shieldT = 0;
  if (data.bubble) data.bubble.visible = false;
  hooks.sparks(actor.x, actor.r + 0.3, actor.z, 8, '#b9ffe2');
  hooks.ring(actor.x, actor.z, actor.r + 0.55, '#b9ffe2', 0.25);
  return true;
}

export function updateFoeShield(actor: Actor, dt: number): void {
  const data = states.get(actor);
  if (!data || !data.bubble) return;
  if (data.shieldT > 0 && data.shield > 0) {
    data.shieldT = Math.max(0, data.shieldT - dt);
    data.bubble.visible = data.shieldT > 0;
    data.bubble.rotation.y += dt * 0.7;
    const pulse = 1 + Math.sin(actor.age * 4.5) * 0.035;
    data.bubble.scale.set(actor.r * 1.35 * pulse, actor.r * 1.55 * pulse, actor.r * 1.35 * pulse);
  } else {
    data.shield = 0;
    data.bubble.visible = false;
  }
}

export function removeNewFoe(actor: Actor): void {
  const data = states.get(actor);
  if (!data) return;
  if (data.bubble) actor.root.remove(data.bubble);
  states.delete(actor);
}

function shieldFoe(actor: Actor): void {
  const data = dataFor(actor);
  data.shield = 1;
  data.shieldT = 4.4;
  if (!data.bubble) {
    data.bubble = new THREE.Mesh(bubbleGeometry, bubbleMaterial);
    data.bubble.position.y = actor.r * 0.85 + 0.12;
    data.bubble.renderOrder = 3;
    actor.root.add(data.bubble);
  }
  data.bubble.visible = true;
}

export function spawnThornling(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number, atmo: AtmosphereUniforms): Actor {
  const rig = beginFoe('thornling', x, z);
  const hide = foeMaterial(tintHex(rig.spec), rig, atmo, 0.38);
  const thorn = foeMaterial('#56374c', rig, atmo, 0.24);
  const glow = emissiveCrystalMaterial('#ffd6a0', '#ff8066', 3.2);
  const bulb = shade(new THREE.Mesh(thornBulbGeometry, hide), false);
  bulb.position.y = 0.48;
  bulb.scale.y = 1.15;
  rig.body.add(bulb);
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const spike = shade(new THREE.Mesh(thornSpikeGeometry, thorn), false);
    spike.position.set(Math.sin(angle) * 0.34, 0.52, Math.cos(angle) * 0.34);
    spike.rotation.z = Math.sin(angle) * 0.85;
    spike.rotation.x = Math.cos(angle) * -0.85;
    rig.body.add(spike);
  }
  const core = new THREE.Mesh(thornCoreGeometry, glow);
  core.position.set(0, 0.55, 0.35);
  rig.body.add(core);
  const actor = finishFoe(scene, selected, rig, atmo);
  dataFor(actor).visual = core;
  return actor;
}

export function spawnMole(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number, atmo: AtmosphereUniforms): Actor {
  const rig = beginFoe('mole', x, z);
  const dirt = foeMaterial(tintHex(rig.spec), rig, atmo, 0.22);
  const fur = foeMaterial('#594336', rig, atmo, 0.28);
  const snoutMat = foeMaterial('#d89383', rig, atmo, 0.25);
  const mound = shade(new THREE.Mesh(moleMoundGeometry, dirt), false);
  mound.scale.set(1, 0.35, 1.15);
  mound.position.y = 0.12;
  const exposed = new THREE.Group();
  const bodyMesh = shade(new THREE.Mesh(moleBodyGeometry, fur), false);
  bodyMesh.position.y = 0.48;
  const snout = shade(new THREE.Mesh(moleSnoutGeometry, snoutMat), false);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, 0.5, 0.43);
  const eyeL = shade(new THREE.Mesh(eyeGeometry, snoutMat), false);
  const eyeR = eyeL.clone();
  eyeL.position.set(-0.13, 0.65, 0.27);
  eyeR.position.set(0.13, 0.65, 0.27);
  exposed.add(bodyMesh, snout, eyeL, eyeR);
  exposed.visible = false;
  rig.body.add(mound, exposed);
  const actor = finishFoe(scene, selected, rig, atmo);
  const data = dataFor(actor);
  data.visual = exposed;
  data.aux = mound;
  return actor;
}

export function spawnStag(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number, atmo: AtmosphereUniforms): Actor {
  const rig = beginFoe('stag', x, z);
  const hide = foeMaterial(tintHex(rig.spec), rig, atmo, 0.38);
  const antler = foeMaterial('#d8c99b', rig, atmo, 0.28);
  const torso = shade(new THREE.Mesh(stagTorsoGeometry, hide));
  torso.position.y = 0.82;
  torso.scale.set(1, 0.85, 1.35);
  const head = shade(new THREE.Mesh(stagHeadGeometry, hide));
  head.position.set(0, 1.08, 0.72);
  rig.body.add(torso, head);
  let frontLeg: THREE.Mesh | null = null;
  for (let i = 0; i < 4; i++) {
    const leg = shade(new THREE.Mesh(stagLegGeometry, hide));
    leg.position.set(i % 2 === 0 ? -0.28 : 0.28, 0.35, i < 2 ? 0.4 : -0.4);
    rig.body.add(leg);
    if (i === 0) frontLeg = leg;
  }
  for (const side of [-1, 1]) {
    const horn = shade(new THREE.Mesh(stagAntlerGeometry, antler));
    horn.position.set(side * 0.2, 1.47, 0.68);
    horn.rotation.z = side * -0.42;
    rig.body.add(horn);
  }
  const actor = finishFoe(scene, selected, rig, atmo);
  dataFor(actor).visual = frontLeg;
  return actor;
}

export function spawnGlowcap(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number, atmo: AtmosphereUniforms): Actor {
  const rig = beginFoe('glowcap', x, z);
  const capMat = foeMaterial(tintHex(rig.spec), rig, atmo, 0.45);
  const stemMat = foeMaterial('#d8d2b5', rig, atmo, 0.24);
  const spotMat = emissiveCrystalMaterial('#d9fff1', '#83f5ce', 2.8);
  const stem = shade(new THREE.Mesh(glowStemGeometry, stemMat), false);
  stem.position.y = 0.32;
  const cap = shade(new THREE.Mesh(glowCapGeometry, capMat), false);
  cap.position.y = 0.7;
  cap.scale.y = 0.52;
  rig.body.add(stem, cap);
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const spot = new THREE.Mesh(glowSpotGeometry, spotMat);
    spot.position.set(Math.sin(angle) * 0.3, 0.91, Math.cos(angle) * 0.3);
    rig.body.add(spot);
  }
  const actor = finishFoe(scene, selected, rig, atmo);
  dataFor(actor).visual = cap;
  return actor;
}

function updateThornling(actor: Actor, dt: number, ctx: NewFoeContext): boolean {
  const dx = ctx.player.x - actor.x;
  const dz = ctx.player.z - actor.z;
  const dist = Math.hypot(dx, dz);
  actor.yaw = Math.atan2(dx, dz);
  actor.lane.visible = false;
  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.ring.visible = false;
    if (dist < 8.5) actor.aggro = true;
    if (!actor.aggro) return false;
    actor.state = 'chase';
    actor.stateT += dt;
    if (actor.stateT > 0.65 && dist < 9 && !lineBlocked(actor.x, actor.z, ctx.player.x, ctx.player.z, ctx.walls, ctx.blocks)) {
      actor.state = 'telegraph';
      actor.stateT = 0;
    }
    return false;
  }
  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    const progress = Math.min(1, actor.stateT / teleSeconds(THORNLING_SPEC.teleSeconds));
    actor.ring.visible = true;
    actor.ring.scale.setScalar(0.72 + progress * 0.25);
    actor.ringFill.value = progress;
    if (actor.stateT >= teleSeconds(THORNLING_SPEC.teleSeconds)) {
      for (const spread of THORN_FAN) {
        const angle = actor.yaw + spread;
        ctx.spawnProjectile(ctx.scene, ctx.projectiles, {
          x: actor.x + Math.sin(angle) * 0.58,
          z: actor.z + Math.cos(angle) * 0.58,
          vx: Math.sin(angle) * 7.8,
          vz: Math.cos(angle) * 7.8,
          r: 0.17,
          friendly: false,
          damage: 1,
          life: 2.2,
          colorHex: '#ff9b6c',
        });
      }
      ctx.hooks.sparks(actor.x, 0.65, actor.z, 7, '#ff9b6c');
      actor.ring.visible = false;
      actor.state = 'recover';
      actor.stateT = 0;
    }
    return false;
  }
  actor.stateT += dt;
  if (actor.stateT >= 0.85) {
    actor.state = 'chase';
    actor.stateT = 0;
  }
  return false;
}

function updateMole(actor: Actor, dt: number, ctx: NewFoeContext): boolean {
  const data = dataFor(actor);
  const dx = ctx.player.x - actor.x;
  const dz = ctx.player.z - actor.z;
  const dist = Math.hypot(dx, dz);
  actor.lane.visible = false;
  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.ring.visible = false;
    if (dist < 7.2) actor.aggro = true;
    if (!actor.aggro) return false;
    actor.state = 'chase';
    if (!data.targetLocked) {
      data.targetX = ctx.player.x;
      data.targetZ = ctx.player.z;
      data.targetLocked = true;
      actor.stateT = 0;
    }
    actor.stateT += dt;
    const tx = data.targetX - actor.x;
    const tz = data.targetZ - actor.z;
    const targetDist = Math.hypot(tx, tz);
    actor.yaw = Math.atan2(tx, tz);
    const moved = slide(actor.x, actor.z, actor.r * 0.65, (tx / (targetDist || 1)) * 4.2 * dt, (tz / (targetDist || 1)) * 4.2 * dt, ctx.walls, ctx.blocks);
    actor.x = moved.x;
    actor.z = moved.z;
    if (targetDist < 0.22 || actor.stateT > 2.8) {
      actor.state = 'telegraph';
      actor.stateT = 0;
      actor.vx = 0;
      actor.vz = 0;
    }
    return false;
  }
  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    const progress = Math.min(1, actor.stateT / teleSeconds(MOLE_SPEC.teleSeconds));
    actor.ring.visible = true;
    actor.ring.scale.setScalar(0.2 + progress * 0.9);
    actor.ringFill.value = progress;
    if (actor.stateT >= teleSeconds(MOLE_SPEC.teleSeconds)) {
      actor.state = 'attack';
      actor.stateT = 0;
      actor.struck = false;
      actor.ring.visible = false;
    }
    return false;
  }
  if (actor.state === 'attack') {
    let hit = false;
    if (!actor.struck && Math.hypot(ctx.player.x - actor.x, ctx.player.z - actor.z) < 1.1) {
      hit = ctx.strike(actor, ctx.player, ctx.blocking, 1, ctx.hooks, ctx.iFrameMul);
    }
    actor.struck = true;
    ctx.hooks.sparks(actor.x, 0.35, actor.z, 10, '#c48a62');
    ctx.hooks.ring(actor.x, actor.z, 1.1, '#c48a62', 0.3);
    actor.state = 'stunned';
    actor.stateT = 0;
    actor.stunFor = 1.4;
    data.targetLocked = false;
    return hit;
  }
  actor.state = 'chase';
  actor.stateT = 0;
  data.targetLocked = false;
  return false;
}

function updateStag(actor: Actor, dt: number, ctx: NewFoeContext): boolean {
  const dx = ctx.player.x - actor.x;
  const dz = ctx.player.z - actor.z;
  const dist = Math.hypot(dx, dz) || 1;
  actor.ring.visible = false;
  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.lane.visible = false;
    if (dist < 8.5) actor.aggro = true;
    if (!actor.aggro) return false;
    actor.state = 'chase';
    actor.yaw = Math.atan2(dx, dz);
    const moved = slide(actor.x, actor.z, actor.r * 0.78, (dx / dist) * 1.65 * dt, (dz / dist) * 1.65 * dt, ctx.walls, ctx.blocks);
    actor.x = moved.x;
    actor.z = moved.z;
    actor.stateT += dt;
    if (actor.stateT > 0.45 && dist < 7.2 && !lineBlocked(actor.x, actor.z, ctx.player.x, ctx.player.z, ctx.walls, ctx.blocks)) {
      actor.state = 'telegraph';
      actor.stateT = 0;
      actor.vx = 0;
      actor.vz = 0;
    }
    return false;
  }
  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    if (actor.stateT < teleSeconds(STAG_SPEC.teleSeconds) * 0.65) actor.yaw = Math.atan2(dx, dz);
    const progress = Math.min(1, actor.stateT / teleSeconds(STAG_SPEC.teleSeconds));
    actor.lane.visible = true;
    actor.lane.position.set(actor.x, 0.07, actor.z);
    actor.lane.rotation.y = actor.yaw;
    actor.lane.scale.set(1, 1, Math.max(0.08, progress));
    if (actor.stateT >= teleSeconds(STAG_SPEC.teleSeconds)) {
      actor.state = 'attack';
      actor.stateT = 0;
      actor.struck = false;
      actor.lane.visible = false;
    }
    return false;
  }
  if (actor.state === 'attack') {
    actor.stateT += dt;
    const stepX = Math.sin(actor.yaw) * 13 * dt;
    const stepZ = Math.cos(actor.yaw) * 13 * dt;
    const nextX = actor.x + stepX;
    const nextZ = actor.z + stepZ;
    if (hits(nextX, nextZ, actor.r * 0.85, ctx.walls, ctx.blocks)) {
      actor.state = 'stunned';
      actor.stateT = 0;
      actor.stunFor = 1.5;
      actor.vx = -Math.sin(actor.yaw) * 2.5;
      actor.vz = -Math.cos(actor.yaw) * 2.5;
      ctx.hooks.onBreak(actor);
      ctx.hooks.sparks(actor.x, 0.85, actor.z, 12, '#ffe27a');
      return false;
    }
    const moved = slide(actor.x, actor.z, actor.r * 0.85, stepX, stepZ, ctx.walls, ctx.blocks);
    actor.x = moved.x;
    actor.z = moved.z;
    let hit = false;
    if (!actor.struck && Math.hypot(ctx.player.x - actor.x, ctx.player.z - actor.z) < actor.r + 0.48) {
      hit = ctx.strike(actor, ctx.player, ctx.blocking, 1, ctx.hooks, ctx.iFrameMul);
      if ((actor.state as string) === 'stunned') return hit;
    }
    if (actor.stateT >= 0.85) {
      actor.state = 'recover';
      actor.stateT = 0;
    }
    return hit;
  }
  actor.stateT += dt;
  if (actor.stateT >= 0.8) {
    actor.state = 'chase';
    actor.stateT = 0;
  }
  return false;
}

function updateGlowcap(actor: Actor, dt: number, ctx: NewFoeContext): boolean {
  actor.lane.visible = false;
  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.state = 'idle';
    actor.ring.visible = false;
    actor.stateT += dt;
    if (actor.stateT >= 3.45) {
      actor.state = 'telegraph';
      actor.stateT = 0;
    }
    return false;
  }
  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    const progress = Math.min(1, actor.stateT / teleSeconds(GLOWCAP_SPEC.teleSeconds));
    actor.ring.visible = true;
    actor.ring.scale.setScalar(0.6 + progress * 3.4);
    actor.ringFill.value = progress;
    if (actor.stateT >= teleSeconds(GLOWCAP_SPEC.teleSeconds)) {
      for (const target of ctx.actors) {
        if (!target.alive || target.id === actor.id) continue;
        if (Math.hypot(target.x - actor.x, target.z - actor.z) <= 4) shieldFoe(target);
      }
      ctx.hooks.ring(actor.x, actor.z, 4, '#a8ffd9', 0.55);
      ctx.hooks.sparks(actor.x, 0.8, actor.z, 8, '#b9ffe2');
      actor.ring.visible = false;
      actor.state = 'recover';
      actor.stateT = 0;
    }
    return false;
  }
  actor.stateT += dt;
  if (actor.stateT >= 0.25) {
    actor.state = 'idle';
    actor.stateT = 0;
  }
  return false;
}

export function updateNewFoe(actor: Actor, dt: number, ctx: NewFoeContext): boolean {
  if (actor.kind === 'thornling') return updateThornling(actor, dt, ctx);
  if (actor.kind === 'mole') return updateMole(actor, dt, ctx);
  if (actor.kind === 'stag') return updateStag(actor, dt, ctx);
  if (actor.kind === 'glowcap') return updateGlowcap(actor, dt, ctx);
  return false;
}

export function animateNewFoe(actor: Actor, t: number): void {
  const data = dataFor(actor);
  actor.body.position.set(0, 0, 0);
  actor.body.rotation.set(0, 0, 0);
  actor.body.scale.set(1, 1, 1);
  if (actor.kind === 'thornling') {
    const swell = actor.state === 'telegraph' ? Math.min(1, actor.stateT / teleSeconds(THORNLING_SPEC.teleSeconds)) : 0;
    actor.body.scale.set(1 + swell * 0.18, 1 + swell * 0.28, 1 + swell * 0.18);
    actor.body.position.y = Math.sin(t * 2.6) * 0.025;
    if (data.visual) {
      data.visual.rotation.y = t * 2.2;
      data.visual.scale.setScalar(0.75 + swell * 0.85 + Math.sin(t * 5) * 0.05);
    }
  } else if (actor.kind === 'mole') {
    const exposed = actor.state === 'attack' || actor.state === 'stunned' || actor.state === 'recover';
    if (data.visual) data.visual.visible = exposed;
    if (data.aux) data.aux.visible = !exposed;
    if (exposed) {
      actor.body.position.y = 0.08;
      actor.body.rotation.z = actor.state === 'stunned' ? Math.sin(t * 15) * 0.18 : 0;
    } else {
      actor.body.position.y = Math.sin(t * 8) * 0.025;
    }
  } else if (actor.kind === 'stag') {
    actor.body.position.y = Math.abs(Math.sin(t * 3.2)) * 0.035;
    if (actor.state === 'stunned') actor.body.rotation.z = Math.sin(t * 14) * 0.13;
    if (data.visual) {
      data.visual.rotation.x = actor.state === 'telegraph' ? -0.55 + Math.sin(actor.stateT * 20) * 0.45 : actor.state === 'attack' ? 0.25 : 0;
    }
  } else if (actor.kind === 'glowcap') {
    const charge = actor.state === 'telegraph' ? Math.min(1, actor.stateT / teleSeconds(GLOWCAP_SPEC.teleSeconds)) : 0;
    const pulse = actor.state === 'recover' ? Math.max(0, 1 - actor.stateT / 0.25) : 0;
    actor.body.scale.setScalar(1 + charge * 0.15 + pulse * 0.22 + Math.sin(t * 2.4) * 0.025);
    if (data.visual) data.visual.rotation.y = t * 0.45;
  }
}
