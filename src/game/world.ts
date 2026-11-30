import * as THREE from 'three/webgpu';
import { instancedBufferAttribute } from 'three/tsl';
import type { AABB, Circle } from './collision';
import { TUNE } from './tune';
import { groundMaterial, pulseMaterial, shade, toonMaterial, waterMaterial, windMaterial } from '../render/materials';

export interface Plate {
  x: number;
  z: number;
  pressed: boolean;
  mesh: THREE.Mesh;
}

export interface Gate {
  t: number;
  bars: THREE.Group;
  announced: boolean;
}

export interface Pickup {
  x: number;
  z: number;
  taken: boolean;
  mesh: THREE.Object3D;
}

export interface World {
  walls: AABB[];
  blocks: Circle[];
  plates: Plate[];
  gate: Gate;
  gateBox: AABB;
  manual: Pickup;
  blossom: Pickup;
  spawn: { x: number; z: number };
  slimeSpawns: { x: number; z: number }[];
  bossSpawn: { x: number; z: number };
  sun: THREE.DirectionalLight;
  platesDone: boolean;
  bossAnnounced: boolean;
}

const stone = () => toonMaterial('#f3e6d2');
const stoneDark = () => toonMaterial('#e4d3ba');
const mossStone = () => toonMaterial('#d5e0c4');

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function addWall(scene: THREE.Scene, walls: AABB[], x: number, z: number, w: number, d: number, h: number, mat: THREE.Material): void {
  const mesh = shade(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat));
  mesh.position.set(x, h * 0.5, z);
  scene.add(mesh);
  walls.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
}

function arch(scene: THREE.Scene, z: number, mat: THREE.Material): void {
  const beam = shade(new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.32, 0.7), mat), false);
  beam.position.set(0, 1.85, z);
  scene.add(beam);
}

function windField(
  scene: THREE.Scene,
  geo: THREE.BufferGeometry,
  hex: string,
  amount: number,
  spots: { x: number; y: number; z: number; s: number; ry: number }[],
  cast: boolean,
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
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  scene.add(mesh);
}

export function buildWorld(scene: THREE.Scene, selected: THREE.Object3D[]): World {
  scene.background = new THREE.Color('#c5e4fb');
  scene.fog = new THREE.FogExp2('#d7eefc', 0.018);

  scene.add(new THREE.HemisphereLight('#fff6ea', '#8fbf86', 0.85));
  const sun = new THREE.DirectionalLight('#fff8ef', 2.15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.035;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 48;
  const span = 12;
  sun.shadow.camera.left = -span;
  sun.shadow.camera.right = span;
  sun.shadow.camera.top = span;
  sun.shadow.camera.bottom = -span;
  scene.add(sun);
  scene.add(sun.target);

  const plinth = shade(new THREE.Mesh(new THREE.BoxGeometry(22, 1.15, 44), toonMaterial('#e7d5bc')), false);
  plinth.position.set(0.4, -0.58, -3.4);
  scene.add(plinth);

  const ground = shade(new THREE.Mesh(new THREE.PlaneGeometry(20, 42), groundMaterial()), false);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0.4, 0, -3.4);
  scene.add(ground);

  const walls: AABB[] = [];
  const cream = stone();
  const dark = stoneDark();
  const moss = mossStone();

  // Outer shell. East side is split so a nook can open off the entrance.
  addWall(scene, walls, 0, 15.85, 18.2, 0.9, 1.35, cream);
  addWall(scene, walls, 0, -22.75, 18.2, 0.9, 1.45, dark);
  addWall(scene, walls, -8.7, -3.45, 0.9, 38.4, 1.4, cream);
  addWall(scene, walls, 8.7, -6.25, 0.9, 32.6, 1.25, cream);
  addWall(scene, walls, 8.7, 14.55, 0.9, 2.4, 1.15, moss);
  // Alcove caps.
  addWall(scene, walls, 10.7, 10.05, 4.2, 0.7, 1.05, moss);
  addWall(scene, walls, 10.7, 13.45, 4.2, 0.7, 1.15, cream);
  addWall(scene, walls, 12.65, 11.75, 0.7, 3.5, 1.2, dark);

  // Room dividers with a walking gap, plus a beam so the gap reads as an arch.
  addWall(scene, walls, -5.05, 7.25, 6.7, 0.8, 1.15, cream);
  addWall(scene, walls, 5.05, 7.25, 6.7, 0.8, 2.05, dark);
  arch(scene, 7.25, dark);
  addWall(scene, walls, -5.05, -1.45, 6.7, 0.8, 1.55, dark);
  addWall(scene, walls, 5.05, -1.45, 6.7, 0.8, 0.85, moss);
  arch(scene, -1.45, cream);

  // Gate wall. The centre gap is filled by the bars while they are down.
  addWall(scene, walls, -4.85, -11.25, 7.5, 0.85, 1.7, dark);
  addWall(scene, walls, 4.85, -11.25, 7.5, 0.85, 1.7, dark);

  // A fallen drum you can put between yourself and a lunge.
  const drum = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 2.1, 8), dark));
  drum.rotation.z = Math.PI / 2;
  drum.rotation.y = 0.4;
  drum.position.set(3.55, 0.42, 1.15);
  scene.add(drum);
  walls.push({ minX: 2.45, maxX: 4.7, minZ: 0.55, maxZ: 1.75 });

  const blocks: Circle[] = [{ x: -2.55, z: 3.55, r: 1.48 }];
  const pond = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.62, 0.08, 28), waterMaterial());
  pond.position.set(-2.55, 0.05, 3.55);
  scene.add(pond);
  const rim = shade(new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.11, 6, 22), cream), false);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(-2.55, 0.08, 3.55);
  scene.add(rim);
  const padMat = toonMaterial('#7db87a');
  for (const [px, pz, sc] of [[-2.1, 3.2, 0.28], [-3.05, 3.9, 0.22], [-2.35, 4.15, 0.18]] as const) {
    const pad = shade(new THREE.Mesh(new THREE.CircleGeometry(sc, 8), padMat), false);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(px, 0.1, pz);
    scene.add(pad);
  }

  // Boss-court columns. The south one is left out so the gate is a door, not a wall of stone.
  const columnMat = stone();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.sin(a) * 5.3;
    const z = TUNE.boss.homeZ + Math.cos(a) * 5.3;
    if (z > -14.4) continue;
    const col = new THREE.Group();
    const base = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.55, 0.22, 8), columnMat));
    base.position.y = 0.11;
    const shaft = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 1.35, 8), columnMat));
    shaft.position.y = 0.85;
    const cap = shade(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 0.7), dark));
    cap.position.y = 1.6;
    col.add(base, shaft, cap);
    col.position.set(x, 0, z);
    scene.add(col);
    blocks.push({ x, z, r: 0.5 });
  }

  const hills = new THREE.ConeGeometry(1, 1.6, 6);
  hills.translate(0, 0.8, 0);
  const hillMat = toonMaterial('#d7efc4');
  for (const [hx, hz, hs] of [[-9.6, 16.4, 2.4], [9.8, 16.2, 2.1], [-10.2, -22.2, 2.8], [10.4, -21.6, 2.2], [0, -24.4, 3.1]] as const) {
    const hill = shade(new THREE.Mesh(hills, hillMat), false);
    hill.position.set(hx, 0, hz);
    hill.scale.setScalar(hs);
    scene.add(hill);
  }

  const bushGeo = new THREE.SphereGeometry(0.55, 8, 6);
  bushGeo.translate(0, 0.4, 0);
  const flowerGeo = new THREE.SphereGeometry(0.16, 6, 5);
  flowerGeo.translate(0, 0.16, 0);
  const grassGeo = new THREE.ConeGeometry(0.12, 0.45, 4);
  grassGeo.translate(0, 0.22, 0);
  const canopyGeo = new THREE.ConeGeometry(0.85, 1.5, 7);
  canopyGeo.translate(0, 1.15, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.16, 0.7, 6);
  trunkGeo.translate(0, 0.35, 0);

  const rand = rng(20261130);
  const bushes: { x: number; y: number; z: number; s: number; ry: number }[] = [];
  const flowers: { x: number; y: number; z: number; s: number; ry: number }[] = [];
  const grasses: { x: number; y: number; z: number; s: number; ry: number }[] = [];
  const clearOf = (x: number, z: number) => {
    if (Math.abs(x) < 2.05 && z < 15.2 && z > -12.2) return false;
    const pdx = x + 2.55;
    const pdz = z - 3.55;
    if (pdx * pdx + pdz * pdz < 2.3 * 2.3) return false;
    const bdx = x - TUNE.boss.homeX;
    const bdz = z - TUNE.boss.homeZ;
    if (bdx * bdx + bdz * bdz < 2.6 * 2.6) return false;
    if (x * x + (z - 12) * (z - 12) < 1.7 * 1.7) return false;
    if (Math.abs(x - 3.5) < 1.4 && Math.abs(z - 1.15) < 1) return false;
    if (x < -7.6 || (x > 7.6 && !(x < 12.2 && z > 10.2 && z < 13.2))) return false;
    if (z > 15.1 || z < -22) return false;
    return true;
  };
  for (let n = 0; n < 80 && bushes.length < 16; n++) {
    const x = -7.2 + rand() * 18.5;
    const z = -21 + rand() * 35;
    if (!clearOf(x, z)) continue;
    bushes.push({ x, y: 0, z, s: 0.75 + rand() * 0.7, ry: rand() * 6 });
  }
  for (let n = 0; n < 160 && flowers.length < 48; n++) {
    const x = -7.3 + rand() * 19;
    const z = -21 + rand() * 35.5;
    if (!clearOf(x, z)) continue;
    flowers.push({ x, y: 0, z, s: 0.7 + rand() * 0.8, ry: rand() * 6 });
  }
  for (let n = 0; n < 120 && grasses.length < 36; n++) {
    const x = -7.4 + rand() * 19;
    const z = -21 + rand() * 35;
    if (!clearOf(x, z)) continue;
    grasses.push({ x, y: 0, z, s: 0.8 + rand() * 0.9, ry: rand() * 6 });
  }
  windField(scene, bushGeo, '#6fbf78', 0.16, bushes, true);
  windField(scene, flowerGeo, '#f4b6c8', 0.28, flowers.filter((_, i) => i % 2 === 0), false);
  windField(scene, flowerGeo, '#ffe29a', 0.26, flowers.filter((_, i) => i % 2 === 1), false);
  windField(scene, grassGeo, '#8ed08a', 0.34, grasses, false);

  const trees: { x: number; z: number; s: number }[] = [
    { x: -6.3, z: 13.4, s: 1.15 },
    { x: 6.2, z: 12.6, s: 1 },
    { x: -6.5, z: 2.2, s: 1.25 },
    { x: 6.4, z: -4.6, s: 1.1 },
    { x: -6.1, z: -8.4, s: 1.05 },
    { x: 6.3, z: -16.4, s: 1.2 },
    { x: -5.6, z: -19.8, s: 0.95 },
  ];
  const trunkMat = toonMaterial('#c9956a');
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  const dummy = new THREE.Object3D();
  const canopySpots = trees.map((t) => {
    dummy.position.set(t.x, 0, t.z);
    dummy.scale.setScalar(t.s);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(trees.indexOf(t), dummy.matrix);
    return { x: t.x, y: 0.08, z: t.z, s: t.s, ry: t.s * 1.7 };
  });
  trunks.instanceMatrix.needsUpdate = true;
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  scene.add(trunks);
  windField(scene, canopyGeo, '#7ec98a', 0.2, canopySpots, true);

  const plateMat = toonMaterial('#f7f1e4');
  const plates: Plate[] = [
    { x: -3.5, z: -7.9, pressed: false, mesh: shade(new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.78, 0.16, 18), plateMat)) },
    { x: 3.7, z: -8.5, pressed: false, mesh: shade(new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.78, 0.16, 18), plateMat)) },
  ];
  for (const plate of plates) {
    plate.mesh.position.set(plate.x, 0.1, plate.z);
    scene.add(plate.mesh);
    selected.push(plate.mesh);
  }

  const bars = new THREE.Group();
  const barMat = toonMaterial('#d9cbb6');
  for (let i = 0; i < 5; i++) {
    const bar = shade(new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.7, 0.14), barMat));
    bar.position.set(-0.8 + i * 0.4, 0.85, 0);
    bars.add(bar);
  }
  const lintel = shade(new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.18, 0.22), dark));
  lintel.position.y = 1.75;
  bars.add(lintel);
  bars.position.set(0, 0, -11.25);
  scene.add(bars);
  selected.push(bars);

  const page = new THREE.Group();
  const paper = shade(new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.05, 0.68), pulseMaterial('#fff8ea', '#ffe29a')), false);
  const mark = shade(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.08), toonMaterial('#e07a6a')), false);
  mark.position.set(0, 0.035, -0.12);
  page.add(paper, mark);
  page.position.set(-2.7, 0.2, 11.4);
  scene.add(page);
  selected.push(page);

  const bloom = new THREE.Group();
  const petal = shade(new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), pulseMaterial('#f7b6c8', '#ffd0dc')), false);
  petal.scale.set(1.4, 0.7, 1.4);
  petal.position.y = 0.28;
  const heart = shade(new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), toonMaterial('#ffe29a')), false);
  heart.position.y = 0.34;
  const stem = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.28, 5), toonMaterial('#6fbf78')), false);
  stem.position.y = 0.14;
  bloom.add(petal, heart, stem);
  bloom.position.set(10.75, 0, 11.7);
  scene.add(bloom);
  selected.push(bloom);

  return {
    walls,
    blocks,
    plates,
    gate: { t: 0, bars, announced: false },
    gateBox: { minX: -1.08, maxX: 1.08, minZ: -11.7, maxZ: -10.8 },
    manual: { x: -2.7, z: 11.4, taken: false, mesh: page },
    blossom: { x: 10.75, z: 11.7, taken: false, mesh: bloom },
    spawn: { x: 0, z: 12.15 },
    slimeSpawns: [
      { x: 2.6, z: 4.15 },
      { x: -3.4, z: -5.2 },
      { x: 2.8, z: -4.7 },
    ],
    bossSpawn: { x: TUNE.boss.homeX, z: TUNE.boss.homeZ },
    sun,
    platesDone: false,
    bossAnnounced: false,
  };
}

export function resetWorld(world: World): void {
  for (const plate of world.plates) {
    plate.pressed = false;
    plate.mesh.position.y = 0.1;
    const mat = plate.mesh.material as THREE.MeshToonNodeMaterial;
    mat.color.set('#f7f1e4');
  }
  world.gate.t = 0;
  world.gate.announced = false;
  world.gate.bars.position.y = 0;
  world.manual.taken = false;
  world.manual.mesh.visible = true;
  world.blossom.taken = false;
  world.blossom.mesh.visible = true;
  world.platesDone = false;
  world.bossAnnounced = false;
}
