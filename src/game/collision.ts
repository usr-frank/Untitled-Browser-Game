import { inHopCrack } from './content.ts';

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface Circle {
  x: number;
  z: number;
  r: number;
}

export function hits(x: number, z: number, r: number, walls: readonly AABB[], circles: readonly Circle[]): boolean {
  for (const w of walls) {
    const cx = Math.max(w.minX, Math.min(x, w.maxX));
    const cz = Math.max(w.minZ, Math.min(z, w.maxZ));
    const dx = x - cx;
    const dz = z - cz;
    if (dx * dx + dz * dz < r * r) return true;
  }
  for (const c of circles) {
    const dx = x - c.x;
    const dz = z - c.z;
    const rr = r + c.r;
    if (dx * dx + dz * dz < rr * rr) return true;
  }
  return false;
}

/** Axis slide on the XZ plane. Walls and circles are solid; enemies are not. */
export function slide(
  x: number,
  z: number,
  r: number,
  dx: number,
  dz: number,
  walls: readonly AABB[],
  circles: readonly Circle[],
): { x: number; z: number } {
  if (!hits(x + dx, z, r, walls, circles)) x += dx;
  if (!hits(x, z + dz, r, walls, circles)) z += dz;
  return { x, z };
}

export function foeHits(x: number, z: number, r: number, walls: readonly AABB[], circles: readonly Circle[]): boolean {
  return inHopCrack(x, z) || hits(x, z, r, walls, circles);
}

export function foeSlide(
  x: number,
  z: number,
  r: number,
  dx: number,
  dz: number,
  walls: readonly AABB[],
  circles: readonly Circle[],
): { x: number; z: number } {
  if (!foeHits(x + dx, z, r, walls, circles)) x += dx;
  if (!foeHits(x, z + dz, r, walls, circles)) z += dz;
  return { x, z };
}

/** True when a wall or round blocker sits between two points. Endpoints are not tested. */
export function lineBlocked(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  walls: readonly AABB[],
  circles: readonly Circle[],
): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return false;
  const steps = Math.ceil(len / 0.3);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (hits(x0 + dx * t, z0 + dz * t, 0.12, walls, circles)) return true;
  }
  return false;
}

export function dist2(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
}

export function wrapAngle(a: number): number {
  const t = Math.PI * 2;
  a = ((a % t) + t) % t;
  return a > Math.PI ? a - t : a;
}
