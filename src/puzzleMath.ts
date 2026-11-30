// Pure beam puzzle. Authored so the solved yaws are a proposal layout, checked by verifyPuzzle().

export const DEG = Math.PI / 180;
export const MIRROR_STEP = 45 * DEG;

export type MirrorDef = {
  id: string;
  x: number;
  z: number;
  /** Yaw whose normal (cos yaw, sin yaw) solves this mirror. */
  solved: number;
  /** Added to solved for the starting yaw. */
  offset: number;
  half: number;
};

export type SourceDef = { x: number; z: number; dx: number; dz: number };
export type CrystalDef = { id: string; x: number; z: number; radius: number };

export const MIRRORS: readonly MirrorDef[] = [
  { id: 'west', x: -3, z: -3, solved: 135 * DEG, offset: 90 * DEG, half: 1.15 },
  { id: 'north', x: -3, z: 4, solved: -45 * DEG, offset: 90 * DEG, half: 1.15 },
  { id: 'east', x: 2, z: -7, solved: 45 * DEG, offset: -90 * DEG, half: 1.15 },
];

export const SOURCES: readonly SourceDef[] = [
  { x: -11, z: -3, dx: 1, dz: 0 },
  { x: 10, z: -7, dx: -1, dz: 0 },
];

export const CRYSTALS: readonly CrystalDef[] = [
  { id: 'north', x: 6, z: 4, radius: 1.05 },
  { id: 'south', x: 2, z: 0.4, radius: 1.05 },
];

export type MirrorState = { x: number; z: number; yaw: number; half: number };

export type BeamSegment = { ax: number; az: number; bx: number; bz: number };

function raySegment(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number | null {
  const sx = bx - ax;
  const sz = bz - az;
  const den = dx * sz - dz * sx;
  if (Math.abs(den) < 1e-8) return null;
  const qpx = ax - ox;
  const qpz = az - oz;
  const t = (qpx * sz - qpz * sx) / den;
  const s = (qpx * dz - qpz * dx) / den;
  if (t > 0.08 && s >= -0.02 && s <= 1.02) return t;
  return null;
}

function segmentOf(m: MirrorState): { ax: number; az: number; bx: number; bz: number; nx: number; nz: number } {
  const nx = Math.cos(m.yaw);
  const nz = Math.sin(m.yaw);
  const tx = -nz;
  const tz = nx;
  return {
    ax: m.x - tx * m.half,
    az: m.z - tz * m.half,
    bx: m.x + tx * m.half,
    bz: m.z + tz * m.half,
    nx,
    nz,
  };
}

/** Trace every source. A crystal on a segment absorbs the beam. */
export function traceBeams(mirrors: readonly MirrorState[], maxDist = 26, bounces = 5): {
  segments: BeamSegment[];
  lit: Set<string>;
} {
  const segments: BeamSegment[] = [];
  const lit = new Set<string>();

  for (const src of SOURCES) {
    let x = src.x;
    let z = src.z;
    let dx = src.dx;
    let dz = src.dz;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    let skip = -1;

    for (let bounce = 0; bounce <= bounces; bounce++) {
      let bestT = maxDist;
      let bestI = -1;
      let bestNx = 0;
      let bestNz = 0;
      for (let i = 0; i < mirrors.length; i++) {
        if (i === skip) continue;
        const seg = segmentOf(mirrors[i]);
        const t = raySegment(x, z, dx, dz, seg.ax, seg.az, seg.bx, seg.bz);
        if (t !== null && t < bestT) {
          bestT = t;
          bestI = i;
          let nx = seg.nx;
          let nz = seg.nz;
          if (dx * nx + dz * nz > 0) {
            nx = -nx;
            nz = -nz;
          }
          bestNx = nx;
          bestNz = nz;
        }
      }

      let endT = bestT;
      let absorbed = false;
      for (const crystal of CRYSTALS) {
        const tHit = (crystal.x - x) * dx + (crystal.z - z) * dz;
        if (tHit <= 0.05 || tHit >= endT) continue;
        const px = x + dx * tHit - crystal.x;
        const pz = z + dz * tHit - crystal.z;
        if (px * px + pz * pz <= crystal.radius * crystal.radius) {
          endT = tHit;
          absorbed = true;
          lit.add(crystal.id);
        }
      }

      const hitX = x + dx * endT;
      const hitZ = z + dz * endT;
      segments.push({ ax: x, az: z, bx: hitX, bz: hitZ });
      if (absorbed || bestI < 0 || endT < bestT - 1e-4) break;

      const dot = dx * bestNx + dz * bestNz;
      dx = dx - 2 * dot * bestNx;
      dz = dz - 2 * dot * bestNz;
      const nlen = Math.hypot(dx, dz) || 1;
      dx /= nlen;
      dz /= nlen;
      x = hitX + dx * 0.08;
      z = hitZ + dz * 0.08;
      skip = bestI;
    }
  }

  return { segments, lit };
}

export function solvedMirrors(): MirrorState[] {
  return MIRRORS.map((m) => ({ x: m.x, z: m.z, yaw: m.solved, half: m.half }));
}

export function initialMirrors(): MirrorState[] {
  return MIRRORS.map((m) => ({ x: m.x, z: m.z, yaw: m.solved + m.offset, half: m.half }));
}

/** Returns a list of problems. Empty means the authored layout behaves. */
export function verifyPuzzle(): string[] {
  const problems: string[] = [];
  const solved = traceBeams(solvedMirrors());
  for (const crystal of CRYSTALS) {
    if (!solved.lit.has(crystal.id)) problems.push(`solved path missed ${crystal.id}`);
  }
  const start = traceBeams(initialMirrors());
  if (start.lit.size > 0) problems.push(`start already lights ${[...start.lit].join(',')}`);

  const onlyEast = initialMirrors();
  onlyEast[2].yaw = MIRRORS[2].solved;
  const east = traceBeams(onlyEast);
  if (!east.lit.has('south')) problems.push('east mirror alone should light the south crystal');
  if (east.lit.has('north')) problems.push('east mirror alone should not light the north crystal');

  const chain = initialMirrors();
  chain[0].yaw = MIRRORS[0].solved;
  chain[1].yaw = MIRRORS[1].solved;
  const north = traceBeams(chain);
  if (!north.lit.has('north')) problems.push('west+north mirrors should light the north crystal');
  return problems;
}
