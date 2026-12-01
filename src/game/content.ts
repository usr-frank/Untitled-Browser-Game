import type { Ability, ZoneDef } from './zones';

/**
 * Pilot content for Bellmeadow, Saltglass Reach, and the optional Hush Grove.
 * Numbers are placeholders. The fox does not speak. New toys are not traversal
 * gates: every wing still opens with pounce, burrow, sight, or glide.
 */

export const CONTENT_ZONE_DEFS: readonly ZoneDef[] = [
  {
    id: 'bellmead',
    name: 'Bellmeadow',
    rect: { minX: -7.5, maxX: 7.5, minZ: 28.2, maxZ: 37.4 },
    landmark: 'Milkweed bells hang over a butter-yellow marsh south of the fen.',
    needs: ['pounce'],
    size: 'large',
    secret: { x: 5.4, z: 35.8 },
    mood: 'morning',
  },
  {
    id: 'saltglass',
    name: 'Saltglass Reach',
    rect: { minX: 24.5, maxX: 39.5, minZ: 23.2, maxZ: 37.2 },
    landmark: 'A pale salt mirror lies cracked beside the sleeping hart.',
    needs: ['sight'],
    size: 'grand',
    secret: { x: 37.4, z: 35.2 },
    mood: 'moonlit',
  },
  {
    id: 'hush',
    name: 'Hush Grove',
    rect: { minX: -35.2, maxX: -20.6, minZ: -18.5, maxZ: -3.2 },
    landmark: 'A moss mound hides an optional grove behind the orchard burrow.',
    needs: ['pounce', 'burrow'],
    size: 'normal',
    secret: { x: -32.6, z: -16 },
    mood: 'dusk',
  },
];

export type ContentPalette = {
  floor: string;
  wall: string;
  plinth: string;
  propTint: number;
};

export const PALETTES: Record<string, ContentPalette> = {
  bellmead: { floor: '#e2c85a', wall: '#f4e7a2', plinth: '#cbb45a', propTint: 0xfff1b8 },
  saltglass: { floor: '#9ad8dc', wall: '#e7fbf8', plinth: '#6eafb6', propTint: 0xd9fff6 },
  hush: { floor: '#3d6b50', wall: '#1c382c', plinth: '#274536', propTint: 0xb7e0c2 },
};

export const CONTENT_GATES = [
  { zone: 'bellmead', kind: 'water' as const, x: 0, z: 28.2, r: 1.12 },
  { zone: 'saltglass', kind: 'veil' as const, x: 32, z: 23.2, r: 1.08 },
  { zone: 'hush', kind: 'water' as const, x: -20, z: 2.8, r: 1.18 },
  { zone: 'hush', kind: 'soil' as const, x: -28, z: -3.2, r: 0.9 },
];

/** Familiar foes already known to the wing spawner. New kinds live in CONTENT_SPAWNS. */
export const CONTENT_OLD_SPAWNS = [
  { kind: 'slime' as const, x: -5.8, z: 31.2 },
  { kind: 'moth' as const, x: 2.6, z: 34.4 },
  { kind: 'lurker' as const, x: -1.6, z: 36.4 },
  { kind: 'wisp' as const, x: 36.4, z: 27.2 },
  { kind: 'sprite' as const, x: 26.6, z: 30.2 },
  { kind: 'beetle' as const, x: 37.6, z: 33.4 },
  { kind: 'glowcap' as const, x: -24.2, z: -7.4 },
  { kind: 'mole' as const, x: -32.2, z: -7.8 },
  { kind: 'snapper' as const, x: -33.4, z: -12.8 },
];

export const CONTENT_KINDS = ['bumble', 'toad', 'newt', 'hare', 'cricket', 'hart'] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

export const CONTENT_SPAWNS: readonly { kind: ContentKind; x: number; z: number }[] = [
  { kind: 'bumble', x: -5.4, z: 34.6 },
  { kind: 'toad', x: 5.6, z: 33.2 },
  { kind: 'newt', x: 28.2, z: 27.4 },
  { kind: 'hare', x: 26.8, z: 34.6 },
  { kind: 'cricket', x: -25.2, z: -14.2 },
  { kind: 'hart', x: 33.5, z: 30.2 },
];

export const CONTENT_SETPIECES = [
  { zone: 'bellmead', kind: 'milkweed_bell', x: -3.4, z: 33 },
  { zone: 'saltglass', kind: 'salt_mirror', x: 27.4, z: 26.2 },
  { zone: 'hush', kind: 'hush_stones', x: -30.2, z: -11 },
];

/** Missing or non-boolean save fields stay locked so an older little-fox-neon-v1 file still loads. */
export function readUpgradeFlags(parsed: { scentUnlocked?: unknown; hopUnlocked?: unknown }): { scentUnlocked: boolean; hopUnlocked: boolean } {
  return {
    scentUnlocked: parsed.scentUnlocked === true,
    hopUnlocked: parsed.hopUnlocked === true,
  };
}

export const CONTENT_LINKS: readonly { a: string; b: string; needs: Ability[] }[] = [
  { a: 'fen', b: 'bellmead', needs: ['pounce'] },
  { a: 'mire', b: 'saltglass', needs: ['sight'] },
  { a: 'orchard', b: 'hush', needs: ['pounce', 'burrow'] },
];

export const UPGRADES = [
  {
    id: 'scent' as const,
    name: 'Scent Trail',
    zone: 'bellmead',
    x: -4.8,
    z: 36.1,
    blurb: 'A sweet thread marks secrets and the hush mound.',
  },
  {
    id: 'hop' as const,
    name: 'Cloud Hop',
    zone: 'hush',
    x: -23.6,
    z: -16.2,
    blurb: 'Glide on a cloud stone to hop a short glass crack.',
  },
];

export const HOP_CRACKS = [{ x: 30.2, z: 34.2, r: 1.12 }];

export function inHopCrack(x: number, z: number): boolean {
  for (const crack of HOP_CRACKS) {
    const dx = x - crack.x;
    const dz = z - crack.z;
    if (dx * dx + dz * dz <= crack.r * crack.r) return true;
  }
  return false;
}

export const HOP_PADS = [
  { x: 30.2, z: 32.35 },
  { x: 30.2, z: 36.05 },
];

export const CRITTER_FLOCKS = [
  { id: 'bellmead-moths', zone: 'bellmead', kind: 'moth' as const, x: -1.2, z: 32.4, count: 7, radius: 2.8, tint: '#f6e7a4' },
  { id: 'salt-shrimp', zone: 'saltglass', kind: 'shrimp' as const, x: 34.2, z: 28.4, count: 6, radius: 2.2, tint: '#c8fff6' },
  { id: 'hush-gnats', zone: 'hush', kind: 'gnat' as const, x: -29.2, z: -9.4, count: 8, radius: 2.1, tint: '#dfffb0' },
];

export const HUSH_GATE = { x: -28, z: -3.2 };

export const GUARDIAN = { kind: 'hart' as const, name: 'Salt Hart', zone: 'saltglass' };
