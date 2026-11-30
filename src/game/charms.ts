/**
 * Charm offers for the Little Fox proposal.
 * Names and numbers are placeholders until a person playtests them.
 */

export type CharmId = 'ember' | 'glass' | 'spark' | 'momentum' | 'petal';

export interface CharmDef {
  id: CharmId;
  name: string;
  blurb: string;
  cost: number;
}

export const CHARMS: readonly CharmDef[] = [
  { id: 'ember', name: 'Ember', blurb: 'A hit keeps burning for one more tick.', cost: 4 },
  { id: 'glass', name: 'Glass Heart', blurb: 'One more heart. You move a little slower.', cost: 5 },
  { id: 'spark', name: 'Spark', blurb: 'A fallen foe pops whoever is standing close.', cost: 5 },
  { id: 'momentum', name: 'Momentum', blurb: 'From a combo of 6, swings hit harder.', cost: 4 },
  { id: 'petal', name: 'Petal', blurb: 'Kills drop extra petals.', cost: 4 },
];

export function charmById(id: CharmId): CharmDef {
  const found = CHARMS.find((c) => c.id === id);
  if (!found) throw new Error(`Unknown charm ${id}`);
  return found;
}

/** Two named pairs. Anything else is just a pile of charms. */
export function synergyName(owned: readonly CharmId[]): string | null {
  if (owned.includes('ember') && owned.includes('spark')) return 'Wildfire';
  if (owned.includes('momentum') && owned.includes('petal')) return 'Petal tempo';
  return null;
}

export function offerCharms(rng: () => number, owned: readonly CharmId[]): CharmId[] {
  const bag = CHARMS.map((c) => c.id).filter((id) => !owned.includes(id));
  const out: CharmId[] = [];
  while (out.length < 3 && bag.length > 0) {
    const i = Math.floor(rng() * bag.length);
    out.push(bag.splice(i, 1)[0]);
  }
  return out;
}
