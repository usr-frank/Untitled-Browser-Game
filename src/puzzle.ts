import * as THREE from 'three/webgpu';
import {
  CRYSTALS,
  MIRROR_STEP,
  initialMirrors,
  traceBeams,
  type MirrorState,
} from './puzzleMath';

export type PuzzleView = {
  pivots: THREE.Group[];
  beams: THREE.Mesh[];
  crystals: { mesh: THREE.Mesh; light: THREE.PointLight; id: string }[];
  bars: THREE.Mesh[];
};

export class LightPuzzle {
  readonly mirrors: MirrorState[] = initialMirrors();
  private readonly lit = new Set<string>();
  /** 0 closed, 1 sunk. */
  gate = 0;

  constructor(private readonly view: PuzzleView) {}

  get litCount(): number {
    return this.lit.size;
  }

  get solved(): boolean {
    return this.lit.size >= CRYSTALS.length;
  }

  get blocking(): boolean {
    return this.gate < 0.5;
  }

  reset(): void {
    const fresh = initialMirrors();
    fresh.forEach((mirror, index) => {
      this.mirrors[index].yaw = mirror.yaw;
    });
    this.lit.clear();
    this.gate = 0;
    this.sync();
  }

  nearest(x: number, z: number): number | null {
    let best = -1;
    let bestD = 2.4;
    this.mirrors.forEach((mirror, index) => {
      const d = Math.hypot(mirror.x - x, mirror.z - z);
      if (d < bestD) {
        bestD = d;
        best = index;
      }
    });
    return best < 0 ? null : best;
  }

  rotate(index: number, dir: number): void {
    this.mirrors[index].yaw += dir * MIRROR_STEP;
  }

  update(dt: number): { newlyLit: string[]; gateJustOpened: boolean } {
    const traced = traceBeams(this.mirrors);
    const newlyLit: string[] = [];
    for (const id of traced.lit) {
      if (!this.lit.has(id)) {
        this.lit.add(id);
        newlyLit.push(id);
      }
    }
    const wasBlocking = this.blocking;
    if (this.solved) this.gate = Math.min(1, this.gate + dt / 0.65);
    this.sync(traced.segments);
    return { newlyLit, gateJustOpened: wasBlocking && !this.blocking };
  }

  private sync(segments = traceBeams(this.mirrors).segments): void {
    this.mirrors.forEach((mirror, index) => {
      const pivot = this.view.pivots[index];
      if (pivot) pivot.rotation.y = Math.PI / 2 - mirror.yaw;
    });

    this.view.beams.forEach((mesh, index) => {
      const seg = segments[index];
      if (!seg) {
        mesh.visible = false;
        return;
      }
      const dx = seg.bx - seg.ax;
      const dz = seg.bz - seg.az;
      const len = Math.hypot(dx, dz);
      mesh.visible = len > 0.2;
      if (!mesh.visible) return;
      mesh.scale.set(1, 1, len);
      mesh.position.set((seg.ax + seg.bx) / 2, 1.18, (seg.az + seg.bz) / 2);
      mesh.rotation.y = Math.atan2(dx, dz);
    });

    const time = performance.now() / 1000;
    for (const crystal of this.view.crystals) {
      const on = this.lit.has(crystal.id);
      const mat = crystal.mesh.material as THREE.MeshStandardMaterial;
      mat.emissive.set(on ? '#c8fff8' : '#8a5a14');
      mat.color.set(on ? '#f3fffd' : '#d09a3e');
      mat.emissiveIntensity = on ? 4.2 : 1.15;
      crystal.light.color.set(on ? '#9af4ee' : '#e2b15c');
      crystal.light.intensity = on ? 7 : 1.4;
      const pulse = on ? 1 + Math.sin(time * 4) * 0.07 : 1;
      crystal.mesh.scale.setScalar(pulse);
    }

    this.view.bars.forEach((bar) => {
      bar.position.y = 1.2 - this.gate * 2.5;
    });
  }
}
