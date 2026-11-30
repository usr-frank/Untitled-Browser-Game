import * as THREE from 'three/webgpu';
import { color, compute, float, Fn, If, instanceIndex, max, storage, vertexIndex } from 'three/tsl';

/**
 * WebGPU impact motes. A storage buffer is stepped with compute(), and the points
 * read that buffer. WebGL2 keeps the CPU spark pool instead. This is the experimental path.
 */

const COUNT = 96;

export class ImpactField {
  failed = false;
  private readonly renderer: THREE.WebGPURenderer;
  private readonly positions: THREE.StorageBufferAttribute;
  private readonly velocities: THREE.StorageBufferAttribute;
  private readonly computeNode: ReturnType<typeof compute>;
  private cursor = 0;

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene) {
    this.renderer = renderer;
    const pos = new Float32Array(COUNT * 4);
    const vel = new Float32Array(COUNT * 4);
    for (let i = 0; i < COUNT; i++) pos[i * 4 + 1] = -40;
    this.positions = new THREE.StorageBufferAttribute(pos, 4);
    this.velocities = new THREE.StorageBufferAttribute(vel, 4);

    const posW = storage(this.positions, 'vec4', COUNT);
    const velW = storage(this.velocities, 'vec4', COUNT);
    const posR = storage(this.positions, 'vec4', COUNT).toReadOnly();

    const logic = Fn(() => {
      const p = posW.element(instanceIndex);
      const v = velW.element(instanceIndex);
      If(p.w.greaterThan(0), () => {
        p.x.addAssign(v.x);
        p.y.addAssign(v.y);
        p.z.addAssign(v.z);
        v.y.subAssign(0.01);
        p.w.assign(max(p.w.sub(0.016), float(0)));
      });
    });

    this.computeNode = compute(logic(), COUNT);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
    const mat = new THREE.PointsNodeMaterial();
    mat.transparent = true;
    mat.depthWrite = false;
    mat.colorNode = color('#fff6d8');
    mat.positionNode = posR.element(vertexIndex).xyz;
    mat.sizeNode = posR.element(vertexIndex).w.mul(56);
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    scene.add(points);
  }

  burst(x: number, y: number, z: number, n = 8): void {
    const pos = this.positions.array as Float32Array;
    const vel = this.velocities.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const o = this.cursor * 4;
      this.cursor = (this.cursor + 1) % COUNT;
      pos[o] = x + (Math.random() - 0.5) * 0.25;
      pos[o + 1] = y;
      pos[o + 2] = z + (Math.random() - 0.5) * 0.25;
      pos[o + 3] = 0.32 + Math.random() * 0.22;
      vel[o] = (Math.random() - 0.5) * 0.07;
      vel[o + 1] = 0.035 + Math.random() * 0.05;
      vel[o + 2] = (Math.random() - 0.5) * 0.07;
      vel[o + 3] = 0;
    }
    this.positions.needsUpdate = true;
    this.velocities.needsUpdate = true;
  }

  update(): void {
    if (this.failed) return;
    try {
      this.renderer.compute(this.computeNode);
    } catch (error) {
      this.failed = true;
      console.warn('Impact compute disabled', error);
    }
  }
}
