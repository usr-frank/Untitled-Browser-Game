import type { AABB } from './collision';
import { moveCircle } from './collision';
import type { SpriteRig } from './billboard';
import { feelBonus, TUNE } from './tune';

export type Buffers = { attack: number; dodge: number; spin: number };

export type Attack = {
  damage: number;
  range: number;
  arc: number;
  ox: number;
  oz: number;
  fx: number;
  fz: number;
};

export type Player = {
  x: number;
  z: number;
  r: number;
  hp: number;
  maxHp: number;
  facingX: number;
  facingZ: number;
  vx: number;
  vz: number;
  state: 'idle' | 'attack' | 'spin' | 'dodge' | 'hurt' | 'dead';
  stateT: number;
  swing: 1 | 2;
  swingDur: number;
  combo: boolean;
  iframes: number;
  spinCd: number;
  dodgeCd: number;
  dodgeX: number;
  dodgeZ: number;
  hitIds: Set<number>;
  attack: Attack | null;
  cue: 'swing' | 'spin' | 'dodge' | null;
  alive: boolean;
  rig: SpriteRig;
};

export function createPlayer(rig: SpriteRig): Player {
  const p = {
    x: 0,
    z: 12,
    r: TUNE.playerRadius,
    hp: TUNE.playerHp,
    maxHp: TUNE.playerHp,
    facingX: 0,
    facingZ: -1,
    vx: 0,
    vz: 0,
    state: 'idle',
    stateT: 0,
    swing: 1,
    swingDur: TUNE.swing1,
    combo: false,
    iframes: 0,
    spinCd: 0,
    dodgeCd: 0,
    dodgeX: 0,
    dodgeZ: -1,
    hitIds: new Set<number>(),
    attack: null,
    cue: null,
    alive: true,
    rig,
  } satisfies Player;
  return p;
}

function face(p: Player, x: number, z: number): void {
  const d = Math.hypot(x, z);
  if (d > 0.001) {
    p.facingX = x / d;
    p.facingZ = z / d;
  }
}

function beginSwing(p: Player, which: 1 | 2): void {
  p.state = 'attack';
  p.stateT = 0;
  p.swing = which;
  p.swingDur = which === 1 ? TUNE.swing1 : TUNE.swing2;
  p.combo = false;
  p.hitIds.clear();
  p.cue = 'swing';
}

function beginSpin(p: Player): void {
  p.state = 'spin';
  p.stateT = 0;
  p.combo = false;
  p.hitIds.clear();
  p.spinCd = Math.max(0.2, TUNE.spinCd + feelBonus.spinCd);
  p.cue = 'spin';
}

function beginDodge(p: Player, wishX: number, wishZ: number): void {
  const d = Math.hypot(wishX, wishZ);
  if (d > 0.2) face(p, wishX, wishZ);
  p.dodgeX = p.facingX;
  p.dodgeZ = p.facingZ;
  p.state = 'dodge';
  p.stateT = 0;
  p.attack = null;
  p.iframes = Math.max(p.iframes, TUNE.dodgeIFrame + feelBonus.iframe);
  p.dodgeCd = Math.max(0.12, TUNE.dodgeCd + feelBonus.dodgeCd);
  p.vx = 0;
  p.vz = 0;
  p.cue = 'dodge';
}

export function updatePlayer(
  p: Player,
  dt: number,
  wishX: number,
  wishZ: number,
  aim: { x: number; z: number } | null,
  buffers: Buffers,
  solids: readonly AABB[],
  control: boolean,
): void {
  p.cue = null;
  p.iframes = Math.max(0, p.iframes - dt);
  p.spinCd = Math.max(0, p.spinCd - dt);
  p.dodgeCd = Math.max(0, p.dodgeCd - dt);
  p.attack = null;
  if (!p.alive) {
    p.state = 'dead';
    p.stateT += dt;
    p.rig.walking.value = 0;
    return;
  }
  if (!control) {
    p.stateT += dt;
    p.rig.walking.value = 0;
    return;
  }

  if (aim && p.state !== 'dodge' && p.state !== 'hurt') {
    face(p, aim.x - p.x, aim.z - p.z);
  } else if (p.state === 'idle' && (wishX !== 0 || wishZ !== 0)) {
    face(p, wishX, wishZ);
  }

  const late = p.state === 'attack' && p.stateT > p.swingDur * 0.62;
  if (p.state === 'idle' || late) {
    if (buffers.spin > 0 && p.spinCd <= 0) {
      buffers.spin = 0;
      beginSpin(p);
    } else if (buffers.dodge > 0 && p.dodgeCd <= 0) {
      buffers.dodge = 0;
      beginDodge(p, wishX, wishZ);
    } else if (buffers.attack > 0 && p.state === 'idle') {
      buffers.attack = 0;
      beginSwing(p, 1);
    } else if (late && buffers.attack > 0) {
      buffers.attack = 0;
      p.combo = true;
    }
  } else if (p.state === 'hurt' && buffers.dodge > 0 && p.dodgeCd <= 0 && p.stateT > 0.08) {
    buffers.dodge = 0;
    beginDodge(p, wishX, wishZ);
  }

  p.stateT += dt;

  if (p.state === 'attack') {
    const active = p.swing === 1 ? p.stateT >= 0.1 && p.stateT <= 0.24 : p.stateT >= 0.08 && p.stateT <= 0.2;
    if (active) {
      p.attack = {
        damage: 1 + feelBonus.damage,
        range: p.swing === 1 ? 1.28 : 1.4,
        arc: p.swing === 1 ? 1.9 : 2.15,
        ox: p.x + p.facingX * 0.38,
        oz: p.z + p.facingZ * 0.38,
        fx: p.facingX,
        fz: p.facingZ,
      };
      const step = moveCircle(p.x, p.z, p.r, p.facingX * TUNE.lunge * dt, p.facingZ * TUNE.lunge * dt, solids);
      p.x = step.x;
      p.z = step.z;
    }
    if (p.stateT >= p.swingDur) {
      if (p.combo && p.swing === 1) beginSwing(p, 2);
      else p.state = 'idle';
    }
  } else if (p.state === 'spin') {
    if (p.stateT >= 0.1 && p.stateT <= 0.4) {
      p.attack = {
        damage: 2 + feelBonus.spinDamage,
        range: 1.82,
        arc: 7,
        ox: p.x,
        oz: p.z,
        fx: p.facingX,
        fz: p.facingZ,
      };
    }
    if (p.stateT >= TUNE.spinTime) p.state = 'idle';
  } else if (p.state === 'dodge') {
    const k = 1 - p.stateT / TUNE.dodgeTime;
    const speed = TUNE.dodgeSpeed * (0.35 + 0.65 * Math.max(0, k));
    const step = moveCircle(p.x, p.z, p.r, p.dodgeX * speed * dt, p.dodgeZ * speed * dt, solids);
    p.x = step.x;
    p.z = step.z;
    if (p.stateT >= TUNE.dodgeTime) p.state = 'idle';
  } else if (p.state === 'hurt') {
    const step = moveCircle(p.x, p.z, p.r, p.vx * dt, p.vz * dt, solids);
    p.x = step.x;
    p.z = step.z;
    if (p.stateT >= TUNE.hurtTime) p.state = 'idle';
  } else {
    const len = Math.hypot(wishX, wishZ) || 1;
    const scale = Math.hypot(wishX, wishZ) > 1 ? 1 / len : 1;
    const step = moveCircle(
      p.x,
      p.z,
      p.r,
      wishX * scale * TUNE.playerSpeed * dt + p.vx * dt,
      wishZ * scale * TUNE.playerSpeed * dt + p.vz * dt,
      solids,
    );
    p.x = step.x;
    p.z = step.z;
  }

  const decay = Math.exp(-TUNE.knockDecay * dt);
  p.vx *= decay;
  p.vz *= decay;
  p.rig.walking.value = p.state === 'idle' && Math.hypot(wishX, wishZ) > 0.15 ? 1 : 0;

  buffers.attack = Math.max(0, buffers.attack - dt);
  buffers.dodge = Math.max(0, buffers.dodge - dt);
  buffers.spin = Math.max(0, buffers.spin - dt);
}

export function hurtPlayer(p: Player, amount: number, dirX: number, dirZ: number, knock: number): boolean {
  if (!p.alive || p.iframes > 0) return false;
  p.hp = Math.max(0, p.hp - amount);
  p.iframes = TUNE.hurtIFrame;
  p.vx = dirX * knock;
  p.vz = dirZ * knock;
  p.rig.flash.value = 1;
  p.attack = null;
  if (p.hp <= 0) {
    p.alive = false;
    p.state = 'dead';
    p.stateT = 0;
  } else {
    p.state = 'hurt';
    p.stateT = 0;
  }
  return true;
}

export function placePlayer(p: Player, x: number, z: number): void {
  p.x = x;
  p.z = z;
  p.vx = 0;
  p.vz = 0;
  p.state = p.alive ? 'idle' : 'dead';
  p.stateT = 0;
  p.attack = null;
  p.combo = false;
}

export function coneHit(a: Attack, x: number, z: number, r: number): boolean {
  const dx = x - a.ox;
  const dz = z - a.oz;
  const d = Math.hypot(dx, dz);
  if (d > a.range + r) return false;
  if (a.arc >= 6 || d < Math.max(0.001, r * 0.35)) return true;
  return (dx / d) * a.fx + (dz / d) * a.fz >= Math.cos(a.arc / 2);
}
