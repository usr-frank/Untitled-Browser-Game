import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { Input } from '../input';
import {
  applyMoodToUniforms,
  createAtmosphereUniforms,
  MOODS,
  moodById,
  moodForSeed,
  type MoodId,
  type MoodSpec,
} from '../render/moods';
import { createAmbientParticles } from '../render/particles';
import { createPipeline, type QualityTier } from '../render/pipeline';
import { AudioBus } from './audio';
import { createRig, fitRig, triggerFocusPull, updateRig, type Rig } from './cameraRig';
import { combatLevel, type CombatInput } from './sound/cues';
import { BuildState, charmById, type CharmId } from './charms';
import { Feel } from './feel';
import { Hud } from './hud';
import {
  applyDamageToActor,
  clearProjectiles,
  removeActor,
  spawnBeetle,
  spawnBoss,
  spawnKeeper,
  spawnLurker,
  spawnMoth,
  spawnProjectile,
  spawnSlime,
  spawnSnapper,
  spawnSprite,
  spawnWisp,
  triggerChainLightning,
  updateEnemies,
  setTeleScale as setEnemyTeleScale,
  setFoeDamageScale,
  type Actor,
  type EnemyHooks,
  type Projectile,
} from './enemies';
import { spawnGlowcap, spawnMole, spawnStag, spawnThornling, setTeleScale as setNewFoeTeleScale } from './foes2';
import { clearWildDefeats, isContentKind, setWildTeleScale, spawnContentFoe } from './foes3';
import { createPlayer, resetPlayer, updatePlayer } from './player';
import {
  computeRank,
  MODIFIERS,
  MOTE_GOAL,
  RELIC_GOAL,
  RUSH_PACE_SEC,
  ProgressionStore,
  type PlayerSettings,
  type RunModifier,
  type TouchMode,
} from './progression';
import { Sparks } from './vfx';
import { TUNE } from './tune';
import {
  formatExplored,
  parseExplored,
  revealAround,
  SECRET_SOIL,
  SOIL_GATE,
  TENDER,
  GALE_SWITCH,
  MAP_CELL,
  MAP_COLS,
  MAP_ORIGIN_X,
  MAP_ORIGIN_Z,
  MAP_ROWS,
} from './metro';
import { applyMoodToWorld, applyShortcuts, buildWorld, createRng, resetWorld, type World } from './world';
import { ZONES, zoneAt, type Ability } from './zones';
import { gridFromWalls, nextWaypoint, zoneRoute, type NavGrid } from './nav';
import { currentStep, QUESTS, validateQuests, type QuestStep } from './quests';
import { AREA_CARDS, BARKS, BarkScheduler, SCRIPTS, SPEAKERS, type Line } from './story';
import { DialoguePanel, showAreaCard, showBark } from './dialogue';
import { completion, LORE, type CodexState } from './codex';
import { JournalPanel, showPickup } from './journal';
import { difficulty, foeBudget, INTENSITY, ngPlus, REST_AREAS, restDuration } from './pacing';
import {
  ACHIEVEMENTS,
  AREA_TOTAL,
  CREDITS,
  countSecrets,
  emptyStats,
  evaluate,
  LORE_TOTAL,
  SECRET_TOTAL,
  statsRows,
  type RunStats,
} from './achievements';
import {
  showAchievementsList,
  showAchievementToast,
  showCredits,
  showEnding,
  showIntro,
  showStats,
  type Screen,
} from './endscreens';
import {
  addAchievements,
  addArea,
  addKill,
  addLore,
  parseSave,
  questBeats,
  SAVE_KEY,
  serialize,
  type CodexSave,
} from './storyflow';
import { BESTIARY } from './bestiary';
import { buy, MERCHANT, STOCK } from './shop';
import { ShopPanel } from './shopui';
import { accept, emptySide, onEvent, SIDE_QUESTS, sideStatus, turnIn, type SideEvent, type SideQuest } from './sidequests';
import { ArenaRun, SET_PIECES, type SetPiece } from './setpieces';
import { effectPlan, EXTRA_KEY, KNOWN_ITEMS, parseExtra, serializeExtra, type ExtraSave } from './extrasave';
import { keyLabel, PALETTES, parseSettings, serializeSettings, TEXT_SCALE, type Settings } from './settings';
import { SettingsMenu } from './settingsui';
import { FogGrid, MARKER_ICONS, MarkerSet } from './mapfog';
import { canTravel, TRAVEL_NODES, unlockedNodes, type TravelNode } from './travel';
import { Minimap, type MinimapArea, type MinimapState } from './minimap';
import { AutoSave, DamageNumbers, detectScheme, glyphFor, type GlyphSchemeName } from './qol';
import { DamageLayer, SaveIndicator, type DamagePalette } from './qolui';

type AudioSettings = PlayerSettings & { musicVolume?: number; sfxVolume?: number };
type GrantableAbility = Ability | 'scent' | 'hop';

function audioVolume(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0.8;
  return Math.min(1, Math.max(0, value));
}

const EXPANDED_ZONE_IDS = new Set(['orchard', 'burrows', 'mire', 'cliffs', 'hollow', 'bellmead', 'saltglass', 'hush']);
const SETTINGS_KEY = 'little-fox-neon-settings-v1';
const FOG_KEY = 'little-fox-neon-fog-v1';
const MARKERS_KEY = 'little-fox-neon-markers-v1';
const QUEST_NAV_CELL = 1;
const QUEST_IDS = QUESTS.map((quest) => quest.id);
const SIDE_QUEST_BY_GIVER = new Map(SIDE_QUESTS.map((quest) => [quest.giver, quest] as const));
const REWARD_CHARM_IDS: readonly CharmId[] = ['thornbloom', 'gale', 'mirror', 'whirlwind'];
const QUEST_ENTRANCES: Record<string, { x: number; z: number }> = {
  'court>fen': { x: 0, z: 14.9 },
  'fen>court': { x: 0, z: 17 },
  'court>boss': { x: 0, z: -9.8 },
  'boss>court': { x: 0, z: -12.6 },
  'court>orchard': { x: -19, z: 2.8 },
  'orchard>court': { x: -21, z: 2.8 },
  'court>mire': { x: 22.5, z: 11.7 },
  'mire>court': { x: 25.5, z: 11.7 },
  'fen>root': { x: -6, z: 20.15 },
  'root>fen': { x: -8.5, z: 20.15 },
  'root>burrows': { x: -19, z: 21.4 },
  'burrows>root': { x: -21, z: 21.4 },
  'fen>gale': { x: 10.8, z: 18.35 },
  'gale>fen': { x: 16.2, z: 18.35 },
  'boss>gloam': { x: -4.35, z: -21.5 },
  'gloam>boss': { x: -4.35, z: -24 },
  'boss>cliffs': { x: 22.5, z: -5.8 },
  'cliffs>boss': { x: 25.5, z: -5.8 },
  'gloam>hollow': { x: -4.35, z: -27 },
  'hollow>gloam': { x: -4.35, z: -31 },
  'fen>bellmead': { x: 0, z: 27.3 },
  'bellmead>fen': { x: 0, z: 27.8 },
  'mire>saltglass': { x: 32, z: 22.5 },
  'saltglass>mire': { x: 32, z: 23.5 },
  'orchard>hush': { x: -28, z: 1.1 },
  'hush>orchard': { x: -28, z: -2.2 },
};

function wingAt(x: number, z: number) {
  for (const zone of ZONES) {
    if (!EXPANDED_ZONE_IDS.has(zone.id)) continue;
    const rect = zone.rect;
    if (x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ) return zone;
  }
  return null;
}

export interface Pilot {
  frame: () => void;
  start: () => void;
  restart: (newSeed?: boolean) => void;
  resize: () => void;
  setQuality: (tier: QualityTier) => void;
  setMood: (id: MoodId) => void;
  snapshot: () => PilotSnapshot;
  project: (x: number, z: number) => { x: number; y: number };
  teleport: (x: number, z: number, yaw?: number) => void;
}

export interface PilotSnapshot {
  mode: 'title' | 'play' | 'charm' | 'recap' | 'pause' | 'map';
  renderer: string;
  quality: QualityTier;
  mood: MoodId;
  seed: number;
  hp: number;
  maxHp: number;
  x: number;
  z: number;
  zone: string;
  state: string;
  dead: boolean;
  won: boolean;
  score: number;
  combo: number;
  route: string;
  style: string;
  breaks: number;
  shards: number;
  relics: number;
  motes: number;
  bell: number;
  braziers: number;
  quest: boolean;
  questStep: number;
  pounce: boolean;
  burrow: boolean;
  sight: boolean;
  glide: boolean;
  scent: boolean;
  hop: boolean;
  soil: boolean;
  bridge: boolean;
  gloam: boolean;
  shrines: string[];
  device: string;
  map: number;
  modifier: RunModifier;
  charms: CharmId[];
  synergies: string[];
  gate: number;
  plates: boolean[];
  enemies: { kind: string; gen: number; hp: number; poise: number; poiseMax: number; x: number; z: number; state: string; pattern: string }[];
}

function zoneNameAt(x: number, z: number): string {
  const wing = wingAt(x, z);
  if (wing) return wing.name;
  if (x < -8.2 && z > 16.2) return 'Rootway';
  if (x > 8.2 && z > 16.2) return 'Gale Span';
  if (z > 16.15) return 'Lantern Fen';
  if (z < -22.4) return 'Gloam Pocket';
  if (x < -8.6) return 'West Charm Grove';
  if (x > 8.6 && z > 8) return 'East Blossom Alcove';
  if (x > 8.6) return 'East Watchtower Ruins';
  if (z < -11.4) return 'Moss Warden Sanctuary';
  if (z < -1.4) return 'Sun-Stone Puzzle Court';
  if (z < 7.2) return 'Whispering Pond Glade';
  return 'Sunlit Courtyard';
}

function readCodexSave(): CodexSave {
  try {
    return parseSave(window.localStorage.getItem(SAVE_KEY));
  } catch {
    return parseSave(null);
  }
}

function readExtraSave(): ExtraSave {
  try {
    return parseExtra(window.localStorage.getItem(EXTRA_KEY));
  } catch {
    return parseExtra(null);
  }
}

function readSettings(): Settings {
  try {
    return parseSettings(window.localStorage.getItem(SETTINGS_KEY));
  } catch {
    return parseSettings(null);
  }
}

function hasStoredSettings(): boolean {
  try {
    return window.localStorage.getItem(SETTINGS_KEY) !== null;
  } catch {
    return false;
  }
}

function readFog(): FogGrid {
  const args = [MAP_ORIGIN_X, MAP_ORIGIN_X + MAP_COLS * MAP_CELL, MAP_ORIGIN_Z, MAP_ORIGIN_Z + MAP_ROWS * MAP_CELL, MAP_CELL] as const;
  try {
    return FogGrid.parse(window.localStorage.getItem(FOG_KEY) ?? '', ...args);
  } catch {
    return new FogGrid(...args);
  }
}

function readMarkers(): MarkerSet {
  let markers: MarkerSet;
  try {
    markers = MarkerSet.parse(window.localStorage.getItem(MARKERS_KEY) ?? '');
  } catch {
    markers = new MarkerSet();
  }
  for (let index = markers.items.length - 1; index >= 0; index--) {
    if (markers.items[index].kind !== 'custom') markers.items.splice(index, 1);
  }
  while (markers.items.length > 8) markers.items.splice(1, 1);
  return markers;
}

export function createPilot(
  renderer: THREE.WebGPURenderer,
  input: Input,
  hud: Hud,
  rendererLabel: string,
  isWebGPU: boolean,
): Pilot {
  const store = new ProgressionStore();
  let accessibility = readSettings();
  input.setBinds(accessibility.binds as Record<string, string[]>);
  let codexSave = readCodexSave();
  let extra = readExtraSave();
  extra = { ...extra, wallet: { ...extra.wallet, shards: store.data.shards } };
  let runMods = ngPlus(difficulty(codexSave.difficulty), codexSave.cycle);
  const questErrors = validateQuests(ZONES);
  if (questErrors.length > 0) throw new Error(questErrors.join(' '));
  const audioSettings = store.data.settings as AudioSettings;
  if (!hasStoredSettings()) {
    accessibility = {
      ...accessibility,
      master: store.data.settings.masterVolume,
      music: audioVolume(audioSettings.musicVolume),
      sfx: audioVolume(audioSettings.sfxVolume),
      shake: !store.data.settings.reducedShake,
      reducedMotion: store.data.settings.reducedMotion,
    };
  }
  audioSettings.musicVolume = accessibility.music;
  audioSettings.sfxVolume = accessibility.sfx;
  store.data.settings.masterVolume = accessibility.master;
  store.data.settings.reducedMotion = accessibility.reducedMotion;
  store.data.settings.reducedShake = !accessibility.shake;
  const initialQuality: QualityTier = store.data.settings.quality ?? (isWebGPU ? 'high' : 'medium');

  let seed = 2028 + ((store.data.totalRuns * 137) % 8999);
  let mood: MoodSpec = moodForSeed(seed);
  let runRng = createRng(seed);

  const atmo = createAtmosphereUniforms(mood);
  const scene = new THREE.Scene();
  const rig = createRig(window.innerWidth / Math.max(1, window.innerHeight));
  const selected: THREE.Object3D[] = [];
  const world = buildWorld(scene, selected, atmo, mood, seed);
  const wingGapCircles = world.gaps.filter((gap) => gap.wing === true);
  const player = createPlayer(scene, selected, world.spawn.x, world.spawn.z, atmo);
  const ambientParticles = createAmbientParticles(scene, mood, 260);
  const actors: Actor[] = [];
  const projectiles: Projectile[] = [];
  const arenaFoes = new Set<Actor>();
  const pendingArenaSpawns: { kind: string; x: number; z: number; left: number }[] = [];
  let activeArena: { definition: SetPiece; run: ArenaRun; lock: World['arenaLocks'][string] } | null = null;
  const sparks = new Sparks(scene, 56);
  const feel = new Feel();
  const audio = new AudioBus();
  const damageNumbers = new DamageNumbers();
  const damageLayer = new DamageLayer();
  const saveIndicator = new SaveIndicator();
  const autoSave = new AutoSave(20);
  const damagePalette: DamagePalette = { hit: '#fff8ee', crit: '#eab954', heal: '#4fb890', player: '#e36a6e' };
  const fog = readFog();
  const mapMarkers = readMarkers();
  const minimap = new Minimap({ size: 168, corner: 'tr' });
  const minimapAreas: MinimapArea[] = ZONES.map((zone) => ({
    id: zone.id,
    name: zone.name,
    minX: zone.rect.minX,
    maxX: zone.rect.maxX,
    minZ: zone.rect.minZ,
    maxZ: zone.rect.maxZ,
    visited: codexSave.areas.includes(zone.id),
    current: false,
  }));
  const minimapState: MinimapState = { areas: minimapAreas, fog, player: { x: player.x, z: player.z, heading: player.yaw } };
  const dialogue = new DialoguePanel({
    speed: codexSave.textSpeed,
    onSound: (kind) => {
      if (kind === 'open') audio.page();
    },
  });
  const barks = new BarkScheduler(6);
  const journal = new JournalPanel({
    onClose: () => audio.setPaused(mode === 'pause'),
    onSound: (kind) => uiSound(kind),
  });
  const dialogueQueue: (readonly Line[])[] = [];
  const newAchievements: string[] = [];
  const savedStats = store.data.stats;
  let runStats: RunStats = {
    ...emptyStats(),
    ...savedStats,
    killsByKind: { ...(savedStats?.killsByKind ?? {}) },
    difficulty: codexSave.difficulty,
    cycle: codexSave.cycle,
    lore: codexSave.lore.length,
    areas: codexSave.areas.length,
    secrets: Math.min(SECRET_TOTAL, countSecrets(store.data.secrets)),
  };
  let activeScreen: Screen | null = null;
  let endingQueued = false;
  let endingRunning = false;
  let endingShown = false;
  let flowEpoch = 0;
  let victoryRecorded = false;
  let initialQuestAnnounced = false;
  let finalBossStarted = false;
  let calmLeft = 0;
  let statsSaveLeft = 5;
  let healFraction = 0;
  const combatInput: CombatInput = { awakeFoes: 0, bossActive: false, nearestFoe: Infinity, playerHpFrac: 1 };
  let audioZone = '';
  let bossFightHeard = false;
  let keeperFightHeard = false;
  let hartFightHeard = false;
  const build = new BuildState();
  const pipeline = createPipeline(renderer, scene, rig.camera, selected, atmo, initialQuality, mood);

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  let mode: 'title' | 'play' | 'charm' | 'recap' | 'pause' | 'map' = 'title';
  const settingsMenu = new SettingsMenu({
    onChange: changeSettings,
    onClose: settingsClosed,
  });
  let detectedScheme: GlyphSchemeName = 'keyboard';
  let mapReturnMode: 'play' | 'pause' = 'play';
  let travelPending = false;
  const shop = new ShopPanel({
    onBuy: purchaseStock,
    onClose: () => audio.setPaused(mode === 'pause' || dialogue.isOpen() || journal.isOpen()),
  });
  let shopShield = 0;
  let shopGreeting = 0;
  let shopBark = 0;
  const shopBoons = { crit: 0, dmg: 0, riposte: 0, speed: 0, revealMap: false, loreCompass: false };
  let loreCompassHintArea = '';
  let lastSideArea = '';
  let sightHold = 0;
  let sightVeilId = '';
  const explored = parseExplored(store.data.explored);
  let modifier: RunModifier = store.data.lastModifier;
  let needsFresh = false;
  let won = false;
  let splitTold = false;
  let blossomHint = false;
  let manualLeft = 0;
  let acc = 0;
  let clock = 0;
  let runTime = 0;
  let score = 0;
  let combo = 0;
  let staggerBreaks = 0;
  let maxCombo = 0;
  let comboTimer = 0;
  let shardsEarned = 0;
  let shardsBanked = false;
  let killsCount = 0;
  let parriesCount = 0;
  let damageTaken = 0;
  let relicsFound = 0;
  let motesFound = 0;
  let questDone = false;
  let paceWarned = false;
  let relicGateTold = false;
  let movedDist = 0;
  let attackedOnce = false;
  let dodgedOnce = false;
  let activeAltarId: number | null = null;
  let last = performance.now();
  let fpsSmooth = 60;
  let compassTimer = 0;
  let questNavTimer = 0;
  let questPingCooldown = 0;
  let questGrid: NavGrid | null = null;
  let questNavSignature = '';
  let questWaypoint: { x: number; z: number } | null = null;
  const questProjection = new THREE.Vector3();
  const storyProjection = new THREE.Vector3();
  const actorBaseHp = new WeakMap<Actor, number>();
  const actorScaledHp = new WeakMap<Actor, number>();
  const pacingActors = new Set<Actor>();
  const pacingZones = new WeakMap<Actor, string>();
  const questArrowPoint = { x: 0, y: 0, angle: 0, distance: 0 };
  const damageProjection = new THREE.Vector3();
  const damageScreenPoint = { x: 0, y: 0, visible: false };
  const actorHpBefore = new WeakMap<Actor, number>();
  const criticalTargetIds = new Set<number>();
  let fogCellX = Number.NaN;
  let fogCellZ = Number.NaN;
  let fogDirty = false;
  let fogSaveLeft = 0;
  let questMarkerId: string | null = null;
  let markerQuestStep = -1;
  let staticMarkersReady = false;
  let minimapShown: boolean | null = null;

  function uiSound(kind: 'move' | 'confirm' | 'back'): void {
    if (kind === 'move') audio.uiMove();
    else if (kind === 'confirm') audio.uiConfirm();
    else audio.uiBack();
  }

  function promptScheme(): GlyphSchemeName {
    return accessibility.glyphs === 'auto' ? detectedScheme : accessibility.glyphs;
  }

  function promptGlyph(action: string): string {
    const scheme = promptScheme();
    const fallback = glyphFor(action, scheme);
    if (scheme !== 'keyboard') return fallback;
    const codes = accessibility.binds[action as keyof Settings['binds']];
    return keyLabel(codes?.[0] ?? fallback);
  }

  function saveAccessibility(): void {
    try {
      window.localStorage.setItem(SETTINGS_KEY, serializeSettings(accessibility));
    } catch {
      return;
    }
  }

  function changeSettings(next: Settings): void {
    accessibility = next;
    input.setBinds(accessibility.binds as Record<string, string[]>);
    store.data.settings.masterVolume = accessibility.master;
    store.data.settings.reducedMotion = accessibility.reducedMotion;
    store.data.settings.reducedShake = !accessibility.shake;
    audioSettings.musicVolume = accessibility.music;
    audioSettings.sfxVolume = accessibility.sfx;
    store.save();
    saveAccessibility();
    applySettings();
  }

  function settingsClosed(): void {
    audio.setPaused(mode === 'pause' || dialogue.isOpen() || journal.isOpen() || shop.isOpen());
  }

  function openFullSettings(): void {
    if (settingsMenu.isOpen() || activeScreen || dialogue.isOpen() || journal.isOpen() || shop.isOpen()) return;
    if (mode === 'map') closeMap();
    if (mode === 'play') openPause();
    if (mode !== 'pause' && mode !== 'title') return;
    if (!hud.settingsClosed()) hud.toggleSettings(false);
    audio.unlock();
    audio.setPaused(true);
    uiSound('confirm');
    settingsMenu.open(accessibility);
  }

  function motionScale(): number {
    return store.data.settings.reducedMotion || accessibility.reducedMotion ? 0.15 : 1;
  }

  function saveCodex(): void {
    try {
      window.localStorage.setItem(SAVE_KEY, serialize(codexSave));
    } catch {
      return;
    }
  }

  function saveExtra(): void {
    try {
      window.localStorage.setItem(EXTRA_KEY, serializeExtra(extra));
    } catch {
      return;
    }
  }

  function saveFog(): void {
    if (!fogDirty) return;
    try {
      window.localStorage.setItem(FOG_KEY, fog.serialize());
      fogDirty = false;
      fogSaveLeft = 5;
    } catch {
      fogSaveLeft = 5;
    }
  }

  function saveMapMarkers(): void {
    try {
      window.localStorage.setItem(MARKERS_KEY, mapMarkers.serialize());
    } catch {
      return;
    }
  }

  function refreshMarkerList(): void {
    minimap.setMarkers(mapMarkers.list(), MARKER_ICONS);
  }

  function syncStaticMarkers(): void {
    if (staticMarkersReady) return;
    staticMarkersReady = true;
    mapMarkers.add('shop', world.merchant.x, world.merchant.z, MERCHANT.name);
    for (const shrine of world.shrines) {
      const travel = TRAVEL_NODES.some((node) => node.id === shrine.id);
      mapMarkers.add(travel ? 'travel' : 'rest', shrine.x, shrine.z, shrine.name);
    }
    for (const page of world.lorePages) {
      if (codexSave.lore.includes(page.id)) mapMarkers.add('lore', page.x, page.z, 'Lore found');
    }
    refreshMarkerList();
  }

  function syncQuestMarker(): void {
    if (markerQuestStep === store.data.questStep) return;
    markerQuestStep = store.data.questStep;
    if (questMarkerId) mapMarkers.remove(questMarkerId);
    questMarkerId = null;
    const step = currentStep(store.data.questStep);
    if (step) questMarkerId = mapMarkers.add('quest', step.target.x, step.target.z, step.title);
    refreshMarkerList();
  }

  function updateFog(realDt: number): void {
    const cellX = Math.floor((player.x - MAP_ORIGIN_X) / MAP_CELL);
    const cellZ = Math.floor((player.z - MAP_ORIGIN_Z) / MAP_CELL);
    if (cellX !== fogCellX || cellZ !== fogCellZ) {
      fogCellX = cellX;
      fogCellZ = cellZ;
      fog.reveal(player.x, player.z, MAP_CELL * 3.2);
      fogDirty = true;
    }
    if (!fogDirty) return;
    fogSaveLeft -= realDt;
    if (fogSaveLeft <= 0) saveFog();
  }

  function resizeMinimap(): void {
    minimap.resize(
      { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight },
      hud.hudRects(mode === 'map'),
    );
  }

  function updateMinimap(): void {
    syncStaticMarkers();
    syncQuestMarker();
    const area = zoneAt(player.x, player.z);
    for (const mapArea of minimapAreas) {
      mapArea.visited = mapArea.id !== undefined && codexSave.areas.includes(mapArea.id);
      mapArea.current = mapArea.id === area;
    }
    const mapPlayer = minimapState.player;
    if (mapPlayer) {
      mapPlayer.x = player.x;
      mapPlayer.z = player.z;
      mapPlayer.heading = Math.PI * 0.5 - player.yaw;
    }
    const step = currentStep(store.data.questStep);
    if (step) minimapState.questTarget = step.target;
    else delete minimapState.questTarget;
    const show = (mode === 'play' || mode === 'map') && !activeScreen && !dialogue.isOpen() && !journal.isOpen() && !shop.isOpen() && !settingsMenu.isOpen();
    if (show !== minimapShown) {
      minimapShown = show;
      minimap.setVisible(show);
    }
    if (show) minimap.draw(minimapState);
  }

  function customMarkerCount(): number {
    let count = 0;
    for (const marker of mapMarkers.items) if (marker.kind === 'custom') count++;
    return count;
  }

  function currentTravelNode(): TravelNode | null {
    for (const node of TRAVEL_NODES) {
      if (!codexSave.areas.includes(node.area)) continue;
      const shrine = world.shrines.find((entry) => entry.id === node.id);
      if (shrine && Math.hypot(player.x - shrine.x, player.z - shrine.z) <= 2.5) return node;
    }
    return null;
  }

  function travelInCombat(): boolean {
    if (activeArena) return true;
    for (const actor of actors) {
      if (actor.alive && actor.aggro && Math.hypot(actor.x - player.x, actor.z - player.z) < 18) return true;
    }
    return false;
  }

  function updateMapPanel(): void {
    const from = currentTravelNode();
    const text = from
      ? `Fast travel from ${from.name}. Choose a discovered shrine, or manage up to 8 custom pins.`
      : 'Stand beside an unlocked travel shrine to fast travel. Drop a pin at the fox or remove the nearest custom pin.';
    hud.setMapStatus(text, customMarkerCount());
  }

  function openMap(fromPause = false): void {
    if (mode !== 'play' && !(fromPause && mode === 'pause')) return;
    if (activeScreen || dialogue.isOpen() || journal.isOpen() || shop.isOpen() || settingsMenu.isOpen()) return;
    mapReturnMode = fromPause ? 'pause' : 'play';
    if (fromPause) hud.showPause(false);
    mode = 'map';
    audio.setPaused(true);
    document.body.classList.add('map-open');
    const from = currentTravelNode();
    const nodes = from ? unlockedNodes(codexSave.areas) : [];
    hud.showMap(true, nodes.map((node) => ({ id: node.id, name: node.name, lit: true })));
    updateMapPanel();
    resizeMinimap();
    minimap.setVisible(true);
    minimap.setMode('full');
    uiSound('confirm');
  }

  function closeMap(): void {
    if (mode !== 'map') return;
    mode = mapReturnMode;
    document.body.classList.remove('map-open');
    hud.showMap(false);
    minimap.setMode('mini');
    if (mode === 'pause') hud.showPause(true);
    audio.setPaused(mode === 'pause' || dialogue.isOpen() || journal.isOpen() || shop.isOpen());
  }

  function travelTo(id: string): void {
    if (mode !== 'map' || travelPending) return;
    const from = currentTravelNode();
    if (!from) {
      hud.say('Stand beside an unlocked travel shrine first.');
      uiSound('back');
      return;
    }
    const check = canTravel(from.id, id, codexSave.areas, travelInCombat());
    if (!check.ok) {
      const message = check.reason === 'combat'
        ? 'Fast travel is unavailable during combat.'
        : check.reason === 'same'
          ? 'You are already at this shrine.'
          : check.reason === 'locked'
            ? 'That shrine has not been discovered yet.'
            : 'That travel shrine is unknown.';
      hud.say(message);
      uiSound('back');
      return;
    }
    const node = TRAVEL_NODES.find((entry) => entry.id === id);
    if (!node) return;
    const shrine = world.shrines.find((entry) => entry.id === node.id);
    const zone = ZONES.find((entry) => entry.id === node.area);
    const x = shrine?.x ?? (zone ? (zone.rect.minX + zone.rect.maxX) * 0.5 : player.x);
    const z = shrine ? shrine.z + 0.7 : zone ? (zone.rect.minZ + zone.rect.maxZ) * 0.5 : player.z;
    travelPending = true;
    autoSave.mark('travel');
    uiSound('confirm');
    const fade = document.getElementById('travel-fade');
    fade?.classList.add('show');
    window.setTimeout(() => {
      placeAt(x, z);
      fog.reveal(x, z, MAP_CELL * 3.2);
      fogDirty = true;
      mapReturnMode = 'play';
      closeMap();
      travelPending = false;
      window.setTimeout(() => fade?.classList.remove('show'), accessibility.reducedMotion ? 0 : 180);
    }, accessibility.reducedMotion ? 0 : 180);
  }

  function dropCustomMarker(): void {
    if (mode !== 'map') return;
    if (customMarkerCount() >= 8) {
      hud.say('Eight custom pins are already placed. Remove one first.');
      uiSound('back');
      return;
    }
    mapMarkers.add('custom', player.x, player.z, `Pin ${customMarkerCount() + 1}`);
    saveMapMarkers();
    refreshMarkerList();
    updateMapPanel();
    uiSound('confirm');
  }

  function removeCustomMarker(): void {
    if (mode !== 'map') return;
    let nearest: string | null = null;
    let best = Infinity;
    for (const marker of mapMarkers.items) {
      if (marker.kind !== 'custom') continue;
      const distance = Math.hypot(marker.x - player.x, marker.z - player.z);
      if (distance < best) {
        best = distance;
        nearest = marker.id;
      }
    }
    if (!nearest) {
      hud.say('No custom pins to remove.');
      uiSound('back');
      return;
    }
    mapMarkers.remove(nearest);
    saveMapMarkers();
    refreshMarkerList();
    updateMapPanel();
    uiSound('back');
  }

  function writeAutosave(): void {
    persistStats();
    saveCodex();
    saveExtra();
    saveFog();
    saveMapMarkers();
    saveIndicator.show();
  }

  function currentShards(): number {
    return Math.max(0, store.data.shards + (shardsBanked ? 0 : shardsEarned));
  }

  function syncWalletFromShards(persist = true): void {
    extra = { ...extra, wallet: { ...extra.wallet, shards: currentShards() } };
    if (persist) saveExtra();
  }

  function syncSideTracker(): void {
    const lines: string[] = [];
    for (const quest of SIDE_QUESTS) {
      const status = sideStatus(quest, extra.side);
      if (status !== 'active' && status !== 'ready') continue;
      const speaker = SPEAKERS[quest.giver]?.name ?? quest.giver;
      lines.push(status === 'ready' ? `${quest.title} · return to ${speaker}` : `${quest.title} · ${extra.side.progress[quest.id] ?? 0}/${quest.count}`);
    }
    hud.setSideQuests(lines);
  }

  function sideEvent(event: SideEvent): void {
    const previous = extra.side;
    const next = onEvent(previous, event);
    if (next === previous) return;
    extra = { ...extra, side: next };
    saveExtra();
    syncSideTracker();
    for (const quest of SIDE_QUESTS) {
      if (sideStatus(quest, next) === 'ready' && sideStatus(quest, previous) !== 'ready') {
        autoSave.mark('quest');
        hud.questToast(`Ready: ${quest.title}`, `Return to ${SPEAKERS[quest.giver]?.name ?? quest.giver}.`);
      }
    }
  }

  function syncRunStats(): void {
    runStats.difficulty = codexSave.difficulty;
    runStats.cycle = codexSave.cycle;
    runStats.lore = Math.min(LORE_TOTAL, codexSave.lore.length);
    runStats.areas = Math.min(AREA_TOTAL, codexSave.areas.length);
    runStats.secrets = Math.min(SECRET_TOTAL, countSecrets(store.data.secrets));
    runStats.maxCombo = Math.max(runStats.maxCombo, maxCombo);
  }

  function persistStats(): void {
    syncRunStats();
    store.data.stats = { ...runStats, killsByKind: { ...runStats.killsByKind } };
    store.save();
  }

  function codexState(): CodexState {
    return {
      lore: codexSave.lore,
      kills: codexSave.kills,
      areas: codexSave.areas,
      secrets: Array.from({ length: countSecrets(store.data.secrets) }, (_, index) => `relic-${index}`),
      upgrades: upgradeIds(),
    };
  }

  function journalTotals(): { areas: number; secrets: number; upgrades: number } {
    return { areas: AREA_TOTAL, secrets: SECRET_TOTAL, upgrades: 6 };
  }

  function evaluateAchievements(): void {
    syncRunStats();
    const earned = evaluate(runStats, codexSave.achievements);
    if (earned.length === 0) return;
    for (const id of earned) {
      const achievement = ACHIEVEMENTS.find((entry) => entry.id === id);
      if (achievement) showAchievementToast(achievement);
      if (!newAchievements.includes(id)) newAchievements.push(id);
    }
    codexSave = addAchievements(codexSave, earned);
    saveCodex();
    persistStats();
  }

  function playLines(lines: readonly Line[], onDone?: () => void): void {
    audio.setPaused(true);
    dialogue.play(lines, () => {
      audio.setPaused(mode === 'pause' || journal.isOpen());
      onDone?.();
    });
  }

  function queueScript(key: string): void {
    const lines = SCRIPTS[key];
    if (lines) dialogueQueue.push(lines);
  }

  function presentScreen(screen: Screen): void {
    activeScreen = screen;
    void screen.done.then(() => {
      if (activeScreen === screen) activeScreen = null;
    });
  }

  function pumpDialogue(): void {
    if (activeScreen || dialogue.isOpen() || journal.isOpen() || shop.isOpen() || settingsMenu.isOpen() || mode === 'pause' || mode === 'map') return;
    const next = dialogueQueue.shift();
    if (next) {
      playLines(next);
      return;
    }
    if (endingQueued && !endingRunning) {
      endingQueued = false;
      void runEnding();
    }
  }

  function openJournal(): void {
    if (activeScreen || dialogue.isOpen() || settingsMenu.isOpen()) return;
    if (journal.isOpen()) {
      journal.close();
      return;
    }
    if (mode !== 'play' && mode !== 'title' && mode !== 'pause') return;
    syncRunStats();
    const names: Record<string, string> = {};
    for (const entry of BESTIARY) names[entry.kind] = entry.name;
    const extraLore = SIDE_QUESTS.filter((quest) => quest.reward.lore && codexSave.lore.includes(quest.reward.lore)).map((quest) => ({
      id: quest.reward.lore ?? quest.id,
      area: quest.area,
      title: quest.reward.loreTitle ?? quest.title,
      body: quest.reward.loreBody ?? '',
    }));
    journal.open({ state: codexState(), totals: journalTotals(), stats: statsRows(runStats), names, extraLore });
    audio.setPaused(true);
  }

  function openAchievements(): void {
    if (activeScreen || mode !== 'title') return;
    presentScreen(showAchievementsList(codexSave.achievements));
  }

  function scaleActor(actor: Actor): void {
    if (actor.elite === undefined) actor.elite = actor.kind !== 'boss' && runMods.remix && runRng() < runMods.eliteChance;
    const base = actorBaseHp.get(actor) ?? actor.maxHp;
    const previous = actorScaledHp.get(actor);
    const maximum = Math.max(1, Math.round(base * runMods.foeHp * (actor.elite ? 1.5 : 1)));
    actorBaseHp.set(actor, base);
    actor.maxHp = maximum;
    actor.hp = previous === undefined ? maximum : Math.max(0, Math.min(maximum, actor.hp * (maximum / Math.max(1, previous))));
    actorScaledHp.set(actor, maximum);
  }

  function syncPacingExtras(): void {
    const counts = new Map<string, number>();
    for (const actor of pacingActors) {
      if (!actor.alive) {
        pacingActors.delete(actor);
        continue;
      }
      const zone = pacingZones.get(actor) ?? 'wild';
      counts.set(zone, (counts.get(zone) ?? 0) + 1);
    }
    for (const zone of ZONES) {
      const desired = REST_AREAS.includes(zone.id)
        ? 0
        : Math.max(0, foeBudget(zone.id, codexSave.difficulty, codexSave.cycle) - foeBudget(zone.id, 'normal', 0));
      let count = counts.get(zone.id) ?? 0;
      if (count > desired) {
        for (const actor of pacingActors) {
          if (count <= desired) break;
          if (pacingZones.get(actor) !== zone.id) continue;
          removeActor(actor, scene, selected);
          pacingActors.delete(actor);
          const index = actors.indexOf(actor);
          if (index >= 0) actors.splice(index, 1);
          count--;
        }
      }
      const anchors = world.enemySpawns.filter((spot) => zoneAt(spot.x, spot.z) === zone.id);
      while (count < desired) {
        const index = count;
        const fallback = { x: (zone.rect.minX + zone.rect.maxX) * 0.5, z: (zone.rect.minZ + zone.rect.maxZ) * 0.5 };
        const anchor = anchors[index % Math.max(1, anchors.length)] ?? fallback;
        const angle = index * 2.39996 + zone.id.length;
        const radius = 1.1 + (index % 3) * 0.35;
        const x = Math.min(zone.rect.maxX - 0.7, Math.max(zone.rect.minX + 0.7, anchor.x + Math.cos(angle) * radius));
        const z = Math.min(zone.rect.maxZ - 0.7, Math.max(zone.rect.minZ + 0.7, anchor.z + Math.sin(angle) * radius));
        const actor = spawnSlime(scene, selected, x, z, 0, atmo);
        pacingActors.add(actor);
        pacingZones.set(actor, zone.id);
        actors.push(actor);
        scaleActor(actor);
        count++;
      }
    }
  }

  function applyDifficulty(): void {
    runMods = ngPlus(difficulty(codexSave.difficulty), codexSave.cycle);
    setEnemyTeleScale(runMods.teleScale);
    setNewFoeTeleScale(runMods.teleScale);
    setWildTeleScale(runMods.teleScale);
    setFoeDamageScale(runMods.foeDamage);
    for (const actor of actors) scaleActor(actor);
    syncPacingExtras();
    hud.syncCodex(codexSave.difficulty, codexSave.textSpeed, codexSave.cycle);
  }

  function setDifficulty(id: CodexSave['difficulty']): void {
    codexSave = { ...codexSave, difficulty: id };
    saveCodex();
    applyDifficulty();
    persistStats();
  }

  function setTextSpeed(speed: CodexSave['textSpeed']): void {
    codexSave = { ...codexSave, textSpeed: speed };
    dialogue.setSpeed(speed);
    saveCodex();
    hud.syncCodex(codexSave.difficulty, codexSave.textSpeed, codexSave.cycle);
  }

  function healPlayer(amount: number): number {
    healFraction += Math.max(0, amount) * runMods.heal;
    const whole = Math.floor(healFraction + 1e-9);
    if (whole <= 0) return 0;
    healFraction = Math.max(0, healFraction - whole);
    const healed = Math.min(whole, Math.max(0, player.maxHp - player.hp));
    player.hp += healed;
    if (healed > 0) damageNumbers.spawn(healed, player.x, 1.35, player.z, 'heal', 'player');
    return healed;
  }

  function syncLoreVisibility(): void {
    for (const marker of world.lorePages) {
      if (marker.taken || !codexSave.lore.includes(marker.id)) continue;
      marker.taken = true;
      marker.mesh.removeFromParent();
      const index = selected.indexOf(marker.mesh);
      if (index >= 0) selected.splice(index, 1);
    }
  }

  function updateLore(): void {
    for (const marker of world.lorePages) {
      if (marker.taken || Math.hypot(player.x - marker.x, player.z - marker.z) >= 1.1) continue;
      marker.taken = true;
      marker.mesh.removeFromParent();
      const selectedIndex = selected.indexOf(marker.mesh);
      if (selectedIndex >= 0) selected.splice(selectedIndex, 1);
      codexSave = addLore(codexSave, marker.id);
      mapMarkers.add('lore', marker.x, marker.z, LORE.find((entry) => entry.id === marker.id)?.title ?? marker.id);
      refreshMarkerList();
      autoSave.mark('quest');
      saveCodex();
      sideEvent({ type: 'lore', id: marker.id });
      const page = LORE.find((entry) => entry.id === marker.id);
      showPickup(page?.title ?? marker.id);
      audio.page();
      audio.stinger('secret');
      evaluateAchievements();
      persistStats();
      break;
    }
  }

  function updateLoreCompass(): void {
    const area = zoneAt(player.x, player.z);
    let glowing = false;
    for (const marker of world.lorePages) {
      const active = shopBoons.loreCompass && !marker.taken && marker.area === area;
      marker.halo.visible = active;
      marker.mesh.scale.setScalar(active ? 1.12 : 1);
      if (!active) continue;
      glowing = true;
      const pulse = 1 + Math.sin(clock * 4 + marker.x) * 0.12;
      marker.halo.scale.setScalar(pulse);
    }
    if (glowing && loreCompassHintArea !== area) {
      loreCompassHintArea = area;
      hud.say('Storyteller Compass: an unread page glows gold nearby.', 2.8);
    }
  }

  function updateAreaCard(): void {
    const id = zoneAt(player.x, player.z);
    if (id !== 'wild' && id !== lastSideArea) {
      lastSideArea = id;
      autoSave.mark('area');
      sideEvent({ type: 'enter', area: id });
    }
    if (id === 'wild' || codexSave.areas.includes(id)) return;
    const card = AREA_CARDS[id];
    if (!card) return;
    showAreaCard(card.title, card.subtitle);
    codexSave = addArea(codexSave, id);
    saveCodex();
    evaluateAchievements();
    persistStats();
  }

  function updateStoryNpcs(): void {
    const area = zoneAt(player.x, player.z);
    for (const npc of world.storyNpcs) {
      const quest = SIDE_QUEST_BY_GIVER.get(npc.speaker);
      const status = quest && quest.area === npc.area ? sideStatus(quest, extra.side) : 'done';
      npc.questMark.visible = status === 'offered' || status === 'ready';
      if (npc.questMark.visible) npc.questMark.rotation.y = clock * 1.4;
    }
    for (const npc of world.storyNpcs) {
      if (npc.area !== area) {
        npc.near = false;
        continue;
      }
      const distance = Math.hypot(player.x - npc.x, player.z - npc.z);
      if (distance > 4.8) npc.near = false;
      if (distance > 4 || npc.near) continue;
      npc.near = true;
      const line = barks.pick(npc.speaker, runStats.time);
      if (!line) continue;
      storyProjection.set(npc.x, 1.55, npc.z).project(rig.camera);
      showBark(
        line,
        SPEAKERS[npc.speaker]?.name ?? npc.speaker,
        (storyProjection.x * 0.5 + 0.5) * window.innerWidth,
        (-storyProjection.y * 0.5 + 0.5) * window.innerHeight,
      );
    }
  }

  function tryStoryTalk(): boolean {
    for (const npc of world.storyNpcs) {
      if (Math.hypot(player.x - npc.x, player.z - npc.z) >= 1.65) continue;
      const lines = (BARKS[npc.speaker] ?? []).map((text): Line => ({ speaker: npc.speaker, text, mood: 'calm' }));
      if (lines.length === 0) return false;
      playLines(lines, () => barks.quiet(npc.speaker));
      return true;
    }
    return false;
  }

  function sideLines(quest: SideQuest, key: 'offer' | 'progress' | 'done'): readonly Line[] {
    return quest.lines[key].map((text): Line => ({ speaker: quest.giver, text, mood: key === 'done' ? 'happy' : 'calm' }));
  }

  function trySideQuestTalk(): boolean {
    for (const npc of world.storyNpcs) {
      if (Math.hypot(player.x - npc.x, player.z - npc.z) >= 1.65) continue;
      const quest = SIDE_QUEST_BY_GIVER.get(npc.speaker);
      if (!quest || quest.area !== npc.area) continue;
      const status = sideStatus(quest, extra.side);
      if (status === 'done') continue;
      if (status === 'offered') {
        playLines(sideLines(quest, 'offer'), () => {
          extra = { ...extra, side: accept(extra.side, quest.id) };
          autoSave.mark('quest');
          saveExtra();
          syncSideTracker();
          hud.questToast(`Accepted: ${quest.title}`, `${quest.count} ${quest.kind === 'slay' ? 'targets' : 'steps'} to go.`);
          barks.quiet(npc.speaker);
        });
      } else if (status === 'active') {
        playLines(sideLines(quest, 'progress'), () => barks.quiet(npc.speaker));
      } else {
        playLines(sideLines(quest, 'done'), () => {
          const result = turnIn(extra.side, quest.id);
          if (!result.ok) return;
          extra = { ...extra, side: result.state };
          autoSave.mark('quest');
          grantSideReward(quest);
          saveExtra();
          syncSideTracker();
          hud.questToast(`Complete: ${quest.title}`, 'Your reward has been added to the journal and purse.');
          barks.quiet(npc.speaker);
        });
      }
      return true;
    }
    return false;
  }

  function startNewGamePlus(): void {
    const keptShards = currentShards();
    resetArena();
    codexSave = { ...codexSave, cycle: codexSave.cycle + 1 };
    extra = {
      ...extra,
      wallet: { ...extra.wallet, shards: keptShards },
      side: emptySide(),
      arenas: [],
      items: [...extra.items],
    };
    saveCodex();
    saveExtra();
    store.resetProgress();
    store.data.settings = audioSettings;
    store.data.shards = keptShards;
    shardsEarned = 0;
    store.save();
    modifier = store.data.lastModifier;
    explored.clear();
    fog.bits.fill(0);
    fogDirty = true;
    fogCellX = Number.NaN;
    fogCellZ = Number.NaN;
    if (shopBoons.revealMap) revealWholeMap(false);
    lastSideArea = '';
    loreCompassHintArea = '';
    runStats = { ...emptyStats(), difficulty: codexSave.difficulty, cycle: codexSave.cycle, lore: codexSave.lore.length, areas: codexSave.areas.length };
    finalBossStarted = false;
    applyDifficulty();
    restart(true);
    syncSideTracker();
    for (const beat of questBeats(-1, 0, QUEST_IDS)) queueScript(beat);
  }

  async function runEnding(): Promise<void> {
    if (endingRunning) return;
    endingRunning = true;
    const epoch = flowEpoch;
    mode = 'recap';
    audio.setPaused(false);
    const ending = showEnding(SCRIPTS.ending.map((line) => line.text), { holdToSkip: accessibility.holdToSkip });
    endingShown = true;
    activeScreen = ending;
    await ending.done;
    if (epoch !== flowEpoch) return;
    if (activeScreen === ending) activeScreen = null;
    const credits = showCredits(CREDITS, { holdToSkip: accessibility.holdToSkip });
    activeScreen = credits;
    await credits.done;
    if (epoch !== flowEpoch) return;
    if (activeScreen === credits) activeScreen = null;
    syncRunStats();
    runStats.bossDown = true;
    evaluateAchievements();
    const clearTime = Math.max(0.001, runStats.time);
    codexSave = {
      ...codexSave,
      bestTime: codexSave.bestTime === null ? clearTime : Math.min(codexSave.bestTime, clearTime),
      finished: codexSave.finished + 1,
    };
    saveCodex();
    persistStats();
    const r = showStats(runStats, { completion: completion(codexState(), journalTotals()), newAchievements });
    activeScreen = r;
    const choice = await r.choice;
    if (epoch !== flowEpoch) return;
    if (activeScreen === r) activeScreen = null;
    endingRunning = false;
    if (choice === 'ngplus') startNewGamePlus();
    else abandonToTitle();
  }

  function wantsTouch(modeSetting: TouchMode): boolean {
    if (modeSetting === 'on') return true;
    if (modeSetting === 'off') return false;
    return window.matchMedia?.('(pointer: coarse)').matches === true;
  }

  function applySettings(): void {
    const s = store.data.settings;
    const palette = PALETTES[accessibility.palette];
    const root = document.documentElement;
    root.style.setProperty('--danger', palette.danger);
    root.style.setProperty('--ally', palette.ally);
    root.style.setProperty('--pickup', palette.pickup);
    root.style.setProperty('--telegraph', palette.telegraph);
    root.style.setProperty('--quest', palette.quest);
    root.style.setProperty('--rose', palette.danger);
    root.style.setProperty('--mint', palette.ally);
    root.style.setProperty('--gold', palette.pickup);
    root.style.setProperty('--text-scale', String(TEXT_SCALE[accessibility.textSize]));
    root.style.fontSize = `${16 * TEXT_SCALE[accessibility.textSize]}px`;
    damagePalette.crit = palette.pickup;
    damagePalette.heal = palette.ally;
    damagePalette.player = palette.danger;
    damageNumbers.enabled = accessibility.damageNumbers;
    hud.setQuestTrackerVisible(accessibility.questTracker);
    damageLayer.render(accessibility.damageNumbers ? damageNumbers.items() : [], projectDamage, damagePalette);
    feel.reduced = !accessibility.shake || s.reducedShake || s.reducedMotion || accessibility.reducedMotion;
    sparks.reducedFlash = s.reducedFlash || s.reducedMotion || accessibility.reducedMotion;
    pipeline.setReducedFlash(s.reducedFlash || s.reducedMotion || accessibility.reducedMotion);
    atmo.highContrast.value = s.highContrast ? 1 : 0;
    audio.setVolume(accessibility.master);
    audio.setMusicVolume(accessibility.music);
    audio.setSfxVolume(accessibility.sfx);
    hud.syncSettings(s, pipeline.getQuality(), mood);
    hud.setTouchVisible(wantsTouch(s.touchControls));
    if (mode === 'map') resizeMinimap();
    refreshAmbient();
  }

  function projectDamage(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
    damageProjection.set(x, y, z).project(rig.camera);
    damageScreenPoint.x = (damageProjection.x * 0.5 + 0.5) * window.innerWidth;
    damageScreenPoint.y = (-damageProjection.y * 0.5 + 0.5) * window.innerHeight;
    damageScreenPoint.visible = damageProjection.z >= -1 && damageProjection.z <= 1 &&
      damageScreenPoint.x >= -80 && damageScreenPoint.x <= window.innerWidth + 80 &&
      damageScreenPoint.y >= -80 && damageScreenPoint.y <= window.innerHeight + 80;
    return damageScreenPoint;
  }

  function refreshAmbient(): void {
    const tier = pipeline.getQuality();
    const partRatio = tier === 'ultra' ? 1.0 : tier === 'high' ? 0.8 : tier === 'medium' ? 0.55 : 0.3;
    const motionCut = store.data.settings.reducedMotion || accessibility.reducedMotion ? 0.35 : 1;
    ambientParticles.setDensityRatio(partRatio * motionCut);
  }

  function applyQuality(tier: QualityTier): void {
    pipeline.setQuality(tier);
    const grassRatio = tier === 'ultra' ? 1.0 : tier === 'high' ? 0.82 : tier === 'medium' ? 0.55 : 0.28;
    world.grass.setDensityRatio(grassRatio);
    world.sun.castShadow = tier !== 'low';
    refreshAmbient();
    store.data.settings.quality = tier;
    store.save();
    hud.syncSettings(store.data.settings, tier, mood);
  }

  function applyMood(id: MoodId, announce = false): void {
    mood = moodById(id);
    applyMoodToUniforms(atmo, mood);
    applyMoodToWorld(scene, world, mood);
    ambientParticles.setMood(mood);
    pipeline.applyMood(mood);
    audio.setMood(mood.id);
    hud.syncSettings(store.data.settings, pipeline.getQuality(), mood);
    if (announce) hud.say(`${mood.name} — ${mood.tagline}`, 2.4);
  }

  function startingMaxHp(): number {
    const extraHearts = (extra.wallet.bought['heartroot-braid'] ?? 0) + (extra.items.includes('thornbloom') ? 2 : 0);
    if (modifier === 'glass') return 1 + extraHearts;
    return TUNE.baseHearts + store.rank('vitality') + (store.data.settings.gentleMode ? 2 : 0) + extraHearts;
  }

  function scoreMul(): number {
    if (modifier === 'glass') return 1.4;
    if (modifier === 'rush') return 1.15;
    if (modifier === 'swarm') return 1.1;
    return 1;
  }

  function addScore(basePoints: number, bumpCombo = true): void {
    if (bumpCombo) {
      combo = Math.min(8, combo + 1);
      if (combo > maxCombo) {
        maxCombo = combo;
        runStats.maxCombo = Math.max(runStats.maxCombo, maxCombo);
      }
      comboTimer = TUNE.comboDecaySec;
    }
    const mult = Math.max(1, combo) * (build.has('compass') ? 1.5 : 1) * scoreMul();
    score += Math.round(basePoints * mult);
  }

  function runCompletion(): number {
    const plates = world.plates.filter((p) => p.pressed).length / Math.max(1, world.plates.length);
    const parts = [relicsFound / RELIC_GOAL, motesFound / MOTE_GOAL, plates, world.bell.cleared ? 1 : 0, questDone ? 1 : 0, won ? 1 : 0];
    return parts.reduce((sum, n) => sum + n, 0) / parts.length;
  }

  function litBraziers(): number {
    return world.braziers.filter((b) => b.lit).length;
  }

  function unlockedAbilities(): Ability[] {
    const have: Ability[] = [];
    if (store.data.pounceUnlocked) have.push('pounce');
    if (store.data.burrowUnlocked) have.push('burrow');
    if (store.data.sightUnlocked) have.push('sight');
    if (store.data.glideUnlocked) have.push('glide');
    return have;
  }

  function upgradeIds(): string[] {
    const ids: string[] = [...unlockedAbilities()];
    if (store.data.scentUnlocked) ids.push('scent');
    if (store.data.hopUnlocked) ids.push('hop');
    return ids;
  }

  function currentQuestZone(): string {
    const direct = zoneAt(player.x, player.z);
    if (direct !== 'wild') return direct;
    if (Math.abs(player.x) <= 16 && player.z >= -22.4 && player.z <= 16.15) return 'court';
    let nearest = 'court';
    let best = Infinity;
    for (const zone of ZONES) {
      const dx = Math.max(zone.rect.minX - player.x, 0, player.x - zone.rect.maxX);
      const dz = Math.max(zone.rect.minZ - player.z, 0, player.z - zone.rect.maxZ);
      const distance = dx * dx + dz * dz;
      if (distance < best) {
        best = distance;
        nearest = zone.id;
      }
    }
    return nearest;
  }

  function questSatisfied(step: QuestStep): boolean {
    if (step.done.startsWith('enter:')) return zoneAt(player.x, player.z) === step.done.slice(6);
    if (step.done === 'manual') return world.manual.taken;
    if (step.done === 'pounce') return store.data.pounceUnlocked || litBraziers() >= world.braziers.length;
    if (step.done === 'bell') return world.bell.cleared;
    if (step.done === 'burrow') return store.data.burrowUnlocked;
    if (step.done === 'sight') return store.data.sightUnlocked;
    if (step.done === 'keeper') return store.data.glideUnlocked;
    if (step.done === 'glide') return store.data.glideUnlocked;
    if (step.done === 'boss') return won;
    return false;
  }

  function syncQuestProgress(announce: boolean): void {
    const previous = store.data.questStep;
    const completed: { step: QuestStep; next: QuestStep | null }[] = [];
    let step = currentStep(store.data.questStep);
    while (step && questSatisfied(step)) {
      store.data.questStep += 1;
      const next = currentStep(store.data.questStep);
      completed.push({ step, next });
      step = next;
    }
    if (completed.length === 0) return;
    autoSave.mark('quest');
    store.save();
    questNavTimer = 1;
    if (!announce) return;
    audio.stinger(completed.some((entry) => entry.step.grants) ? 'ability' : 'clear');
    for (const entry of completed) {
      hud.questToast(`Complete: ${entry.step.title}`, entry.next ? `Next: ${entry.next.title}` : 'The garden quest chain is complete.');
    }
    for (const beat of questBeats(previous, store.data.questStep, QUEST_IDS)) {
      if (beat === 'ending') endingQueued = true;
      else queueScript(beat);
    }
  }

  function questEvent(done: string): void {
    const step = currentStep(store.data.questStep);
    if (step && (step.done === done || questSatisfied(step))) syncQuestProgress(true);
  }

  function syncAbilities(): void {
    player.pounceEnabled = store.data.pounceUnlocked || litBraziers() >= world.braziers.length;
    player.burrowEnabled = store.data.burrowUnlocked;
    player.sightEnabled = store.data.sightUnlocked;
    player.glideEnabled = store.data.glideUnlocked;
    player.hopEnabled = store.data.hopUnlocked;
    player.scentEnabled = store.data.scentUnlocked;
    world.tender.taught = store.data.sightUnlocked;
    for (const upgrade of world.dressing.upgrades) {
      const owned = upgrade.id === 'scent' ? store.data.scentUnlocked : store.data.hopUnlocked;
      upgrade.taken = owned;
      upgrade.mesh.visible = !owned;
    }
  }

  function unlockAbility(ability: GrantableAbility): void {
    if (ability === 'pounce') store.data.pounceUnlocked = true;
    else if (ability === 'burrow') store.data.burrowUnlocked = true;
    else if (ability === 'sight') store.data.sightUnlocked = true;
    else if (ability === 'glide') store.data.glideUnlocked = true;
    else if (ability === 'scent') store.data.scentUnlocked = true;
    else store.data.hopUnlocked = true;
    store.save();
    syncAbilities();
  }

  function shortcutFlags() {
    return {
      soilOpen: store.data.soilOpen,
      bridgeOpen: store.data.bridgeOpen,
      gloamOpen: store.data.gloamOpen,
      veilOpen: store.data.secrets,
    };
  }

  function mapPct(): number {
    return explored.size / (MAP_COLS * MAP_ROWS);
  }

  function addShards(amount: number): void {
    if (shardsBanked) {
      shardsEarned = 0;
      shardsBanked = false;
    }
    const bonus = 1 + store.rank('lucky_dew') * 0.25 + (build.has('compass') ? 0.5 : 0);
    shardsEarned += Math.max(1, Math.round(amount * bonus));
    syncWalletFromShards();
  }

  function spendShards(amount: number): void {
    const cost = Math.max(0, Math.floor(amount));
    const fromRun = shardsBanked ? 0 : Math.min(Math.max(0, shardsEarned), cost);
    shardsEarned -= fromRun;
    store.data.shards = Math.max(0, store.data.shards - (cost - fromRun));
    store.save();
  }

  function rebuildShopBoons(): void {
    shopBoons.crit = 0;
    shopBoons.dmg = 0;
    shopBoons.riposte = 0;
    shopBoons.speed = 0;
    shopBoons.revealMap = false;
    shopBoons.loreCompass = false;
    for (const item of STOCK) {
      const count = extra.wallet.bought[item.id] ?? 0;
      if (count <= 0) continue;
      const plan = effectPlan(item.effect);
      shopBoons.crit += (plan.crit ?? 0) * count;
      shopBoons.dmg += (plan.dmg ?? 0) * count;
      shopBoons.riposte += (plan.riposte ?? 0) * count;
      shopBoons.speed += (plan.speed ?? 0) * count;
      shopBoons.revealMap ||= plan.revealMap === true;
      shopBoons.loreCompass ||= plan.loreCompass === true;
    }
  }

  function revealWholeMap(announce = true): void {
    for (const zone of ZONES) codexSave = addArea(codexSave, zone.id);
    for (let index = 0; index < MAP_COLS * MAP_ROWS; index++) explored.add(index);
    fog.reveal((MAP_ORIGIN_X + MAP_ORIGIN_X + MAP_COLS * MAP_CELL) * 0.5, (MAP_ORIGIN_Z + MAP_ORIGIN_Z + MAP_ROWS * MAP_CELL) * 0.5, 200);
    fogDirty = true;
    store.data.explored = formatExplored(explored);
    store.save();
    saveCodex();
    if (announce) hud.say('Sun-Dial Chart: every garden path and landmark is marked.', 3.2);
  }

  function applyEffectPlan(effect: string): void {
    const plan = effectPlan(effect);
    if (plan.heal) {
      healPlayer(plan.heal);
      audio.heal();
    }
    if (plan.shield) shopShield += plan.shield;
    if (plan.maxHp) {
      player.maxHp += plan.maxHp;
      player.hp = Math.min(player.maxHp, player.hp + plan.maxHp);
      audio.heal();
    }
    if (plan.revealMap) revealWholeMap();
    if (plan.loreCompass) {
      loreCompassHintArea = '';
      hud.say('Storyteller Compass: unread lore in this area now glows gold.', 3.2);
    }
  }

  function merchantSpeak(lines: readonly string[]): void {
    const line = lines[shopBark % lines.length] ?? '';
    shopBark++;
    storyProjection.set(world.merchant.x, 1.7, world.merchant.z).project(rig.camera);
    showBark(
      line,
      SPEAKERS[MERCHANT.speaker]?.name ?? MERCHANT.speaker,
      (storyProjection.x * 0.5 + 0.5) * window.innerWidth,
      (-storyProjection.y * 0.5 + 0.5) * window.innerHeight,
    );
    if (shop.isOpen()) {
      syncWalletFromShards(false);
      shop.update({ wallet: extra.wallet, cycle: codexSave.cycle, merchantName: MERCHANT.name, greeting: line });
    }
  }

  function purchaseStock(id: string): void {
    syncWalletFromShards(false);
    const result = buy(extra.wallet, id, codexSave.cycle);
    if (!result.ok) {
      if (result.reason === 'funds') merchantSpeak(MERCHANT.broke);
      else if (result.reason === 'soldout') hud.say('That stock is sold out.');
      return;
    }
    const item = STOCK.find((entry) => entry.id === id);
    if (!item) return;
    spendShards(extra.wallet.shards - result.state.shards);
    extra = { ...extra, wallet: result.state };
    rebuildShopBoons();
    applyEffectPlan(item.effect);
    autoSave.mark('shop');
    saveExtra();
    audio.charm();
    merchantSpeak(MERCHANT.thanks);
  }

  function openShop(): void {
    if (mode !== 'play' || shop.isOpen() || dialogue.isOpen() || journal.isOpen() || activeScreen) return;
    syncWalletFromShards(false);
    const greeting = MERCHANT.greet[shopGreeting % MERCHANT.greet.length];
    shopGreeting++;
    shop.open({ wallet: extra.wallet, cycle: codexSave.cycle, merchantName: MERCHANT.name, greeting });
    audio.page();
    audio.setPaused(true);
  }

  function isRewardCharm(id: string): id is CharmId {
    return REWARD_CHARM_IDS.some((entry) => entry === id);
  }

  function restoreExtraItems(): void {
    for (const id of extra.items) {
      if (!isRewardCharm(id)) continue;
      const synergy = build.add(id);
      store.noteCharm(id);
      if (synergy) store.noteSynergy(synergy.id);
    }
  }

  function grantItem(id: string): void {
    if (!KNOWN_ITEMS.includes(id) || !isRewardCharm(id)) return;
    if (!extra.items.includes(id)) extra = { ...extra, items: [...extra.items, id] };
    const alreadyAttuned = build.has(id);
    const synergy = build.add(id);
    store.noteCharm(id);
    if (!alreadyAttuned && id === 'thornbloom') {
      player.maxHp += 2;
      healPlayer(2);
      audio.heal();
    }
    if (synergy) {
      store.noteSynergy(synergy.id);
      hud.say(`★ DUO SYNERGY: ${synergy.name} — ${synergy.desc}`, 4.2);
    } else {
      hud.say(`Reward charm: ${charmById(id).name}`, 2.8);
    }
    hud.setBuild(build, charmById);
    saveExtra();
  }

  function grantSideReward(quest: SideQuest): void {
    addShards(quest.reward.shards);
    if (quest.reward.lore) {
      codexSave = addLore(codexSave, quest.reward.lore);
      saveCodex();
      showPickup(quest.reward.loreTitle ?? quest.title);
      audio.page();
    }
    if (quest.reward.item) grantItem(quest.reward.item);
  }

  function finishRun(victory: boolean): void {
    if (victory && victoryRecorded) return;
    if (victory) {
      victoryRecorded = true;
      won = true;
      questEvent('boss');
      if (store.data.questStep >= QUESTS.length) endingQueued = true;
    } else {
      resetArena();
      runStats.deaths += 1;
      persistStats();
    }
    mode = 'recap';
    const bonusShards = victory ? 18 : 4;
    addShards(bonusShards);
    if (victory) addScore(600, false);
    if (modifier === 'rush' && victory && runTime <= RUSH_PACE_SEC) addScore(400, false);
    const rank = computeRank(victory, score, runTime, damageTaken, relicsFound, modifier === 'relic');
    const rec = store.recordRun({
      won: victory,
      timeSec: runTime,
      score,
      maxCombo,
      shardsEarned,
      relicsFound,
      modifier,
      motesFound,
      questCleared: questDone,
    });
    shardsBanked = true;
    syncWalletFromShards();
    if (victory) {
      mode = store.data.questStep >= QUESTS.length ? 'recap' : 'play';
      persistStats();
      return;
    }
    const paceNote =
      modifier === 'rush'
        ? runTime <= RUSH_PACE_SEC
          ? 'Inside the 3:00 Dusk Rush pace.'
          : 'Past the 3:00 pace.'
        : modifier === 'relic' && relicsFound < RELIC_GOAL
          ? 'Relic Hunt incomplete, so the clear stays at B or below.'
          : '';
    hud.showRecap(
      {
        won: victory,
        rank,
        seed,
        moodName: mood.name,
        timeSec: runTime,
        score,
        maxCombo,
        kills: killsCount,
        parries: parriesCount,
        secrets: store.data.secrets,
        motes: motesFound,
        questDone,
        modifier,
        completion: runCompletion(),
        shardsEarned,
        newBestTime: rec.newBestTime || rec.newModifierTime,
        newBestScore: rec.newBestScore || rec.newModifierScore,
        paceNote,
        mapPct: mapPct(),
      },
      store,
    );
  }

  function playerModifiers() {
    const swift = (1 + store.rank('swift_paws') * 0.08 + (build.has('gale') ? 0.2 : 0)) * (1 + shopBoons.speed);
    return {
      speedMul: swift,
      rangeMul: build.has('gale') ? 1.28 : 1.0,
      finisherBonus: store.rank('keen_blade'),
      parryWindowMul: build.has('mirror') ? 1.55 : 1.0,
      iFrameMul: store.data.settings.gentleMode ? 1.4 : 1.0,
      bladeColor: build.bladeColor(),
    };
  }

  const hooks: EnemyHooks = {
    onSplit: (x, z) => {
      sparks.burst(x, 0.5, z, 9, '#88e0b6');
      audio.split();
      if (!splitTold) {
        splitTold = true;
        hud.say('It splits apart!');
      }
    },
    onDie: (actor) => {
      killsCount++;
      pacingActors.delete(actor);
      runStats.kills += 1;
      runStats.killsByKind[actor.kind] = (runStats.killsByKind[actor.kind] ?? 0) + 1;
      codexSave = addKill(codexSave, actor.kind);
      saveCodex();
      sideEvent({ type: 'kill', kind: actor.kind });
      if (actor.kind === 'boss') runStats.bossDown = true;
      const intensity = INTENSITY[zoneAt(actor.x, actor.z)] ?? 0;
      if (intensity >= 0.7) calmLeft = Math.max(calmLeft, restDuration(intensity));
      evaluateAchievements();
      persistStats();
      const foeScore: Record<string, number> = {
        boss: 400,
        keeper: 280,
        hart: 320,
        beetle: 140,
        wisp: 120,
        sprite: 120,
        lurker: 110,
        snapper: 100,
        moth: 90,
      };
      addScore(foeScore[actor.kind] ?? 65);
      const foeShards: Record<string, number> = { boss: 15, keeper: 8, beetle: 4, lurker: 3, sprite: 3, wisp: 3, snapper: 3, moth: 2 };
      addShards(foeShards[actor.kind] ?? 2);
      if (actor.kind === 'hart') hud.say('The Salt Hart settles back into the mirror.', 2.6);
      if (actor.kind === 'keeper' && !store.data.glideUnlocked) {
        unlockAbility('glide');
        audio.ability();
        audio.stinger('ability');
        hud.say(`The Keeper drops a gale feather. Stand on the launch stone and press ${promptGlyph('glide')} to glide.`, 3.8);
        hud.showCoach(
          'glide',
          'Glide',
          `${promptGlyph('glide')} only works on a launch stone. You cross the gale gap. Throw the far switch to leave a bridge.`,
          store.seenHint('glide'),
        );
      }
      if (actor.kind === 'keeper') {
        questEvent('keeper');
        questEvent('glide');
      }
      if (build.has('thornbloom') && player.hp < player.maxHp && runRng() < 0.28) {
        healPlayer(1);
        audio.heal();
        sparks.burst(player.x, 0.6, player.z, 8, '#ff94b8');
      }
    },
    onBossHit: () => {},
    onPlayerDamage: (amount) => {
      if (shopShield > 0) return;
      damageNumbers.spawn(amount, player.x, 1.35, player.z, 'player', 'player');
      damageTaken += amount;
      runStats.damageTaken += amount;
      if (finalBossStarted && actors.some((actor) => actor.kind === 'boss' && actor.alive)) runStats.perfectBoss = false;
      persistStats();
    },
    onRoar: (bx, bz) => {
      if (!world.bossAnnounced) {
        finalBossStarted = true;
        runStats.perfectBoss = true;
        world.bossAnnounced = true;
        audio.roar();
        triggerFocusPull(rig, bx, bz, 1.25, 0.75);
        feel.shake(0.35);
        hud.say('The Moss Warden wakes!');
      }
    },
    onBlock: () => {
      audio.block();
      feel.freeze(0.04);
      feel.shake(0.12);
      input.rumble(0.25, 0.4, 80, !store.data.settings.rumble);
      if (build.hasSynergy('tempest_parry')) {
        const res = triggerChainLightning(player.x, player.z, -1, actors, [], scene, selected, hooks, atmo, 4);
        if (res.bossDead && !won) {
          won = true;
          audio.win();
          finishRun(true);
        }
      }
    },
    onParry: (px, pz, attacker) => {
      parriesCount++;
      addScore(150);
      audio.parry();
      feel.freeze(TUNE.hitstopParry);
      feel.shake(0.34);
      input.rumble(0.65, 0.85, 130, !store.data.settings.rumble);
      sparks.burst(px, 0.65, pz, 14, '#ffe888');
      sparks.ring(px, pz, build.has('mirror') ? 3.8 : 2.1, '#a8e6ff', 0.34);
      hud.say('PARRY!', 1.1);

      if (build.has('mirror')) {
        for (const a of actors) {
          if (!a.alive) continue;
          const d = Math.hypot(a.x - px, a.z - pz);
          if (d < 3.9) {
            const len = d || 1;
            const res = applyDamageToActor(
              a,
              2,
              (a.x - px) / len,
              (a.z - pz) / len,
              actors,
              [],
              scene,
              selected,
              hooks,
              atmo,
              '#a8e6ff',
            );
            if (res.bossDead && !won) {
              won = true;
              audio.win();
              finishRun(true);
            }
          }
        }
      } else if (attacker && attacker.alive) {
        const res = applyDamageToActor(attacker, 1 + shopBoons.riposte, 0, 0, actors, [], scene, selected, hooks, atmo, '#ffe888');
        if (res.bossDead && !won) {
          won = true;
          audio.win();
          finishRun(true);
        }
      }

      if (build.hasSynergy('tempest_parry')) {
        const res = triggerChainLightning(px, pz, -1, actors, [], scene, selected, hooks, atmo, 5);
        if (res.bossDead && !won) {
          won = true;
          audio.win();
          finishRun(true);
        }
      }
    },
    onDeflect: (px, pz) => {
      addScore(95);
      audio.deflect();
      feel.freeze(0.055);
      feel.shake(0.18);
      sparks.ring(px, pz, 1.3, '#9effd8', 0.24);
      hud.say('Deflected!', 1.0);
    },
    onSteamBurst: (sx, sz) => {
      audio.steam();
      feel.shake(0.32);
      hud.say('★ STEAM BURST!', 1.3);
      sparks.burst(sx, 0.7, sz, 16, '#ffb4dc');
    },
    onLightning: (x0, z0, x1, z1) => {
      audio.lightning();
      sparks.bolt(x0, z0, x1, z1, '#d8b0ff');
    },
    onStun: () => {
      audio.stun();
      hud.say('Beetle stunned — 2× damage!', 1.6);
    },
    onBreak: (actor) => {
      audio.stun();
      audio.duck();
      feel.freeze(TUNE.hitstopParry);
      feel.shake(0.55);
      input.rumble(0.85, 1, 160, !store.data.settings.rumble);
      const who = actor.kind === 'keeper' ? 'Gloam Keeper' : actor.kind === 'boss' ? 'Moss Warden' : 'Stagger';
      hud.say(actor.kind === 'keeper' || actor.kind === 'boss' ? `${who} breaks — punish!` : 'Staggered — 2× damage!', 1.5);
    },
    sparks: (x, y, z, n, hex) => sparks.burst(x, y, z, n, hex),
    ring: (x, z, r, hex, dur) => sparks.ring(x, z, r, hex, dur),
  };

  hud.bind({
    onQualityChange: (q) => applyQuality(q),
    onMoodChange: (m) => applyMood(m, true),
    onSettingsChange: (patch) => {
      Object.assign(store.data.settings, patch);
      accessibility = {
        ...accessibility,
        master: patch.masterVolume ?? accessibility.master,
        shake: patch.reducedShake === undefined ? accessibility.shake : !patch.reducedShake,
        reducedMotion: patch.reducedMotion ?? accessibility.reducedMotion,
      };
      store.save();
      saveAccessibility();
      applySettings();
    },
    onSetMusicVolume: (v) => {
      accessibility = { ...accessibility, music: audioVolume(v) };
      audioSettings.musicVolume = accessibility.music;
      store.save();
      saveAccessibility();
      applySettings();
    },
    onSetSfxVolume: (v) => {
      accessibility = { ...accessibility, sfx: audioVolume(v) };
      audioSettings.sfxVolume = accessibility.sfx;
      store.save();
      saveAccessibility();
      applySettings();
    },
    onDifficultyChange: (id) => setDifficulty(id),
    onTextSpeedChange: (speed) => setTextSpeed(speed),
    onJournal: () => openJournal(),
    onFullSettings: () => openFullSettings(),
    onPauseMap: () => openMap(true),
    onDropMarker: () => dropCustomMarker(),
    onRemoveMarker: () => removeCustomMarker(),
    onUiSound: (kind) => uiSound(kind),
    onAchievements: () => openAchievements(),
    onCharmPick: (id) => {
      if (mode !== 'charm') return;
      const syn = build.add(id);
      store.noteCharm(id);
      if (id === 'thornbloom') {
        player.maxHp += 2;
        healPlayer(2);
        audio.heal();
      } else {
        audio.charm();
      }
      if (activeAltarId !== null) {
        const altar = world.altars.find((a) => a.id === activeAltarId);
        if (altar) {
          altar.used = true;
          altar.crystal.visible = false;
          sparks.burst(altar.x, 1.2, altar.z, 18, charmById(id).color);
          sparks.ring(altar.x, altar.z, 3.2, charmById(id).color, 0.45);
        }
        activeAltarId = null;
      }
      hud.hideCharmOffer();
      hud.setBuild(build, charmById);
      if (syn) {
        store.noteSynergy(syn.id);
        audio.synergy();
        hud.say(`★ DUO SYNERGY: ${syn.name} — ${syn.desc}`, 4.2);
      } else {
        hud.say(`Attuned ${charmById(id).name}!`, 2.4);
      }
      mode = 'play';
    },
    onBuyBlessing: (id) => {
      if (store.buyBlessing(id)) {
        syncWalletFromShards();
        audio.charm();
        if (mode === 'title') {
          hud.renderTitleMeta(store);
          player.maxHp = startingMaxHp();
          player.hp = player.maxHp;
        } else if (mode === 'recap') {
          hud.say('Blessing unlocked for your next run!');
          // Refresh recap shop state
          const rank = computeRank(won, score, runTime, damageTaken, relicsFound, modifier === 'relic');
          hud.showRecap(
            {
              won,
              rank,
              seed,
              moodName: mood.name,
              timeSec: runTime,
              score,
              maxCombo,
              kills: killsCount,
              parries: parriesCount,
              secrets: store.data.secrets,
              motes: motesFound,
              questDone,
              modifier,
              completion: runCompletion(),
              shardsEarned,
              newBestTime: false,
              newBestScore: false,
              paceNote: '',
              mapPct: mapPct(),
            },
            store,
          );
        }
      }
    },
    onNewRun: () => restart(true),
    onReplaySeed: () => restart(false),
    onResume: () => resume(),
    onAbandon: () => abandonToTitle(),
    onModifier: (id) => {
      modifier = id;
      store.data.lastModifier = id;
      store.save();
      hud.renderTitleMeta(store);
    },
    onDismissHint: (id) => store.noteHint(id),
    onContinue: () => continueFromShrine(),
    onWarp: (id) => travelTo(id),
    onMapClose: () => closeMap(),
  });
  hud.attachInput(input);

  function spawnInitial(): void {
    for (const spot of world.enemySpawns) {
      if (REST_AREAS.includes(zoneAt(spot.x, spot.z))) continue;
      if (spot.kind === 'slime') actors.push(spawnSlime(scene, selected, spot.x, spot.z, 0, atmo));
      else if (spot.kind === 'beetle') actors.push(spawnBeetle(scene, selected, spot.x, spot.z, atmo));
      else if (spot.kind === 'lurker') actors.push(spawnLurker(scene, selected, spot.x, spot.z, atmo));
      else if (spot.kind === 'moth') actors.push(spawnMoth(scene, selected, spot.x, spot.z, atmo));
      else if (spot.kind === 'snapper') actors.push(spawnSnapper(scene, selected, spot.x, spot.z, atmo));
      else if (spot.kind === 'wisp') actors.push(spawnWisp(scene, selected, spot.x, spot.z, atmo));
      else if (spot.kind === 'keeper') actors.push(spawnKeeper(scene, selected, spot.x, spot.z, atmo));
      else if (spot.kind === 'thornling') actors.push(spawnThornling(scene, selected, spot.x, spot.z, atmo));
      else if (spot.kind === 'mole') actors.push(spawnMole(scene, selected, spot.x, spot.z, atmo));
      else if (spot.kind === 'stag') actors.push(spawnStag(scene, selected, spot.x, spot.z, atmo));
      else if (spot.kind === 'glowcap') actors.push(spawnGlowcap(scene, selected, spot.x, spot.z, atmo));
      else if (isContentKind(spot.kind)) actors.push(spawnContentFoe(scene, selected, spot.kind, spot.x, spot.z, atmo));
      else actors.push(spawnSprite(scene, selected, spot.x, spot.z, atmo));
    }
    if (modifier === 'swarm') {
      actors.push(spawnSlime(scene, selected, 1.6, 10.4, 0, atmo));
      actors.push(spawnSprite(scene, selected, 4.4, 2.4, atmo));
      actors.push(spawnLurker(scene, selected, 1.7, 23.48, atmo));
      actors.push(spawnMoth(scene, selected, -2.2, 18.6, atmo));
    }
    syncPacingExtras();
    actors.push(spawnBoss(scene, selected, world.bossSpawn.x, world.bossSpawn.z, atmo));
    for (let index = actors.length - 1; index >= 0; index--) {
      const actor = actors[index];
      if (!REST_AREAS.includes(zoneAt(actor.x, actor.z))) continue;
      removeActor(actor, scene, selected);
      actors.splice(index, 1);
    }
    for (const actor of actors) scaleActor(actor);
  }

  function resume(): void {
    if (mode !== 'pause') return;
    hud.showPause(false);
    hud.showHelp(false);
    mode = 'play';
    audio.setPaused(false);
  }

  function abandonToTitle(): void {
    if (settingsMenu.isOpen()) settingsMenu.close();
    if (mode === 'map') closeMap();
    resetArena();
    if (shop.isOpen()) shop.close();
    mode = 'title';
    audio.setPaused(false);
    needsFresh = true;
    hud.clearOverlays();
    hud.showTitle(true, store);
    hud.syncCodex(codexSave.difficulty, codexSave.textSpeed, codexSave.cycle);
  }

  function openPause(): void {
    if (mode !== 'play') return;
    mode = 'pause';
    audio.setPaused(true);
    hud.showPause(true);
  }

  function start(): void {
    if (mode === 'play' || mode === 'pause' || mode === 'charm') return;
    audio.setPaused(false);
    if (needsFresh || mode === 'recap') {
      needsFresh = false;
      restart(true);
      return;
    }
    audio.unlock();
    audio.setMood(mood.id);
    mode = 'play';
    player.maxHp = startingMaxHp();
    player.hp = player.maxHp;
    syncAbilities();
    syncLoreVisibility();
    hud.showTitle(false);
    if (!initialQuestAnnounced) {
      initialQuestAnnounced = true;
      if (store.data.questStep === 0) {
        for (const beat of questBeats(-1, 0, QUEST_IDS)) queueScript(beat);
      }
    }
    if (!codexSave.seenIntro) {
      const intro = showIntro(SCRIPTS.intro.map((line) => line.text), { holdToSkip: accessibility.holdToSkip });
      activeScreen = intro;
      void intro.done.then(() => {
        codexSave = { ...codexSave, seenIntro: true };
        saveCodex();
        if (activeScreen === intro) activeScreen = null;
      });
    }
    const modName = MODIFIERS.find((m) => m.id === modifier)?.name ?? 'Standard';
    hud.say(`${mood.name} · ${modName}. South arch leads to the fen.`, 3.2);
  }

  function restart(newSeed = true): void {
    if (settingsMenu.isOpen()) settingsMenu.close();
    if (mode === 'map') closeMap();
    const carriedShards = currentShards();
    flowEpoch++;
    resetArena();
    if (shop.isOpen()) shop.close();
    const interrupted = activeScreen;
    activeScreen = null;
    interrupted?.dispose();
    audio.unlock();
    audio.setPaused(false);
    bossFightHeard = false;
    keeperFightHeard = false;
    hartFightHeard = false;
    victoryRecorded = false;
    endingQueued = false;
    endingRunning = false;
    endingShown = false;
    finalBossStarted = false;
    calmLeft = 0;
    dialogueQueue.length = 0;
    if (dialogue.isOpen()) dialogue.skip();
    newAchievements.length = 0;
    runStats.bossDown = false;
    runStats.perfectBoss = false;
    if (newSeed) {
      seed = Math.floor(1000 + Math.random() * 8999);
      applyMood(moodForSeed(seed).id, false);
    }
    runRng = createRng(seed);
    for (const actor of actors) removeActor(actor, scene, selected);
    actors.length = 0;
    pacingActors.clear();
    clearProjectiles(scene, projectiles);
    clearWildDefeats();
    resetWorld(world);
    syncLoreVisibility();
    applyShortcuts(world, shortcutFlags());
    build.reset();
    resetPlayer(player, world.spawn.x, world.spawn.z, startingMaxHp());
    restoreExtraItems();
    shopShield = 0;
    lastSideArea = '';
    spawnInitial();
    won = false;
    splitTold = false;
    blossomHint = false;
    manualLeft = 0;
    acc = 0;
    runTime = 0;
    score = 0;
    combo = 0;
    maxCombo = 0;
    comboTimer = 0;
    shardsEarned = 0;
    shardsBanked = false;
    store.data.shards = carriedShards;
    store.save();
    syncWalletFromShards();
    killsCount = 0;
    parriesCount = 0;
    damageTaken = 0;
    relicsFound = 0;
    motesFound = 0;
    questDone = false;
    paceWarned = false;
    relicGateTold = false;
    movedDist = 0;
    attackedOnce = false;
    dodgedOnce = false;
    activeAltarId = null;
    needsFresh = false;
    syncAbilities();
    syncQuestProgress(false);
    feel.hitstopLeft = 0;
    feel.trauma = 0;
    rig.snapped = false;
    rig.pull = null;
    hud.clearOverlays();
    hud.showTitle(false);
    hud.setBuild(build, charmById);
    syncSideTracker();
    mode = 'play';
    persistStats();
    hud.syncCodex(codexSave.difficulty, codexSave.textSpeed, codexSave.cycle);
    hud.say(`Seed #${seed} · ${mood.name}`, 2.4);
  }

  function placeAt(x: number, z: number): void {
    player.x = x;
    player.z = z;
    player.vx = 0;
    player.vz = 0;
    player.state = 'free';
    player.stateT = 0;
    player.root.position.set(x, 0, z);
    player.iframes = Math.max(player.iframes, 0.45);
  }

  function continueFromShrine(): void {
    const shrine = world.shrines.find((s) => s.id === store.data.lastShrine);
    if (!shrine) return;
    if (mode === 'play' || mode === 'pause' || mode === 'charm') return;
    start();
    placeAt(shrine.x, shrine.z + 0.75);
  }

  function lightShrine(id: string): void {
    if (!store.data.shrinesLit.includes(id)) store.data.shrinesLit.push(id);
    store.data.lastShrine = id;
    if (id === 'root') store.data.soilOpen = true;
    applyShortcuts(world, shortcutFlags());
    autoSave.mark('checkpoint');
    store.save();
    hud.setContinue(store.data.lastShrine);
  }

  function tryInteract(): boolean {
    const near = (x: number, z: number, r: number) => Math.hypot(player.x - x, player.z - z) < r;
    if (zoneAt(player.x, player.z) === MERCHANT.area && near(world.merchant.x, world.merchant.z, 1.75)) {
      openShop();
      return true;
    }
    for (const shrine of world.shrines) {
      if (!near(shrine.x, shrine.z, 1.35)) continue;
      const healed = healPlayer(player.maxHp);
      lightShrine(shrine.id);
      audio.heal();
      sparks.burst(shrine.x, 0.9, shrine.z, 10, '#fff1c4');
      hud.say(healed > 0 ? `${shrine.name} remembers you. ${healed} hearts restored.` : `${shrine.name} gathers its light.`, 2.2);
      return true;
    }
    if (near(SOIL_GATE.x, SOIL_GATE.z, 1.35) && !store.data.burrowUnlocked) {
      if (!world.bell.cleared) {
        hud.say('The mound stays firm until the fen bell is rung.', 2.2);
        return true;
      }
      unlockAbility('burrow');
      audio.ability();
      audio.stinger('ability');
      hud.say(`The mound gives way. Hold a direction and press ${promptGlyph('burrow')} to burrow.`, 3.4);
      hud.showCoach(
        'burrow',
        'Burrow',
        `${promptGlyph('burrow')} dives through soft soil. You are invincible while underground. The shortcut stays on later runs.`,
        store.seenHint('burrow'),
      );
      questEvent('burrow');
      return true;
    }
    if (store.data.burrowUnlocked && !store.data.sightUnlocked && near(TENDER.x, TENDER.z, 1.45)) {
      unlockAbility('sight');
      audio.ability();
      audio.stinger('ability');
      hud.say(`The root tender lends Foxfire Sight. Hold ${promptGlyph('sight')} to reveal what the garden hides.`, 3.6);
      hud.showCoach(
        'sight',
        'Foxfire Sight',
        `Hold ${promptGlyph('sight')}. It slows you, opens the north bars, unveils a dew mote, and staggers the Gloam Keeper.`,
        store.seenHint('sight'),
      );
      questEvent('sight');
      return true;
    }
    if (!store.data.bridgeOpen && player.x > 15.3 && near(GALE_SWITCH.x, GALE_SWITCH.z, 1.3)) {
      store.data.bridgeOpen = true;
      applyShortcuts(world, shortcutFlags());
      store.save();
      audio.gate();
      hud.say('The wind lays a bridge across the gale span.', 2.8);
      return true;
    }
    if (trySideQuestTalk()) return true;
    if (tryStoryTalk()) return true;
    return false;
  }

  function resize(): void {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    fitRig(rig.camera, aspect);
    renderer.setSize(window.innerWidth, window.innerHeight);
    resizeMinimap();
  }

  function spawnArenaActor(kind: string, x: number, z: number): Actor {
    if (kind === 'slime') return spawnSlime(scene, selected, x, z, 0, atmo);
    if (kind === 'beetle') return spawnBeetle(scene, selected, x, z, atmo);
    if (kind === 'lurker') return spawnLurker(scene, selected, x, z, atmo);
    if (kind === 'moth') return spawnMoth(scene, selected, x, z, atmo);
    if (kind === 'snapper') return spawnSnapper(scene, selected, x, z, atmo);
    if (kind === 'wisp') return spawnWisp(scene, selected, x, z, atmo);
    if (kind === 'thornling') return spawnThornling(scene, selected, x, z, atmo);
    if (kind === 'mole') return spawnMole(scene, selected, x, z, atmo);
    if (kind === 'stag') return spawnStag(scene, selected, x, z, atmo);
    if (kind === 'glowcap') return spawnGlowcap(scene, selected, x, z, atmo);
    return spawnSprite(scene, selected, x, z, atmo);
  }

  function sealArenaLock(lock: World['arenaLocks'][string], sealed: boolean): void {
    lock.open = !sealed;
    lock.bars.visible = sealed;
  }

  function resetArena(): void {
    pendingArenaSpawns.length = 0;
    for (const actor of arenaFoes) {
      if (actor.alive) removeActor(actor, scene, selected);
      const index = actors.indexOf(actor);
      if (index >= 0) actors.splice(index, 1);
    }
    arenaFoes.clear();
    if (activeArena) {
      activeArena.run.reset();
      sealArenaLock(activeArena.lock, false);
      activeArena = null;
    }
  }

  function arenaFoothold(definition: SetPiece): boolean {
    if (player.state !== 'free' || zoneAt(player.x, player.z) !== definition.area) return false;
    const zone = ZONES.find((entry) => entry.id === definition.area);
    if (!zone) return false;
    const centerX = (zone.rect.minX + zone.rect.maxX) * 0.5;
    if (definition.area === 'burrows') return player.x < centerX - 0.4;
    return player.x > centerX - 0.4;
  }

  function beginArena(definition: SetPiece): void {
    const lock = world.arenaLocks[definition.area];
    if (!lock) return;
    const run = new ArenaRun(definition);
    activeArena = { definition, run, lock };
    sealArenaLock(lock, true);
    for (const event of run.start()) {
      if (event.type === 'intro') showAreaCard(definition.title, event.text);
    }
    audio.gate();
  }

  function arenaSpawnPoint(area: string, index: number): { x: number; z: number } {
    const zone = ZONES.find((entry) => entry.id === area);
    if (!zone) return { x: player.x, z: player.z };
    const margin = 1.25;
    const minX = zone.rect.minX + margin;
    const maxX = zone.rect.maxX - margin;
    const minZ = zone.rect.minZ + margin;
    const maxZ = zone.rect.maxZ - margin;
    const t = (0.2 + index * 0.61803398875) % 1;
    const side = index % 4;
    if (side === 0) return { x: minX + (maxX - minX) * t, z: minZ };
    if (side === 1) return { x: maxX, z: minZ + (maxZ - minZ) * t };
    if (side === 2) return { x: minX + (maxX - minX) * t, z: maxZ };
    return { x: minX, z: minZ + (maxZ - minZ) * t };
  }

  function updateArena(dt: number): void {
    if (!activeArena) {
      for (const definition of SET_PIECES) {
        if (extra.arenas.includes(definition.id) || !arenaFoothold(definition)) continue;
        beginArena(definition);
        break;
      }
      return;
    }
    const current = activeArena;
    if (zoneAt(player.x, player.z) !== current.definition.area) {
      resetArena();
      return;
    }
    for (let index = pendingArenaSpawns.length - 1; index >= 0; index--) {
      const pending = pendingArenaSpawns[index];
      pending.left -= dt;
      if (pending.left > 0) continue;
      const actor = spawnArenaActor(pending.kind, pending.x, pending.z);
      actor.grace = Math.max(actor.grace, 0.6);
      actor.aggro = true;
      scaleActor(actor);
      actors.push(actor);
      arenaFoes.add(actor);
      pendingArenaSpawns.splice(index, 1);
    }
    let alive = pendingArenaSpawns.length;
    for (const actor of arenaFoes) if (actor.alive) alive++;
    const events = current.run.update(dt, alive);
    for (const event of events) {
      if (event.type === 'wave') {
        let spawnIndex = event.index * 12;
        for (const foe of event.foes) {
          for (let count = 0; count < foe.count; count++) {
            const point = arenaSpawnPoint(current.definition.area, spawnIndex++);
            pendingArenaSpawns.push({ kind: foe.kind, x: point.x, z: point.z, left: 0.6 });
            sparks.ring(point.x, point.z, 0.72, '#ffe08a', 0.6);
          }
        }
      } else if (event.type === 'clear') {
        sealArenaLock(current.lock, false);
        hud.questToast(current.definition.title, event.text);
        audio.stinger('clear');
        if (!extra.arenas.includes(current.definition.id)) extra = { ...extra, arenas: [...extra.arenas, current.definition.id] };
        addShards(event.reward.shards);
        if (event.reward.item) grantItem(event.reward.item);
        sideEvent({ type: 'arena', id: `arena:${current.definition.area}` });
        autoSave.mark('checkpoint');
        saveExtra();
        arenaFoes.clear();
        activeArena = null;
      }
    }
  }

  function activeWalls() {
    const list = world.walls.slice();
    if (activeArena?.run.sealed && !activeArena.lock.open) list.push(activeArena.lock.box);
    if (world.gate.t < 0.72) list.push(world.gateBox);
    if (world.fenGate.t < 0.72) list.push(world.fenGate.box);
    for (const barrier of world.veilBarriers) {
      if (!barrier.open) list.push(barrier.box);
    }
    for (const b of world.breakables) {
      if (!b.broken && b.wallBox) list.push(b.wallBox);
    }
    return list;
  }

  function collectManual(): void {
    if (world.manual.taken) return;
    world.manual.taken = true;
    world.manual.mesh.visible = false;
    audio.page();
    addScore(50);
    hud.showManual(true);
    manualLeft = 9;
    questEvent('manual');
  }

  function kindleBrazier(brazier: World['braziers'][number]): void {
    if (brazier.lit) return;
    brazier.lit = true;
    brazier.flame.visible = true;
    audio.brazier();
    sparks.burst(brazier.x, 0.7, brazier.z, 10, '#ffd27a');
    addScore(90);
    const lit = litBraziers();
    if (lit >= world.braziers.length) {
      const pounceLearned = !store.data.pounceUnlocked;
      unlockAbility('pounce');
      audio.quest();
      audio.stinger('clear');
      if (pounceLearned) audio.stinger('ability');
      triggerFocusPull(rig, 0, 21.05, 1.05, 0.55);
      hud.say(`The moth lends you Foxfire Pounce. Face the water and press ${promptGlyph('pounce')}.`, 3.6);
      hud.showCoach(
        'pounce',
        'Foxfire Pounce',
        `Hold the direction you want to leap, then press ${promptGlyph('pounce')}. You sail over the blackwater. It is saved for later runs.`,
        store.seenHint('pounce'),
      );
      questEvent('pounce');
    } else {
      hud.say(`Brazier lit (${lit}/${world.braziers.length}).`, 1.8);
    }
  }

  function strikeFenBell(): void {
    if (world.bell.cleared || world.bell.lock > 0 || player.state === 'dead') return;
    world.bell.hits += 1;
    world.bell.lock = 0.34;
    audio.bell();
    feel.shake(0.16);
    sparks.ring(world.bell.x, world.bell.z, 1.6, '#ffe7a0', 0.28);
    for (const actor of actors) {
      if (actor.alive && actor.kind === 'lurker') {
        actor.state = 'stunned';
        actor.stateT = 0;
      }
    }
    if (world.bell.hits >= 3) {
      world.bell.cleared = true;
      const heart = world.relics.find((r) => r.id === 3);
      if (heart) heart.mesh.visible = true;
      audio.gate();
      audio.stinger('clear');
      triggerFocusPull(rig, 0, 25.2, 1.1, 0.6);
      addScore(220);
      hud.say('The reed gate lifts. The Lantern Heart is yours to take.', 3.2);
      questEvent('bell');
    } else {
      hud.say(`Fen bell ${world.bell.hits}/3. The lurkers flinch.`, 1.6);
    }
  }

  function updateFen(): boolean {
    for (const brazier of world.braziers) {
      if (brazier.lit) continue;
      if (Math.hypot(player.x - brazier.x, player.z - brazier.z) < 1.15) kindleBrazier(brazier);
    }

    for (const mote of world.motes) {
      if (mote.taken) continue;
      if (mote.veil && !mote.revealed) {
        if (player.sightHeld && Math.hypot(player.x - mote.x, player.z - mote.z) < 2.6) {
          mote.revealed = true;
          mote.mesh.visible = true;
          audio.shard();
          hud.say('Foxfire Sight uncovers a dew mote.', 2.2);
        }
        continue;
      }
      if (mote.id === 2 && !world.bell.cleared) continue;
      if (Math.hypot(player.x - mote.x, player.z - mote.z) < 1.15) {
        mote.taken = true;
        mote.mesh.visible = false;
        motesFound++;
        addScore(140);
        addShards(6);
        audio.shard();
        sparks.burst(mote.x, 0.6, mote.z, 12, '#9ae7ff');
        hud.say(`Dew mote ${motesFound}/${MOTE_GOAL}.`, 1.8);
      }
    }

    if (!world.keeper.greeted && Math.hypot(player.x - world.keeper.x, player.z - world.keeper.z) < 1.45) {
      world.keeper.greeted = true;
      audio.page();
      hud.say(
        store.data.pounceUnlocked
          ? 'Mothkeeper: You still carry foxfire. Kindle the braziers, leap the water, ring the bell.'
          : 'Mothkeeper: Kindle three braziers. I will teach you to leap the blackwater.',
        4.2,
      );
      hud.showCoach(
        'fen',
        'Lantern Fen',
        'Stand on each brazier. When all three burn, Foxfire Pounce unlocks. Leap south across the dark water.',
        store.seenHint('fen'),
      );
    }

    if (!world.bell.cleared && world.bell.lock <= 0 && player.state !== 'dead') {
      const swingNear = player.swingPulse > 0.35 && Math.hypot(player.x - world.bell.x, player.z - world.bell.z) < 2.05;
      if (swingNear) strikeFenBell();
    }

    if (
      !world.keeper.thanked &&
      motesFound >= MOTE_GOAL &&
      relicsFound >= 1 &&
      world.relics.some((r) => r.id === 3 && r.taken) &&
      Math.hypot(player.x - world.keeper.x, player.z - world.keeper.z) < 1.5
    ) {
      world.keeper.thanked = true;
      questDone = true;
      const pounceLearned = !store.data.pounceUnlocked;
      unlockAbility('pounce');
      addShards(14);
      addScore(320, false);
      audio.quest();
      audio.stinger('clear');
      if (pounceLearned) audio.stinger('ability');
      sparks.burst(world.keeper.x, 1.2, world.keeper.z, 16, '#fff1c4');
      hud.say('Mothkeeper: The fen rite is complete. Foxfire stays with you.', 3.8);
    }

    if (modifier === 'rush' && runTime > RUSH_PACE_SEC && !paceWarned) {
      paceWarned = true;
      hud.say('Dusk Rush pace slipped past 3:00. The garden is still worth finishing.', 2.8);
    }
    return false;
  }

  function objectiveLine(): string {
    if (mode === 'title') return '';
    const wing = wingAt(player.x, player.z);
    if (wing) return `Explore ${wing.name}; its shrine and secret relic wait within.`;
    if (player.x < -8.2 && player.z > 16.2) {
      if (!store.data.sightUnlocked) return 'The root tender can teach Foxfire Sight.';
      return 'Hold Sight at the north bars to open the Gloam Pocket.';
    }
    if (player.x > 8.2 && player.z > 16.2) {
      if (!store.data.glideUnlocked) return 'Glide is learned from the Gloam Keeper.';
      if (!store.data.bridgeOpen) return 'Glide the gale gap, then throw the wind switch.';
      return 'The gale bridge stays. The Gale Feather waits on the far bank.';
    }
    if (player.z < -22.4) {
      const keeper = actors.find((a) => a.kind === 'keeper' && a.alive);
      if (keeper) return 'Hold Foxfire Sight during the Keeper slam.';
      return 'The gloam shrine remembers the way back.';
    }
    if (player.z > 16.15) {
      const lit = litBraziers();
      if (lit < world.braziers.length) return `Kindle the fen braziers (${lit}/${world.braziers.length})`;
      if (!world.bell.cleared) return `Ring the fen bell (${world.bell.hits}/3)`;
      if (!store.data.burrowUnlocked) return 'The west mound can teach you to burrow.';
      if (motesFound < MOTE_GOAL) return `Gather dew motes (${motesFound}/${MOTE_GOAL})`;
      if (!questDone) return 'Return to the mothkeeper with the dew and the Lantern Heart';
      return 'Fen rite complete. The Sun-Stones wait to the north.';
    }
    if (!world.platesDone) {
      const pressed = world.plates.filter((p) => p.pressed).length;
      if (modifier === 'relic' && pressed === world.plates.length && relicsFound < 1) {
        return 'Relic Hunt: find a secret relic to lift the gate';
      }
      return `Sun-Stones lit (${pressed}/${world.plates.length})`;
    }
    if (!won) return 'The Moss Warden waits through the northern gate';
    return '';
  }

  function coachTick(): void {
    if (movedDist < 0.8) {
      hud.showCoach('move', 'Move the fox', `${promptGlyph('moveUp')}/${promptGlyph('moveLeft')}/${promptGlyph('moveDown')}/${promptGlyph('moveRight')} or the left stick. The south arch opens onto the Lantern Fen.`, store.seenHint('move'));
      return;
    }
    if (!attackedOnce) {
      hud.showCoach(
        'attack',
        'Strike',
        `Light is ${promptGlyph('attack')}. Heavy is ${promptGlyph('heavy')}. LLL, light-light-heavy, and heavy-heavy each end a string. Dodge, burrow, or pounce can cancel the recovery.`,
        store.seenHint('attack'),
      );
      return;
    }
    if (!dodgedOnce) {
      hud.showCoach('dodge', 'Dodge', `${promptGlyph('dodge')} rolls with a short invincible window. You can cancel the end of a swing into a dodge.`, store.seenHint('dodge'));
      return;
    }
    const nearFoe = actors.some((a) => a.alive && a.kind !== 'boss' && Math.hypot(a.x - player.x, a.z - player.z) < 5.5);
    if (nearFoe && parriesCount === 0) {
      hud.showCoach('parry', 'Parry', `Hold ${promptGlyph('block')} just before a hit. A parry staggers the attacker and can swat spore orbs aside.`, store.seenHint('parry'));
    }
  }

  function updateMetro(dt: number): void {
    if (revealAround(explored, player.x, player.z)) {
      store.data.explored = formatExplored(explored);
      store.save();
    }
    if (!world.soilOpen && store.data.burrowUnlocked && player.x < -8.4 && player.z > 17) {
      store.data.soilOpen = true;
      applyShortcuts(world, shortcutFlags());
      store.save();
      hud.say('The soil mound crumbles into a walking path.', 2.4);
    }
    if (player.state === 'burrow' && !store.data.secrets.includes('court-cache')) {
      if (Math.hypot(player.x - SECRET_SOIL.x, player.z - SECRET_SOIL.z) < 1.05) {
        store.data.secrets.push('court-cache');
        addShards(8);
        store.save();
        const cache = scene.getObjectByName('secret-soil');
        if (cache) cache.visible = false;
        audio.shard();
        hud.say('A buried shard cache. It will not refill.', 2.4);
      }
    }
    const veil = world.veilBarriers.find(
      (barrier) => !barrier.open && Math.hypot(player.x - barrier.x, player.z - barrier.z) < 2.15,
    );
    if (veil && player.sightHeld) {
      if (sightVeilId !== veil.id) {
        sightVeilId = veil.id;
        sightHold = 0;
      }
      sightHold += dt;
      if (sightHold >= 0.4) {
        if (veil.id === 'gloam') {
          store.data.gloamOpen = true;
        } else {
          const key = `veil-${veil.id}`;
          if (!store.data.secrets.includes(key)) store.data.secrets.push(key);
        }
        applyShortcuts(world, shortcutFlags());
        store.save();
        audio.gate();
        sparks.burst(veil.x, 1.1, veil.z, 12, '#fff1c4');
        hud.say(veil.id === 'gloam' ? 'Foxfire parts the north bars.' : 'Foxfire parts the wing veil.', 2.4);
        sightHold = 0;
        sightVeilId = '';
      }
    } else {
      sightHold = 0;
      sightVeilId = '';
    }
  }

  function step(dt: number): void {
    criticalTargetIds.clear();
    for (const actor of actors) if (actor.alive) actorHpBefore.set(actor, actor.hp);
    runTime += dt;
    runStats.time += dt;
    statsSaveLeft -= dt;
    if (statsSaveLeft <= 0) {
      statsSaveLeft = 5;
      persistStats();
    }
    movedDist += player.moveSpeed * dt;
    if (combo > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) combo = 0;
    }

    let aimX = 0;
    let aimZ = 0;
    if (input.aimMode === 'stick') {
      aimX = input.stickAimX;
      aimZ = input.stickAimY;
    } else {
      const aim = groundPoint(rig.camera, input.mouseX, input.mouseY);
      aimX = aim.x - player.x;
      aimZ = aim.z - player.z;
    }

    const move = input.moveAxis();
    const walls = activeWalls();
    const targets = actors
      .filter((a) => a.alive)
      .map((a) => ({ id: a.id, x: a.x, z: a.z, r: a.r, alive: a.alive, grace: a.grace, kind: a.kind }));

    const mods = playerModifiers();
    const wantInteract = input.interactEdge || feel.peekAttack();
    const interacted = wantInteract && player.state === 'free' && tryInteract();
    if (interacted) feel.takeAttack();
    const softCircles = world.soft
      .filter((patch) => !(patch.crumble && world.soilOpen))
      .map((patch) => ({ x: patch.x, z: patch.z, r: patch.r }));
    const gapCircles = world.bridgeOpen ? wingGapCircles : world.gaps;
    const stepped = updatePlayer(
      player,
      dt,
      {
        moveX: move.x,
        moveZ: -move.y,
        aimX,
        aimZ,
        attack: !interacted && feel.peekAttack(),
        attackHeld: input.attackHeld && !interacted,
        heavy: !interacted && feel.peekHeavy(),
        heavyHeld: input.heavyHeld && !interacted,
        heavyBeatsLight: feel.heavyBeatsLight(),
        dodge: feel.peekDodge(),
        pounce: feel.peekPounce(),
        burrow: feel.peekBurrow(),
        glide: feel.peekGlide(),
        sight: input.sightHeld,
        block: input.blockHeld,
        blockEdge: input.blockEdge,
      },
      walls,
      world.blocks,
      world.water,
      targets,
      mods,
      build,
      softCircles,
      gapCircles,
      world.launches,
      world.dressing.hopCracks,
      world.dressing.hopPads,
    );

    if (stepped.hits.length > 0 && (shopBoons.dmg > 0 || shopBoons.crit > 0)) {
      let critical = false;
      for (const hit of stepped.hits) {
        hit.damage *= 1 + shopBoons.dmg;
        if (runRng() < shopBoons.crit) {
          hit.damage *= 2;
          critical = true;
          criticalTargetIds.add(hit.id);
        }
      }
      if (critical) sparks.ring(player.x, player.z, 1.5, '#fff0a8', 0.24);
    }

    if (stepped.attacked) {
      attackedOnce = true;
      feel.takeAttack();
      feel.takeHeavy();
      if (stepped.dashStruck) {
        audio.dashStrike();
        if (build.has('whirlwind')) {
          // Launch crescent wind projectile!
          spawnProjectile(scene, projectiles, {
            x: player.x + Math.sin(player.attackYaw) * 0.8,
            z: player.z + Math.cos(player.attackYaw) * 0.8,
            vx: Math.sin(player.attackYaw) * 11.5,
            vz: Math.cos(player.attackYaw) * 11.5,
            r: 0.34,
            friendly: true,
            damage: 2,
            life: 0.75,
            colorHex: build.hasSynergy('blossom_cyclone') ? '#94ffd0' : '#ffe27a',
          });
        }
        if (build.hasSynergy('blossom_cyclone')) {
          sparks.ring(player.x, player.z, 3.0, '#a6ffcf', 0.32);
        }
      } else {
        audio.swing(player.combo);
      }
    }

    if (stepped.pounced) {
      feel.takePounce();
      audio.pounce();
      sparks.burst(player.x, 0.4, player.z, 8, '#ffe7a8');
    }
    if (stepped.burrowed) {
      feel.takeBurrow();
      sparks.burst(player.x, 0.15, player.z, 6, '#c48a62');
    }
    if (stepped.glided) {
      feel.takeGlide();
      sparks.burst(player.x, 0.8, player.z, 6, '#d7fff6');
    }
    if (stepped.pounceLanded) {
      audio.pounceLand();
      feel.shake(0.22);
      sparks.ring(player.x, player.z, TUNE.pounce.landRadius, '#ffe08a', 0.32);
      for (const actor of actors) {
        if (!actor.alive) continue;
        if (Math.hypot(actor.x - player.x, actor.z - player.z) > TUNE.pounce.landRadius + actor.r) continue;
        const res = applyDamageToActor(
          actor,
          TUNE.pounce.landDamage,
          actor.x - player.x,
          actor.z - player.z,
          actors,
          [],
          scene,
          selected,
          hooks,
          atmo,
          '#ffe08a',
          1.4,
          1.2,
        );
        if (res.bossDead && !won) {
          won = true;
          audio.win();
          finishRun(true);
          return;
        }
      }
    }

    if (stepped.dodged) {
      dodgedOnce = true;
      feel.takeDodge();
      audio.dodge();
      sparks.burst(player.x, 0.25, player.z, 5, '#e8f4ff');

      // Pond proximity ripple
      if (Math.hypot(player.x + 2.65, player.z - 3.6) < 3.6) {
        atmo.rippleCenter.value.set(player.x, 0, player.z);
        atmo.rippleTime.value = 0;
      }

      // Froststep Dew charm: leave a chilling frost ring on dodge!
      if (build.has('froststep')) {
        audio.frost();
        sparks.ring(player.x, player.z, 2.75, '#78e0ff', 0.42);
        for (const a of actors) {
          if (!a.alive) continue;
          if (Math.hypot(a.x - player.x, a.z - player.z) < 2.85 + a.r) {
            if (build.hasSynergy('steam_burst') && a.burnTimer > 0) {
              a.burnTimer = 0;
              hooks.onSteamBurst(a.x, a.z);
              sparks.ring(a.x, a.z, 2.8, '#ffb4dc', 0.36);
              const res = applyDamageToActor(a, 3, 0, 0, actors, [], scene, selected, hooks, atmo, '#ffb4dc');
              if (res.bossDead && !won) {
                won = true;
                audio.win();
                finishRun(true);
              }
            } else {
              a.chillTimer = 4.0;
            }
          }
        }
      }
    }

    // Sword hits against breakable clay urns, bramble, and secret cracked wall!
    if (stepped.swingActive) {
      for (const prop of world.breakables) {
        if (prop.broken) continue;
        const d = Math.hypot(prop.x - stepped.swingX, prop.z - stepped.swingZ);
        if (d < prop.r + 1.15) {
          prop.hp -= 1;
          sparks.burst(prop.x, 0.55, prop.z, 7, prop.kind === 'cracked_wall' ? '#ffe08c' : '#e0a07a');
          if (prop.hp <= 0) {
            prop.broken = true;
            prop.mesh.visible = false;
            audio.shatter();
            feel.shake(prop.kind === 'cracked_wall' ? 0.34 : 0.14);
            if (prop.kind === 'cracked_wall') {
              addScore(180);
              hud.say('A secret passage opens to the east!', 3.2);
              sparks.ring(prop.x, prop.z, 2.2, '#ffe08c', 0.4);
            } else if (prop.kind === 'bramble') {
              addScore(80);
              hud.say('Bramble cleared!', 1.8);
            } else {
              addScore(35);
              addShards(2);
              audio.shard();
              if (player.hp < player.maxHp && runRng() < 0.25) {
                healPlayer(1);
                audio.heal();
                hud.say('Found a healing dewdrop!', 1.6);
              }
            }
          } else {
            prop.mesh.scale.set(0.95, 0.92, 0.95);
            audio.hit(false);
            hud.say('The cracked wall shudders… strike again!', 1.6);
          }
          break;
        }
      }
    }

    const hpBeforeEnemies = player.hp;
    const result = updateEnemies(
      actors,
      projectiles,
      player,
      walls,
      world.blocks.concat(world.water, softCircles, gapCircles),
      dt,
      input.blockHeld,
      scene,
      selected,
      hooks,
      stepped.hits,
      build,
      atmo,
      mods.iFrameMul,
      stepped.swingActive,
    );
    for (const extra of result.spawned) {
      if (REST_AREAS.includes(zoneAt(extra.x, extra.z))) {
        removeActor(extra, scene, selected);
        continue;
      }
      scaleActor(extra);
      actors.push(extra);
    }
    for (const actor of actors) {
      const before = actorHpBefore.get(actor);
      if (before === undefined || actor.hp >= before) continue;
      damageNumbers.spawn(before - actor.hp, actor.x, actor.r + 0.65, actor.z, criticalTargetIds.has(actor.id) ? 'crit' : 'hit', String(actor.id));
    }

    if (stepped.hits.length > 0) {
      const finisher = stepped.hits.some((h) => h.finisher);
      const heavy = result.kills > 0 || finisher || stepped.hits.some((h) => h.isDashStrike || h.weight !== 'light');
      const broke = result.breaks > 0;
      if (broke) staggerBreaks += result.breaks;
      addScore(35 * stepped.hits.length + (finisher ? 25 : 0) + (broke ? 90 : 0));
      audio.hit(heavy);
      feel.freeze(broke ? TUNE.hitstopParry : heavy ? TUNE.hitstopHeavy : TUNE.hitstopLight);
      feel.shake(broke ? 0.62 : heavy ? TUNE.shakeHeavy : TUNE.shakeLight);
      input.rumble(
        broke ? 0.9 : heavy ? 0.55 : 0.25,
        broke ? 1 : heavy ? 0.65 : 0.35,
        broke ? 180 : heavy ? 110 : 60,
        !store.data.settings.rumble,
      );
    }

    if (result.playerHit && shopShield > 0) {
      player.hp = hpBeforeEnemies;
      if (player.state === 'dead') player.state = 'free';
      player.iframes = Math.max(player.iframes, 1);
      player.flash = 1;
      shopShield--;
      audio.block();
      sparks.ring(player.x, player.z, 1.6, '#b9ffe2', 0.34);
      hud.say(`Bark Ward absorbed the hit${shopShield > 0 ? ` · ${shopShield} left` : ''}.`, 1.8);
    } else if (result.playerHit) {
      const bossBigHit = actors.some(
        (actor) =>
          actor.alive &&
          actor.kind === 'boss' &&
          actor.struck &&
          actor.state === 'attack' &&
          (actor.pattern === 'slam' || actor.pattern === 'charge'),
      );
      combo = 0;
      audio.hurt();
      if (bossBigHit) audio.duck();
      feel.freeze(player.hp <= 0 ? TUNE.hitstopHeavy : TUNE.hitstopLight);
      feel.shake(player.hp <= 0 ? 0.6 : TUNE.shakeLight + 0.1);
      input.rumble(0.8, 0.9, 170, !store.data.settings.rumble);
      if (player.state === 'dead') {
        audio.die();
        audio.stinger('death');
        finishRun(false);
        return;
      }
    }

    if (result.bossDead && !won) {
      won = true;
      audio.win();
      sparks.ring(world.bossSpawn.x, world.bossSpawn.z, 5.5, '#ffe894', 0.65);
      finishRun(true);
      return;
    }

    // World interactions (sun-stones, gate, manual, healing blossom, charm altars, secret relics)
    if (player.state !== 'dead') {
      for (const plate of world.plates) {
        if (plate.pressed) continue;
        if (Math.hypot(player.x - plate.x, player.z - plate.z) < 0.98) {
          plate.pressed = true;
          plate.mesh.position.y = 0.03;
          const pMat = plate.mesh.material as THREE.MeshToonNodeMaterial;
          pMat.color.set('#f5c868');
          pMat.emissiveNode = uniform(new THREE.Color('#ffbe44')).mul(0.85);
          plate.conduitMat.color.set('#ffd478');
          plate.conduitMat.emissiveNode = uniform(new THREE.Color('#ffbd38')).mul(1.1);
          sparks.ring(plate.x, plate.z, 1.8, '#ffd478', 0.36);
          addScore(120);
          audio.plate();
          hud.say(world.plates.every((p) => p.pressed) ? 'Both Sun-Stones ignite!' : 'A Sun-Stone remembers you.');
        }
      }

      const platesReady = world.plates.every((p) => p.pressed);
      const relicGateReady = modifier !== 'relic' || relicsFound >= 1;
      if (!world.platesDone && platesReady && relicGateReady) {
        world.platesDone = true;
        audio.gate();
        audio.stinger('clear');
        triggerFocusPull(rig, 0, -11.25, 1.15, 0.65);
        hud.say('The northern gate rises!', 2.6);
      } else if (!world.platesDone && platesReady && !relicGateReady && !relicGateTold) {
        relicGateTold = true;
        hud.say('Relic Hunt: find a secret relic before the gate will rise.', 3.2);
      }

      if (!world.manual.taken && Math.hypot(player.x - world.manual.x, player.z - world.manual.z) < 0.92) collectManual();

      if (!world.blossom.taken && Math.hypot(player.x - world.blossom.x, player.z - world.blossom.z) < 0.88) {
        if (player.hp < player.maxHp) {
          healPlayer(2);
          world.blossom.taken = true;
          world.blossom.mesh.visible = false;
          audio.heal();
          sparks.burst(world.blossom.x, 0.4, world.blossom.z, 12, '#ff9ec2');
          hud.say('The secret blossom mends you (+2 ♥).');
        } else if (!blossomHint) {
          blossomHint = true;
          hud.say('The blossom waits until you are hurt.');
        }
      }

      for (const altar of world.altars) {
        if (altar.used) continue;
        if (Math.hypot(player.x - altar.x, player.z - altar.z) < 1.28) {
          activeAltarId = altar.id;
          const offer = build.rollOffer(runRng);
          if (offer.length > 0) {
            triggerFocusPull(rig, altar.x, altar.z, 0.9, 0.7);
            mode = 'charm';
            audio.page();
            hud.showCharmOffer(offer, build);
            return;
          }
        }
      }

      for (const relic of world.relics) {
        if (relic.taken) continue;
        const d = Math.hypot(player.x - relic.x, player.z - relic.z);
        if (d < 0.95) {
          relic.taken = true;
          relic.mesh.visible = false;
          relicsFound++;
          const secretId = `relic-${relic.id}`;
          if (!store.data.secrets.includes(secretId)) store.data.secrets.push(secretId);
          store.save();
          evaluateAchievements();
          persistStats();
          addScore(250);
          addShards(10);
          audio.relic();
          audio.stinger('secret');
          sparks.burst(relic.x, 0.65, relic.z, 18, '#ffe27a');
          sparks.ring(relic.x, relic.z, 2.4, '#ffe27a', 0.45);
          hud.say(`Secret Relic Found: ${relic.name} (${relicsFound}/${RELIC_GOAL})!`, 3.0);
        } else if ((player.scentEnabled || build.has('compass')) && d < 6.5) {
          compassTimer += dt;
          if (compassTimer > 1.8) {
            compassTimer = 0;
            sparks.ring(relic.x, relic.z, 1.4, '#f7c95c', 0.4);
          }
        }
      }

      for (const upgrade of world.dressing.upgrades) {
        if (upgrade.taken || Math.hypot(player.x - upgrade.x, player.z - upgrade.z) > 1.05) continue;
        upgrade.taken = true;
        upgrade.mesh.visible = false;
        unlockAbility(upgrade.id);
        audio.ability();
        audio.stinger('ability');
        sparks.burst(upgrade.x, 0.6, upgrade.z, 14, upgrade.id === 'scent' ? '#ffe7a2' : '#d7f4ff');
        hud.say(
          upgrade.id === 'scent'
            ? 'Scent Trail. Secrets and the hush mound leave a sweet thread.'
            : 'Cloud Hop. Stand on a pale stone and press glide to hop a crack.',
          3.4,
        );
      }

      const scentTargets = [
        ...world.relics.filter((relic) => !relic.taken).map((relic) => ({ x: relic.x, z: relic.z, active: true })),
        ...world.lorePages.filter((page) => !page.taken).map((page) => ({ x: page.x, z: page.z, active: true })),
        { x: world.dressing.hushGate.x, z: world.dressing.hushGate.z, active: !store.data.burrowUnlocked || player.scentEnabled },
      ];
      world.dressing.scent.update(player.scentEnabled, player.x, player.z, scentTargets, runTime);
      world.dressing.scent.hush.visible = player.scentEnabled;

      // Pond and fen footsteps ripple
      const nearPond = Math.hypot(player.x + 2.65, player.z - 3.6) < 2.6;
      const nearFen = Math.abs(player.z - 21.05) < 3.1 && Math.abs(player.x) < 6.2;
      if (player.moveSpeed > 2.0 && (nearPond || nearFen) && atmo.rippleTime.value > 0.7) {
        atmo.rippleCenter.value.set(player.x, 0, player.z);
        atmo.rippleTime.value = 0;
      }

      updateLore();
      updateLoreCompass();
      updateAreaCard();
      updateStoryNpcs();
      updateMetro(dt);
      updateArena(dt);
      if (updateFen()) return;
    }

    world.gate.t = world.platesDone ? Math.min(1, world.gate.t + dt / 0.9) : 0;
    world.gate.bars.position.y = world.gate.t * 2.6;
    if (world.bell.cleared) world.fenGate.t = Math.min(1, world.fenGate.t + dt / 0.8);
    world.fenGate.bars.position.y = world.fenGate.t * 2.5;
    world.bell.lock = Math.max(0, world.bell.lock - dt);

    if (player.state !== 'dead' && !world.platesDone && player.z < -9.4 && Math.abs(player.x) < 2.2) {
      if (!world.gate.announced) {
        world.gate.announced = true;
        hud.say('Follow the stone conduits to both Sun-Stones.');
      }
    }
  }

  function updateQuestGuidance(realDt: number): void {
    questPingCooldown = Math.max(0, questPingCooldown - realDt);
    questNavTimer = Math.min(0.2, questNavTimer + realDt);
    if (input.questTrackerEdge && (mode === 'play' || mode === 'map')) hud.toggleQuestCompact();
    if (mode === 'play' && input.questPingHeld && questPingCooldown <= 0) {
      questNavTimer = 0.2;
      hud.pingQuestArrow();
      questPingCooldown = 0.65;
    }
    if (mode === 'play' && questNavTimer >= 0.2) {
      questNavTimer = 0;
      questEvent(`enter:${zoneAt(player.x, player.z)}`);
      const step = currentStep(store.data.questStep);
      if (!step) {
        questWaypoint = null;
      } else {
        const signature = `${world.gate.t >= 0.72}|${world.fenGate.t >= 0.72}|${world.veilBarriers.map((barrier) => barrier.open ? 1 : 0).join('')}|${world.breakables.filter((prop) => prop.wallBox).map((prop) => prop.broken ? 1 : 0).join('')}`;
        if (!questGrid || signature !== questNavSignature) {
          questNavSignature = signature;
          questGrid = gridFromWalls(activeWalls(), {
            originX: MAP_ORIGIN_X,
            originZ: MAP_ORIGIN_Z,
            cell: QUEST_NAV_CELL,
            cols: MAP_COLS * (MAP_CELL / QUEST_NAV_CELL),
            rows: MAP_ROWS * (MAP_CELL / QUEST_NAV_CELL),
            pad: 0.08,
          });
        }
        const fromZone = currentQuestZone();
        let goal: { x: number; z: number } | null = step.target;
        let approach: { x: number; z: number } | null = null;
        if (fromZone !== step.zone) {
          goal = null;
          const route = zoneRoute(fromZone, step.zone, unlockedAbilities());
          if (route && route.length > 1) {
            const nextZone = route[1];
            approach = QUEST_ENTRANCES[`${fromZone}>${nextZone}`] ?? null;
            const zone = ZONES.find((entry) => entry.id === nextZone);
            if (zone) goal = { x: (zone.rect.minX + zone.rect.maxX) * 0.5, z: (zone.rect.minZ + zone.rect.maxZ) * 0.5 };
            else goal = approach;
          }
        }
        questWaypoint = null;
        if (goal && questGrid) {
          questWaypoint = nextWaypoint(questGrid, player, goal, { originX: MAP_ORIGIN_X, originZ: MAP_ORIGIN_Z, cell: QUEST_NAV_CELL });
          if (!questWaypoint && approach && goal !== approach) {
            questWaypoint = nextWaypoint(questGrid, player, approach, { originX: MAP_ORIGIN_X, originZ: MAP_ORIGIN_Z, cell: QUEST_NAV_CELL });
          }
        }
      }
    }
    if (mode !== 'play' || !questWaypoint) {
      hud.setQuestArrow(null);
      return;
    }
    const distance = Math.hypot(questWaypoint.x - player.x, questWaypoint.z - player.z);
    questProjection.set(questWaypoint.x, 0.8, questWaypoint.z).project(rig.camera);
    const projectedX = (questProjection.x * 0.5 + 0.5) * window.innerWidth;
    const projectedY = (-questProjection.y * 0.5 + 0.5) * window.innerHeight;
    const cx = window.innerWidth * 0.5;
    const cy = window.innerHeight * 0.5;
    const dx = projectedX - cx;
    const dy = projectedY - cy;
    if (distance < 0.45 || Math.hypot(dx, dy) < 0.001) {
      hud.setQuestArrow(null);
      return;
    }
    const scaleX = Math.abs(dx) < 0.001 ? Infinity : Math.max(20, cx - 58) / Math.abs(dx);
    const scaleY = Math.abs(dy) < 0.001 ? Infinity : Math.max(20, cy - 68) / Math.abs(dy);
    const scale = Math.min(scaleX, scaleY);
    questArrowPoint.x = cx + dx * scale;
    questArrowPoint.y = cy + dy * scale;
    questArrowPoint.angle = Math.atan2(dy, dx);
    questArrowPoint.distance = distance;
    hud.setQuestArrow(questArrowPoint);
  }

  function applyZoneLight(): void {
    const wing = wingAt(player.x, player.z);
    const zone = zoneNameAt(player.x, player.z);
    const mul = wing
      ? wing.mood === 'moonlit'
        ? 0.55
        : wing.mood === 'dusk'
          ? 0.78
          : wing.mood === 'sunshower'
            ? 1.08
            : 1
      : zone === 'Gloam Pocket'
        ? 0.55
        : zone === 'Rootway'
          ? 0.78
          : zone === 'Gale Span'
            ? 1.08
            : 1;
    const fogMul = wing
      ? wing.mood === 'moonlit'
        ? 1.45
        : wing.mood === 'dusk'
          ? 1.12
          : wing.mood === 'sunshower'
            ? 0.82
            : 1
      : zone === 'Gloam Pocket'
        ? 1.45
        : zone === 'Gale Span'
          ? 0.82
          : zone === 'Rootway'
            ? 1.12
            : 1;
    world.hemi.intensity = mood.hemiIntensity * mul;
    world.sun.intensity = mood.sunIntensity * mul;
    const fog = scene.fog;
    if (fog instanceof THREE.FogExp2) fog.density = mood.fogDensity * fogMul;
  }

  function frame(): void {
    const now = performance.now();
    const realDt = Math.min(0.05, (now - last) / 1000);
    last = now;
    clock += realDt;
    if (realDt > 0.001) fpsSmooth = fpsSmooth * 0.92 + (1 / realDt) * 0.08;

    atmo.rippleTime.value += realDt;

    input.deadzone = store.data.settings.deadzone;
    input.padLayout = store.data.settings.padLayout;
    input.beginFrame(realDt);
    if (input.device === 'pad') detectedScheme = detectScheme(input.padId);
    else if (input.device === 'key') detectedScheme = 'keyboard';
    dialogue.update(realDt);
    if (e2eHook?.skipDialogue) {
      if (activeScreen && !endingRunning) activeScreen.press();
      if (dialogue.isOpen()) dialogue.press();
    }
    pumpDialogue();
    const shopWasOpen = shop.isOpen();
    const screen = activeScreen;
    if (settingsMenu.isOpen()) {
      if (input.navEdge) {
        settingsMenu.nav(input.navEdge === 'left' ? -1 : input.navEdge === 'right' ? 1 : 0, input.navEdge === 'up' ? -1 : input.navEdge === 'down' ? 1 : 0);
        uiSound('move');
      }
      if (input.menuEdge || input.cancelEdge) {
        settingsMenu.back();
        uiSound('back');
      } else if (input.attackEdge || input.interactEdge || input.confirmEdge || input.startEdge) {
        settingsMenu.press();
        uiSound('confirm');
      }
      input.endFrame();
    } else if (screen) {
      screen.hold?.(input.attackHeld || input.menuHeld);
      if (input.menuEdge || input.cancelEdge) {
        if (!screen.hold) screen.dispose();
      } else if (input.attackEdge || input.interactEdge || input.confirmEdge || input.startEdge) screen.press();
      if (input.navEdge && screen.move) screen.move(input.navEdge === 'left' || input.navEdge === 'up' ? -1 : 1);
      input.endFrame();
    } else if (dialogue.isOpen()) {
      if (input.menuEdge || input.cancelEdge) dialogue.skip();
      else if (input.attackEdge || input.interactEdge || input.confirmEdge || input.startEdge) dialogue.press();
      input.endFrame();
    } else if (journal.isOpen()) {
      if (input.menuEdge || input.cancelEdge || (input.journalEdge && input.device !== 'pad')) journal.close();
      else if (input.device === 'pad' && input.navEdge) {
        journal.nav(input.navEdge === 'left' ? -1 : input.navEdge === 'right' ? 1 : 0, input.navEdge === 'up' ? -1 : input.navEdge === 'down' ? 1 : 0);
      }
      input.endFrame();
    } else if (shopWasOpen) {
      if (input.menuEdge || input.cancelEdge) {
        shop.close();
        uiSound('back');
      } else {
        if (input.navEdge) {
          shop.nav(input.navEdge === 'left' ? -1 : input.navEdge === 'right' ? 1 : 0, input.navEdge === 'up' ? -1 : input.navEdge === 'down' ? 1 : 0);
          uiSound('move');
        }
        if (input.attackEdge || input.interactEdge || input.confirmEdge || input.startEdge) {
          shop.press();
          uiSound('confirm');
        }
      }
      input.endFrame();
    } else if (input.journalEdge && (mode === 'play' || mode === 'title' || mode === 'pause')) {
      openJournal();
      input.endFrame();
    }
    if (!shopWasOpen && input.attackEdge) feel.noteAttack();
    if (!shopWasOpen && input.heavyEdge) feel.noteHeavy();
    if (!shopWasOpen && input.dodgeEdge) feel.noteDodge();
    if (!shopWasOpen && input.burrowEdge) feel.noteBurrow();
    if (!shopWasOpen && input.glideEdge) feel.noteGlide();
    if (!shopWasOpen && input.pounceEdge) feel.notePounce();
    if (input.shakeEdge) {
      store.data.settings.reducedShake = !store.data.settings.reducedShake;
      accessibility = { ...accessibility, shake: !store.data.settings.reducedShake };
      store.save();
      saveAccessibility();
      applySettings();
      hud.say(store.data.settings.reducedShake ? 'Screen shake softened.' : 'Full screen shake enabled.');
    }
    if (input.moodEdge) {
      const idx = MOODS.findIndex((m) => m.id === mood.id);
      applyMood(MOODS[(idx + 1) % MOODS.length].id, true);
    }
    let openedPause = false;
    if (!shopWasOpen && input.menuEdge) {
      if (mode === 'play') {
        openPause();
        openedPause = true;
      }
      else if (mode === 'pause') {
        if (hud.helpOpen()) hud.showHelp(false);
        else if (!document.querySelector('#settings-drawer')?.hasAttribute('hidden')) hud.toggleSettings(false);
        else resume();
      } else if (mode === 'map') {
        closeMap();
      } else if (mode === 'title' && !input.startEdge) {
        if (hud.helpOpen()) hud.showHelp(false);
        else openFullSettings();
      }
    }

    if (!shopWasOpen && mode !== 'play' && input.navEdge) hud.moveFocus(input.navEdge);
    if (!shopWasOpen && mode !== 'play' && mode !== 'charm' && input.confirmEdge) hud.activateFocus();
    if (!shopWasOpen && mode === 'charm' && input.confirmEdge) hud.activateFocus();
    if (!shopWasOpen && mode !== 'play' && input.cancelEdge) hud.cancelTop();
    if (!shopWasOpen && input.mapEdge) {
      if (mode === 'play') openMap();
      else if (mode === 'map') closeMap();
    }

    const focused = document.activeElement;
    const onTitleSecondary =
      focused instanceof HTMLElement && focused.closest('#title') !== null && focused.id !== 'start' && focused.id !== 'continue';
    if (mode === 'title' && input.startEdge && !onTitleSecondary && !hud.helpOpen() && hud.settingsClosed()) start();
    else if (mode === 'pause' && input.startEdge && !openedPause && (focused === null || focused.id === 'resume' || !(focused instanceof HTMLElement && focused.closest('#pause')))) resume();
    else if (mode === 'charm' && input.choiceEdge !== null) hud.pickOfferIndex(input.choiceEdge);
    else if (!shopWasOpen && mode === 'play' && input.restartEdge) restart(true);

    const worldFrozen = dialogue.isOpen() || journal.isOpen() || shop.isOpen() || settingsMenu.isOpen() || activeScreen !== null;
    const simTime = mode === 'play' && !worldFrozen ? feel.consume(realDt) : 0;
    acc += simTime;
    let steps = 0;
    while (acc >= TUNE.step && steps < 5 && mode === 'play' && !dialogue.isOpen() && !journal.isOpen() && !shop.isOpen() && !activeScreen) {
      step(TUNE.step);
      acc -= TUNE.step;
      steps++;
    }

    calmLeft = Math.max(0, calmLeft - realDt);
    const nextAudioZone = zoneAt(player.x, player.z);
    if (nextAudioZone !== audioZone) {
      audioZone = nextAudioZone;
      audio.setZone(audioZone);
    }
    combatInput.awakeFoes = 0;
    combatInput.bossActive = false;
    combatInput.nearestFoe = Infinity;
    combatInput.playerHpFrac = Math.max(0, player.hp) / Math.max(1, player.maxHp);
    let bossFightNow = false;
    let keeperFightNow = false;
    let hartFightNow = false;
    for (const actor of actors) {
      if (!actor.alive) continue;
      const distance = Math.hypot(actor.x - player.x, actor.z - player.z);
      if (distance <= 14) combatInput.awakeFoes++;
      if (distance < combatInput.nearestFoe) combatInput.nearestFoe = distance;
      if (!actor.aggro) continue;
      if (actor.kind === 'boss') {
        combatInput.bossActive = true;
        bossFightNow = true;
      } else if (actor.kind === 'keeper') {
        combatInput.bossActive = true;
        keeperFightNow = true;
      } else if (actor.kind === 'hart') {
        combatInput.bossActive = true;
        hartFightNow = true;
      }
    }
    if (bossFightNow && !bossFightHeard) {
      bossFightHeard = true;
      audio.stinger('boss');
    }
    if (keeperFightNow && !keeperFightHeard) {
      keeperFightHeard = true;
      audio.stinger('boss');
    }
    if (hartFightNow && !hartFightHeard) {
      hartFightHeard = true;
      audio.stinger('boss');
    }
    audio.setIntensity(calmLeft > 0 ? 0 : combatLevel(combatInput));
    audio.tick(realDt);

    // GPU compute updates for interactive reactive grass & atmospheric weather particles
    const moveAxis = input.moveAxis();
    const pvx = mode === 'play' ? moveAxis.x * player.moveSpeed : 0;
    const pvz = mode === 'play' ? -moveAxis.y * player.moveSpeed : 0;
    world.grass.update(
      renderer,
      realDt,
      player.x,
      player.z,
      pvx,
      pvz,
      player.x + Math.sin(player.attackYaw) * 1.1,
      player.z + Math.cos(player.attackYaw) * 1.1,
      player.swingPulse,
    );
    ambientParticles.update(renderer, realDt, player.x, player.z, true);
    world.dressing.critters.update(clock);

    const shake = feel.offset();
    if (!accessibility.shake) {
      shake.x = 0;
      shake.y = 0;
    } else if (accessibility.reducedMotion) {
      shake.x *= 0.15;
      shake.y *= 0.15;
    }
    const camRes = updateRig(
      rig,
      player.x,
      player.z,
      player.yaw,
      realDt,
      shake.x,
      shake.y,
      mode === 'title',
    );
    pipeline.setFocus(camRes.focus, camRes.bokehBoost);
    followSun(world, rig);
    updateQuestGuidance(realDt);
    animateWorldProps(world, clock, motionScale());
    sparks.update(simTime > 0 ? simTime : realDt * 0.35);
    damageNumbers.update(realDt);
    updateFog(realDt);

    if (manualLeft > 0) {
      manualLeft -= realDt;
      if (manualLeft <= 0) hud.showManual(false);
    }

    const missingRatio = Math.max(0, player.maxHp - player.hp) / Math.max(1, player.maxHp);
    pipeline.setDamageVignette(missingRatio * 0.9);

    const boss = actors.find((a) => a.kind === 'boss' && a.alive);
    const keeper = actors.find((a) => a.kind === 'keeper' && a.alive && a.aggro);
    const hart = actors.find((a) => a.kind === 'hart' && a.alive && a.aggro);
    const showHart = Boolean(hart) && !keeper && !(boss && boss.aggro);
    const meter = keeper ?? (showHart ? hart : boss);
    hud.setHearts(player.hp, player.maxHp);
    hud.setBoss(
      keeper ? 'Gloam Keeper' : showHart ? 'Salt Hart' : boss && boss.aggro ? 'Moss Warden' : null,
      meter ? meter.hp / meter.maxHp : 0,
      meter && meter.poiseMax > 0 ? meter.poise / meter.poiseMax : null,
      meter?.state === 'stunned',
    );
    const pounceReady = player.pounceEnabled && player.pounceCd <= 0 && player.state === 'free';
    hud.setQuest(currentStep(store.data.questStep), store.data.questStep, QUESTS.length, input.device);
    hud.setRunStats({
      timeSec: runTime,
      score,
      shards: store.data.shards + shardsEarned,
      secrets: store.data.secrets,
      motes: motesFound,
      combo,
      route: player.string,
      zone: zoneNameAt(player.x, player.z),
      moodName: mood.name,
      objective: objectiveLine(),
      modifier,
      rushLate: modifier === 'rush' && runTime > RUSH_PACE_SEC,
      pounce: !player.pounceEnabled ? 'hidden' : pounceReady ? 'ready' : 'cooling',
      pounceRatio: player.pounceCd,
    });
    if (mode === 'play' && !worldFrozen) coachTick();
    hud.setHint(input.device, input.padLayout, promptGlyph, promptScheme());
    updateMinimap();
    if (accessibility.damageNumbers) damageLayer.render(damageNumbers.items(), projectDamage);
    applyZoneLight();
    hud.setPerf(fpsSmooth, input.gamepadConnected, seed);
    hud.tick();
    feel.decayShake(realDt);
    if (autoSave.tick(clock)) writeAutosave();
    input.endFrame();
    pipeline.render();
  }

  function groundPoint(camera: THREE.Camera, clientX: number, clientY: number): { x: number; z: number } {
    ndc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const origin = raycaster.ray.origin;
    const dir = raycaster.ray.direction;
    if (Math.abs(dir.y) < 1e-5) return { x: player.x, z: player.z };
    const t = -origin.y / dir.y;
    return { x: origin.x + dir.x * t, z: origin.z + dir.z * t };
  }

  document.addEventListener('keydown', (event) => {
    if (!settingsMenu.isOpen()) return;
    if (event.code.startsWith('Arrow')) uiSound('move');
    else if (event.code === 'Escape') uiSound('back');
    else if (event.code === 'Enter' || event.code === 'NumpadEnter' || event.code === 'Space') uiSound('confirm');
  }, true);
  document.addEventListener('click', (event) => {
    if (!settingsMenu.isOpen() || event.detail === 0 || !(event.target instanceof HTMLElement) || !event.target.closest('.settingsui-backdrop')) return;
    if (event.target.closest('.settingsui-close')) uiSound('back');
    else if (event.target.closest('button, select, input')) uiSound('confirm');
  }, true);
  document.addEventListener('click', (event) => {
    if (!shop.isOpen() || event.detail === 0 || !(event.target instanceof HTMLElement) || !event.target.closest('.shopui-backdrop')) return;
    if (event.target.closest('.shopui-close')) uiSound('back');
    else if (event.target.closest('.shopui-item')) uiSound('confirm');
  }, true);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) openPause();
  });

  function e2eEnter(x: number, z: number): void {
    placeAt(x, z);
    fog.reveal(x, z, MAP_CELL * 3.2);
    fogDirty = true;
    updateAreaCard();
    questEvent(`enter:${zoneAt(x, z)}`);
  }

  function e2eTeleport(where: string | { x: number; z: number }): void {
    if (typeof where !== 'string') {
      e2eEnter(where.x, where.z);
      return;
    }
    const zone = ZONES.find((entry) => entry.id === where);
    if (!zone) throw new Error(`Unknown E2E area: ${where}`);
    const shrine = world.shrines.find((entry) => entry.id === where);
    const x = shrine?.x ?? (zone.rect.minX + zone.rect.maxX) * 0.5;
    const z = shrine ? shrine.z + 0.75 : (zone.rect.minZ + zone.rect.maxZ) * 0.5;
    e2eEnter(x, z);
  }

  function e2eGrant(ability: string): void {
    const allowed: readonly GrantableAbility[] = ['pounce', 'burrow', 'sight', 'glide', 'scent', 'hop'];
    if (!allowed.includes(ability as GrantableAbility)) throw new Error(`Unknown E2E ability: ${ability}`);
    const granted = ability as GrantableAbility;
    if (granted === 'scent' || granted === 'hop') {
      const pickup = world.dressing.upgrades.find((upgrade) => upgrade.id === granted);
      if (pickup) {
        pickup.taken = true;
        pickup.mesh.visible = false;
      }
    }
    unlockAbility(granted);
    audio.ability();
    audio.stinger('ability');
    if (granted !== 'scent' && granted !== 'hop') questEvent(granted);
  }

  function e2eDefeatAll(): void {
    const area = zoneAt(player.x, player.z);
    const pending = actors.filter((actor) => actor.alive && zoneAt(actor.x, actor.z) === area);
    const spawned: Actor[] = [];
    let bossDead = false;
    for (let index = 0; index < pending.length; index++) {
      const actor = pending[index];
      for (let attempt = 0; actor.alive && attempt < 6; attempt++) {
        actor.state = 'recover';
        const result = applyDamageToActor(
          actor,
          Math.max(1, actor.maxHp * 4 + 1000),
          0,
          0,
          actors,
          spawned,
          scene,
          selected,
          hooks,
          atmo,
        );
        bossDead ||= result.bossDead;
      }
      if (actor.alive) throw new Error(`E2E could not defeat ${actor.kind}`);
      for (const child of spawned) {
        scaleActor(child);
        actors.push(child);
        if (zoneAt(child.x, child.z) === area) pending.push(child);
      }
      spawned.length = 0;
    }
    if (bossDead && !won) {
      won = true;
      audio.win();
      sparks.ring(world.bossSpawn.x, world.bossSpawn.z, 5.5, '#ffe894', 0.65);
      finishRun(true);
    }
  }

  function e2eAutoStep(): { before: number; after: number } {
    const before = store.data.questStep;
    const quest = currentStep(before);
    if (!quest) return { before, after: before };
    e2eEnter(quest.target.x, quest.target.z);
    if (quest.done === 'manual') {
      collectManual();
    } else if (quest.done === 'pounce') {
      for (const brazier of world.braziers) {
        e2eEnter(brazier.x, brazier.z);
        kindleBrazier(brazier);
      }
    } else if (quest.done === 'bell') {
      for (let hit = 0; hit < 3; hit++) {
        world.bell.lock = 0;
        strikeFenBell();
      }
    } else if (quest.done === 'burrow' || quest.done === 'sight') {
      tryInteract();
    } else if (quest.done === 'keeper' || quest.done === 'boss') {
      e2eDefeatAll();
    } else if (quest.done === 'glide') {
      e2eGrant('glide');
    }
    return { before, after: store.data.questStep };
  }

  function e2eState() {
    const area = zoneAt(player.x, player.z);
    const quest = currentStep(store.data.questStep);
    let enemiesAlive = 0;
    for (const actor of actors) if (actor.alive && zoneAt(actor.x, actor.z) === area) enemiesAlive++;
    return {
      mode,
      area,
      questIndex: store.data.questStep,
      questId: quest?.id ?? null,
      questsDone: store.data.questStep,
      hp: player.hp,
      maxHp: player.maxHp,
      verbs: upgradeIds(),
      abilities: upgradeIds(),
      bossesDefeated: ['keeper', 'hart', 'boss'].filter((kind) => (runStats.killsByKind[kind] ?? 0) > 0),
      ended: endingShown,
      enemiesAlive,
    };
  }

  const e2eHook = new URLSearchParams(location.search).get('e2e') === '1'
    ? {
        skipDialogue: false,
        state() {
          return e2eState();
        },
        teleport(where: string | { x: number; z: number }) {
          e2eTeleport(where);
        },
        grant(ability: string) {
          e2eGrant(ability);
        },
        defeatAll() {
          e2eDefeatAll();
        },
        autoStep() {
          return e2eAutoStep();
        },
      }
    : null;
  if (e2eHook) (window as unknown as Record<string, unknown>).__lfE2E = e2eHook;

  // Initial setup
  rebuildShopBoons();
  restoreExtraItems();
  syncWalletFromShards();
  syncSideTracker();
  hud.setBuild(build, charmById);
  applyShortcuts(world, shortcutFlags());
  if (store.data.secrets.includes('court-cache')) {
    const cache = scene.getObjectByName('secret-soil');
    if (cache) cache.visible = false;
  }
  spawnInitial();
  syncLoreVisibility();
  syncAbilities();
  syncQuestProgress(false);
  applyDifficulty();
  hud.setContinue(store.data.lastShrine);
  applyQuality(initialQuality);
  applySettings();
  hud.showTitle(true, store);
  const initCam = updateRig(rig, player.x, player.z, player.yaw, 0, 0, 0, true);
  pipeline.setFocus(initCam.focus, 0);
  followSun(world, rig);

  return {
    frame,
    start,
    restart,
    resize,
    setQuality: applyQuality,
    setMood: (id: MoodId) => applyMood(id, true),
    project: (x: number, z: number) => {
      const v = new THREE.Vector3(x, 0.6, z).project(rig.camera);
      return {
        x: (v.x * 0.5 + 0.5) * window.innerWidth,
        y: (-v.y * 0.5 + 0.5) * window.innerHeight,
      };
    },
    teleport: (x: number, z: number, yaw?: number) => {
      player.x = x;
      player.z = z;
      player.vx = 0;
      player.vz = 0;
      player.state = 'free';
      player.stateT = 0;
      if (yaw !== undefined) player.yaw = yaw;
      player.root.position.set(x, 0, z);
      player.yawPivot.rotation.y = player.yaw;
      player.iframes = 3;
    },
    snapshot: () => ({
      mode,
      renderer: rendererLabel,
      quality: pipeline.getQuality(),
      mood: mood.id,
      seed,
      hp: player.hp,
      maxHp: player.maxHp,
      x: player.x,
      z: player.z,
      zone: zoneNameAt(player.x, player.z),
      state: player.state,
      dead: player.state === 'dead',
      won,
      score,
      combo,
      route: player.string,
      style: player.style,
      breaks: staggerBreaks,
      shards: store.data.shards + shardsEarned,
      relics: relicsFound,
      motes: motesFound,
      bell: world.bell.hits,
      braziers: litBraziers(),
      quest: questDone,
      questStep: store.data.questStep,
      pounce: player.pounceEnabled,
      burrow: player.burrowEnabled,
      sight: player.sightEnabled,
      glide: player.glideEnabled,
      scent: player.scentEnabled,
      hop: player.hopEnabled,
      soil: world.soilOpen,
      bridge: world.bridgeOpen,
      gloam: world.gloamOpen,
      shrines: store.data.shrinesLit.slice(),
      device: input.device,
      map: explored.size,
      modifier,
      charms: Array.from(build.charms),
      synergies: Array.from(build.synergies),
      gate: world.gate.t,
      plates: world.plates.map((p) => p.pressed),
      enemies: actors
        .filter((a) => a.alive)
        .map((a) => ({
          kind: a.kind,
          gen: a.gen,
          hp: a.hp,
          poise: a.poise,
          poiseMax: a.poiseMax,
          x: a.x,
          z: a.z,
          state: a.state,
          pattern: a.pattern,
        })),
    }),
  };
}

function followSun(world: World, rig: Rig): void {
  const sun = world.sun;
  sun.position.set(
    rig.look.x + world.sunOffset[0],
    world.sunOffset[1],
    rig.look.z + world.sunOffset[2],
  );
  sun.target.position.set(rig.look.x, 0, rig.look.z);
  sun.target.updateMatrixWorld();
  sun.shadow.camera.updateProjectionMatrix();
}

function animateWorldProps(world: World, t: number, motion = 1): void {
  const bob = motion;
  if (!world.manual.taken) {
    world.manual.mesh.position.y = 0.22 + Math.sin(t * 2.3) * 0.06 * bob;
    world.manual.mesh.rotation.y = Math.sin(t * 0.75) * 0.35 * bob;
  }
  if (!world.blossom.taken) {
    world.blossom.mesh.rotation.y = t * 0.55 * (bob > 0.5 ? 1 : 0.2);
  }
  for (const altar of world.altars) {
    if (!altar.used) {
      altar.crystal.position.y = 1.28 + Math.sin(t * 2.5 + altar.id) * 0.1 * bob;
      altar.crystal.rotation.y = t * 1.1 * (bob > 0.5 ? 1 : 0.15);
    }
  }
  for (const relic of world.relics) {
    if (!relic.taken && relic.mesh.visible) {
      relic.mesh.position.y = Math.sin(t * 2.8 + relic.id) * 0.08 * bob;
      relic.mesh.rotation.y = t * 1.4 * (bob > 0.5 ? 1 : 0.15);
    }
  }
  for (const mote of world.motes) {
    if (!mote.taken) mote.mesh.position.y = Math.sin(t * 2.4 + mote.id) * 0.08 * bob;
  }
  for (const page of world.lorePages) {
    if (page.taken) continue;
    page.mesh.position.y = 0.08 + Math.sin(t * 1.8 + page.x) * 0.07 * bob;
    page.mesh.rotation.y = Math.sin(t * 0.65 + page.z) * 0.3 * bob;
  }
  for (const brazier of world.braziers) {
    if (brazier.lit) {
      brazier.flame.position.y = 0.62 + Math.sin(t * 6 + brazier.id) * 0.04 * bob;
      brazier.flame.rotation.y = t * 1.6;
    }
  }
  world.keeper.bob.position.y = 1.15 + Math.sin(t * 2.2) * 0.12 * bob;
  world.keeper.bob.rotation.y = Math.sin(t * 0.7) * 0.35 * bob;
  if (!world.bell.cleared) world.bell.mesh.rotation.y = Math.sin(t * 1.4) * 0.08 * bob;
  for (const pad of world.lilyPads) {
    pad.mesh.position.y = pad.baseY + Math.sin(t * 1.9 + pad.phase) * 0.018 * bob;
    pad.mesh.rotation.y = Math.sin(t * 0.4 + pad.phase) * 0.25 * bob;
  }
  for (const layer of world.propLayers) layer.update(t * motion);
}
