export type AABB = { minX: number; maxX: number; minZ: number; maxZ: number };
export type Circle = { x: number; z: number; r: number };

function pushBox(x: number, z: number, r: number, box: AABB): { x: number; z: number } {
  const cx = Math.min(Math.max(x, box.minX), box.maxX);
  const cz = Math.min(Math.max(z, box.minZ), box.maxZ);
  const dx = x - cx;
  const dz = z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return { x, z };
  if (d2 < 1e-10) {
    const left = x - box.minX;
    const right = box.maxX - x;
    const down = z - box.minZ;
    const up = box.maxZ - z;
    const m = Math.min(left, right, down, up);
    if (m === left) return { x: box.minX - r, z };
    if (m === right) return { x: box.maxX + r, z };
    if (m === down) return { x, z: box.minZ - r };
    return { x, z: box.maxZ + r };
  }
  const d = Math.sqrt(d2);
  const push = (r - d) / d;
  return { x: x + dx * push, z: z + dz * push };
}

function pushCircle(x: number, z: number, r: number, c: Circle): { x: number; z: number } {
  const dx = x - c.x;
  const dz = z - c.z;
  const min = r + c.r;
  const d2 = dx * dx + dz * dz;
  if (d2 >= min * min || d2 < 1e-10) return { x, z };
  const d = Math.sqrt(d2);
  const push = (min - d) / d;
  return { x: x + dx * push, z: z + dz * push };
}

function resolve(x: number, z: number, r: number, boxes: readonly AABB[], circles: readonly Circle[]): { x: number; z: number } {
  let px = x;
  let pz = z;
  for (let i = 0; i < 2; i++) {
    for (const box of boxes) {
      const next = pushBox(px, pz, r, box);
      px = next.x;
      pz = next.z;
    }
    for (const circle of circles) {
      const next = pushCircle(px, pz, r, circle);
      px = next.x;
      pz = next.z;
    }
  }
  return { x: px, z: pz };
}

/** Axis-separated move so circles slide along walls. */
export function moveCircle(
  x: number,
  z: number,
  r: number,
  dx: number,
  dz: number,
  boxes: readonly AABB[],
  circles: readonly Circle[],
): { x: number; z: number } {
  let px = x + dx;
  let pz = z;
  ({ x: px, z: pz } = resolve(px, pz, r, boxes, circles));
  pz += dz;
  return resolve(px, pz, r, boxes, circles);
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let delta = target - current;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return current + delta * (1 - Math.exp(-lambda * dt));
}

export function knock(fromX: number, fromZ: number, toX: number, toZ: number, power: number): { x: number; z: number } {
  let dx = toX - fromX;
  let dz = toZ - fromZ;
  const len = Math.hypot(dx, dz) || 1;
  dx /= len;
  dz /= len;
  return { x: dx * power, z: dz * power };
}
