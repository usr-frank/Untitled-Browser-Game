import * as THREE from 'three/webgpu';
import type { Feel } from './feel';

const OFFSET = new THREE.Vector3(0, 15.2, -11.2);

/** Fixed-angle follow. Look-ahead is a proposal, not a locked camera. */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private readonly focus = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private readonly base = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly shake = new THREE.Vector3();
  private ready = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(32, aspect, 0.2, 150);
  }

  snap(x: number, z: number): void {
    this.focus.set(x, 0.6, z);
    this.desired.copy(this.focus).add(OFFSET);
    this.base.copy(this.desired);
    this.camera.position.copy(this.desired);
    this.camera.lookAt(this.focus);
    this.ready = true;
  }

  update(dt: number, x: number, z: number, facing: number, feel: Feel, time: number): void {
    const ahead = 1.15;
    this.focus.set(x + Math.sin(facing) * ahead, 0.7, z + Math.cos(facing) * ahead);
    this.focus.x = THREE.MathUtils.clamp(this.focus.x, -8, 8);
    this.focus.z = THREE.MathUtils.clamp(this.focus.z, -16, 20);
    this.desired.copy(this.focus).add(OFFSET);
    if (!this.ready) this.snap(x, z);
    const k = 1 - Math.exp(-4.2 * dt);
    this.base.lerp(this.desired, k);
    const o = feel.offset(time);
    this.shake.set(o.x, o.y, o.z);
    this.camera.position.copy(this.base).add(this.shake);
    this.look.copy(this.focus).add(this.shake);
    this.camera.lookAt(this.look);
  }
}
