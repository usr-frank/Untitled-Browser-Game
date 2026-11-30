import * as THREE from 'three/webgpu';
import { instancedBufferAttribute } from 'three/tsl';
import type { AABB, Circle } from './collision';
import { charmById, type CharmId } from './charms';
import { mulberry32 } from './rng';
import type { RoomPlan } from './run';
import { lawnMaterial, pulseMaterial, shade, toonMaterial, waterMaterial, windMaterial } from '../render/materials';

/**
 * One small diorama. The fox walks north through a gap; the next room replaces this one.
 * Layout numbers are placeholders.
 */

export interface Plate {
  x: number;
  z: number;
  pressed: boolean;
  mesh: THREE.Mesh;
}

export interface ShopStone {
  id: CharmId;
  name: string;
  x: number;
  z: number;
  cost: number;
  bought: boolean;
  hinted: boolean;
  mesh: THREE.Mesh;
}

export interface PagePickup {
  id: string;
  x: number;
  z: number;
  taken: boolean;
  mesh: THREE.Object3D;
}

export interface SpawnSpot {
  kind: 'slime' | 'beetle' | 'wisp' | 'boss';
  x: number;
  z: number;
  gen: number;
}

export interface Diorama {
  kind: RoomPlan['kind'];
  name: string;
  walls: AABB[];
  blocks: Circle[];
  plates: Plate[];
  gate: { t: number; bars: THREE.Group };
  gateBox: AABB;
  exitOpen: boolean;
  rewarded: boolean;
  page: PagePickup | null;
  blossom: PagePickup | null;
  shop: ShopStone[];
  spawn: { x: number; z: number };
  spawns: SpawnSpot[];
  objects: THREE.Object3D[];
}

const stone = () => toonMaterial('#f3e6d2');
const moss = () => toonMaterial('#d5e0c4');

export function buildDiorama(scene: THREE.Scene, selected: THREE.Object3D[], plan: RoomPlan, salt: number): Diorama {
  const rng = mulberry32((salt ^ plan.kind.length * 997) >>> 0);
  const objects: THREE.Object3D[] = [];
  const walls: AABB[] = [];
  const blocks: Circle[] = [];

  const add = (obj: THREE.Object3D, outline = false): void => {
    scene.add(obj);
    objects.push(obj);
    if (outline) selected.push(obj);
  };

  const plinth = shade(new THREE.Mesh(new THREE.BoxGeometry(16.4, 1.1, 17.2), toonMaterial('#e7d5bc')), false);
  plinth.position.set(0, -0.56, 0);
  add(plinth);

  const ground = shade(new THREE.Mesh(new THREE.PlaneGeometry(15.2, 15.6), lawnMaterial()), false);
  ground.rotation.x = -Math.PI / 2;
  add(ground);

  addWall(add, walls, -7.15, 0, 0.7, 16.2, 1.35, stone());
  addWall(add, walls, 7.15, 0, 0.7, 16.2, 1.35, stone());
  addWall(add, walls, 0, 7.55, 15, 0.7, 1.15, stone());
  addWall(add, walls, -4.35, -7.55, 6.3, 0.7, 1.35, moss());
  addWall(add, walls, 4.35, -7.55, 6.3, 0.7, 1.35, moss());

  const beam = shade(new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.28, 0.55), stone()), false);
  beam.position.set(0, 1.7, -7.55);
  add(beam);

  const exitAlways = plan.kind === 'shop' || plan.kind === 'secret';
  const bars = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const bar = shade(new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.15, 0.1), toonMaterial('#efe6d6')));
    bar.position.set(-0.55 + i * 0.38, 0.58, 0);
    bars.add(bar);
  }
  bars.position.set(0, exitAlways ? 1.7 : 0, -7.55);
  add(bars, true);

  const gateBox: AABB = { minX: -1.15, maxX: 1.15, minZ: -7.95, maxZ: -7.15 };

  scatterGreens(add, rng, plan.kind);

  const plates: Plate[] = [];
  const shop: ShopStone[] = [];
  let page: PagePickup | null = null;
  let blossom: PagePickup | null = null;
  const spawns: SpawnSpot[] = [];
  const j = () => (rng() - 0.5) * 0.7;

  if (plan.kind === 'combat') {
    spawns.push({ kind: 'slime', x: -1.7 + j(), z: 0.2, gen: 0 });
    spawns.push({ kind: 'wisp', x: 2.3 + j() * 0.4, z: -1.5, gen: 0 });
    pillar(add, blocks, -4.4, 2.4);
    pillar(add, blocks, 4.5, -3.2);
  } else if (plan.kind === 'puzzle') {
    plates.push(makePlate(add, -2.6, -1.5));
    plates.push(makePlate(add, 2.7, -1.9));
    spawns.push({ kind: 'slime', x: 0.2, z: 2.3, gen: 2 });
  } else if (plan.kind === 'secret') {
    addWall(add, walls, -1.6, -0.4, 2.4, 0.5, 1.05, moss());
    page = makePage(add, plan.pageId ?? 'leaf', -4.7, -3.3);
    blossom = makeBlossom(add, 3.5, -3.5);
    const pond = new THREE.Mesh(new THREE.CircleGeometry(1.2, 24), waterMaterial());
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(3.3, 0.04, 1.1);
    add(pond);
    blocks.push({ x: 3.3, z: 1.1, r: 1.15 });
    spawns.push({ kind: 'wisp', x: -4.2, z: -1.6, gen: 0 });
  } else if (plan.kind === 'shop') {
    plan.shop.forEach((id, i) => {
      const def = charmById(id);
      const mesh = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, 0.28, 8), pulseMaterial('#f0c36a', '#ffe7a8')));
      mesh.position.set(-3 + i * 3, 0.16, -0.5);
      add(mesh, true);
      shop.push({
        id,
        name: def.name,
        x: mesh.position.x,
        z: -0.5,
        cost: def.cost,
        bought: false,
        hinted: false,
        mesh,
      });
    });
  } else if (plan.kind === 'elite') {
    spawns.push({ kind: 'beetle', x: 0.2 + j() * 0.3, z: -0.6, gen: 0 });
    spawns.push({ kind: 'wisp', x: -2.5, z: 1.7, gen: 0 });
    pillar(add, blocks, 4.6, 2.6);
    pillar(add, blocks, -4.6, -3.4);
  } else {
    spawns.push({ kind: 'boss', x: 0, z: -1.6, gen: 0 });
    for (const [x, z] of [
      [-4.8, -4.2],
      [4.8, -4.2],
      [-4.8, 2.8],
      [4.8, 2.8],
    ] as const) {
      pillar(add, blocks, x, z);
    }
  }

  return {
    kind: plan.kind,
    name: plan.name,
    walls,
    blocks,
    plates,
    gate: { t: exitAlways ? 1 : 0, bars },
    gateBox,
    exitOpen: exitAlways,
    rewarded: exitAlways,
    page,
    blossom,
    shop,
    spawn: { x: 0, z: 5.8 },
    spawns,
    objects,
  };
}

export function disposeDiorama(scene: THREE.Scene, selected: THREE.Object3D[], room: Diorama): void {
  for (const obj of room.objects) {
    scene.remove(obj);
    const i = selected.indexOf(obj);
    if (i >= 0) selected.splice(i, 1);
  }
  room.objects.length = 0;
}

function addWall(
  add: (obj: THREE.Object3D) => void,
  walls: AABB[],
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  mat: THREE.Material,
): void {
  const mesh = shade(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat));
  mesh.position.set(x, h * 0.5, z);
  add(mesh);
  walls.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
}

function pillar(add: (obj: THREE.Object3D) => void, blocks: Circle[], x: number, z: number): void {
  const mesh = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 1.5, 8), stone()));
  mesh.position.set(x, 0.75, z);
  add(mesh);
  blocks.push({ x, z, r: 0.42 });
}

function makePlate(add: (obj: THREE.Object3D, outline?: boolean) => void, x: number, z: number): Plate {
  const mesh = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.12, 12), pulseMaterial('#f0c36a', '#fff1c2')), false);
  mesh.position.set(x, 0.08, z);
  add(mesh, true);
  return { x, z, pressed: false, mesh };
}

function makePage(add: (obj: THREE.Object3D, outline?: boolean) => void, id: string, x: number, z: number): PagePickup {
  const mesh = shade(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.32), toonMaterial('#f7f1e4')));
  mesh.position.set(x, 0.2, z);
  mesh.rotation.y = 0.4;
  add(mesh, true);
  return { id, x, z, taken: false, mesh };
}

function makeBlossom(add: (obj: THREE.Object3D, outline?: boolean) => void, x: number, z: number): PagePickup {
  const mesh = shade(new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), pulseMaterial('#f4b6c8', '#ffe0ea')));
  mesh.position.set(x, 0.28, z);
  add(mesh, true);
  return { id: 'blossom', x, z, taken: false, mesh };
}

function scatterGreens(add: (obj: THREE.Object3D) => void, rng: () => number, kind: RoomPlan['kind']): void {
  const tufts: { x: number; y: number; z: number; s: number; ry: number }[] = [];
  const bushes: { x: number; y: number; z: number; s: number; ry: number }[] = [];
  for (let i = 0; i < 36; i++) {
    const x = (rng() - 0.5) * 12.4;
    const z = (rng() - 0.5) * 12.2;
    if (Math.abs(x) < 1.15) continue;
    if (Math.abs(x) < 1.4 && (z > 4.2 || z < -5.2)) continue;
    if (kind === 'boss' && x * x + (z + 1.6) * (z + 1.6) < 6) continue;
    tufts.push({ x, y: 0, z, s: 0.7 + rng() * 0.6, ry: rng() * 6 });
  }
  for (let i = 0; i < 7; i++) {
    const x = (rng() - 0.5) * 11;
    const z = (rng() - 0.5) * 10;
    if (Math.abs(x) < 1.8) continue;
    bushes.push({ x, y: 0.15, z, s: 0.7 + rng() * 0.45, ry: rng() * 6 });
  }
  const blade = new THREE.ConeGeometry(0.08, 0.55, 4);
  blade.translate(0, 0.28, 0);
  windField(add, blade, '#8ed07a', 0.22, tufts);
  const bush = new THREE.SphereGeometry(0.38, 8, 6);
  bush.scale(1, 0.7, 1);
  windField(add, bush, '#6fbf78', 0.08, bushes);
}

function windField(
  add: (obj: THREE.Object3D) => void,
  geo: THREE.BufferGeometry,
  hex: string,
  amount: number,
  spots: { x: number; y: number; z: number; s: number; ry: number }[],
): void {
  if (spots.length === 0) return;
  const phases = new Float32Array(spots.length);
  for (let i = 0; i < spots.length; i++) phases[i] = (i * 1.7) % (Math.PI * 2);
  const mat = windMaterial(hex, amount, instancedBufferAttribute(phases, 'float'));
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < spots.length; i++) {
    const p = spots[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.y = p.ry;
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  add(mesh);
}
