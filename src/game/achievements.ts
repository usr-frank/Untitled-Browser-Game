export type RunStats = {
  time: number;
  deaths: number;
  kills: number;
  killsByKind: Record<string, number>;
  damageTaken: number;
  lore: number;
  secrets: number;
  areas: number;
  maxCombo: number;
  bossDown: boolean;
  difficulty: string;
  cycle: number;
  perfectBoss: boolean;
};

export type Achievement = {
  id: string;
  title: string;
  desc: string;
  icon: string;
  check: (s: RunStats) => boolean;
  hidden?: boolean;
};

export const LORE_TOTAL = 16;
// court, fen, gale, orchard, burrows, mire, cliffs, hollow, bellmead, saltglass, hush
export const SECRET_TOTAL = 11;
export const AREA_TOTAL = 14;

export function countSecrets(ids: readonly string[]): number {
  let count = 0;
  for (let index = 0; index < ids.length; index++) {
    const id = ids[index];
    if (id !== 'court-cache' && !id.startsWith('relic-')) continue;
    if (ids.indexOf(id) === index) count++;
  }
  return count;
}
export const SPEEDRUN_SECONDS = 30 * 60;
export const LIGHT_DAMAGE_LIMIT = 40;

/** Creates a fresh run summary; the kill map is never shared between runs. */
export function emptyStats(): RunStats {
  return {
    time: 0,
    deaths: 0,
    kills: 0,
    killsByKind: {},
    damageTaken: 0,
    lore: 0,
    secrets: 0,
    areas: 0,
    maxCombo: 0,
    bossDown: false,
    difficulty: 'normal',
    cycle: 0,
    perfectBoss: false,
  };
}

/** Formats seconds as m:ss below an hour and h:mm:ss thereafter. */
export function formatTime(sec: number): string {
  const total = Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const secondText = String(seconds).padStart(2, '0');
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${secondText}`;
  return `${minutes}:${secondText}`;
}

function hasDifficulty(s: RunStats, ...names: string[]): boolean {
  return names.includes(s.difficulty.trim().toLowerCase());
}

/** All challenges require progress; no achievement is awarded for starting a run. */
export const ACHIEVEMENTS: readonly Achievement[] = [
  {
    id: 'finish',
    title: 'The Garden Rests',
    desc: 'Finish the game and bring morning back to the garden.',
    icon: '✦',
    check: (s) => s.bossDown,
  },
  {
    id: 'deathless',
    title: 'Without a Single Fall',
    desc: 'Finish the game without dying.',
    icon: '♡',
    check: (s) => s.bossDown && s.deaths === 0,
  },
  {
    id: 'hard-finish',
    title: 'Brave Little Fox',
    desc: 'Finish the game on hard mode.',
    icon: '◆',
    check: (s) => s.bossDown && hasDifficulty(s, 'hard'),
  },
  {
    id: 'new-game-plus',
    title: 'Once More, With Feeling',
    desc: 'Finish the game in New Game+.',
    icon: '↻',
    check: (s) => s.bossDown && s.cycle >= 1,
  },
  {
    id: 'speedrun',
    title: 'Before the Lanterns Fade',
    desc: 'Finish the game in under 30 minutes.',
    icon: '⏱',
    check: (s) => s.bossDown && s.time > 0 && s.time < SPEEDRUN_SECONDS,
  },
  {
    id: 'perfect-boss',
    title: 'An Untouched Blossom',
    desc: 'Defeat the final boss without taking damage during the fight.',
    icon: '☀',
    check: (s) => s.bossDown && s.perfectBoss,
    hidden: true,
  },
  {
    id: 'all-lore',
    title: 'Keeper of Every Page',
    desc: `Find all ${LORE_TOTAL} lore pages.`,
    icon: '✎',
    check: (s) => s.lore >= LORE_TOTAL,
  },
  {
    id: 'all-secrets',
    title: 'No Stone Left Unturned',
    desc: `Uncover all ${SECRET_TOTAL} hidden garden secrets.`,
    icon: '◈',
    check: (s) => s.secrets >= SECRET_TOTAL,
    hidden: true,
  },
  {
    id: 'all-areas',
    title: 'Every Path Remembered',
    desc: `Explore all ${AREA_TOTAL} areas of the garden.`,
    icon: '⌘',
    check: (s) => s.areas >= AREA_TOTAL,
  },
  {
    id: 'combo-10',
    title: 'A Ribbon of Starlight',
    desc: 'Reach a 10-hit combo.',
    icon: '⚔',
    check: (s) => s.maxCombo >= 10,
  },
  {
    id: 'combo-25',
    title: 'Foxfire Unbroken',
    desc: 'Reach a 25-hit combo.',
    icon: '✺',
    check: (s) => s.maxCombo >= 25,
  },
  {
    id: 'kills-100',
    title: 'Garden Guardian',
    desc: 'Defeat 100 foes across your journeys.',
    icon: '❖',
    check: (s) => s.kills >= 100,
  },
  {
    id: 'kills-300',
    title: 'Legend of the Garden',
    desc: 'Defeat 300 foes across your journeys.',
    icon: '♛',
    check: (s) => s.kills >= 300,
  },
  {
    id: 'story-finish',
    title: 'A Gentle Journey',
    desc: 'Finish the game on story mode.',
    icon: '🌿',
    check: (s) => s.bossDown && hasDifficulty(s, 'story', 'gentle'),
  },
  {
    id: 'light-damage',
    title: 'Barely a Scratch',
    desc: `Finish the game having taken ${LIGHT_DAMAGE_LIMIT} damage or less.`,
    icon: '◇',
    check: (s) => s.bossDown && s.damageTaken <= LIGHT_DAMAGE_LIMIT,
  },
];

/** Returns earned ids in display order, excluding ids already unlocked. */
export function evaluate(s: RunStats, unlocked: readonly string[]): string[] {
  const owned = new Set(unlocked);
  return ACHIEVEMENTS.filter((achievement) => !owned.has(achievement.id) && achievement.check(s)).map(
    (achievement) => achievement.id,
  );
}

/** Grades a finished run by survival and time; an unfinished run is always C. */
export function rank(s: RunStats): 'S' | 'A' | 'B' | 'C' {
  if (!s.bossDown) return 'C';
  if (s.deaths === 0 && s.time < SPEEDRUN_SECONDS) return 'S';
  if (s.deaths <= 3 && s.time < 3600) return 'A';
  if (s.deaths <= 8 && s.time < 7200) return 'B';
  return 'C';
}

/** Builds the labels and display values used by the results screen. */
export function statsRows(s: RunStats): [string, string][] {
  const difficulty = s.difficulty.trim() || 'normal';
  return [
    ['Time', formatTime(s.time)],
    ['Deaths', String(s.deaths)],
    ['Foes defeated', String(s.kills)],
    ['Damage taken', String(s.damageTaken)],
    ['Lore pages', `${s.lore} / ${LORE_TOTAL}`],
    ['Secrets', `${s.secrets} / ${SECRET_TOTAL}`],
    ['Areas explored', `${s.areas} / ${AREA_TOTAL}`],
    ['Best combo', String(s.maxCombo)],
    ['Difficulty', difficulty],
    ['New Game+ cycle', String(s.cycle)],
    ['Rank', rank(s)],
  ];
}

export const CREDITS: readonly { role: string; name: string }[] = [
  { role: 'Little Fox Neon', name: 'A tiny garden diorama adventure' },
  { role: 'Design + code', name: 'Kyle Durepos with Cursor agents and the Kimi bee swarm' },
  { role: 'Engine', name: 'three.js r187 (MIT)' },
  {
    role: 'Art',
    name: "Procedural three.js + TSL; portraits from Kyle Durepos's assetrizz storybook_gouache pack (MIT)",
  },
  { role: 'Audio', name: 'Procedural Web Audio' },
  { role: 'Thank you for playing', name: 'May a little light follow you home.' },
];
