import * as THREE from 'three/webgpu';
import type { UniformNode } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { foeSlide as slide, lineBlocked } from './collision';
import { foeSpec, type FoeSpec } from './bestiary';
import { CONTENT_KINDS, type ContentKind } from './content';
import type { NewFoeContext } from './foes2';
import { emissiveCrystalMaterial, ringMaterial, shade, toonMaterial } from '../render/materials';
import type { AtmosphereUniforms } from '../render/moods';
import type { Actor } from './enemies';
import { removeActor } from './enemies';

const KINDS = new Set<string>(CONTENT_KINDS);
const ringGeometry = new THREE.CircleGeometry(1, 24);
const laneGeometry = new THREE.PlaneGeometry(1, 1);
laneGeometry.rotateX(-Math.PI / 2);

interface WildParts {
  homeX: number;
  homeZ: number;
  lockX: number;
  lockZ: number;
  locked: boolean;
  aux: THREE.Object3D | null;
  glow: THREE.Object3D | null;
}

interface WildRig {
  kind: ContentKind;
  spec: FoeSpec;
  root: THREE.Group;
  body: THREE.Group;
  flashU: UniformNode<'float', number>;
  statusTintU: UniformNode<'color', THREE.Color>;
  statusMixU: UniformNode<'float', number>;
  ringFill: UniformNode<'float', number>;
}

const parts = new WeakMap<Actor, WildParts>();
const dying: { actor: Actor; t: number; scene: THREE.Scene; selected: THREE.Object3D[] }[] = [];
let nextId = 200000;
let teleScale = 1;

export function setWildTeleScale(scale: number): void {
  teleScale = Number.isFinite(scale) ? Math.min(4, Math.max(0.25, scale)) : 1;
}

export function isContentKind(kind: string): kind is ContentKind {
  return KINDS.has(kind);
}

export function isWildFoe(actor: Actor): boolean {
  return isContentKind(actor.kind);
}

function tele(kind: ContentKind): number {
  return foeSpec(kind).teleSeconds * teleScale;
}

function hex(spec: FoeSpec): string {
  return `#${spec.tint.toString(16).padStart(6, '0')}`;
}

function dataFor(actor: Actor): WildParts {
  const found = parts.get(actor);
  if (found) return found;
  const created: WildParts = {
    homeX: actor.x,
    homeZ: actor.z,
    lockX: actor.x,
    lockZ: actor.z,
    locked: false,
    aux: null,
    glow: null,
  };
  parts.set(actor, created);
  return created;
}

function begin(kind: ContentKind, x: number, z: number): WildRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  root.position.set(x, 0, z);
  return {
    kind,
    spec: foeSpec(kind),
    root,
    body,
    flashU: uniform(0),
    statusTintU: uniform(new THREE.Color('#ff8a4c')),
    statusMixU: uniform(0),
    ringFill: uniform(0),
  };
}

function mat(hexColor: string, rig: WildRig, atmo: AtmosphereUniforms, rim = 0.28): THREE.MeshToonNodeMaterial {
  return toonMaterial(hexColor, {
    flash: rig.flashU,
    tint: rig.statusTintU,
    tintMix: rig.statusMixU,
    rim,
    atmo,
  });
}

function finish(scene: THREE.Scene, selected: THREE.Object3D[], rig: WildRig, atmo: AtmosphereUniforms, pattern: Actor['pattern']): Actor {
  scene.add(rig.root);
  selected.push(rig.root);
  const ring = new THREE.Mesh(ringGeometry, ringMaterial(hex(rig.spec), rig.ringFill, atmo));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  ring.visible = false;
  ring.renderOrder = 2;
  scene.add(ring);
  const lane = new THREE.Mesh(laneGeometry, ring.material);
  lane.visible = false;
  lane.renderOrder = 2;
  scene.add(lane);
  const actor: Actor = {
    id: nextId++,
    kind: rig.kind,
    gen: 0,
    x: rig.root.position.x,
    z: rig.root.position.z,
    vx: 0,
    vz: 0,
    hp: rig.spec.hp,
    maxHp: rig.spec.hp,
    yaw: 0,
    state: 'idle',
    stateT: 0,
    pattern,
    flash: 0,
    grace: 0.4,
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
  dataFor(actor);
  return actor;
}

function face(actor: Actor, x: number, z: number): number {
  const dx = x - actor.x;
  const dz = z - actor.z;
  const dist = Math.hypot(dx, dz) || 1;
  actor.yaw = Math.atan2(dx, dz);
  return dist;
}

function showRing(actor: Actor, radius: number, fill: number): void {
  actor.ring.visible = true;
  actor.ring.scale.setScalar(Math.max(0.2, radius));
  actor.ringFill.value = fill;
}

function showLane(actor: Actor, yaw: number, length: number, width: number): void {
  actor.lane.visible = true;
  actor.lane.position.set(actor.x + Math.sin(yaw) * length * 0.5, 0.05, actor.z + Math.cos(yaw) * length * 0.5);
  actor.lane.rotation.set(-Math.PI / 2, yaw, 0);
  actor.lane.scale.set(width, 1, length);
}

function chase(actor: Actor, dt: number, ctx: NewFoeContext, speed: number, aggro: number): number {
  const dist = face(actor, ctx.player.x, ctx.player.z);
  if (dist < aggro) actor.aggro = true;
  if (!actor.aggro || ctx.player.state === 'dead') return dist;
  const step = speed * dt;
  const moved = slide(actor.x, actor.z, actor.r * 0.72, Math.sin(actor.yaw) * step, Math.cos(actor.yaw) * step, ctx.walls, ctx.blocks);
  actor.x = moved.x;
  actor.z = moved.z;
  return dist;
}

function updateBumble(actor: Actor, dt: number, ctx: NewFoeContext): boolean {
  actor.lane.visible = false;
  const tell = tele('bumble');
  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.ring.visible = false;
    const dist = chase(actor, dt, ctx, 1.35, 7.2);
    actor.state = actor.aggro ? 'chase' : 'idle';
    actor.stateT += dt;
    if (actor.aggro && actor.stateT > 0.7 && dist < 3.4 && !lineBlocked(actor.x, actor.z, ctx.player.x, ctx.player.z, ctx.walls, ctx.blocks)) {
      actor.state = 'telegraph';
      actor.stateT = 0;
    }
    return false;
  }
  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    const u = Math.min(1, actor.stateT / tell);
    showRing(actor, 0.45 + u * 1.35, u);
    if (actor.stateT >= tell) {
      let hit = false;
      if (Math.hypot(ctx.player.x - actor.x, ctx.player.z - actor.z) < 1.7) {
        hit = ctx.strike(actor, ctx.player, ctx.blocking, 1, ctx.hooks, ctx.iFrameMul);
      }
      ctx.hooks.ring(actor.x, actor.z, 1.7, '#f6e7a4', 0.28);
      ctx.hooks.sparks(actor.x, 0.55, actor.z, 8, '#f6e7a4');
      actor.ring.visible = false;
      actor.state = 'recover';
      actor.stateT = 0;
      return hit;
    }
    return false;
  }
  actor.stateT += dt;
  if (actor.stateT >= 0.7) {
    actor.state = 'chase';
    actor.stateT = 0;
  }
  return false;
}

function updateToad(actor: Actor, dt: number, ctx: NewFoeContext): boolean {
  actor.lane.visible = false;
  const tell = tele('toad');
  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.ring.visible = false;
    const dist = chase(actor, dt, ctx, 1.15, 6.8);
    actor.state = actor.aggro ? 'chase' : 'idle';
    actor.stateT += dt;
    if (actor.aggro && actor.stateT > 0.85 && dist < 2.8) {
      actor.state = 'telegraph';
      actor.stateT = 0;
      actor.struck = false;
    }
    return false;
  }
  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    const u = Math.min(1, actor.stateT / tell);
    showRing(actor, 0.5 + u * 1.35, u);
    if (actor.stateT >= tell) {
      actor.state = 'attack';
      actor.stateT = 0;
    }
    return false;
  }
  if (actor.state === 'attack') {
    actor.stateT += dt;
    let hit = false;
    if (!actor.struck && actor.stateT > 0.08) {
      actor.struck = true;
      if (Math.hypot(ctx.player.x - actor.x, ctx.player.z - actor.z) < 1.75) {
        hit = ctx.strike(actor, ctx.player, ctx.blocking, 1, ctx.hooks, ctx.iFrameMul);
      }
      ctx.hooks.ring(actor.x, actor.z, 1.75, '#7d9a55', 0.32);
      ctx.hooks.sparks(actor.x, 0.3, actor.z, 10, '#c8e28a');
    }
    if (actor.stateT >= 0.28) {
      actor.ring.visible = false;
      actor.state = 'recover';
      actor.stateT = 0;
    }
    return hit;
  }
  actor.stateT += dt;
  if (actor.stateT >= 0.75) {
    actor.state = 'chase';
    actor.stateT = 0;
  }
  return false;
}

function updateNewt(actor: Actor, dt: number, ctx: NewFoeContext): boolean {
  const tell = tele('newt');
  const dist = face(actor, ctx.player.x, ctx.player.z);
  if (dist < 8.4) actor.aggro = true;
  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.ring.visible = false;
    actor.lane.visible = false;
    actor.state = actor.aggro ? 'chase' : 'idle';
    if (actor.aggro && ctx.player.state !== 'dead') {
      const tooClose = dist < 3.2;
      const dir = tooClose ? -1 : dist > 5.4 ? 1 : 0;
      const moved = slide(
        actor.x,
        actor.z,
        actor.r * 0.7,
        Math.sin(actor.yaw) * dir * 1.7 * dt,
        Math.cos(actor.yaw) * dir * 1.7 * dt,
        ctx.walls,
        ctx.blocks,
      );
      actor.x = moved.x;
      actor.z = moved.z;
    }
    actor.stateT += dt;
    const clear = !lineBlocked(actor.x, actor.z, ctx.player.x, ctx.player.z, ctx.walls, ctx.blocks);
    if (actor.aggro && actor.stateT > 0.55 && dist < 8 && dist > 1.6 && clear) {
      actor.state = 'telegraph';
      actor.stateT = 0;
      dataFor(actor).lockX = ctx.player.x;
      dataFor(actor).lockZ = ctx.player.z;
    }
    return false;
  }
  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    const data = dataFor(actor);
    const yaw = Math.atan2(data.lockX - actor.x, data.lockZ - actor.z);
    actor.yaw = yaw;
    const u = Math.min(1, actor.stateT / tell);
    showLane(actor, yaw, 1.2 + u * 4.2, 0.28);
    if (actor.stateT >= tell) {
      const angle = actor.yaw;
      ctx.spawnProjectile(ctx.scene, ctx.projectiles, {
        x: actor.x + Math.sin(angle) * 0.5,
        z: actor.z + Math.cos(angle) * 0.5,
        vx: Math.sin(angle) * 6.4,
        vz: Math.cos(angle) * 6.4,
        r: 0.18,
        friendly: false,
        damage: 1,
        life: 2.4,
        colorHex: '#ffb15a',
      });
      ctx.hooks.sparks(actor.x, 0.45, actor.z, 6, '#ffb15a');
      actor.lane.visible = false;
      actor.state = 'recover';
      actor.stateT = 0;
    }
    return false;
  }
  actor.lane.visible = false;
  actor.stateT += dt;
  if (actor.stateT >= 0.65) {
    actor.state = 'chase';
    actor.stateT = 0;
  }
  return false;
}

function updateHare(actor: Actor, dt: number, ctx: NewFoeContext): boolean {
  const tell = tele('hare');
  const data = dataFor(actor);
  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.ring.visible = false;
    actor.lane.visible = false;
    const dist = chase(actor, dt, ctx, 2.15, 7.6);
    actor.state = actor.aggro ? 'chase' : 'idle';
    actor.stateT += dt;
    if (actor.aggro && actor.stateT > 0.62 && dist < 6.2 && dist > 1.3) {
      data.lockX = ctx.player.x;
      data.lockZ = ctx.player.z;
      data.locked = true;
      actor.yaw = Math.atan2(data.lockX - actor.x, data.lockZ - actor.z);
      actor.state = 'telegraph';
      actor.stateT = 0;
      actor.struck = false;
    }
    return false;
  }
  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    const u = Math.min(1, actor.stateT / tell);
    showLane(actor, actor.yaw, 0.8 + u * 3.4, 0.42);
    if (actor.stateT >= tell) {
      actor.state = 'attack';
      actor.stateT = 0;
    }
    return false;
  }
  if (actor.state === 'attack') {
    actor.stateT += dt;
    const moved = slide(actor.x, actor.z, actor.r * 0.7, Math.sin(actor.yaw) * 11 * dt, Math.cos(actor.yaw) * 11 * dt, ctx.walls, ctx.blocks);
    actor.x = moved.x;
    actor.z = moved.z;
    let hit = false;
    if (!actor.struck && Math.hypot(ctx.player.x - actor.x, ctx.player.z - actor.z) < actor.r + 0.48) {
      actor.struck = true;
      hit = ctx.strike(actor, ctx.player, ctx.blocking, 1, ctx.hooks, ctx.iFrameMul);
    }
    showLane(actor, actor.yaw, 2.2, 0.36);
    if (actor.stateT >= 0.28) {
      actor.lane.visible = false;
      actor.state = 'recover';
      actor.stateT = 0;
    }
    return hit;
  }
  actor.lane.visible = false;
  actor.stateT += dt;
  if (actor.stateT >= 0.62) {
    actor.state = 'chase';
    actor.stateT = 0;
  }
  return false;
}

function updateCricket(actor: Actor, dt: number, ctx: NewFoeContext): boolean {
  actor.lane.visible = false;
  const tell = tele('cricket');
  const data = dataFor(actor);
  const dist = face(actor, ctx.player.x, ctx.player.z);
  if (dist < 7) actor.aggro = true;
  const homeDx = data.homeX - actor.x;
  const homeDz = data.homeZ - actor.z;
  if (Math.hypot(homeDx, homeDz) > 0.4) {
    const moved = slide(actor.x, actor.z, actor.r * 0.6, homeDx * dt * 0.8, homeDz * dt * 0.8, ctx.walls, ctx.blocks);
    actor.x = moved.x;
    actor.z = moved.z;
  }
  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.ring.visible = false;
    actor.state = actor.aggro ? 'chase' : 'idle';
    actor.stateT += dt;
    if (actor.aggro && actor.stateT > 0.9 && dist < 6.5) {
      actor.state = 'telegraph';
      actor.stateT = 0;
    }
    return false;
  }
  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    const u = Math.min(1, actor.stateT / tell);
    showRing(actor, 0.4 + u * 2.5, u);
    if (actor.stateT >= tell) {
      let hit = false;
      if (Math.hypot(ctx.player.x - actor.x, ctx.player.z - actor.z) < 2.7) {
        hit = ctx.strike(actor, ctx.player, ctx.blocking, 1, ctx.hooks, ctx.iFrameMul);
      }
      for (const other of ctx.actors) {
        if (other === actor || !other.alive || other.hp >= other.maxHp) continue;
        if (Math.hypot(other.x - actor.x, other.z - actor.z) < 4.2) other.hp = Math.min(other.maxHp, other.hp + 1);
      }
      ctx.hooks.ring(actor.x, actor.z, 2.7, '#c6f59a', 0.36);
      ctx.hooks.sparks(actor.x, 0.4, actor.z, 8, '#dfffb0');
      actor.ring.visible = false;
      actor.state = 'recover';
      actor.stateT = 0;
      return hit;
    }
    return false;
  }
  actor.stateT += dt;
  if (actor.stateT >= 0.85) {
    actor.state = 'idle';
    actor.stateT = 0;
  }
  return false;
}

function updateHart(actor: Actor, dt: number, ctx: NewFoeContext): boolean {
  const tell = tele('hart');
  const data = dataFor(actor);
  const dist = face(actor, ctx.player.x, ctx.player.z);
  if (dist < 8.2) actor.aggro = true;
  if (actor.hp <= actor.maxHp * 0.5) actor.phase2 = true;
  const homeDist = Math.hypot(actor.x - data.homeX, actor.z - data.homeZ);
  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.ring.visible = false;
    actor.lane.visible = false;
    actor.state = actor.aggro ? 'chase' : 'idle';
    if (actor.aggro && ctx.player.state !== 'dead') {
      const speed = homeDist > 7 ? 0 : dist > 2.2 ? 1.7 : 0.4;
      const moved = slide(actor.x, actor.z, actor.r * 0.8, Math.sin(actor.yaw) * speed * dt, Math.cos(actor.yaw) * speed * dt, ctx.walls, ctx.blocks);
      actor.x = moved.x;
      actor.z = moved.z;
    } else if (homeDist > 0.3) {
      const moved = slide(actor.x, actor.z, actor.r * 0.8, (data.homeX - actor.x) * dt, (data.homeZ - actor.z) * dt, ctx.walls, ctx.blocks);
      actor.x = moved.x;
      actor.z = moved.z;
    }
    actor.stateT += dt;
    if (actor.aggro && actor.stateT > 0.7 && dist < 6.5) {
      actor.pattern = actor.phase2 && actor.pattern !== 'charge' ? 'charge' : 'slam';
      actor.state = 'telegraph';
      actor.stateT = 0;
      actor.struck = false;
    }
    return false;
  }
  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    const u = Math.min(1, actor.stateT / tell);
    const radius = actor.pattern === 'charge' ? 0.7 + u * 1.9 : 0.55 + u * 1.15;
    showRing(actor, radius, u);
    if (actor.pattern === 'slam') showLane(actor, actor.yaw, 0.6 + u * 2.2, 1.1);
    if (actor.stateT >= tell) {
      actor.state = 'attack';
      actor.stateT = 0;
    }
    return false;
  }
  if (actor.state === 'attack') {
    actor.stateT += dt;
    let hit = false;
    if (!actor.struck) {
      actor.struck = true;
      if (actor.pattern === 'charge') {
        if (Math.hypot(ctx.player.x - actor.x, ctx.player.z - actor.z) < 2.45) {
          hit = ctx.strike(actor, ctx.player, ctx.blocking, 2, ctx.hooks, ctx.iFrameMul);
        }
        ctx.hooks.ring(actor.x, actor.z, 2.45, '#f2d48a', 0.4);
      } else {
        const dx = ctx.player.x - actor.x;
        const dz = ctx.player.z - actor.z;
        const reach = Math.hypot(dx, dz);
        const dot = reach < 0.001 ? 1 : (Math.sin(actor.yaw) * dx + Math.cos(actor.yaw) * dz) / reach;
        if (reach < 2.55 && dot > 0.25) hit = ctx.strike(actor, ctx.player, ctx.blocking, 2, ctx.hooks, ctx.iFrameMul);
        ctx.hooks.sparks(actor.x + Math.sin(actor.yaw), 0.8, actor.z + Math.cos(actor.yaw), 8, '#f2d48a');
      }
    }
    if (actor.stateT >= 0.34) {
      actor.ring.visible = false;
      actor.lane.visible = false;
      actor.state = 'recover';
      actor.stateT = 0;
    }
    return hit;
  }
  actor.ring.visible = false;
  actor.lane.visible = false;
  actor.stateT += dt;
  if (actor.stateT >= 0.7) {
    actor.state = 'chase';
    actor.stateT = 0;
  }
  return false;
}

export function updateWildFoe(actor: Actor, dt: number, ctx: NewFoeContext): boolean {
  if (actor.kind === 'bumble') return updateBumble(actor, dt, ctx);
  if (actor.kind === 'toad') return updateToad(actor, dt, ctx);
  if (actor.kind === 'newt') return updateNewt(actor, dt, ctx);
  if (actor.kind === 'hare') return updateHare(actor, dt, ctx);
  if (actor.kind === 'cricket') return updateCricket(actor, dt, ctx);
  if (actor.kind === 'hart') return updateHart(actor, dt, ctx);
  return false;
}

export function animateWildFoe(actor: Actor): void {
  const data = parts.get(actor);
  const t = actor.age;
  const hit = Math.min(1, actor.flash);
  actor.body.position.set(0, 0, 0);
  actor.body.rotation.set(0, 0, 0);
  actor.body.scale.set(1, 1, 1);
  if (actor.kind === 'bumble') {
    const swell = actor.state === 'telegraph' ? Math.min(1, actor.stateT / tele('bumble')) : 0;
    actor.body.position.y = 0.35 + Math.sin(t * 6) * 0.08;
    actor.body.scale.set(1 + swell * 0.35, 1 + swell * 0.2, 1 + swell * 0.35);
    if (data?.aux) data.aux.rotation.z = Math.sin(t * 18) * (0.4 + swell);
  } else if (actor.kind === 'toad') {
    const crouch = actor.state === 'telegraph' ? Math.min(1, actor.stateT / tele('toad')) : 0;
    const slam = actor.state === 'attack' ? 1 : 0;
    actor.body.scale.set(1 + crouch * 0.28 + slam * 0.16, 1 - crouch * 0.32 + slam * 0.2, 1 + crouch * 0.28);
    actor.body.position.y = 0.22 - crouch * 0.08;
  } else if (actor.kind === 'newt') {
    actor.body.position.y = Math.sin(t * 3) * 0.03;
    if (data?.glow) {
      const charge = actor.state === 'telegraph' ? 1 : 0.35;
      data.glow.scale.setScalar(0.7 + charge * 0.8 + Math.sin(t * 8) * 0.08);
    }
  } else if (actor.kind === 'hare') {
    const flat = actor.state === 'telegraph' || actor.state === 'attack';
    actor.body.position.y = Math.abs(Math.sin(t * 8)) * (actor.state === 'chase' ? 0.08 : 0.02);
    if (data?.aux) data.aux.rotation.x = flat ? 1.15 : Math.sin(t * 2) * 0.08;
    if (actor.state === 'recover') actor.body.rotation.z = Math.sin(t * 16) * 0.12;
  } else if (actor.kind === 'cricket') {
    const buzz = actor.state === 'telegraph' ? 22 : 9;
    actor.body.position.y = 0.18 + Math.sin(t * buzz) * 0.04;
    if (data?.aux) data.aux.rotation.y = t * (actor.state === 'telegraph' ? 14 : 4);
  } else if (actor.kind === 'hart') {
    const wind = actor.state === 'telegraph' ? Math.min(1, actor.stateT / tele('hart')) : 0;
    actor.body.position.y = Math.abs(Math.sin(t * 2.4)) * 0.04;
    if (data?.glow) data.glow.scale.setScalar(1 + wind * 0.45);
    if (actor.state === 'attack' && actor.pattern === 'slam') actor.body.rotation.y = Math.sin(actor.stateT * 18) * 0.55;
    if (actor.state === 'attack' && actor.pattern === 'charge') actor.body.scale.set(1.08, 0.82, 1.08);
    if (actor.state === 'stunned') actor.body.rotation.z = Math.sin(t * 14) * 0.1;
  }
  if (hit > 0.05 && actor.state !== 'stunned') {
    actor.body.scale.x *= 1 + hit * 0.18;
    actor.body.scale.y *= 1 - hit * 0.28;
    actor.body.scale.z *= 1 + hit * 0.18;
    actor.body.rotation.x -= hit * 0.25;
  }
}

export function beginWildDefeat(actor: Actor, scene: THREE.Scene, selected: THREE.Object3D[]): void {
  actor.alive = false;
  actor.hp = 0;
  actor.ring.visible = false;
  actor.lane.visible = false;
  dying.push({ actor, t: 0, scene, selected });
}

export function tickWildDefeats(dt: number): void {
  for (let i = dying.length - 1; i >= 0; i--) {
    const row = dying[i];
    row.t += dt;
    const u = Math.min(1, row.t / 0.55);
    row.actor.body.scale.set(1 + u * 0.4, Math.max(0.04, 1 - u), 1 + u * 0.4);
    row.actor.body.rotation.x = u * 1.15;
    row.actor.body.position.y = 0.35 * (1 - u);
    row.actor.root.position.set(row.actor.x, -u * 0.12, row.actor.z);
    if (row.t < 0.55) continue;
    removeActor(row.actor, row.scene, row.selected);
    parts.delete(row.actor);
    dying.splice(i, 1);
  }
}

export function clearWildDefeats(): void {
  dying.length = 0;
}

function addEyes(body: THREE.Group, y: number, z: number, spread: number): void {
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), new THREE.MeshStandardNodeMaterial({ color: '#2a241c', roughness: 0.4 }));
  const left = eye;
  const right = eye.clone();
  left.position.set(-spread, y, z);
  right.position.set(spread, y, z);
  body.add(left, right);
}

export function spawnBumble(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number, atmo: AtmosphereUniforms): Actor {
  const rig = begin('bumble', x, z);
  const fur = mat(hex(rig.spec), rig, atmo, 0.32);
  const wingMat = new THREE.MeshStandardNodeMaterial({
    color: '#fff6d2',
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    roughness: 0.2,
    side: THREE.DoubleSide,
  });
  const body = shade(new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), fur), false);
  body.scale.set(0.85, 0.8, 1.15);
  body.position.y = 0.55;
  const wings = new THREE.Group();
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.CircleGeometry(0.22, 8), wingMat);
    wing.position.set(side * 0.22, 0.62, 0);
    wing.rotation.y = side * 0.4;
    wings.add(wing);
  }
  rig.body.add(body, wings);
  const actor = finish(scene, selected, rig, atmo, 'slam');
  dataFor(actor).aux = wings;
  return actor;
}

export function spawnToad(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number, atmo: AtmosphereUniforms): Actor {
  const rig = begin('toad', x, z);
  const hide = mat(hex(rig.spec), rig, atmo, 0.24);
  const belly = mat('#e7e2b4', rig, atmo, 0.16);
  const body = shade(new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), hide), false);
  body.scale.set(1.25, 0.62, 1.05);
  body.position.y = 0.32;
  const pouch = shade(new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), belly), false);
  pouch.position.set(0, 0.28, 0.22);
  pouch.scale.set(1, 0.7, 0.7);
  rig.body.add(body, pouch);
  addEyes(rig.body, 0.52, 0.18, 0.16);
  return finish(scene, selected, rig, atmo, 'slam');
}

export function spawnNewt(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number, atmo: AtmosphereUniforms): Actor {
  const rig = begin('newt', x, z);
  const hide = mat(hex(rig.spec), rig, atmo, 0.3);
  const body = shade(new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.36, 3, 6), hide), false);
  body.rotation.x = Math.PI / 2;
  body.position.set(0, 0.22, 0.05);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.42, 6), emissiveCrystalMaterial('#ffd29a', '#ff8a3a', 1.6));
  tail.rotation.x = Math.PI / 2;
  tail.position.set(0, 0.22, -0.42);
  rig.body.add(body, tail);
  const actor = finish(scene, selected, rig, atmo, 'volley');
  dataFor(actor).glow = tail;
  return actor;
}

export function spawnHare(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number, atmo: AtmosphereUniforms): Actor {
  const rig = begin('hare', x, z);
  const fur = mat(hex(rig.spec), rig, atmo, 0.26);
  const body = shade(new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), fur), false);
  body.scale.set(0.85, 0.9, 1.25);
  body.position.y = 0.38;
  const ears = new THREE.Group();
  for (const side of [-1, 1]) {
    const ear = shade(new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.28, 2, 5), fur), false);
    ear.position.set(side * 0.08, 0.62, 0.02);
    ears.add(ear);
  }
  ears.position.y = 0.15;
  rig.body.add(body, ears);
  const actor = finish(scene, selected, rig, atmo, 'charge');
  dataFor(actor).aux = ears;
  return actor;
}

export function spawnCricket(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number, atmo: AtmosphereUniforms): Actor {
  const rig = begin('cricket', x, z);
  const shell = mat(hex(rig.spec), rig, atmo, 0.34);
  const body = shade(new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.28, 3, 6), shell), false);
  body.rotation.z = Math.PI / 2;
  body.position.y = 0.28;
  const wings = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), emissiveCrystalMaterial('#eaffe0', '#b6f08a', 1.4));
  wings.position.y = 0.4;
  rig.body.add(body, wings);
  const actor = finish(scene, selected, rig, atmo, 'slam');
  dataFor(actor).aux = wings;
  return actor;
}

export function spawnHart(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number, atmo: AtmosphereUniforms): Actor {
  const rig = begin('hart', x, z);
  const hide = mat(hex(rig.spec), rig, atmo, 0.34);
  const bone = mat('#f3e2bc', rig, atmo, 0.2);
  const torso = shade(new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 0), hide));
  torso.scale.set(1, 0.82, 1.35);
  torso.position.y = 0.78;
  const head = shade(new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), hide));
  head.position.set(0, 1.05, 0.55);
  rig.body.add(torso, head);
  for (let i = 0; i < 4; i++) {
    const leg = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.55, 5), hide));
    leg.position.set(i % 2 === 0 ? -0.22 : 0.22, 0.32, i < 2 ? 0.28 : -0.28);
    rig.body.add(leg);
  }
  const antlers = new THREE.Group();
  for (const side of [-1, 1]) {
    const horn = shade(new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.48, 5), bone));
    horn.position.set(side * 0.16, 1.38, 0.5);
    horn.rotation.z = side * -0.45;
    antlers.add(horn);
  }
  rig.body.add(antlers);
  const actor = finish(scene, selected, rig, atmo, 'slam');
  dataFor(actor).glow = antlers;
  return actor;
}

export function spawnContentFoe(
  scene: THREE.Scene,
  selected: THREE.Object3D[],
  kind: string,
  x: number,
  z: number,
  atmo: AtmosphereUniforms,
): Actor {
  if (kind === 'bumble') return spawnBumble(scene, selected, x, z, atmo);
  if (kind === 'toad') return spawnToad(scene, selected, x, z, atmo);
  if (kind === 'newt') return spawnNewt(scene, selected, x, z, atmo);
  if (kind === 'hare') return spawnHare(scene, selected, x, z, atmo);
  if (kind === 'cricket') return spawnCricket(scene, selected, x, z, atmo);
  if (kind === 'hart') return spawnHart(scene, selected, x, z, atmo);
  throw new Error(`Unknown content foe: ${kind}`);
}

