import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { hits, lineBlocked, slide, type AABB, type Circle } from './collision';
import { TUNE } from './tune';
import { ringMaterial, shade, toonMaterial, windMaterial } from '../render/materials';
import type { Player, SwingHit } from './player';
import { hurtPlayer, isBlocking } from './player';

export interface Actor {
  id: number;
  kind: 'slime' | 'boss' | 'beetle' | 'wisp';
  burn: number;
  dying: number;
  resolved: boolean;
  homeX: number;
  homeZ: number;
  gen: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  yaw: number;
  state: 'idle' | 'chase' | 'telegraph' | 'attack' | 'recover';
  stateT: number;
  pattern: 'slam' | 'charge';
  flash: number;
  grace: number;
  alive: boolean;
  r: number;
  aggro: boolean;
  phase2: boolean;
  summoned: boolean;
  struck: boolean;
  root: THREE.Group;
  body: THREE.Mesh;
  ring: THREE.Mesh;
  ringFill: { value: number };
  lane: THREE.Mesh;
  flashU: { value: number };
  age: number;
}

export interface EnemyHooks {
  onSplit: (x: number, z: number) => void;
  onDie: (actor: Actor) => void;
  onBossHit: (ratio: number) => void;
  onRoar: () => void;
  sparks: (x: number, y: number, z: number, n?: number) => void;
  onBlock: () => void;
}

let nextId = 1;

export function living(actors: readonly Actor[]): Actor[] {
  return actors.filter((a) => a.alive);
}

export function spawnSlime(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number, gen: number): Actor {
  const g = Math.min(2, Math.max(0, gen));
  const radius = TUNE.slime.radius[g];
  const flashU = uniform(0);
  const fill = uniform(0);
  const colors = ['#6fcead', '#8ee0b8', '#d5f6e6'];
  const mat = toonMaterial(colors[g], flashU);
  const root = new THREE.Group();
  const body = shade(new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), mat));
  body.scale.setScalar(radius);
  body.position.y = radius;
  const eyeGeo = new THREE.SphereGeometry(0.16, 8, 6);
  const ink = toonMaterial('#243028');
  const eyeL = shade(new THREE.Mesh(eyeGeo, ink));
  const eyeR = shade(new THREE.Mesh(eyeGeo, ink));
  eyeL.position.set(-0.32, 0.28, 0.78);
  eyeR.position.set(0.32, 0.28, 0.78);
  body.add(eyeL, eyeR);
  root.add(body);
  root.position.set(x, 0, z);
  scene.add(root);
  selected.push(root);

  const ring = new THREE.Mesh(new THREE.CircleGeometry(1, 28), ringMaterial('#ff8b6a', fill));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  ring.visible = false;
  ring.renderOrder = 2;
  scene.add(ring);

  const lane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ring.material);
  lane.visible = false;
  scene.add(lane);

  return actor({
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
    grace: 0.35,
    alive: true,
    r: radius,
    aggro: false,
    phase2: false,
    summoned: false,
    struck: false,
    root,
    body,
    ring,
    ringFill: fill,
    lane,
    flashU,
    age: Math.random() * 4,
  });
}

export function spawnBoss(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number): Actor {
  const flashU = uniform(0);
  const fill = uniform(0);
  const mat = toonMaterial('#c9a0d8', flashU);
  const root = new THREE.Group();
  const body = shade(new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), mat));
  body.scale.set(1.15, 0.95, 1.15);
  body.scale.multiplyScalar(TUNE.boss.radius);
  body.position.y = TUNE.boss.radius * 0.95;
  const belly = shade(new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), toonMaterial('#f0d4f6', flashU)));
  belly.position.set(0, -0.05, 0.55);
  body.add(belly);
  const eyeGeo = new THREE.SphereGeometry(0.12, 8, 6);
  const ink = toonMaterial('#2a2230');
  const eyeL = shade(new THREE.Mesh(eyeGeo, ink));
  const eyeR = shade(new THREE.Mesh(eyeGeo, ink));
  eyeL.position.set(-0.28, 0.22, 0.82);
  eyeR.position.set(0.28, 0.22, 0.82);
  body.add(eyeL, eyeR);
  const crown = new THREE.Group();
  const petalGeo = new THREE.ConeGeometry(0.14, 0.36, 5);
  petalGeo.translate(0, 0.18, 0);
  const petalMat = windMaterial('#f4b6c8', 0.55, uniform(0));
  for (let i = 0; i < 5; i++) {
    const petal = shade(new THREE.Mesh(petalGeo, petalMat));
    const a = (i / 5) * Math.PI * 2;
    petal.position.set(Math.cos(a) * 0.34, 0.82, Math.sin(a) * 0.34);
    petal.rotation.z = Math.cos(a) * 0.35;
    crown.add(petal);
  }
  body.add(crown);
  root.add(body);
  root.position.set(x, 0, z);
  scene.add(root);
  selected.push(root);

  const ring = new THREE.Mesh(new THREE.CircleGeometry(1, 36), ringMaterial('#e85d4c', fill));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  ring.visible = false;
  ring.renderOrder = 2;
  scene.add(ring);

  const laneMat = new THREE.MeshBasicNodeMaterial();
  laneMat.transparent = true;
  laneMat.depthWrite = false;
  laneMat.opacity = 0.35;
  laneMat.color = new THREE.Color('#e85d4c');
  laneMat.side = THREE.DoubleSide;
  const laneGeo = new THREE.PlaneGeometry(1.15, 4.2);
  laneGeo.rotateX(-Math.PI / 2);
  laneGeo.translate(0, 0.06, 2.1);
  const lane = new THREE.Mesh(laneGeo, laneMat);
  lane.visible = false;
  lane.renderOrder = 2;
  scene.add(lane);

  return actor({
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
    root,
    body,
    ring,
    ringFill: fill,
    lane,
    flashU,
    age: 0,
  });
}

function actor(init: Omit<Actor, 'burn' | 'dying' | 'resolved' | 'homeX' | 'homeZ'>): Actor {
  return { burn: 0, dying: 0, resolved: false, homeX: init.x, homeZ: init.z, ...init };
}

export function removeActor(actor: Actor, scene: THREE.Scene, selected: THREE.Object3D[]): void {
  actor.alive = false;
  scene.remove(actor.root);
  scene.remove(actor.ring);
  scene.remove(actor.lane);
  const i = selected.indexOf(actor.root);
  if (i >= 0) selected.splice(i, 1);
}

export function spawnEnemy(
  scene: THREE.Scene,
  selected: THREE.Object3D[],
  kind: Actor['kind'],
  x: number,
  z: number,
  gen = 0,
): Actor {
  if (kind === 'boss') return spawnBoss(scene, selected, x, z);
  if (kind === 'beetle') return spawnBeetle(scene, selected, x, z);
  if (kind === 'wisp') return spawnWisp(scene, selected, x, z);
  return spawnSlime(scene, selected, x, z, gen);
}

export function spawnBeetle(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number): Actor {
  const flashU = uniform(0);
  const fill = uniform(0);
  const mat = toonMaterial('#c9843a', flashU);
  const root = new THREE.Group();
  const body = shade(new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mat));
  body.scale.set(1.15, 0.62, 0.9);
  body.position.y = TUNE.beetle.radius;
  const head = shade(new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), toonMaterial('#8a4e22', flashU)));
  head.position.set(0, 0.15, 0.72);
  body.add(head);
  root.add(body);
  root.position.set(x, 0, z);
  scene.add(root);
  selected.push(root);
  const ring = new THREE.Mesh(new THREE.CircleGeometry(1, 28), ringMaterial('#ffb15a', fill));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  ring.visible = false;
  scene.add(ring);
  const lane = laneMesh();
  scene.add(lane);
  return actor({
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
    grace: 0.3,
    alive: true,
    r: TUNE.beetle.radius,
    aggro: false,
    phase2: false,
    summoned: false,
    struck: false,
    root,
    body,
    ring,
    ringFill: fill,
    lane,
    flashU,
    age: 0,
  });
}

export function spawnWisp(scene: THREE.Scene, selected: THREE.Object3D[], x: number, z: number): Actor {
  const flashU = uniform(0);
  const fill = uniform(0);
  const root = new THREE.Group();
  const body = shade(new THREE.Mesh(new THREE.SphereGeometry(1, 14, 12), toonMaterial('#b9a0e8', flashU)));
  body.position.y = TUNE.wisp.radius;
  root.add(body);
  root.position.set(x, 0, z);
  scene.add(root);
  selected.push(root);
  const ring = new THREE.Mesh(new THREE.CircleGeometry(1, 32), ringMaterial('#f0e4ff', fill));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  ring.visible = false;
  scene.add(ring);
  const lane = laneMesh();
  lane.visible = false;
  scene.add(lane);
  return actor({
    id: nextId++,
    kind: 'wisp',
    gen: 0,
    x,
    z,
    vx: 0,
    vz: 0,
    hp: TUNE.wisp.hp,
    maxHp: TUNE.wisp.hp,
    yaw: 0,
    state: 'chase',
    stateT: 0,
    pattern: 'slam',
    flash: 0,
    grace: 0.25,
    alive: true,
    r: TUNE.wisp.radius,
    aggro: false,
    phase2: false,
    summoned: false,
    struck: false,
    root,
    body,
    ring,
    ringFill: fill,
    lane,
    flashU,
    age: Math.random() * 3,
  });
}

function laneMesh(): THREE.Mesh {
  const laneMat = new THREE.MeshBasicNodeMaterial();
  laneMat.transparent = true;
  laneMat.depthWrite = false;
  laneMat.opacity = 0.4;
  laneMat.color = new THREE.Color('#ffb15a');
  laneMat.side = THREE.DoubleSide;
  const laneGeo = new THREE.PlaneGeometry(0.7, 3.2);
  laneGeo.rotateX(-Math.PI / 2);
  laneGeo.translate(0, 0.06, 1.6);
  const lane = new THREE.Mesh(laneGeo, laneMat);
  lane.visible = false;
  lane.renderOrder = 2;
  return lane;
}

export function updateEnemies(
  actors: Actor[],
  player: Player,
  walls: readonly AABB[],
  blocks: readonly Circle[],
  dt: number,
  blocking: boolean,
  scene: THREE.Scene,
  selected: THREE.Object3D[],
  hooks: EnemyHooks,
  hits: readonly SwingHit[],
): { playerHit: boolean; bossDead: boolean; spawned: Actor[] } {
  const spawned: Actor[] = [];
  let playerHit = false;
  let bossDead = false;
  const byId = new Map(actors.map((a) => [a.id, a]));

  for (const hit of hits) {
    const actor = byId.get(hit.id);
    if (!actor || !actor.alive) continue;
    actor.flash = 1;
    actor.hp -= hit.damage;
    const knock = actor.kind === 'boss' ? TUNE.bossKnock : TUNE.knockback;
    actor.vx += hit.dirX * knock;
    actor.vz += hit.dirZ * knock;
    hooks.sparks(actor.x, actor.r, actor.z, actor.kind === 'boss' ? 8 : 5);
    if (actor.kind === 'boss') hooks.onBossHit(actor.hp / actor.maxHp);
  }

  const sweep = (): void => {
    for (let n = 0; n < 6; n++) {
      let any = false;
      for (const foe of actors) {
        if (!foe.alive || foe.hp > 0) continue;
        if (foe.kind === 'slime' && foe.gen < 2 && living(actors).length + spawned.length < TUNE.slime.splitCap) {
          split(foe, scene, selected, spawned, hooks);
        } else {
          finishDeath(foe);
        }
        any = true;
      }
      if (!any) break;
    }
  };

  const finishDeath = (foe: Actor): void => {
    if (!foe.alive || foe.resolved) return;
    foe.resolved = true;
    foe.alive = false;
    foe.dying = 0.28;
    foe.flash = 1;
    foe.ring.visible = false;
    foe.lane.visible = false;
    if (foe.kind === 'boss') bossDead = true;
    hooks.onDie(foe);
    hooks.sparks(foe.x, foe.r, foe.z, 10);
  };

  sweep();

  for (const foe of actors) {
    if (foe.dying > 0) {
      foe.dying -= dt;
      foe.flashU.value = 1;
      const s = Math.max(0.04, foe.dying / 0.28);
      foe.root.scale.setScalar(s);
      foe.root.position.set(foe.x, 0, foe.z);
      if (foe.dying <= 0) removeActor(foe, scene, selected);
      continue;
    }
    if (!foe.alive) continue;
    foe.age += dt;
    foe.grace = Math.max(0, foe.grace - dt);
    foe.flash = Math.max(0, foe.flash - dt * 3.4);
    foe.flashU.value = foe.flash;
    if (foe.burn > 0) {
      foe.burn -= dt;
      if (foe.burn <= 0) {
        foe.hp -= 1;
        foe.flash = 1;
        hooks.sparks(foe.x, foe.r * 0.6, foe.z, 4);
      }
    }
    const damp = Math.exp(-TUNE.knockDecay * dt);
    const moved = slide(foe.x, foe.z, foe.r * 0.85, foe.vx * dt, foe.vz * dt, walls, blocks);
    foe.x = moved.x;
    foe.z = moved.z;
    foe.vx *= damp;
    foe.vz *= damp;

    if (player.state === 'dead') {
      foe.state = 'idle';
      foe.ring.visible = false;
      foe.lane.visible = false;
    } else if (foe.kind === 'boss') {
      playerHit = updateBoss(foe, player, walls, blocks, dt, blocking, scene, selected, spawned, hooks) || playerHit;
    } else if (foe.kind === 'beetle') {
      playerHit = updateBeetle(foe, player, walls, blocks, dt, blocking, hooks) || playerHit;
    } else if (foe.kind === 'wisp') {
      playerHit = updateWisp(foe, player, walls, blocks, dt, blocking, hooks) || playerHit;
    } else {
      playerHit = updateSlime(foe, player, walls, blocks, dt, blocking, hooks) || playerHit;
    }
    separate(foe, actors.filter((a) => a.alive), walls, blocks);
    poseActor(foe);
  }

  sweep();

  return { playerHit, bossDead, spawned };
}

function split(actor: Actor, scene: THREE.Scene, selected: THREE.Object3D[], spawned: Actor[], hooks: EnemyHooks): void {
  const side = actor.id % 2 === 0 ? 1 : -1;
  const px = -Math.sin(actor.yaw) * side;
  const pz = Math.cos(actor.yaw) * side;
  for (const sign of [-1, 1]) {
    const child = spawnSlime(scene, selected, actor.x + px * sign * 0.45, actor.z + pz * sign * 0.45, actor.gen + 1);
    child.vx = px * sign * 2.2;
    child.vz = pz * sign * 2.2;
    child.grace = 0.4;
    spawned.push(child);
  }
  hooks.onSplit(actor.x, actor.z);
  removeActor(actor, scene, selected);
}

function updateSlime(
  actor: Actor,
  player: Player,
  walls: readonly AABB[],
  blocks: readonly Circle[],
  dt: number,
  blocking: boolean,
  hooks: EnemyHooks,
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
    const progressed = Math.hypot(step.x - actor.x, step.z - actor.z);
    actor.x = step.x;
    actor.z = step.z;
    if (progressed < speed * dt * 0.4) {
      const dir = actor.x > 0.35 ? -1 : actor.x < -0.35 ? 1 : actor.id % 2 === 0 ? 1 : -1;
      const nudged = slide(actor.x, actor.z, actor.r * 0.85, dir * speed * dt, 0, walls, blocks);
      actor.x = nudged.x;
      actor.z = nudged.z;
    }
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
    actor.ringFill.value = actor.stateT / TUNE.slime.telegraph;
    actor.ring.scale.setScalar(actor.r + 0.85);
    if (actor.stateT >= TUNE.slime.telegraph) {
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
    const hit = touchPlayer(actor, player, blocking, 1, hooks, walls, blocks);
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

function updateBoss(
  actor: Actor,
  player: Player,
  walls: readonly AABB[],
  blocks: readonly Circle[],
  dt: number,
  blocking: boolean,
  scene: THREE.Scene,
  selected: THREE.Object3D[],
  spawned: Actor[],
  hooks: EnemyHooks,
): boolean {
  const dx = player.x - actor.x;
  const dz = player.z - actor.z;
  const inArena = Math.hypot(dx, dz) < 8.2;
  if (inArena && !actor.aggro) {
    actor.aggro = true;
    hooks.onRoar();
  }
  if (!actor.aggro) {
    actor.ring.visible = false;
    actor.lane.visible = false;
    return false;
  }

  if (!actor.phase2 && actor.hp <= actor.maxHp * 0.5) {
    actor.phase2 = true;
    if (!actor.summoned) {
      actor.summoned = true;
      for (const sign of [-1, 1]) {
        const child = spawnSlime(scene, selected, actor.x + sign * 1.4, actor.z + 0.8, 2);
        child.grace = 0.45;
        spawned.push(child);
      }
      hooks.onSplit(actor.x, actor.z);
    }
  }

  const fast = actor.phase2 ? 0.82 : 1;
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
    actor.pattern = actor.pattern === 'slam' ? 'charge' : 'slam';
    actor.state = 'telegraph';
    actor.stateT = 0;
    actor.yaw = Math.atan2(dx, dz);
    return false;
  }

  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    actor.yaw = Math.atan2(player.x - actor.x, player.z - actor.z);
    if (actor.pattern === 'slam') {
      const tell = TUNE.boss.slamTell * fast;
      actor.ring.visible = true;
      actor.ringFill.value = actor.stateT / tell;
      const radius = actor.phase2 ? TUNE.boss.slamRadius + 0.35 : TUNE.boss.slamRadius;
      actor.ring.scale.setScalar(radius);
      if (actor.stateT >= tell) {
        actor.state = 'attack';
        actor.stateT = 0;
        const d = Math.hypot(player.x - actor.x, player.z - actor.z);
        if (d < radius + TUNE.playerRadius * 0.4 && !lineBlocked(actor.x, actor.z, player.x, player.z, walls, blocks)) {
          return strike(actor, player, blocking, TUNE.boss.slamDamage, hooks);
        }
      }
    } else {
      const tell = TUNE.boss.chargeTell * fast;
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
      const hit = touchPlayer(actor, player, blocking, TUNE.boss.chargeDamage, hooks, walls, blocks);
      if (actor.stateT >= TUNE.boss.chargeTime) {
        actor.state = 'recover';
        actor.stateT = 0;
      }
      clampArena(actor);
      return hit;
    }
    if (actor.stateT >= 0.12) {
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

function strike(actor: Actor, player: Player, blocking: boolean, damage: number, hooks: EnemyHooks): boolean {
  actor.struck = true;
  const dx = player.x - actor.x;
  const dz = player.z - actor.z;
  const len = Math.hypot(dx, dz) || 1;
  if (isBlocking(player, actor.x, actor.z, blocking)) {
    hooks.onBlock();
    hooks.sparks(player.x, 0.6, player.z, 3);
    return false;
  }
  const landed = hurtPlayer(player, damage, dx / len, dz / len, false);
  if (landed) hooks.sparks(player.x, 0.7, player.z, 6);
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
): boolean {
  if (actor.struck) return false;
  if (lineBlocked(actor.x, actor.z, player.x, player.z, walls, blocks)) return false;
  const dx = player.x - actor.x;
  const dz = player.z - actor.z;
  const reach = actor.r + TUNE.playerRadius * 0.85;
  if (dx * dx + dz * dz > reach * reach) return false;
  return strike(actor, player, blocking, damage, hooks);
}

function clampArena(actor: Actor): void {
  actor.x = THREE.MathUtils.clamp(actor.x, -6.15, 6.15);
  actor.z = THREE.MathUtils.clamp(actor.z, -6.5, 6.5);
}

function updateBeetle(
  actor: Actor,
  player: Player,
  walls: readonly AABB[],
  blocks: readonly Circle[],
  dt: number,
  blocking: boolean,
  hooks: EnemyHooks,
): boolean {
  const dx = player.x - actor.x;
  const dz = player.z - actor.z;
  const dist = Math.hypot(dx, dz) || 1;
  if (dist < TUNE.beetle.aggro) actor.aggro = true;
  actor.ring.visible = false;
  actor.lane.visible = false;
  if (!actor.aggro || player.state === 'dead') return false;

  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.yaw = Math.atan2(dx, dz);
    const step = slide(actor.x, actor.z, actor.r * 0.8, (dx / dist) * TUNE.beetle.speed * dt, (dz / dist) * TUNE.beetle.speed * dt, walls, blocks);
    actor.x = step.x;
    actor.z = step.z;
    actor.state = 'chase';
    if (dist < TUNE.beetle.reach && !lineBlocked(actor.x, actor.z, player.x, player.z, walls, blocks)) {
      actor.state = 'telegraph';
      actor.stateT = 0;
      actor.pattern = 'charge';
    }
    return false;
  }

  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    actor.yaw = Math.atan2(player.x - actor.x, player.z - actor.z);
    actor.lane.visible = true;
    const grow = Math.max(0.08, Math.min(1, actor.stateT / TUNE.beetle.telegraph));
    actor.lane.scale.set(1, 1, grow);
    actor.lane.position.set(actor.x, 0, actor.z);
    actor.lane.rotation.y = actor.yaw;
    if (actor.stateT >= TUNE.beetle.telegraph) {
      actor.state = 'attack';
      actor.stateT = 0;
      actor.struck = false;
      actor.lane.visible = false;
    }
    return false;
  }

  if (actor.state === 'attack') {
    actor.stateT += dt;
    const step = slide(
      actor.x,
      actor.z,
      actor.r * 0.85,
      Math.sin(actor.yaw) * TUNE.beetle.chargeSpeed * dt,
      Math.cos(actor.yaw) * TUNE.beetle.chargeSpeed * dt,
      walls,
      blocks,
    );
    actor.x = step.x;
    actor.z = step.z;
    const hit = touchPlayer(actor, player, blocking, 1, hooks, walls, blocks);
    if (actor.stateT >= TUNE.beetle.charge) {
      actor.state = 'recover';
      actor.stateT = 0;
    }
    return hit;
  }

  actor.stateT += dt;
  if (actor.stateT >= TUNE.beetle.recover) actor.state = 'chase';
  return false;
}

function updateWisp(
  actor: Actor,
  player: Player,
  walls: readonly AABB[],
  blocks: readonly Circle[],
  dt: number,
  blocking: boolean,
  hooks: EnemyHooks,
): boolean {
  const dx = player.x - actor.x;
  const dz = player.z - actor.z;
  const dist = Math.hypot(dx, dz) || 1;
  if (dist < 9) actor.aggro = true;
  actor.lane.visible = false;
  if (!actor.aggro || player.state === 'dead') {
    actor.ring.visible = false;
    return false;
  }

  if (actor.state === 'idle' || actor.state === 'chase') {
    actor.stateT += dt;
    const hx = actor.homeX - actor.x;
    const hz = actor.homeZ - actor.z;
    const wander = Math.hypot(hx, hz) > 1.4;
    const mx = wander ? hx : dx * 0.25;
    const mz = wander ? hz : dz * 0.25;
    const ml = Math.hypot(mx, mz) || 1;
    const step = slide(actor.x, actor.z, actor.r * 0.8, (mx / ml) * 1.4 * dt, (mz / ml) * 1.4 * dt, walls, blocks);
    actor.x = step.x;
    actor.z = step.z;
    actor.yaw = Math.atan2(dx, dz);
    actor.ring.visible = false;
    if (actor.stateT >= TUNE.wisp.drift && dist < 6.5) {
      actor.state = 'telegraph';
      actor.stateT = 0;
      actor.pattern = 'slam';
    }
    return false;
  }

  if (actor.state === 'telegraph') {
    actor.stateT += dt;
    actor.ring.visible = true;
    actor.ringFill.value = actor.stateT / TUNE.wisp.telegraph;
    actor.ring.scale.setScalar(TUNE.wisp.pulse);
    actor.ring.position.set(actor.x, 0.05, actor.z);
    if (actor.stateT >= TUNE.wisp.telegraph) {
      actor.state = 'attack';
      actor.stateT = 0;
      const d = Math.hypot(player.x - actor.x, player.z - actor.z);
      if (d < TUNE.wisp.pulse + TUNE.playerRadius * 0.3 && !lineBlocked(actor.x, actor.z, player.x, player.z, walls, blocks)) {
        return strike(actor, player, blocking, 1, hooks);
      }
    }
    return false;
  }

  if (actor.state === 'attack') {
    actor.ring.visible = false;
    actor.stateT += dt;
    if (actor.stateT >= 0.12) {
      actor.state = 'recover';
      actor.stateT = 0;
    }
    return false;
  }

  actor.stateT += dt;
  actor.ring.visible = false;
  if (actor.stateT >= TUNE.wisp.recover) {
    actor.state = 'chase';
    actor.stateT = 0;
  }
  return false;
}

function separate(actor: Actor, others: readonly Actor[], walls: readonly AABB[], blocks: readonly Circle[]): void {
  for (const other of others) {
    if (other === actor || !other.alive) continue;
    const dx = actor.x - other.x;
    const dz = actor.z - other.z;
    const min = (actor.r + other.r) * 0.75;
    const d2 = dx * dx + dz * dz;
    if (d2 > 0.0001 && d2 < min * min) {
      const d = Math.sqrt(d2);
      const push = (min - d) * 0.35;
      const nx = actor.x + (dx / d) * push;
      const nz = actor.z + (dz / d) * push;
      if (!hits(nx, nz, actor.r * 0.7, walls, blocks)) {
        actor.x = nx;
        actor.z = nz;
      }
    }
  }
}

function poseActor(actor: Actor): void {
  const squash = actor.state === 'telegraph' ? 0.72 : actor.state === 'attack' ? 1.18 : 1;
  const bob = Math.sin(actor.age * (actor.kind === 'boss' ? 2.2 : 4.5)) * 0.06;
  actor.body.scale.set(actor.r * (actor.kind === 'boss' ? 1.15 : 1) * (2 - squash) * 0.5 + actor.r * 0.5, actor.r * squash, actor.r);
  if (actor.kind === 'boss') {
    actor.body.scale.set(TUNE.boss.radius * 1.15 * (squash > 1 ? 0.9 : 1), TUNE.boss.radius * 0.95 * squash, TUNE.boss.radius * 1.15);
  } else if (actor.kind === 'beetle') {
    actor.body.scale.set(actor.r * 1.7, actor.r * 1.25 * squash, actor.r * 1.35);
  }
  actor.body.position.y = actor.r * squash + bob;
  actor.root.scale.setScalar(1);
  actor.root.position.set(actor.x, actor.kind === 'wisp' ? Math.sin(actor.age * 3) * 0.12 : 0, actor.z);
  actor.root.rotation.y = actor.yaw;
  if (actor.kind === 'slime') {
    actor.ring.position.set(actor.x, 0.06, actor.z);
  } else {
    actor.ring.position.set(actor.x, 0.05, actor.z);
  }
}

export function resetIdSequence(): void {
  nextId = 1;
}
