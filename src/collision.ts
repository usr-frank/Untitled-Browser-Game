export type AABB = { minX: number; maxX: number; minZ: number; maxZ: number };

export function box(x: number, z: number, hx: number, hz: number): AABB {
  return { minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz };
}

export function overlaps(x: number, z: number, r: number, b: AABB): boolean {
  return x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ;
}

export function hitsAny(x: number, z: number, r: number, boxes: readonly AABB[]): boolean {
  for (const b of boxes) if (overlaps(x, z, r, b)) return true;
  return false;
}

/** Axis-separated slide so circles glide along walls. */
export function moveCircle(
  x: number,
  z: number,
  r: number,
  dx: number,
  dz: number,
  boxes: readonly AABB[],
): { x: number; z: number } {
  let nx = x + dx;
  if (hitsAny(nx, z, r, boxes)) nx = x;
  let nz = z + dz;
  if (hitsAny(nx, nz, r, boxes)) nz = z;
  return { x: nx, z: nz };
}

