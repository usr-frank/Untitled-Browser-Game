import * as THREE from 'three/webgpu';
import { Input } from '../input';
import { foxXZ } from '../render/materials';
import { createPipeline } from '../render/pipeline';
import { ImpactField } from '../render/impacts';
import { createWeather } from '../render/weather';
import { AudioBus } from './audio';
import { createRig, fitRig, updateRig } from './cameraRig';
import { charmById, offerCharms, synergyName, type CharmId } from './charms';
import { buildDiorama, disposeDiorama, type Diorama } from './diorama';
import { spawnEnemy, removeActor, updateEnemies, type Actor, type EnemyHooks } from './enemies';
import { Feel } from './feel';
import { Hud } from './hud';
import { loadMeta, saveMeta } from './meta';
import { createPlayer, resetPlayer, updatePlayer } from './player';
import { dailySeed, planRun, type RunPlan } from './run';
import { TUNE } from './tune';
import { Sparks } from './vfx';

export interface PilotOptions {
  webgpu: boolean;
  pretty: boolean;
}

export interface Pilot {
  frame: () => void;
  start: () => void;
  fresh: () => void;
  restart: () => void;
  again: () => void;
  choose: (index: number) => void;
  buyMeta: (which: 'heart' | 'ember') => void;
  toggleQuality: () => void;
  resize: () => void;
  snapshot: () => PilotSnapshot;
  project: (x: number, z: number) => { x: number; y: number };
}

export interface PilotSnapshot {
  mode: 'title' | 'play';
  hp: number;
  maxHp: number;
  x: number;
  z: number;
  state: string;
  dead: boolean;
  won: boolean;
  roomIndex: number;
  roomKind: string;
  roomName: string;
  exitOpen: boolean;
  plates: { x: number; z: number; pressed: boolean }[];
  page: { x: number; z: number; taken: boolean } | null;
  blossom: { x: number; z: number; taken: boolean } | null;
  shop: { id: string; x: number; z: number; cost: number; bought: boolean }[];
  offer: string[] | null;
  score: number;
  chain: number;
  petals: number;
  charms: string[];
  seed: number;
  daily: boolean;
  weather: string;
  quality: string;
  choosing: boolean;
  fps: number;
  settled: boolean;
  enemies: { kind: string; gen: number; hp: number; x: number; z: number; state: string; stateT: number; pattern: string }[];
}

const OFFER_ROOMS = new Set(['combat', 'puzzle', 'elite']);

/**
 * A seeded run of small dioramas. Numbers live in tune.ts until a person playtests them.
 * This is a proposal, not a locked structure.
 */
export function createPilot(
  renderer: THREE.WebGPURenderer,
  input: Input,
  hud: Hud,
  options: PilotOptions,
): Pilot {
  const scene = new THREE.Scene();
  const rig = createRig(window.innerWidth / window.innerHeight);
  const selected: THREE.Object3D[] = [];
  const hemi = new THREE.HemisphereLight('#fff6ea', '#8fbf86', 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff8ef', 2.15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.035;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 40;
  const span = 10;
  sun.shadow.camera.left = -span;
  sun.shadow.camera.right = span;
  sun.shadow.camera.top = span;
  sun.shadow.camera.bottom = -span;
  scene.add(sun);
  scene.add(sun.target);

  const weather = createWeather(scene, hemi, sun);
  const player = createPlayer(scene, selected, 0, 5.8);
  const actors: Actor[] = [];
  const sparks = new Sparks(scene, 28);
  const impacts = options.webgpu ? safeImpacts(renderer, scene) : null;
  const feel = new Feel();
  const audio = new AudioBus();
  const pipeline = createPipeline(renderer, scene, rig.camera, selected);
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  let mode: 'title' | 'play' = 'title';
  let plan: RunPlan = planRun(dailySeed(), true);
  let roomIndex = 0;
  let room: Diorama = buildDiorama(scene, selected, plan.rooms[0], plan.seed);
  let charms: CharmId[] = [];
  let offer: CharmId[] = [];
  let choosing = false;
  let score = 0;
  let chain = 0;
  let chainLeft = 0;
  let runPetals = 0;
  let settled: 'win' | 'dead' | null = null;
  let counted = false;
  let focusPull = 0;
  let pretty = options.pretty;
  let computeOn = options.webgpu && options.pretty;
  let acc = 0;
  let clock = 0;
  let last = performance.now();
  let fps = 60;
  const told = new Set<string>();
  let meta = loadMeta();
  const rendererLabel = options.webgpu ? 'WebGPU' : 'WebGL2';

  const hooks: EnemyHooks = {
    onSplit: (x, z) => {
      burst(x, 0.5, z, 8);
      audio.split();
    },
    onDie: (actor) => {
      burst(actor.x, actor.r, actor.z, actor.kind === 'boss' ? 16 : 8);
      const bonus = charms.includes('petal') ? 2 : 1;
      runPetals += actor.kind === 'boss' ? bonus + 2 : bonus;
      let gain = actor.kind === 'boss' ? 80 : 25;
      if (charms.includes('momentum') && charms.includes('petal')) gain += 15;
      score += gain;
      if (charms.includes('spark') && actor.kind !== 'boss') {
        for (const other of actors) {
          if (!other.alive || other.id === actor.id) continue;
          const d = Math.hypot(other.x - actor.x, other.z - actor.z);
          if (d < 2.25) {
            other.hp -= 1;
            other.flash = 1;
            if (charms.includes('ember')) other.burn = Math.max(other.burn, 0.42);
            burst(other.x, other.r, other.z, 4);
          }
        }
      }
    },
    onBossHit: () => {},
    onRoar: () => {
      audio.roar();
      focusPull = 1;
      hud.say('The Moss Warden wakes.');
    },
    onBlock: () => {
      audio.block();
      feel.freeze(0.04);
      feel.shake(0.12);
    },
    sparks: (x, y, z, n) => burst(x, y, z, n ?? 4),
  };

  boot(plan.seed, true, false);
  pipeline.setQuality(pretty);
  refreshMeta();

  function start(): void {
    audio.unlock();
    if (mode === 'play') return;
    mode = 'play';
    hud.showTitle(false);
    noteRun();
    hud.say(weatherLine(weather.id));
  }

  function fresh(): void {
    audio.unlock();
    boot(Math.floor(Math.random() * 1_000_000_000), false, true);
  }

  function restart(): void {
    fresh();
  }

  function again(): void {
    audio.unlock();
    boot(plan.seed, plan.daily, true);
  }

  function choose(index: number): void {
    if (!choosing) return;
    const id = offer[index];
    choosing = false;
    offer = [];
    hud.hideOffer();
    if (id) addCharm(id);
    room.exitOpen = true;
    hud.say('The way north is open.');
  }

  function buyMeta(which: 'heart' | 'ember'): void {
    meta = loadMeta();
    if (which === 'heart' && !meta.heart && meta.petals >= 12) {
      meta.petals -= 12;
      meta.heart = true;
      saveMeta(meta);
      hud.say('A heart stays with you.');
    } else if (which === 'ember' && !meta.ember && meta.petals >= 8) {
      meta.petals -= 8;
      meta.ember = true;
      saveMeta(meta);
      hud.say('Ember will be waiting on the next path.');
    } else {
      hud.say('Not enough petals yet.');
    }
    refreshMeta();
  }

  function toggleQuality(): void {
    pretty = !pretty;
    computeOn = options.webgpu && pretty;
    pipeline.setQuality(pretty);
    try {
      localStorage.setItem('little-fox-quality', pretty ? 'pretty' : 'lite');
    } catch {
      // Ignore a blocked write.
    }
    hud.setQualityLabel(rendererLabel, pretty);
    hud.say(pretty ? 'Pretty: bloom, ambient occlusion, tilt-shift.' : 'Lite: the scene and the ink lines.');
  }

  function resize(): void {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    fitRig(rig.camera, aspect);
    renderer.setSize(window.innerWidth, window.innerHeight);
  }

  function frame(): void {
    const now = performance.now();
    const realDt = Math.min(0.05, (now - last) / 1000);
    last = now;
    clock += realDt;
    fps = fps * 0.9 + (realDt > 0 ? 0.1 / realDt : 0);

    input.beginFrame();
    if (input.attackEdge) feel.noteAttack();
    if (input.dodgeEdge) feel.noteDodge();
    if (input.shakeEdge) {
      feel.reduced = !feel.reduced;
      hud.say(feel.reduced ? 'The air holds still.' : 'The air shakes again.');
    }
    if (input.qualityEdge) toggleQuality();
    if (mode === 'title' && input.startEdge) start();
    if (input.restartEdge) restart();

    const playing = mode === 'play' && !choosing && !settled;
    const simTime = playing ? feel.consume(realDt) : 0;
    acc += simTime;
    let steps = 0;
    while (acc >= TUNE.step && steps < 5) {
      step(TUNE.step);
      acc -= TUNE.step;
      steps++;
    }
    if (!playing) acc = 0;

    focusPull += (0 - focusPull) * Math.min(1, realDt * 1.3);
    const shake = feel.offset();
    const focus = updateRig(rig, player.x, player.z, player.yaw, simTime > 0 ? realDt : 0, shake.x, shake.y, !playing);
    pipeline.setFocus(focus + focusPull * 8);
    pipeline.setBokeh((pretty ? 6.5 : 0.35) + focusPull * 5);
    followSun();
    foxXZ.value.set(player.x, player.z);
    weather.follow(player.x, player.z);
    bobPickups(clock);
    sparks.update(simTime);
    if (computeOn && impacts && !impacts.failed) impacts.update();

    const boss = actors.find((a) => a.kind === 'boss' && a.alive);
    hud.setHearts(player.hp, player.maxHp);
    hud.setBoss(boss && boss.aggro ? 'Moss Warden' : null, boss ? boss.hp / boss.maxHp : 0);
    hud.setStats(
      `${room.name}  ·  ${score}  ·  x${chain}  ·  ${runPetals} petals  ·  ${charms.map((id) => charmById(id).name).join(', ') || 'no charm'}`,
    );
    hud.tick();
    feel.decayShake(realDt);
    input.endFrame();
    pipeline.render();
  }

  function step(dt: number): void {
    const aim = groundPoint(rig.camera, input.mouseX, input.mouseY);
    const move = input.moveAxis();
    const walls = room.gate.t < 0.72 && !room.exitOpen ? room.walls.concat([room.gateBox]) : room.walls;
    chainLeft -= dt;
    if (chainLeft <= 0) chain = 0;
    player.bonusDamage = charms.includes('momentum') && chain >= 6 ? 1 : 0;

    const targets = actors
      .filter((a) => a.alive)
      .map((a) => ({ id: a.id, x: a.x, z: a.z, r: a.r, alive: a.alive, grace: a.grace, kind: a.kind }));

    const stepped = updatePlayer(
      player,
      dt,
      {
        moveX: move.x,
        moveZ: -move.y,
        aimX: aim.x - player.x,
        aimZ: aim.z - player.z,
        attack: feel.peekAttack(),
        attackHeld: input.mouseLeft,
        dodge: feel.peekDodge(),
        block: input.blocking(),
      },
      walls,
      room.blocks,
      targets,
    );
    if (stepped.attacked) {
      feel.takeAttack();
      audio.swing();
    }
    if (stepped.dodged) {
      feel.takeDodge();
      audio.dodge();
      burst(player.x, 0.2, player.z, 4);
    }

    if (charms.includes('ember')) {
      for (const hit of stepped.hits) {
        const foe = actors.find((a) => a.id === hit.id && a.alive);
        if (foe) foe.burn = Math.max(foe.burn, 0.42);
      }
    }

    const before = new Map(actors.map((a) => [a.id, a.hp]));
    const result = updateEnemies(actors, player, walls, room.blocks, dt, input.blocking(), scene, selected, hooks, stepped.hits);
    for (const extra of result.spawned) actors.push(extra);

    if (stepped.hits.length > 0) {
      let connected = false;
      for (const hit of stepped.hits) {
        const foe = actors.find((a) => a.id === hit.id);
        const hp = before.get(hit.id) ?? 0;
        if (foe && foe.hp < hp) connected = true;
      }
      if (connected) {
        chain += 1;
        chainLeft = 2.2;
        score += 10 * (1 + Math.floor(chain / 4));
        audio.hit();
        feel.freeze(TUNE.hitstopLight);
        feel.shake(TUNE.shakeLight);
      }
    }

    if (result.playerHit) {
      audio.hurt();
      chain = 0;
      feel.freeze(player.hp <= 0 ? TUNE.hitstopHeavy : TUNE.hitstopLight);
      feel.shake(player.hp <= 0 ? 0.6 : TUNE.shakeLight + 0.08);
      if (player.state === 'dead') finishRun('dead');
    }

    if (result.bossDead && !settled) finishRun('win');
    if (settled || player.state === 'dead') return;

    for (const plate of room.plates) {
      if (plate.pressed) continue;
      if (Math.hypot(player.x - plate.x, player.z - plate.z) < 0.95) {
        plate.pressed = true;
        plate.mesh.position.y = 0.03;
        audio.plate();
        hud.say(room.plates.every((p) => p.pressed) ? 'Both stones remember you.' : 'A sun-stone stays down.');
      }
    }

    if (room.page && !room.page.taken && Math.hypot(player.x - room.page.x, player.z - room.page.z) < 0.8) {
      room.page.taken = true;
      room.page.mesh.visible = false;
      audio.page();
      if (!meta.pages.includes(room.page.id)) {
        meta.pages.push(room.page.id);
        saveMeta(meta);
      }
      score += 80;
      hud.showManual(true);
      hud.say('A page, tucked away.');
    }

    if (room.blossom && !room.blossom.taken && Math.hypot(player.x - room.blossom.x, player.z - room.blossom.z) < 0.8) {
      if (player.hp < player.maxHp) {
        player.hp = Math.min(player.maxHp, player.hp + 2);
        room.blossom.taken = true;
        room.blossom.mesh.visible = false;
        audio.heal();
        hud.say('The blossom mends you.');
      }
    }

    for (const stone of room.shop) {
      const near = Math.hypot(player.x - stone.x, player.z - stone.z) < 1.15;
      if (near && !stone.hinted && !stone.bought) {
        stone.hinted = true;
        hud.say(`${stone.name} — ${stone.cost} petals. Press E.`);
      }
      if (near && input.interactEdge && !stone.bought) {
        if (charms.includes(stone.id)) hud.say('You already carry that.');
        else if (runPetals < stone.cost) hud.say('Not enough petals.');
        else {
          runPetals -= stone.cost;
          stone.bought = true;
          stone.mesh.visible = false;
          addCharm(stone.id);
          audio.plate();
        }
      }
    }

    if (!room.rewarded && cleared()) {
      room.rewarded = true;
      score += 100;
      audio.gate();
      const choices = OFFER_ROOMS.has(room.kind) ? offerCharms(mulberry(plan.seed + roomIndex * 17 + charms.length), charms) : [];
      if (choices.length > 0) {
        choosing = true;
        offer = choices;
        hud.showOffer(choices.map((id) => ({ name: charmById(id).name, blurb: charmById(id).blurb })));
      } else {
        room.exitOpen = true;
        hud.say('The way north is open.');
      }
    }

    if (room.exitOpen) room.gate.t = Math.min(1, room.gate.t + dt / 0.7);
    room.gate.bars.position.y = room.gate.t * 1.7;

    if (
      room.exitOpen &&
      room.gate.t > 0.72 &&
      player.z < -7.25 &&
      Math.abs(player.x) < 1.05 &&
      roomIndex + 1 < plan.rooms.length
    ) {
      roomIndex += 1;
      loadRoom();
      hud.say(room.name);
    }
  }

  return {
    frame,
    start,
    fresh,
    restart,
    again,
    choose,
    buyMeta,
    toggleQuality,
    resize,
    project: (x: number, z: number) => {
      const v = new THREE.Vector3(x, 0.6, z).project(rig.camera);
      return {
        x: (v.x * 0.5 + 0.5) * window.innerWidth,
        y: (-v.y * 0.5 + 0.5) * window.innerHeight,
      };
    },
    snapshot: () => ({
      mode,
      hp: player.hp,
      maxHp: player.maxHp,
      x: player.x,
      z: player.z,
      state: player.state,
      dead: player.state === 'dead' || settled === 'dead',
      won: settled === 'win',
      roomIndex,
      roomKind: room.kind,
      roomName: room.name,
      exitOpen: room.exitOpen,
      plates: room.plates.map((p) => ({ x: p.x, z: p.z, pressed: p.pressed })),
      page: room.page ? { x: room.page.x, z: room.page.z, taken: room.page.taken } : null,
      blossom: room.blossom ? { x: room.blossom.x, z: room.blossom.z, taken: room.blossom.taken } : null,
      shop: room.shop.map((s) => ({ id: s.id, x: s.x, z: s.z, cost: s.cost, bought: s.bought })),
      offer: choosing ? offer.slice() : null,
      score,
      chain,
      petals: runPetals,
      charms: charms.slice(),
      seed: plan.seed,
      daily: plan.daily,
      weather: weather.id,
      quality: pretty ? 'pretty' : 'lite',
      choosing,
      settled: settled !== null,
      fps: Math.round(fps),
      enemies: actors
        .filter((a) => a.alive)
        .map((a) => ({
          kind: a.kind,
          gen: a.gen,
          hp: a.hp,
          x: a.x,
          z: a.z,
          state: a.state,
          stateT: a.stateT,
          pattern: a.pattern,
        })),
    }),
  };

  function boot(seed: number, daily: boolean, playNow: boolean): void {
    for (const foe of actors) removeActor(foe, scene, selected);
    actors.length = 0;
    disposeDiorama(scene, selected, room);
    plan = planRun(seed, daily);
    roomIndex = 0;
    charms = [];
    offer = [];
    choosing = false;
    score = 0;
    chain = 0;
    chainLeft = 0;
    runPetals = 0;
    settled = null;
    counted = false;
    focusPull = 0;
    told.clear();
    acc = 0;
    feel.hitstopLeft = 0;
    feel.trauma = 0;
    meta = loadMeta();
    weather.apply(plan.weather);
    room = buildDiorama(scene, selected, plan.rooms[0], plan.seed);
    player.maxHp = TUNE.maxHearts + (meta.heart ? 1 : 0);
    player.speedMul = 1;
    if (meta.ember) charms = ['ember'];
    resetPlayer(player, room.spawn.x, room.spawn.z);
    spawnRoom();
    hud.clearOverlays();
    mode = playNow ? 'play' : 'title';
    hud.showTitle(!playNow);
    rig.snapped = false;
    if (playNow) {
      noteRun();
      hud.say(weatherLine(weather.id));
    }
    refreshMeta();
    const focus = updateRig(rig, player.x, player.z, player.yaw, 0, 0, 0, true);
    pipeline.setFocus(focus);
  }

  function loadRoom(): void {
    for (const foe of actors) removeActor(foe, scene, selected);
    actors.length = 0;
    disposeDiorama(scene, selected, room);
    const planRoom = plan.rooms[roomIndex];
    room = buildDiorama(scene, selected, planRoom, plan.seed + roomIndex * 101);
    player.x = room.spawn.x;
    player.z = room.spawn.z;
    player.vx = 0;
    player.vz = 0;
    player.state = 'free';
    player.stateT = 0;
    player.root.rotation.z = 0;
    player.root.visible = true;
    spawnRoom();
    hud.showManual(false);
    rig.snapped = false;
  }

  function spawnRoom(): void {
    for (const spot of room.spawns) actors.push(spawnEnemy(scene, selected, spot.kind, spot.x, spot.z, spot.gen));
  }

  function cleared(): boolean {
    if (room.kind === 'boss' || room.kind === 'shop' || room.kind === 'secret') return false;
    if (actors.some((a) => a.alive)) return false;
    if (room.kind === 'puzzle' && room.plates.some((p) => !p.pressed)) return false;
    return true;
  }

  function addCharm(id: CharmId): void {
    if (charms.includes(id) || charms.length >= 4) return;
    charms.push(id);
    if (id === 'glass') {
      player.maxHp += 1;
      player.hp = Math.min(player.maxHp, player.hp + 1);
      player.speedMul = 0.88;
    }
    const pair = synergyName(charms);
    if (pair && !told.has(pair)) {
      told.add(pair);
      hud.say(pair === 'Wildfire' ? 'Wildfire: sparks catch.' : 'Petal tempo: the score leans in.');
    } else {
      hud.say(`${charmById(id).name}. ${charmById(id).blurb}`);
    }
  }

  function finishRun(kind: 'win' | 'dead'): void {
    if (settled) return;
    settled = kind;
    meta = loadMeta();
    const banked = kind === 'win' ? runPetals : Math.ceil(runPetals * 0.5);
    meta.petals += banked;
    if (score > meta.best) meta.best = score;
    saveMeta(meta);
    const title = kind === 'win' ? 'The garden rests' : 'The garden grows over you';
    const body = `${kind === 'win' ? 'The warden is down.' : 'The path ends here.'} Score ${score}. ${banked} petals kept. Seed ${plan.seed}${plan.daily ? ' (today)' : ''}.`;
    hud.showSummary(title, body);
    if (kind === 'win') audio.win();
    else audio.die();
    refreshMeta();
  }

  function noteRun(): void {
    if (counted) return;
    counted = true;
    meta = loadMeta();
    meta.runs += 1;
    saveMeta(meta);
    refreshMeta();
  }

  function refreshMeta(): void {
    hud.setMetaLine(`Bank ${meta.petals} petals · best ${meta.best} · runs ${meta.runs} · pages ${meta.pages.length}`);
    hud.setUnlocks(meta.heart, meta.ember, meta.petals);
    hud.setQualityLabel(rendererLabel, pretty);
  }

  function followSun(): void {
    sun.position.set(rig.look.x + 7.5, 16, rig.look.z + 5.5);
    sun.target.position.set(rig.look.x, 0, rig.look.z);
    sun.target.updateMatrixWorld();
  }

  function bobPickups(time: number): void {
    if (room.page && !room.page.taken) {
      room.page.mesh.position.y = 0.18 + Math.sin(time * 2.2) * 0.06;
      room.page.mesh.rotation.y = Math.sin(time * 0.7) * 0.35;
    }
    if (room.blossom && !room.blossom.taken) room.blossom.mesh.rotation.y = time * 0.6;
  }

  function burst(x: number, y: number, z: number, n: number): void {
    sparks.burst(x, y, z, n);
    if (computeOn && impacts && !impacts.failed) impacts.burst(x, y, z, n);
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
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function weatherLine(id: string): string {
  if (id === 'gold') return 'The hour goes gold.';
  if (id === 'night') return 'Fireflies take the shift.';
  if (id === 'rain') return 'Rain on the glass.';
  return 'Clear light on the table.';
}

function safeImpacts(renderer: THREE.WebGPURenderer, scene: THREE.Scene): ImpactField | null {
  try {
    return new ImpactField(renderer, scene);
  } catch (error) {
    console.warn('Impact compute unavailable', error);
    return null;
  }
}
