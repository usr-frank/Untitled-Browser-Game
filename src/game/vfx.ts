import * as THREE from 'three/webgpu';
import { color } from 'three/tsl';

interface Bit {
  mesh: THREE.Mesh;
  life: number;
  vx: number;
  vy: number;
  vz: number;
}

export class Sparks {
  private bits: Bit[] = [];
  private cursor = 0;

  constructor(scene: THREE.Scene, count = 20) {
    const geo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
    const mat = new THREE.MeshBasicNodeMaterial();
    mat.colorNode = color('#fff3cf');
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.bits.push({ mesh, life: 0, vx: 0, vy: 0, vz: 0 });
    }
  }

  burst(x: number, y: number, z: number, n = 6): void {
    for (let i = 0; i < n; i++) {
      const bit = this.bits[this.cursor];
      this.cursor = (this.cursor + 1) % this.bits.length;
      bit.life = 0.28 + Math.random() * 0.12;
      bit.mesh.visible = true;
      bit.mesh.position.set(x, y, z);
      bit.vx = (Math.random() - 0.5) * 4;
      bit.vy = 1.5 + Math.random() * 2.4;
      bit.vz = (Math.random() - 0.5) * 4;
    }
  }

  update(dt: number): void {
    if (dt <= 0) return;
    for (const bit of this.bits) {
      if (bit.life <= 0) continue;
      bit.life -= dt;
      bit.vy -= 9 * dt;
      bit.mesh.position.x += bit.vx * dt;
      bit.mesh.position.y = Math.max(0.05, bit.mesh.position.y + bit.vy * dt);
      bit.mesh.position.z += bit.vz * dt;
      const s = Math.max(0.2, bit.life * 3);
      bit.mesh.scale.setScalar(s);
      if (bit.life <= 0) bit.mesh.visible = false;
    }
  }
}
