/**
 * Persistent meta for this browser only.
 * localStorage key is a save slot name, not a secret.
 */

const KEY = 'little-fox-meta-v1';

export interface MetaSave {
  petals: number;
  best: number;
  runs: number;
  pages: string[];
  heart: boolean;
  ember: boolean;
}

export function emptyMeta(): MetaSave {
  return { petals: 0, best: 0, runs: 0, pages: [], heart: false, ember: false };
}

export function loadMeta(): MetaSave {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyMeta();
    const parsed = JSON.parse(raw) as Partial<MetaSave>;
    return {
      petals: num(parsed.petals),
      best: num(parsed.best),
      runs: num(parsed.runs),
      pages: Array.isArray(parsed.pages) ? parsed.pages.filter((p) => typeof p === 'string').slice(0, 64) : [],
      heart: parsed.heart === true,
      ember: parsed.ember === true,
    };
  } catch {
    return emptyMeta();
  }
}

export function saveMeta(meta: MetaSave): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(meta));
  } catch {
    // Private mode can refuse the write. The run still plays.
  }
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}
