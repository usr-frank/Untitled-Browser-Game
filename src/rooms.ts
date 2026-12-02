import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  RepeatWrapping,
  Texture,
  type Scene,
} from 'three/webgpu';
import { texture, uv, vec2, vec3 } from 'three/tsl';
import type { Bank } from './assets';
import { box, type AABB } from './collision';
import { createBillboard, type SpriteRig } from './billboard';
import { mulberry32, pick, shuffle } from './rng';
import type { Kind } from './enemy';

export type RoomKind = 'combat' | 'puzzle' | 'treasure' | 'shop' | 'elite' | 'boss';
export type BiomeId = 'crypt' | 'garden' | 'forge';

export type Biome = {
  id: BiomeId;
  fog: number;
  hemi: number;
  ground: number;
  sun: number;
  floor: number;
  post: [number, number, number];
  torch: number;
};

const BIOMES: Record<BiomeId, Biome> = {
  crypt: { id: 'crypt', fog: 0x2c2830, hemi: 0xc9c4d4, ground: 0x3a3344, sun: 0xb9c4e0, floor: 0x5c5868, post: [0.86, 0.9, 1.08], torch: 0xff8a3a },
  garden: { id: 'garden', fog: 0xcbb892, hemi: 0xfff6e4, ground: 0x6a7a48, sun: 0xffe6c4, floor: 0x6d8454, post: [0.96, 1.08, 0.9], torch: 0xffb45a },
  forge: { id: 'forge', fog: 0x3a2218, hemi: 0xffc9a0, ground: 0x4a2a18, sun: 0xffb070, floor: 0x6a4638, post: [1.14, 0.9, 0.74], torch: 0xff6a22 },
};

export type RoomPlan = {
  kind: RoomKind;
  biome: BiomeId;
  foes: Kind[];
};

export type RunPlan = {
  seed: number;
  daily: boolean;
  label: string;
  rooms: RoomPlan[];
};

const FOES: Kind[] = ['beetle', 'goblin', 'slime'];

export function planRun(seed: number, daily: boolean, label: string): RunPlan {
  const rng = mulberry32(seed);
  const templates: RoomKind[][] = [
    ['combat', 'puzzle', 'treasure', 'combat', 'elite', 'boss'],
    ['combat', 'shop', 'combat', 'puzzle', 'elite', 'boss'],
    ['puzzle', 'combat', 'treasure', 'shop', 'elite', 'boss'],
    ['combat', 'treasure', 'combat', 'puzzle', 'elite', 'boss'],
  ];
  const kinds = templates[Math.floor(rng() * templates.length)]!;
  const biomes = shuffle(rng, ['crypt', 'garden', 'forge'] as BiomeId[]);
  const rooms = kinds.map((kind, index) => {
    const biome = kind === 'boss' ? 'crypt' : biomes[index % biomes.length]!;
    let foes: Kind[] = [];
    if (kind === 'combat') {
      foes = [pick(rng, FOES), pick(rng, FOES)];
      if (rng() < 0.55) foes.push(pick(rng, FOES));
    }
    if (kind === 'elite') foes = ['armor', rng() < 0.5 ? 'goblin' : 'slime'];
    if (kind === 'boss') foes = ['boss'];
    if (kind === 'treasure' && rng() < 0.16) foes = ['slime'];
    if (kind === 'combat' && foes.length > 3) foes = foes.slice(0, 3);
    return { kind, biome, foes };
  });
  return { seed, daily, label, rooms };
}

export type Crate = {
  mesh: Mesh;
  x: number;
  z: number;
  half: number;
};

export type Plate = { mesh: Mesh; x: number; z: number };

export type ShopSlot = {
  mesh: SpriteRig;
  x: number;
  z: number;
  price: number;
  relic: boolean;
  sold: boolean;
};

export type BuiltRoom = {
  plan: RoomPlan;
  biome: Biome;
  group: Group;
  solids: AABB[];
  torches: { x: number; z: number }[];
  spawns: { kind: Kind; x: number; z: number }[];
  crate: Crate | null;
  plate: Plate | null;
  chest: SpriteRig | null;
  chestOpen: SpriteRig | null;
  mimic: boolean;
  shop: ShopSlot[];
  lootGlow: SpriteRig[];
};

function std(map: Texture, rx: number, ry: number, color: number): MeshStandardNodeMaterial {
  map.wrapS = RepeatWrapping;
  map.wrapT = RepeatWrapping;
  const tint = new Color(color);
  const mat = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0.02 });
  mat.colorNode = texture(map, uv().mul(vec2(rx, ry))).rgb.mul(vec3(tint.r, tint.g, tint.b));
  return mat;
}

const W = 18;
const D = 14;

export function buildRoom(scene: Scene, bank: Bank, plan: RoomPlan, mimic: boolean): BuiltRoom {
  const biome = BIOMES[plan.biome];
  const group = new Group();
  scene.add(group);
  const solids: AABB[] = [];
  const wallH = 1.2;
  const floorTex = bank.moss;
  const floor = new Mesh(new PlaneGeometry(W, D), std(floorTex, W / 2, D / 2, biome.floor));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.02;
  floor.receiveShadow = true;
  group.add(floor);

  const addWall = (x: number, z: number, w: number, d: number) => {
    const mesh = new Mesh(new BoxGeometry(w, wallH, d), std(bank.wall, Math.max(1, w / 2), 1, 0xffffff));
    mesh.position.set(x, wallH / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    solids.push(box(x, z, w / 2, d / 2));
  };
  addWall(0, -D / 2, W + 0.8, 0.6);
  addWall(0, D / 2, W + 0.8, 0.6);
  addWall(-W / 2, 0, 0.6, D);
  addWall(W / 2, 0, 0.6, D);

  const torches = [
    { x: -6.4, z: -4.6 },
    { x: 6.4, z: -4.6 },
    { x: -6.4, z: 4.2 },
    { x: 6.4, z: 4.2 },
  ];
  for (const torch of torches) {
    const mesh = new Mesh(new CylinderGeometry(0.08, 0.1, 0.7, 6), std(bank.wood, 1, 1, 0xffffff));
    mesh.position.set(torch.x, 0.35, torch.z);
    mesh.castShadow = true;
    group.add(mesh);
  }

  const spawns: BuiltRoom['spawns'] = [];
  const spots = [
    { x: -2.6, z: -0.6 },
    { x: 2.8, z: -1.5 },
    { x: 0.2, z: -2.4 },
    { x: -1.4, z: 0.8 },
  ];
  plan.foes.forEach((kind, i) => {
    const spot = kind === 'boss' ? { x: 0, z: -1.2 } : spots[i % spots.length]!;
    spawns.push({ kind, ...spot });
  });

  let crate: Crate | null = null;
  let plate: Plate | null = null;
  if (plan.kind === 'puzzle') {
    const mesh = new Mesh(new BoxGeometry(1.3, 1.15, 1.3), std(bank.wood, 1, 1, 0xffffff));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(-2.4, 0.58, 0.2);
    group.add(mesh);
    crate = { mesh, x: -2.4, z: 0.2, half: 0.66 };
    const plateMesh = new Mesh(new CylinderGeometry(0.7, 0.7, 0.06, 16), std(bank.moss, 1, 1, 0xffe08a));
    plateMesh.position.set(2.6, 0.05, 0.2);
    group.add(plateMesh);
    plate = { mesh: plateMesh, x: 2.6, z: 0.2 };
  }

  let chest: SpriteRig | null = null;
  let chestOpen: SpriteRig | null = null;
  const lootGlow: SpriteRig[] = [];
  if (plan.kind === 'treasure' || plan.kind === 'boss') {
    chest = createBillboard(bank.chestClosed, 1, 1, 1.15, 1.05);
    chest.mesh.position.set(0, 0, -2.2);
    chest.glow.value = 0.9;
    group.add(chest.mesh);
    chestOpen = createBillboard(bank.chestOpen, 1, 1, 1.15, 1.05);
    chestOpen.mesh.position.set(0, 0, -2.2);
    chestOpen.mesh.visible = false;
    chestOpen.glow.value = 1;
    group.add(chestOpen.mesh);
    lootGlow.push(chest);
  }

  const shop: ShopSlot[] = [];
  if (plan.kind === 'shop') {
    const icons = [bank.ruby, bank.book, bank.pearl];
    icons.forEach((icon, i) => {
      const rig = createBillboard(icon, 1, 1, 0.7, 0.7);
      const x = -2.2 + i * 2.2;
      rig.mesh.position.set(x, 0.85, -1.6);
      rig.glow.value = 1.1;
      group.add(rig.mesh);
      shop.push({ mesh: rig, x, z: -1.6, price: 6 + i * 2, relic: i < 2, sold: false });
      lootGlow.push(rig);
    });
  }

  group.visible = false;
  return {
    plan,
    biome,
    group,
    solids,
    torches,
    spawns,
    crate,
    plate,
    chest,
    chestOpen,
    mimic,
    shop,
    lootGlow,
  };
}

