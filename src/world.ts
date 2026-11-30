import * as THREE from 'three/webgpu';
import { color, length, mix, positionWorld, sin, uniform } from 'three/tsl';
import { LAYER_WATER, LAYER_WRAITH } from './config';
import { CRYSTALS, MIRRORS, SOURCES } from './puzzleMath';
import { createMirror, createMirrorStoneMaterial, createWaterMaterial, type MirrorNode } from './water';
import type { AABB, Circle } from './collision';
import type { PuzzleView } from './puzzle';

export type Temple = {
  mirror: MirrorNode;
  ssrAmount: ReturnType<typeof uniform>;
  view: PuzzleView;
  staticBoxes: AABB[];
  gateBox: AABB;
  circles: Circle[];
  altar: THREE.Mesh;
  altarLight: THREE.PointLight;
};

function lightLayers(light: THREE.Light): void {
  light.layers.enable(LAYER_WRAITH);
  light.layers.enable(LAYER_WATER);
}

export function buildTemple(scene: THREE.Scene): Temple {
  scene.background = new THREE.Color(0x123840);
  scene.fog = new THREE.Fog(0x164248, 36, 82);

  const hemi = new THREE.HemisphereLight(0xe9fff8, 0x243834, 1.55);
  lightLayers(hemi);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe2b8, 3.2);
  sun.position.set(12, 22, -10);
  sun.target.position.set(0, 0, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.04;
  const shadow = sun.shadow.camera;
  shadow.left = -22;
  shadow.right = 22;
  shadow.top = 30;
  shadow.bottom = -26;
  shadow.near = 2;
  shadow.far = 52;
  lightLayers(sun);
  scene.add(sun, sun.target);

  const wallMat = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color('#1a4248'), roughness: 0.9, metalness: 0.02 });
  const goldMat = new THREE.MeshStandardNodeMaterial({
    color: new THREE.Color('#e2b15c'),
    roughness: 0.32,
    metalness: 0.72,
    emissive: new THREE.Color('#4a3414'),
    emissiveIntensity: 0.35,
  });
  const underMat = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color('#1d5c66'), roughness: 0.88, metalness: 0.04 });
  const rings = sin(length(positionWorld.xz).mul(1.7));
  underMat.colorNode = mix(color(new THREE.Color('#14545c')), color(new THREE.Color('#7ee0d8')), rings.mul(0.5).add(0.5).mul(0.55));
  const padMat = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color('#24555c'), roughness: 0.7, metalness: 0.15 });

  const under = new THREE.Mesh(new THREE.PlaneGeometry(28, 50), underMat);
  under.rotation.x = -Math.PI / 2;
  under.position.set(0, 0, 1);
  under.receiveShadow = true;
  scene.add(under);

  const mirror = createMirror();
  const ssrAmount = uniform(1);
  const stoneMat = createMirrorStoneMaterial(mirror, ssrAmount);
  const stone = new THREE.Mesh(new THREE.PlaneGeometry(25.6, 11.4), stoneMat);
  stone.rotation.x = -Math.PI / 2;
  stone.position.set(0, 0.2, -16.5);
  stone.receiveShadow = true;
  scene.add(stone);

  const waterMat = createWaterMaterial(mirror);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(25.6, 37.2), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0.12, 6.4);
  water.layers.set(LAYER_WATER);
  water.renderOrder = 2;
  water.add(mirror.target);
  scene.add(water);

  for (let i = -2; i <= 2; i++) {
    const inlay = new THREE.Mesh(new THREE.BoxGeometry(8, 0.02, 0.08), goldMat);
    inlay.position.set(0, 0.03, i * 3.2);
    inlay.receiveShadow = true;
    scene.add(inlay);
  }

  const staticBoxes: AABB[] = [
    { minX: -14.3, maxX: 14.3, minZ: -23.3, maxZ: -21.6 },
    { minX: -14.3, maxX: 14.3, minZ: 24.6, maxZ: 26.3 },
    { minX: -14.3, maxX: -12.8, minZ: -23.3, maxZ: 26.3 },
    { minX: 12.8, maxX: 14.3, minZ: -23.3, maxZ: 26.3 },
    { minX: -12.8, maxX: -2.55, minZ: 6.7, maxZ: 8.15 },
    { minX: 2.55, maxX: 12.8, minZ: 6.7, maxZ: 8.15 },
  ];
  const gateBox: AABB = { minX: -2.55, maxX: 2.55, minZ: 6.7, maxZ: 8.15 };
  for (const box of staticBoxes) addWall(scene, box, wallMat, goldMat);

  const circles: Circle[] = [];
  const pillarSpots = [
    [-9.2, -16.2], [9.2, -16.2],
    [-9.4, 12.2], [9.4, 12.2],
    [-9.4, 20.2], [9.4, 20.2],
    [-6.2, 16], [6.2, 16],
  ];
  for (const [x, z] of pillarSpots) {
    addPillar(scene, x, z, wallMat, goldMat);
    circles.push({ x, z, r: 0.58 });
  }

  const pivots: THREE.Group[] = [];
  for (const def of MIRRORS) {
    pivots.push(addMirror(scene, def.x, def.z, goldMat));
    circles.push({ x: def.x, z: def.z, r: 0.62 });
  }

  const crystals: PuzzleView['crystals'] = [];
  for (const def of CRYSTALS) {
    crystals.push(addCrystal(scene, def.id, def.x, def.z));
    circles.push({ x: def.x, z: def.z, r: 0.42 });
  }

  for (const source of SOURCES) {
    addSource(scene, source.x, source.z, padMat);
    circles.push({ x: source.x, z: source.z, r: 0.48 });
  }

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffe7a8,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const beams: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 1), beamMat);
    mesh.visible = false;
    mesh.renderOrder = 3;
    mesh.layers.enable(LAYER_WATER);
    scene.add(mesh);
    beams.push(mesh);
  }

  const barMat = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color('#8fd0d4'), roughness: 0.25, metalness: 0.85, emissive: new THREE.Color('#1a6a72'), emissiveIntensity: 0.4 });
  const bars: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.1, 8), barMat);
    bar.position.set(-1.9 + i * 0.76, 1.2, 7.4);
    bar.castShadow = true;
    scene.add(bar);
    bars.push(bar);
  }

  const altarMat = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color('#e2b15c'), roughness: 0.3, metalness: 1, emissive: new THREE.Color('#3a2a10'), emissiveIntensity: 0.25 });
  const altar = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.3, 0.45, 8), altarMat);
  altar.position.set(0, 0.28, 22.2);
  altar.castShadow = true;
  altar.receiveShadow = true;
  scene.add(altar);
  const altarLight = new THREE.PointLight(0xe2b15c, 1.2, 8, 2);
  altarLight.position.set(0, 1.4, 22.2);
  lightLayers(altarLight);
  scene.add(altarLight);
  circles.push({ x: 0, z: 22.2, r: 1.05 });

  return {
    mirror,
    ssrAmount,
    view: { pivots, beams, crystals, bars },
    staticBoxes,
    gateBox,
    circles,
    altar,
    altarLight,
  };
}

export function setSsrAmount(temple: Temple, on: boolean): void {
  temple.ssrAmount.value = on ? 1 : 0;
}

function addWall(scene: THREE.Scene, box: AABB, mat: THREE.Material, gold: THREE.Material): void {
  const w = box.maxX - box.minX;
  const d = box.maxZ - box.minZ;
  const h = 1.55;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set((box.minX + box.maxX) / 2, h / 2, (box.minZ + box.maxZ) / 2);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), gold);
  cap.position.set(mesh.position.x, h + 0.02, mesh.position.z);
  cap.castShadow = true;
  scene.add(cap);
}

function addPillar(scene: THREE.Scene, x: number, z: number, mat: THREE.Material, gold: THREE.Material): void {
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 2.15, 8), mat);
  shaft.position.set(x, 1.08, z);
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 8), gold);
  cap.position.set(x, 2.2, z);
  cap.castShadow = true;
  scene.add(shaft, cap);
}

function addMirror(scene: THREE.Scene, x: number, z: number, gold: THREE.Material): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(x, 0, z);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.5, 0.12), gold);
  frame.position.y = 1.15;
  frame.castShadow = true;
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(2.05, 1.22, 0.04),
    new THREE.MeshStandardNodeMaterial({ color: new THREE.Color('#d7fff8'), roughness: 0.05, metalness: 1, emissive: new THREE.Color('#14383c'), emissiveIntensity: 0.3 }),
  );
  glass.position.set(0, 1.15, 0.06);
  const chevron = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.28, 4), gold);
  chevron.rotation.x = Math.PI / 2;
  chevron.position.set(0, 1.15, 0.22);
  pivot.add(frame, glass, chevron);
  scene.add(pivot);
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.35, 8), gold);
  plinth.position.set(x, 0.2, z);
  plinth.castShadow = true;
  scene.add(plinth);
  return pivot;
}

function addCrystal(scene: THREE.Scene, id: string, x: number, z: number): PuzzleView['crystals'][number] {
  const mat = new THREE.MeshStandardNodeMaterial({
    color: new THREE.Color('#d09a3e'),
    emissive: new THREE.Color('#8a5a14'),
    emissiveIntensity: 1.15,
    roughness: 0.15,
    metalness: 0.2,
  });
  const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), mat);
  mesh.position.set(x, 1.2, z);
  mesh.castShadow = true;
  const stand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.36, 0.5, 6),
    new THREE.MeshStandardNodeMaterial({ color: new THREE.Color('#21464c'), roughness: 0.8 }),
  );
  stand.position.set(x, 0.4, z);
  stand.castShadow = true;
  const light = new THREE.PointLight(0xe2b15c, 1.4, 7, 2);
  light.position.set(x, 1.5, z);
  light.layers.enable(LAYER_WRAITH);
  light.layers.enable(LAYER_WATER);
  scene.add(mesh, stand, light);
  return { mesh, light, id };
}

function addSource(scene: THREE.Scene, x: number, z: number, pad: THREE.Material): void {
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.7, 8), pad);
  base.position.set(x, 0.4, z);
  base.castShadow = true;
  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 16, 12),
    new THREE.MeshStandardNodeMaterial({ color: new THREE.Color('#fff1c9'), emissive: new THREE.Color('#ffd98a'), emissiveIntensity: 3, roughness: 0.2 }),
  );
  orb.position.set(x, 1.15, z);
  const light = new THREE.PointLight(0xffd98a, 3.5, 6, 2);
  light.position.set(x, 1.3, z);
  light.layers.enable(LAYER_WRAITH);
  light.layers.enable(LAYER_WATER);
  scene.add(base, orb, light);
}
