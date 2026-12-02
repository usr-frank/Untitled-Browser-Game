/**
 * Persistent meta for this proposal. Browser localStorage only.
 * Nothing here is an account, a secret, or a server.
 */

const KEY = 'pixel-knight-meta-v1';

export type Meta = {
  embers: number;
  heart: boolean;
  roll: boolean;
  edge: boolean;
  purse: boolean;
};

export const META_UNLOCKS = [
  { id: 'purse', name: 'Purse', cost: 8, blurb: 'Start a run with 4 embers.' },
  { id: 'heart', name: 'Extra heart', cost: 14, blurb: 'Start with 2 more health.' },
  { id: 'roll', name: 'Long roll', cost: 16, blurb: 'Dodge keeps its invulnerability a little longer.' },
  { id: 'edge', name: 'Keen edge', cost: 18, blurb: 'Swords start one point sharper.' },
] as const;

export type UnlockId = (typeof META_UNLOCKS)[number]['id'];

export function emptyMeta(): Meta {
  return { embers: 0, heart: false, roll: false, edge: false, purse: false };
}

export function loadMeta(): Meta {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyMeta();
    const parsed = JSON.parse(raw) as Partial<Meta>;
    return { ...emptyMeta(), ...parsed, embers: Math.max(0, Math.floor(parsed.embers ?? 0)) };
  } catch {
    return emptyMeta();
  }
}

export function saveMeta(meta: Meta): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(meta));
  } catch {
    // Blocked or full storage: keep the in-memory meta, lose persistence only.
  }
}

export function bankEmbers(meta: Meta, amount: number): Meta {
  const next = { ...meta, embers: meta.embers + Math.max(0, Math.floor(amount)) };
  saveMeta(next);
  return next;
}

export function buyUnlock(meta: Meta, id: UnlockId): Meta {
  if (meta[id]) return meta;
  const row = META_UNLOCKS.find((item) => item.id === id);
  if (!row || meta.embers < row.cost) return meta;
  const next = { ...meta, embers: meta.embers - row.cost, [id]: true };
  saveMeta(next);
  return next;
}
