import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshBasicNodeMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Raycaster,
  RepeatWrapping,
  Scene,
  Vector2,
  WebGPURenderer,
} from 'three/webgpu';
import { texture, uv, vec2, vec3 } from 'three/tsl';
import { loadBank } from './assets';
import { AudioBus } from './audio';
import { SPRITE_LIGHTS, createBillboard, decayFlash, facingPose, lookYaw, type SpriteRig } from './billboard';
import { box, type AABB } from './collision';
import { disposeTree } from './dispose';
import { makeEnemy, strikeEnemy, updateEnemy, type Enemy, type Kind } from './enemy';
import type { Hud } from './hud';
import { Input } from './input';
import { bankEmbers, buyUnlock, loadMeta, type UnlockId } from './meta';
import { createParticles } from './particles';
import { createPlayer, hurtPlayer, placePlayer, updatePlayer, coneHit, type Buffers } from './player';
import { createPost, GRADE_LABEL, type Grade } from './post';
import { applyLoadout, RELICS, relicById, synergyNames, type RelicId } from './relics';
import { buildRoom, planRun, type BuiltRoom, type RunPlan } from './rooms';
import { dailyLabel, dailySeed, hashString, mulberry32, shuffle } from './rng';
import { feelBonus, TUNE } from './tune';
import { createPool, spawn, updateFlipbooks } from './vfx';

const GRADES: Grade[] = ['crt', 'pixel', 'clean'];

export type Game = {
  start: (daily?: boolean) => void;
  restart: () => void;
  cycleGrade: () => void;
  pick: (index: number) => void;
  buy: (id: UnlockId) => void;
  backend: 'WebGPU' | 'WebGL2';
};

type Shot = { x: number; z: number; vx: number; vz: number; life: number; dmg: number; magic: boolean; trail: number };
type Live = { built: BuiltRoom; enemies: Enemy[]; opened: boolean; clearing: number };

export async function createGame(hud: Hud): Promise<Game> {
  const params = new URLSearchParams(location.search);
  const renderer = new WebGPURenderer({ antialias: false, forceWebGL: params.get('gl') === '1' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.32;
  document.body.appendChild(renderer.domElement);
  await renderer.init();
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true ? 'WebGPU' : 'WebGL2';
  console.info(`[pixel-knight] renderer ${backend}`);
  hud.backend(backend);

  const scene = new Scene();
  scene.background = new Color(0xcbb892);
  scene.fog = new Fog(0xcbb892, 22, 48);
  const camera = new PerspectiveCamera(TUNE.camFov, window.innerWidth / window.innerHeight, 0.1, 120);
  camera.position.set(0, TUNE.camHeight, TUNE.camBack);

  const hemi = new HemisphereLight(0xfff6e4, 0x6a7a48, 1.45);
  scene.add(hemi);
  const sun = new DirectionalLight(0xffe6c4, 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.035;
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 40;
  const span = 12;
  sun.shadow.camera.left = -span;
  sun.shadow.camera.right = span;
  sun.shadow.camera.top = span;
  sun.shadow.camera.bottom = -span;
  scene.add(sun);
  scene.add(sun.target);
  const lamps = [0, 1].map(() => {
    const light = new PointLight(0xff8a3a, 9, 11, 2);
    light.castShadow = true;
    light.shadow.mapSize.set(256, 256);
    light.shadow.bias = -0.004;
    light.shadow.normalBias = 0.04;
    scene.add(light);
    return light;
  });

  const bank = await loadBank();
  const grassMat = new MeshBasicNodeMaterial();
  bank.grass.wrapS = RepeatWrapping;
  bank.grass.wrapT = RepeatWrapping;
  grassMat.colorNode = texture(bank.grass, uv().mul(vec2(18, 18))).rgb.mul(vec3(0.55, 0.62, 0.4));
  const grass = new Mesh(new PlaneGeometry(80, 80), grassMat);
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  scene.add(grass);

  const playerRig = createBillboard(bank.knight, bank.knightCols, bank.knightRows, 1.05, 1.64);
  scene.add(playerRig.mesh);
  const player = createPlayer(playerRig);
  const input = new Input();
  input.attach(renderer.domElement);
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  const audio = new AudioBus();
  const particles = createParticles(scene);
  const post = createPost(renderer, scene, camera);
  const slash = createPool(bank.slash, 4, 1.5, 1.5, 6, 'center');
  const dust = createPool(bank.dust, 4, 1.1, 1.1, 8, 'feet');
  const impact = createPool(bank.impact, 4, 1.3, 1.3, 6, 'center');
  const flipbooks = [...slash, ...dust, ...impact];
  for (const book of flipbooks) scene.add(book.mesh);

  let meta = loadMeta();
  let plan: RunPlan | null = null;
  let rooms: Live[] = [];
  let index = 0;
  let mode: 'title' | 'play' | 'offer' | 'summary' = 'title';
  let owned: RelicId[] = [];
  let offer: RelicId[] = [];
  let embers = 0;
  let score = 0;
  let combo = 0;
  let comboT = 0;
  let hitCount = 0;
  let trauma = 0;
  let shakeScale = 1;
  let hitstop = 0;
  let pushCd = 0;
  let bloomOn = true;
  let acc = 0;
  let camX = 0;
  let camZ = 6;
  let summarized = false;
  let metaStamp = '';
  const shots: Shot[] = [];
  const buffers: Buffers = { attack: 0, dodge: 0, spin: 0 };
  const groundAim = (): { x: number; z: number } | null => {
    if (performance.now() - input.aimFresh > 1600) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.x = ((input.mx - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((input.my - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const dir = raycaster.ray.direction;
    if (Math.abs(dir.y) < 1e-4) return null;
    const t = -raycaster.ray.origin.y / dir.y;
    if (t < 0) return null;
    return { x: raycaster.ray.origin.x + dir.x * t, z: raycaster.ray.origin.z + dir.z * t };
  };

  const pose = (rig: SpriteRig, x: number, z: number, critter: boolean) => {
    const yaw = lookYaw(x, z, camera.position.x, camera.position.z);
    rig.yaw.value = yaw;
    const frame = facingPose(yaw, camera.position.x, camera.position.z, x, z, critter);
    rig.col.value = frame.col;
    rig.flip.value = frame.flip;
  };

  const paintHud = () => {
    hud.hp(player.hp, player.maxHp);
    hud.embers(embers);
    hud.score(score, combo);
    hud.relics(owned.map((id) => relicById(id).name), synergyNames(owned));
    const live = rooms[index];
    hud.room(live ? `${index + 1}/${rooms.length} ${live.built.plan.kind} · ${live.built.biome.id}` : '—');
    const stamp = JSON.stringify(meta);
    if (stamp !== metaStamp) {
      metaStamp = stamp;
      hud.meta(meta);
    }
    const boss = live?.enemies.find((enemy) => enemy.kind === 'boss' && enemy.alive);
    hud.boss(boss ? boss.hp : 0, boss ? boss.maxHp : 1, !!boss);
  };

  const addScore = (base: number) => {
    const mult = 1 + combo * 0.1;
    score += Math.round(base * mult);
  };

  const burstAt = (x: number, z: number, r: number, g: number, b: number, n: number, speed = 3.4) => {
    particles.burst(x, 0.7, z, r, g, b, n, speed, 1);
  };

  const rigFor = (kind: Kind): SpriteRig => {
    const sheet =
      kind === 'goblin' ? bank.goblin : kind === 'slime' ? bank.slime : kind === 'armor' ? bank.armor : kind === 'wisp' ? bank.wisp : bank.beetle;
    const size =
      kind === 'boss' ? [2.2, 2.25] : kind === 'armor' ? [1.35, 1.75] : kind === 'slime' ? [1.25, 1.0] : kind === 'goblin' ? [1.05, 1.35] : kind === 'wisp' ? [0.95, 1.2] : [1.2, 1.22];
    const rig = createBillboard(sheet, 3, 4, size[0]!, size[1]!);
    scene.add(rig.mesh);
    return rig;
  };

  const spawnEnemy = (live: Live, kind: Kind, x: number, z: number): Enemy => {
    const enemy = makeEnemy(kind, x, z, rigFor(kind), feelBonus.greedHp);
    scene.add(enemy.lane);
    scene.add(enemy.ring);
    live.enemies.push(enemy);
    return enemy;
  };

  const dropEnemies = (live: Live) => {
    for (const enemy of live.enemies) {
      scene.remove(enemy.rig.mesh);
      scene.remove(enemy.lane);
      scene.remove(enemy.ring);
      disposeTree(enemy.rig.mesh);
      disposeTree(enemy.lane);
      disposeTree(enemy.ring);
    }
    live.enemies = [];
  };

  const solidsNow = (live: Live): AABB[] => {
    const list = live.built.solids.slice();
    if (live.built.crate) list.push(box(live.built.crate.x, live.built.crate.z, live.built.crate.half, live.built.crate.half));
    return list;
  };

  const applyRoomLook = (built: BuiltRoom) => {
    const biome = built.biome;
    scene.background = new Color(biome.fog);
    (scene.fog as Fog).color.set(biome.fog);
    hemi.color.set(biome.hemi);
    hemi.groundColor.set(biome.ground);
    hemi.intensity = biome.id === 'garden' ? 1.15 : 0.95;
    sun.color.set(biome.sun);
    sun.intensity = biome.id === 'garden' ? 2.35 : biome.id === 'forge' ? 1.7 : 1.85;
    post.setTint(biome.post[0], biome.post[1], biome.post[2]);
    lamps.forEach((light, i) => {
      const torch = built.torches[i] ?? built.torches[0]!;
      light.color.set(biome.torch);
      light.position.set(torch.x, 1.7, torch.z);
    });
    built.torches.forEach((torch, i) => {
      const slot = SPRITE_LIGHTS.pos[i];
      const col = SPRITE_LIGHTS.col[i];
      if (!slot || !col) return;
      slot.value.set(torch.x, 1.7, torch.z);
      const hex = new Color(biome.torch);
      col.value.set(hex.r * 1.05, hex.g * 1.05, hex.b * 1.05);
    });
  };

  const showOnly = (at: number) => {
    rooms.forEach((live, i) => {
      live.built.group.visible = i === at;
    });
    const live = rooms[at];
    if (!live) return;
    applyRoomLook(live.built);
    if (live.enemies.length === 0) {
      for (const spawn of live.built.spawns) spawnEnemy(live, spawn.kind, spawn.x, spawn.z);
    }
    placePlayer(player, 0, 3.2);
    player.facingZ = -1;
  };

  const clearRooms = () => {
    for (const live of rooms) {
      dropEnemies(live);
      scene.remove(live.built.group);
      disposeTree(live.built.group);
    }
    rooms = [];
    shots.length = 0;
  };

  const beginRun = (daily: boolean) => {
    clearRooms();
    const fromQuery = Number(params.get('seed'));
    const seed = daily ? dailySeed() : Number.isFinite(fromQuery) && fromQuery > 0 ? fromQuery >>> 0 : hashString(`${Date.now()}-${Math.random()}`);
    const label = daily ? dailyLabel() : seed.toString(16).slice(0, 6);
    plan = planRun(seed, daily, label);
    rooms = plan.rooms.map((room) => ({
      built: buildRoom(scene, bank, room, room.kind === 'treasure' && room.foes.length > 0),
      enemies: [],
      opened: false,
      clearing: 0,
    }));
    index = 0;
    owned = [];
    offer = [];
    embers = meta.purse ? 4 : 0;
    score = 0;
    combo = 0;
    comboT = 0;
    hitCount = 0;
    summarized = false;
    player.maxHp = TUNE.playerHp + (meta.heart ? 2 : 0);
    player.hp = player.maxHp;
    player.alive = true;
    applyLoadout(owned, meta);
    mode = 'play';
    hud.title(false);
    hud.offer(null);
    hud.summary(null);
    hud.banner('', false);
    showOnly(0);
    audio.unlock();
    audio.startDrone();
    input.clearHeld();
    paintHud();
    hud.objective(objectiveFor(rooms[0]!));
  };

  const objectiveFor = (live: Live): string => {
    const kind = live.built.plan.kind;
    if (kind === 'puzzle') return 'Shove the crate east onto the plate. Only east counts.';
    if (kind === 'treasure') return live.built.mimic ? 'The chest is breathing. Deal with it, then open it.' : 'Open the chest.';
    if (kind === 'shop') return 'Spend embers, or walk south to leave.';
    if (kind === 'boss') return 'The armored beetle. Dodge the ring, punish the charge.';
    if (kind === 'elite') return 'Living armor. The ring is safe up close.';
    return 'Clear the room.';
  };

  const grant = (id: RelicId) => {
    if (owned.includes(id)) return;
    owned = [...owned, id];
    applyLoadout(owned, meta);
    audio.key();
    burstAt(player.x, player.z, 1, 0.8, 0.3, 16, 2.2);
  };

  const nextRoom = () => {
    const live = rooms[index];
    if (live) dropEnemies(live);
    index += 1;
    if (index >= rooms.length) {
      finish(true);
      return;
    }
    mode = 'play';
    hud.offer(null);
    showOnly(index);
    hud.objective(objectiveFor(rooms[index]!));
    paintHud();
  };

  const openOffer = () => {
    const rng = mulberry32((plan?.seed ?? 1) + index * 97 + owned.length * 13);
    const pool = shuffle(rng, RELICS.map((relic) => relic.id).filter((id) => !owned.includes(id)));
    offer = pool.slice(0, 3);
    mode = 'offer';
    hud.offer(
      offer.map((id) => {
        const relic = relicById(id);
        return { name: relic.name, blurb: relic.blurb, icon: relic.icon };
      }),
    );
    hud.objective('Pick a relic. 4 leaves it and takes a few embers.');
  };

  const finish = (win: boolean) => {
    if (summarized) return;
    summarized = true;
    mode = 'summary';
    const banked = Math.floor(embers * 0.4) + (win ? 8 : 0);
    meta = bankEmbers(meta, banked);
    hud.offer(null);
    hud.objective('R starts another run.');
    hud.summary(
      `${win ? 'The yard is quiet.' : 'Fallen.'}\nScore ${score}\nEmbers banked ${banked} (purse ${meta.embers})\nRelics ${owned.map((id) => relicById(id).name).join(', ') || 'none'}\nSynergies ${synergyNames(owned).join(', ') || 'none'}\nSeed ${plan?.label ?? '—'}${plan?.daily ? ' daily' : ''}\nPress R for another run.`,
    );
    if (win) audio.win();
    else audio.die();
    paintHud();
  };

  const markClear = (live: Live) => {
    if (live.clearing > 0) return;
    live.clearing = 0.45;
    addScore(100);
    audio.door();
    burstAt(0, -1, 1, 0.85, 0.4, 20, 2);
  };

  const hurt = (amount: number, dirX: number, dirZ: number, knock: number) => {
    const dealt = amount + feelBonus.glass;
    const landed = hurtPlayer(player, dealt, dirX, dirZ, knock);
    if (!landed) return;
    if (!player.alive && feelBonus.secondWind > 0) {
      feelBonus.secondWind = 0;
      player.alive = true;
      player.hp = 1;
      player.state = 'hurt';
      audio.roar();
    } else if (!player.alive) {
      audio.die();
    } else audio.hurt();
    trauma = Math.min(1, trauma + TUNE.shakeHurt);
    hitstop = Math.max(hitstop, TUNE.hitstopHurt);
    if (feelBonus.thorns > 0) {
      const live = rooms[index];
      if (live) {
        for (const enemy of live.enemies) {
          if (!enemy.alive) continue;
          if (Math.hypot(enemy.x - player.x, enemy.z - player.z) > 2.3) continue;
          strikeEnemy(enemy, feelBonus.thorns, enemy.x - player.x, enemy.z - player.z);
          burstAt(enemy.x, enemy.z, 0.4, 0.9, 0.3, 6, 2);
        }
      }
    }
    combo = 0;
  };

  const onStrike = (enemy: Enemy, result: 'hit' | 'kill' | 'no', dirX: number, dirZ: number) => {
    if (result === 'no') return;
    hitCount += 1;
    combo += 1;
    comboT = 1.7;
    addScore(result === 'kill' ? 50 : 10);
    const magic = enemy.kind === 'wisp';
    burstAt(enemy.x, enemy.z, magic ? 0.5 : 1, magic ? 0.8 : 0.75, magic ? 1 : 0.35, result === 'kill' ? 18 : 8, result === 'kill' ? 4.2 : 2.6);
    spawn(impact, enemy.x, 0.8, enemy.z, 0.28);
    audio.hit();
    trauma = Math.min(1, trauma + (result === 'kill' ? TUNE.shakeKill : TUNE.shakeHit));
    hitstop = Math.max(hitstop, result === 'kill' ? TUNE.hitstopKill : TUNE.hitstopLight);
    embers += Math.round((result === 'kill' ? (enemy.kind === 'boss' ? 8 : 2) : 0) * feelBonus.emberGain);
    void dirX;
    void dirZ;
    if (enemy.kind === 'boss' && result === 'kill') {
      const live = rooms[index];
      if (live?.built.chest && live.built.chestOpen) {
        live.built.chest.mesh.visible = false;
        live.built.chestOpen.mesh.visible = true;
        live.opened = true;
      }
    }
  };

  const step = (dt: number) => {
    const edges = input.edges();
    if (edges.grade) {
      const at = GRADES.indexOf(post.grade());
      post.apply(GRADES[(at + 1) % GRADES.length]!);
      hud.grade(GRADE_LABEL[post.grade()]);
    }
    if (edges.shake) shakeScale = shakeScale > 0.5 ? 0.15 : 1;
    if (edges.bloom) {
      bloomOn = !bloomOn;
      post.setBloom(bloomOn);
    }
    if (edges.restart && mode !== 'title') {
      beginRun(false);
      input.endFrame();
      return;
    }
    if (mode === 'title') {
      if (edges.daily) beginRun(true);
      else if (edges.start && !edges.grade && !edges.shake) beginRun(false);
      input.endFrame();
      return;
    }
    if (mode === 'summary') {
      input.endFrame();
      return;
    }
    if (mode === 'offer') {
      const choice = edges.choose || (edges.confirm ? 1 : 0);
      if (choice) pick(choice);
      input.endFrame();
      return;
    }

    const live = rooms[index];
    if (!live || !player.alive) {
      if (!player.alive) {
        player.stateT += dt;
        if (player.stateT > 0.55) finish(false);
      }
      input.endFrame();
      return;
    }

    if (edges.attack) buffers.attack = TUNE.buffer;
    if (edges.dodge) buffers.dodge = TUNE.buffer;
    if (edges.spin) buffers.spin = TUNE.buffer;
    const wish = input.wish();
    const aim = groundAim();
    comboT = Math.max(0, comboT - dt);
    if (comboT === 0) combo = 0;
    pushCd = Math.max(0, pushCd - dt);

    if (hitstop > 0) {
      hitstop -= dt;
      input.endFrame();
      return;
    }

    const solids = solidsNow(live);
    updatePlayer(player, dt, wish.x, wish.z, aim, buffers, solids, true);
    if (player.cue === 'swing') {
      audio.swing();
      spawn(slash, player.x + player.facingX * 0.7, 0.9, player.z + player.facingZ * 0.7, 0.22, player.facingX);
    }
    if (player.cue === 'spin') audio.spin();
    if (player.cue === 'dodge') {
      audio.dodge();
      spawn(dust, player.x, 0.2, player.z, 0.28);
    }

    if (live.built.crate && pushCd <= 0 && wish.x > 0.65 && Math.abs(wish.z) < 0.4) {
      const crate = live.built.crate;
      const dist = Math.hypot(player.x - crate.x, player.z - crate.z);
      if (dist < player.r + crate.half + 0.2 && crate.x < (live.built.plate?.x ?? 3) - 0.15) {
        crate.x = Math.min(crate.x + TUNE.pushStep, live.built.plate?.x ?? crate.x + TUNE.pushStep);
        crate.mesh.position.x = crate.x;
        pushCd = 0.28;
        audio.push();
        spawn(dust, crate.x, 0.2, crate.z, 0.3);
      }
    }

    for (const enemy of live.enemies) {
      updateEnemy(enemy, dt, player.x, player.z, solids);
      enemy.rig.mesh.position.set(enemy.x, 0, enemy.z);
      if (enemy.cue === 'shot') {
        shots.push({
          x: enemy.x + enemy.aimX * 0.4,
          z: enemy.z + enemy.aimZ * 0.4,
          vx: enemy.aimX * 7,
          vz: enemy.aimZ * 7,
          life: 1.5,
          dmg: 1,
          magic: enemy.kind === 'wisp',
          trail: 0,
        });
      }
      if (enemy.cue === 'impact') {
        const ix = enemy.tele === 'slam' ? enemy.x : enemy.landX;
        const iz = enemy.tele === 'slam' ? enemy.z : enemy.landZ;
        const dist = Math.hypot(player.x - ix, player.z - iz);
        if (dist <= enemy.impactR && dist >= enemy.impactInner) {
          const dx = player.x - ix || 0.01;
          const dz = player.z - iz || 0.01;
          const len = Math.hypot(dx, dz);
          hurt(enemy.kind === 'boss' && enemy.tele === 'slam' ? 2 : 1, dx / len, dz / len, 7);
        }
        trauma = Math.min(1, trauma + TUNE.shakeSlam * 0.5);
        burstAt(ix, iz, 1, 0.45, 0.2, 12, 3);
        audio.roar();
      }
      if (enemy.cue === 'summon') {
        spawnEnemy(live, 'wisp', enemy.x + 1.8, enemy.z + 0.4);
        spawnEnemy(live, 'wisp', enemy.x - 1.8, enemy.z + 0.4);
        audio.roar();
      }
      if (enemy.cue === 'die') {
        enemy.rig.dissolve.value = 0.02;
        burstAt(enemy.x, enemy.z, 0.9, 0.55, 0.3, 22, 4);
      }
      const charging = enemy.state === 'charge' && (enemy.kind === 'beetle' || enemy.kind === 'armor' || enemy.kind === 'boss');
      if (charging && enemy.touchCd <= 0 && Math.hypot(enemy.x - player.x, enemy.z - player.z) < enemy.r + player.r) {
        enemy.touchCd = 0.5;
        const dx = player.x - enemy.x || 0.01;
        const dz = player.z - enemy.z || 0.01;
        const len = Math.hypot(dx, dz);
        hurt(enemy.kind === 'boss' ? 2 : 1, dx / len, dz / len, 8);
      }
    }

    if (player.attack) {
      let damage = player.attack.damage;
      if (feelBonus.critEvery > 0 && (hitCount + 1) % feelBonus.critEvery === 0) damage += 2;
      for (const enemy of live.enemies) {
        if (!enemy.alive || player.hitIds.has(enemy.id)) continue;
        if (!coneHit(player.attack, enemy.x, enemy.z, enemy.r)) continue;
        player.hitIds.add(enemy.id);
        const result = strikeEnemy(enemy, damage, player.facingX, player.facingZ);
        onStrike(enemy, result, player.facingX, player.facingZ);
      }
    }

    for (const shot of shots) {
      shot.life -= dt;
      shot.x += shot.vx * dt;
      shot.z += shot.vz * dt;
      shot.trail -= dt;
      if (shot.trail <= 0) {
        shot.trail = 0.05;
        burstAt(shot.x, shot.z, shot.magic ? 0.45 : 0.55, shot.magic ? 0.9 : 1, shot.magic ? 1 : 0.35, 1, 0.4);
      }
      if (Math.hypot(shot.x - player.x, shot.z - player.z) < player.r + 0.28) {
        shot.life = 0;
        const dx = player.x - shot.x || 0.01;
        const dz = player.z - shot.z || 0.01;
        const len = Math.hypot(dx, dz);
        hurt(shot.dmg, dx / len, dz / len, 5);
      }
    }
    for (let i = shots.length - 1; i >= 0; i--) if (shots[i]!.life <= 0) shots.splice(i, 1);

    if (live.built.plan.kind === 'shop' && edges.confirm) {
      let slot: (typeof live.built.shop)[number] | null = null;
      let best = 1.5;
      for (const cand of live.built.shop) {
        if (cand.sold) continue;
        const d = Math.hypot(player.x - cand.x, player.z - cand.z);
        if (d <= best) {
          best = d;
          slot = cand;
        }
      }
      const price = slot ? Math.max(1, slot.price - feelBonus.shopCut) : 0;
      if (slot && embers >= price) {
        embers -= price;
        slot.sold = true;
        slot.mesh.mesh.visible = false;
        if (slot.relic) {
          const rng = mulberry32(plan!.seed + embers * 17 + index);
          const left = RELICS.map((relic) => relic.id).filter((id) => !owned.includes(id));
          const pickId = left[Math.floor(rng() * left.length)];
          if (pickId) grant(pickId);
          else player.hp = Math.min(player.maxHp, player.hp + 2);
        } else player.hp = Math.min(player.maxHp, player.hp + 2);
        audio.key();
      }
    }

    if (live.built.chest && !live.opened && live.built.plan.kind === 'treasure') {
      const foesUp = live.enemies.some((enemy) => enemy.alive);
      const near = Math.hypot(player.x - live.built.chest.mesh.position.x, player.z - live.built.chest.mesh.position.z) < 1.35;
      if (!foesUp && (live.built.mimic || near)) {
        live.opened = true;
        live.built.chest.mesh.visible = false;
        if (live.built.chestOpen) live.built.chestOpen.mesh.visible = true;
        embers += Math.round(8 * feelBonus.emberGain);
        burstAt(0, -2.2, 1, 0.85, 0.3, 18, 2.4);
        audio.key();
      }
    }

    const kind = live.built.plan.kind;
    const foesDead = live.enemies.length > 0 && live.enemies.every((enemy) => !enemy.alive);
    if (kind === 'combat' || kind === 'elite' || kind === 'boss') {
      if (foesDead) markClear(live);
    } else if (kind === 'puzzle' && live.built.crate && live.built.plate) {
      if (Math.hypot(live.built.crate.x - live.built.plate.x, live.built.crate.z - live.built.plate.z) < 0.7) markClear(live);
    } else if (kind === 'treasure' && live.opened) markClear(live);
    else if (kind === 'shop' && player.z > 5.45) markClear(live);

    if (live.clearing > 0) {
      live.clearing -= dt;
      if (live.clearing <= 0) {
        if (kind === 'boss') finish(true);
        else openOffer();
      }
    }
    if (!player.alive) player.stateT += dt;
    input.endFrame();
  };

  const pick = (choice: number) => {
    if (mode !== 'offer') return;
    if (choice === 4 || choice > offer.length) {
      embers += 4;
      audio.push();
    } else {
      const id = offer[choice - 1];
      if (id) grant(id);
    }
    hud.offer(null);
    nextRoom();
  };

  /** `dt` is the real (clamped) frame time in seconds, so effects last the same on 30, 60 and 144 Hz. */
  const render = (dt: number) => {
    const live = rooms[index];
    trauma = Math.max(0, trauma - 1.65 * dt);
    const mag = trauma * trauma * shakeScale;
    const shakeX = Math.sin(performance.now() * 0.07) * mag * 0.35;
    const shakeZ = Math.cos(performance.now() * 0.06) * mag * 0.35;
    const focusX = player.x + player.facingX * 0.4;
    const focusZ = player.z + player.facingZ * 0.4;
    camX = MathUtils.damp(camX, focusX, TUNE.camDamp, dt);
    camZ = MathUtils.damp(camZ, focusZ, TUNE.camDamp, dt);
    camera.position.set(camX + shakeX, TUNE.camHeight, camZ + TUNE.camBack + shakeZ);
    camera.lookAt(camX, TUNE.camPitchLook, camZ);
    sun.position.set(camX + 6, 14, camZ + 4);
    sun.target.position.set(camX, 0, camZ);
    pose(playerRig, player.x, player.z, false);
    playerRig.mesh.position.set(player.x, 0, player.z);
    decayFlash(playerRig, dt);
    if (live) {
      for (const enemy of live.enemies) {
        pose(enemy.rig, enemy.x, enemy.z, true);
        decayFlash(enemy.rig, dt);
        if (!enemy.alive) {
          // 1.2 per second matches the old +0.02 per frame at 60 fps.
          enemy.rig.dissolve.value = Math.min(1.2, enemy.rig.dissolve.value + 1.2 * dt);
          if (enemy.rig.dissolve.value > 1) enemy.rig.mesh.visible = false;
        }
        enemy.rig.mesh.position.set(enemy.x, 0, enemy.z);
      }
      for (const glow of live.built.lootGlow) {
        pose(glow, glow.mesh.position.x, glow.mesh.position.z, true);
        glow.yaw.value = lookYaw(glow.mesh.position.x, glow.mesh.position.z, camera.position.x, camera.position.z);
      }
      if (live.built.chestOpen?.mesh.visible) {
        pose(live.built.chestOpen, live.built.chestOpen.mesh.position.x, live.built.chestOpen.mesh.position.z, true);
      }
    }
    updateFlipbooks(flipbooks, dt, camera.position.x, camera.position.z);
    particles.update(dt);
    paintHud();
    hud.backend(`${backend}${bloomOn ? '' : ' · bloom off'}`);
    try {
      post.pipeline.render();
    } catch (err) {
      if (bloomOn) {
        bloomOn = false;
        post.setBloom(false);
        console.warn('[pixel-knight] bloom disabled after a render error', err);
      }
      renderer.render(scene, camera);
    }
  };

  let last = performance.now();
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const frame = Math.min(0.05, (now - last) / 1000);
    last = now;
    acc += frame;
    let steps = 0;
    while (acc >= TUNE.step && steps < 5) {
      step(TUNE.step);
      acc -= TUNE.step;
      steps += 1;
    }
    render(frame);
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  hud.grade(GRADE_LABEL.crt);
  hud.ready(`Daily ${dailyLabel()} · any key, or D for the daily seed`);
  hud.objective('A short run. Six rooms. The relics change the next fight.');
  paintHud();

  const api: Game = {
    start: (daily = false) => beginRun(daily),
    restart: () => beginRun(false),
    cycleGrade: () => {
      const at = GRADES.indexOf(post.grade());
      post.apply(GRADES[(at + 1) % GRADES.length]!);
      hud.grade(GRADE_LABEL[post.grade()]);
    },
    pick,
    buy: (id) => {
      meta = buyUnlock(meta, id);
      paintHud();
    },
    backend,
  };

  if (import.meta.env.DEV) {
    const dev = {
      mend: () => {
        player.hp = player.maxHp;
        player.alive = true;
        if (player.state === 'dead') player.state = 'idle';
      },
      snap: () => ({
        mode,
        backend,
        seed: plan?.seed ?? 0,
        label: plan?.label ?? '',
        daily: plan?.daily ?? false,
        room: index,
        kind: rooms[index]?.built.plan.kind ?? '',
        biome: rooms[index]?.built.biome.id ?? '',
        x: player.x,
        z: player.z,
        hp: player.hp,
        maxHp: player.maxHp,
        alive: player.alive,
        embers,
        score,
        combo,
        relics: owned.slice(),
        synergies: synergyNames(owned),
        meta,
        enemies: (rooms[index]?.enemies ?? []).map((enemy) => ({
          kind: enemy.kind,
          hp: enemy.hp,
          state: enemy.state,
          tele: enemy.tele,
          alive: enemy.alive,
          x: enemy.x,
          z: enemy.z,
        })),
        crate: rooms[index]?.built.crate ? { x: rooms[index]!.built.crate!.x, z: rooms[index]!.built.crate!.z } : null,
        plate: rooms[index]?.built.plate ? { x: rooms[index]!.built.plate!.x, z: rooms[index]!.built.plate!.z } : null,
        bloom: bloomOn,
      }),
    };
    (window as unknown as { __pk: typeof dev }).__pk = dev;
  }
  return api;
}
