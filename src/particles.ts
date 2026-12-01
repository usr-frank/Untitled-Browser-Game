import {
  AdditiveBlending,
  InstancedMesh,
  MeshBasicNodeMaterial,
  Object3D,
  PlaneGeometry,
  type Scene,
} from 'three/webgpu';
import { float, instancedArray, max, positionLocal, vec4 } from 'three/tsl';

const COUNT = 192;

type Storage = { value: { array: Float32Array; needsUpdate: boolean } };

/**
 * Hit, death, and pickup sparks.
 *
 * The CPU owns the simulation. Positions and lifetimes live in storage buffers
 * that the material reads as attributes, and they are re-uploaded once per
 * frame. An earlier version integrated them in a compute kernel while `burst`
 * rewrote the same buffers from a stale CPU copy, which snapped sparks that
 * were mid-flight back to their spawn point. With 192 particles the upload is
 * trivial, so there is one source of truth now.
 */
export function createParticles(scene: Scene) {
  const positionBuffer = instancedArray(COUNT, 'vec3');
  const lifeBuffer = instancedArray(COUNT, 'vec4');
  const colorBuffer = instancedArray(COUNT, 'vec3');
  const velocity = new Float32Array(COUNT * 3);

  const pos = positionBuffer as unknown as Storage;
  const life = lifeBuffer as unknown as Storage;
  const color = colorBuffer as unknown as Storage;
  // x = age, y = lifetime, z = size, w = random. Age >= lifetime means "dead".
  for (let i = 0; i < COUNT; i++) life.value.array[i * 4] = 5;

  const lifeAttr = lifeBuffer.toAttribute();
  const fade = max(float(0), float(1).sub(lifeAttr.x.div(max(lifeAttr.y, float(0.001)))));
  const origin = positionBuffer.toAttribute();
  const mat = new MeshBasicNodeMaterial();
  mat.transparent = true;
  mat.depthWrite = false;
  mat.blending = AdditiveBlending;
  mat.fog = false;
  mat.positionNode = origin.add(positionLocal.mul(lifeAttr.z).mul(float(0.35).add(fade)));
  mat.colorNode = vec4(colorBuffer.toAttribute(), fade);
  const mesh = new InstancedMesh(new PlaneGeometry(0.22, 0.22), mat, COUNT);
  const identity = new Object3D();
  for (let i = 0; i < COUNT; i++) mesh.setMatrixAt(i, identity.matrix);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  scene.add(mesh);

  let cursor = 0;
  let colorDirty = true;

  return {
    burst(x: number, y: number, z: number, r: number, g: number, b: number, n: number, speed = 3.2, size = 1) {
      const p = pos.value.array;
      const L = life.value.array;
      const c = color.value.array;
      for (let k = 0; k < n; k++) {
        const i = cursor++ % COUNT;
        const ang = Math.random() * Math.PI * 2;
        const sp = speed * (0.4 + Math.random());
        p[i * 3] = x;
        p[i * 3 + 1] = y + Math.random() * 0.4;
        p[i * 3 + 2] = z;
        velocity[i * 3] = Math.cos(ang) * sp;
        velocity[i * 3 + 1] = 0.6 + Math.random() * 2.4;
        velocity[i * 3 + 2] = Math.sin(ang) * sp;
        L[i * 4] = 0;
        L[i * 4 + 1] = 0.28 + Math.random() * 0.35;
        L[i * 4 + 2] = size * (0.7 + Math.random() * 0.8);
        L[i * 4 + 3] = Math.random();
        c[i * 3] = r;
        c[i * 3 + 1] = g;
        c[i * 3 + 2] = b;
      }
      colorDirty = true;
    },
    update(dt: number) {
      const step = Math.min(0.05, dt);
      const p = pos.value.array;
      const L = life.value.array;
      for (let i = 0; i < COUNT; i++) {
        if (L[i * 4]! >= L[i * 4 + 1]!) continue;
        p[i * 3]! += velocity[i * 3]! * step;
        p[i * 3 + 1]! += velocity[i * 3 + 1]! * step;
        p[i * 3 + 2]! += velocity[i * 3 + 2]! * step;
        velocity[i * 3 + 1]! -= 2.2 * step;
        L[i * 4]! += step;
      }
      pos.value.needsUpdate = true;
      life.value.needsUpdate = true;
      if (colorDirty) {
        color.value.needsUpdate = true;
        colorDirty = false;
      }
    },
  };
}

export type Particles = ReturnType<typeof createParticles>;
