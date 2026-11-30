import { CHARMS, type CharmId } from './charms';
import { mulberry32 } from './rng';

/**
 * One run is six diorama rooms. The middle three shuffle.
 * Combat, a sun-stone court, a skippable nook, a shrine, an elite, then the warden.
 * Placeholder shape until a person says otherwise.
 */

export type RoomKind = 'combat' | 'puzzle' | 'secret' | 'shop' | 'elite' | 'boss';
export type WeatherId = 'day' | 'gold' | 'night' | 'rain';

export interface RoomPlan {
  kind: RoomKind;
  name: string;
  pageId: string | null;
  shop: CharmId[];
}

export interface RunPlan {
  seed: number;
  daily: boolean;
  weather: WeatherId;
  rooms: RoomPlan[];
}

const NAMES: Record<RoomKind, string> = {
  combat: 'The Clearing',
  puzzle: 'Sun Court',
  secret: 'The Nook',
  shop: 'Petal Shrine',
  elite: 'Amber Court',
  boss: 'The Warden',
};

const WEATHER: readonly WeatherId[] = ['day', 'gold', 'night', 'rain'];

export function dailySeed(now = new Date()): number {
  return now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
}

export function planRun(seed: number, daily: boolean): RunPlan {
  const rng = mulberry32(seed);
  const mid: RoomKind[] = ['puzzle', 'secret', 'shop'];
  for (let i = mid.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const swap = mid[i];
    mid[i] = mid[j];
    mid[j] = swap;
  }
  const kinds: RoomKind[] = ['combat', ...mid, 'elite', 'boss'];
  const shop = pick(rng, 3);
  return {
    seed,
    daily,
    weather: WEATHER[Math.abs(seed) % WEATHER.length],
    rooms: kinds.map((kind) => ({
      kind,
      name: NAMES[kind],
      pageId: kind === 'secret' ? `leaf-${seed}` : null,
      shop: kind === 'shop' ? shop : [],
    })),
  };
}

function pick(rng: () => number, n: number): CharmId[] {
  const bag = CHARMS.map((c) => c.id);
  const out: CharmId[] = [];
  while (out.length < n && bag.length > 0) {
    out.push(bag.splice(Math.floor(rng() * bag.length), 1)[0]);
  }
  return out;
}
