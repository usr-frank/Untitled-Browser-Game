import * as THREE from 'three/webgpu';
import { LAYER_WATER, LAYER_WRAITH, PLAYER_HP, SIM_STEP, SPAWN } from './config';
import { AudioBus } from './audio';
import { CameraRig } from './cameraRig';
import { Feel } from './feel';
import { Hud } from './hud';
import { Input } from './input';
import { Foe } from './enemies';
import { Player } from './player';
import { LightPuzzle } from './puzzle';
import { CRYSTALS } from './puzzleMath';
import { Post } from './post';
import { buildTemple, setSsrAmount, type Temple } from './world';
import type { AABB } from './collision';

const TITLE = `<p class="kicker">Proposal D · not a locked direction</p><h1>Glass Tide</h1><p>A water temple with a mirror floor. Aim the beams at the crystals. Wraiths show only in the reflection.</p>`;

type Phase = 'title' | 'play' | 'dead' | 'won';

export class Game {
  readonly backend: string;
  private readonly renderer: THREE.WebGPURenderer;
  private readonly scene = new THREE.Scene();
  private readonly rig: CameraRig;
  private readonly input = new Input();
  private readonly audio = new AudioBus();
  private readonly feel = new Feel();
  private readonly hud = new Hud();
  private readonly post: Post;
  private readonly temple: Temple;
  private readonly puzzle: LightPuzzle;
  private readonly player: Player;
  private readonly foes: Foe[];
  private readonly withGate: AABB[];
  private readonly sparks: Sparks;
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.2);
  private readonly aimPoint = new THREE.Vector3();
  private readonly project = new THREE.Vector3();
  private phase: Phase = 'title';
  private startedAt = performance.now();
  private last = -1;
  private acc = 0;
  private hurtFlash = 0;
  private heard = false;
  private shakeFull = true;

  constructor(renderer: THREE.WebGPURenderer, backend: string) {
    this.renderer = renderer;
    this.backend = backend;
    this.rig = new CameraRig(window.innerWidth / window.innerHeight);
    this.rig.camera.layers.enable(LAYER_WATER);
    this.temple = buildTemple(this.scene);
    this.puzzle = new LightPuzzle(this.temple.view);
    this.withGate = [...this.temple.staticBoxes, this.temple.gateBox];
    this.player = new Player(SPAWN.x, SPAWN.z);
    this.scene.add(this.player.root);
    this.foes = [
      new Foe('wraith', 'Sea wraith', -6.4, 1.1),
      new Foe('wraith', 'Sea wraith', 6.5, -1.6),
      new Foe('warden', 'Tide Warden', 0.2, 16.4),
    ];
    for (const foe of this.foes) this.scene.add(foe.root);
    this.sparks = new Sparks(this.scene);
    this.post = new Post(renderer, this.scene, this.rig.camera);
    this.rig.snap(SPAWN.x, SPAWN.z);
    this.armReflection();
    this.hud.onToggle = (id) => this.toggle(id);
    this.hud.show();
    window.addEventListener('resize', () => this.resize());
  }

  frame(now: number): void {
    if (this.last < 0) {
      this.last = now;
      this.startedAt = now;
      this.present(0, now / 1000);
      this.draw();
      return;
    }
    // Keep the sim near real time when a frame stalls. The render is the slow part.
    const dt = Math.min(0.4, (now - this.last) / 1000);
    this.last = now;
    this.readEdges();
    const axis = this.input.moveAxis();
    if (!this.heard && (axis.x !== 0 || axis.y !== 0 || this.input.peekAttack(now, 250) || this.input.peekDodge(now, 250))) {
      this.heard = true;
      this.audio.unlock();
    }
    if (this.phase === 'title' && (axis.x !== 0 || axis.y !== 0 || now - this.startedAt > 6500)) this.phase = 'play';

    this.acc = Math.min(this.acc + dt, SIM_STEP * 24);
    let steps = 0;
    const aim = this.readAim();
    while (this.acc >= SIM_STEP && steps < 24) {
      if (this.feel.hitstop > 0) this.feel.hitstop -= SIM_STEP;
      else this.simulate(SIM_STEP, now, aim);
      this.acc -= SIM_STEP;
      steps += 1;
    }
    this.feel.decay(dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    this.sparks.update(dt);
    this.present(dt, now / 1000);
    this.armReflection();
    this.draw();
    this.publish();
  }

  private draw(): void {
    this.post.render();
  }

  private toggle(id: 'ssr' | 'traa' | 'grade' | 'shake'): void {
    if (id === 'shake') {
      this.shakeFull = !this.shakeFull;
      this.feel.shakeScale = this.shakeFull ? 1 : 0.15;
      return;
    }
    if (id === 'ssr') {
      this.post.setSsr(!this.post.ssrEnabled);
      setSsrAmount(this.temple, this.post.ssrEnabled);
    } else if (id === 'traa') {
      this.post.setTraa(!this.post.traaEnabled);
    } else if (id === 'grade') {
      this.post.setGrade(!this.post.gradeOn);
    }
  }

  private readEdges(): void {
    if (this.input.consumeEdge('Digit1')) this.toggle('ssr');
    if (this.input.consumeEdge('Digit2')) this.toggle('traa');
    if (this.input.consumeEdge('Digit3')) this.toggle('shake');
    if (this.input.consumeEdge('Digit4')) this.toggle('grade');
    if (this.input.consumeEdge('KeyR')) this.restart();
    if (!this.player.alive) return;
    const near = this.puzzle.nearest(this.player.x, this.player.z);
    if (near === null) return;
    if (this.input.consumeEdge('KeyE')) this.puzzle.rotate(near, 1);
    if (this.input.consumeEdge('KeyQ')) this.puzzle.rotate(near, -1);
  }

  private restart(): void {
    this.player.reset(SPAWN.x, SPAWN.z);
    this.foes[0].reset(-6.4, 1.1);
    this.foes[1].reset(6.5, -1.6);
    this.foes[2].reset(0.2, 16.4);
    this.puzzle.reset();
    this.feel.hitstop = 0;
    this.feel.trauma = 0;
    this.hurtFlash = 0;
    this.phase = 'play';
    const altarMat = this.temple.altar.material as THREE.MeshStandardMaterial;
    altarMat.emissive.set('#3a2a10');
    altarMat.emissiveIntensity = 0.25;
    this.temple.altarLight.color.set('#e2b15c');
    this.temple.altarLight.intensity = 1.2;
    this.rig.snap(SPAWN.x, SPAWN.z);
  }

  private boxes(): readonly AABB[] {
    return this.puzzle.blocking ? this.withGate : this.temple.staticBoxes;
  }

  private readAim(): number | null {
    const ndc = this.input.ndc();
    this.ndc.set(ndc.x, ndc.y);
    this.raycaster.setFromCamera(this.ndc, this.rig.camera);
    const hit = this.raycaster.ray.intersectPlane(this.aimPlane, this.aimPoint);
    if (!hit) return null;
    return Math.atan2(hit.x - this.player.x, hit.z - this.player.z);
  }

  private simulate(dt: number, now: number, aim: number | null): void {
    if (this.phase === 'dead') {
      this.player.update(dt, this.input, aim, this.boxes(), this.temple.circles, now);
      return;
    }
    const action = this.player.update(dt, this.input, aim, this.boxes(), this.temple.circles, now);
    if (action.swung) this.audio.swing();
    if (action.dodged) this.audio.dodge();

    const attack = this.player.attackHit();
    if (attack) {
      for (const foe of this.foes) {
        if (!foe.alive) continue;
        const dist = Math.hypot(attack.x - foe.x, attack.z - foe.z);
        if (dist > attack.r + foe.radius) continue;
        if (!this.player.claimHit(foeIndex(this.foes, foe))) continue;
        const killed = foe.damage(attack.dmg, this.player.x, this.player.z, attack.heavy);
        this.audio.hit(attack.heavy || killed);
        this.feel.addHitstop(killed ? 140 : attack.heavy ? 105 : 64);
        this.feel.addTrauma(killed ? 0.5 : attack.heavy ? 0.38 : 0.24);
        this.sparks.burst(foe.x, 1.1, foe.z, killed ? 0xd8fff8 : 0xffe1a2);
        this.floater(foe.x, foe.z, String(attack.dmg), 'hit');
        if (killed && foe.kind === 'warden') this.win();
      }
    }

    const target = {
      x: this.player.x,
      z: this.player.z,
      radius: this.player.radius,
      alive: this.player.alive,
      invulnerable: this.player.invulnerable,
    };
    for (const foe of this.foes) {
      const events = foe.update(dt, target, this.boxes(), this.temple.circles, !this.puzzle.blocking);
      for (const event of events) {
        if (event.type === 'telegraph') this.audio.telegraph(event.slam);
        else if (event.type === 'roar') {
          this.audio.roar();
          this.feel.addTrauma(0.22);
        } else if (event.type === 'hit') {
          const applied = this.player.hurt(event.dmg, event.x, event.z);
          if (!applied) continue;
          this.hurtFlash = 0.16;
          this.feel.addHitstop(event.heavy ? 120 : 80);
          this.feel.addTrauma(event.heavy ? 0.62 : 0.48);
          this.audio.hurt();
          this.floater(this.player.x, this.player.z, `-${event.dmg}`, 'hurt');
          if (!this.player.alive && this.phase !== 'won') {
            this.phase = 'dead';
            this.audio.die();
          }
        }
      }
    }

    const puzzle = this.puzzle.update(dt);
    for (const id of puzzle.newlyLit) {
      this.audio.crystal();
      const crystal = CRYSTALS.find((entry) => entry.id === id);
      if (crystal) this.sparks.burst(crystal.x, 1.3, crystal.z, 0xc8fff6);
    }
    if (puzzle.gateJustOpened) {
      this.audio.gate();
      this.feel.addTrauma(0.2);
    }
  }

  private win(): void {
    if (this.phase === 'won') return;
    this.phase = 'won';
    this.audio.win();
    this.feel.addHitstop(160);
    this.feel.addTrauma(0.45);
    const altarMat = this.temple.altar.material as THREE.MeshStandardMaterial;
    altarMat.emissive.set('#d8fff8');
    altarMat.emissiveIntensity = 2.4;
    this.temple.altarLight.color.set('#bffff6');
    this.temple.altarLight.intensity = 8;
  }

  private present(dt: number, time: number): void {
    const alpha = SIM_STEP > 0 ? this.acc / SIM_STEP : 1;
    this.player.sync(alpha, dt, this.scene);
    for (const foe of this.foes) foe.sync(alpha, time);
    const near = this.puzzle.nearest(this.player.x, this.player.z);
    this.viewPivots(near);
    this.rig.update(dt, this.player.x, this.player.z, this.player.facingDisplay, this.feel, time);
    const warden = this.foes[2];
    const inArena = this.player.z > 9;
    this.hud.render({
      hp: this.player.hp,
      maxHp: PLAYER_HP,
      objective: this.objective(),
      hint: near !== null && this.player.alive ? 'Q / E turns the nearest mirror' : 'WASD move · mouse aim · click or J attack · Space dodge · R restart',
      backend: this.backend,
      ssr: this.post.ssrEnabled,
      traa: this.post.traaEnabled,
      grade: this.post.gradeOn,
      shake: this.shakeFull,
      crystals: this.puzzle.litCount,
      crystalMax: CRYSTALS.length,
      bossName: warden.name,
      bossHp: warden.hp,
      bossMax: warden.maxHp,
      bossVisible: inArena && this.phase !== 'title',
      card: this.card(),
      hurt: this.hurtFlash > 0,
    });
  }

  private viewPivots(near: number | null): void {
    this.temple.view.pivots.forEach((pivot, index) => {
      const glass = pivot.children[1] as THREE.Mesh | undefined;
      const mat = glass?.material as THREE.MeshStandardMaterial | undefined;
      if (!mat) return;
      mat.emissiveIntensity = index === near ? 0.9 : 0.25;
    });
  }

  private objective(): string {
    if (this.phase === 'dead') return 'You sank';
    if (this.phase === 'won') return 'The tide stills';
    if (!this.puzzle.solved) {
      return this.player.z < -11.2 ? 'Step into the basin. Watch the water.' : 'Light both crystals';
    }
    if (this.puzzle.blocking) return 'The gate is opening';
    if (this.foes[2].alive) return 'Cross the gate. The Tide Warden is in the water.';
    return 'The basin is quiet';
  }

  private card(): string {
    if (this.phase === 'title') return TITLE;
    if (this.phase === 'dead') return '<h1>The tide takes you</h1><p>Press R to surface.</p>';
    if (this.phase === 'won') return '<h1>The tide stills</h1><p>Proposal complete. Press R to walk it again.</p>';
    return '';
  }

  private floater(x: number, z: number, text: string, kind: 'hit' | 'hurt'): void {
    this.project.set(x, 1.7, z).project(this.rig.camera);
    if (this.project.z > 1) return;
    const sx = (this.project.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-this.project.y * 0.5 + 0.5) * window.innerHeight;
    this.hud.floater(sx, sy, text, kind);
  }

  private armReflection(): void {
    const virt = this.temple.mirror.reflector.getVirtualCamera(this.rig.camera);
    virt.layers.disable(LAYER_WATER);
    virt.layers.enable(LAYER_WRAITH);
  }

  private resize(): void {
    this.rig.camera.aspect = window.innerWidth / window.innerHeight;
    this.rig.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  private publish(): void {
    window.__glassTide = {
      backend: this.backend,
      ssr: this.post.ssrEnabled,
      traa: this.post.traaEnabled,
      grade: this.post.gradeOn,
      hp: this.player.hp,
      x: this.player.x,
      z: this.player.z,
      mode: this.player.mode,
      facing: Math.round((this.player.facing * 180) / Math.PI),
      crystals: this.puzzle.litCount,
      mirrors: this.puzzle.mirrors.map((mirror) => Math.round((mirror.yaw * 180) / Math.PI)),
      gate: !this.puzzle.blocking,
      phase: this.phase,
      foes: this.foes.map((foe) => ({ name: foe.name, hp: foe.hp, state: foe.state, x: foe.x, z: foe.z })),
    };
  }
}

function foeIndex(foes: readonly Foe[], foe: Foe): number {
  return foes.indexOf(foe);
}

class Sparks {
  private readonly pool: { mesh: THREE.Mesh; v: THREE.Vector3; life: number }[] = [];

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < 32; i++) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 6, 5),
        new THREE.MeshBasicMaterial({ color: 0xffe1a2, transparent: true, depthWrite: false, toneMapped: false }),
      );
      mesh.visible = false;
      scene.add(mesh);
      this.pool.push({ mesh, v: new THREE.Vector3(), life: 0 });
    }
  }

  burst(x: number, y: number, z: number, hex: number): void {
    let spawned = 0;
    for (const spark of this.pool) {
      if (spark.life > 0 || spawned >= 7) continue;
      spark.life = 0.38;
      spark.mesh.visible = true;
      spark.mesh.position.set(x, y, z);
      (spark.mesh.material as THREE.MeshBasicMaterial).color.setHex(hex);
      (spark.mesh.material as THREE.MeshBasicMaterial).opacity = 1;
      spark.v.set((Math.random() - 0.5) * 5, 1.5 + Math.random() * 3.2, (Math.random() - 0.5) * 5);
      spawned += 1;
    }
  }

  update(dt: number): void {
    for (const spark of this.pool) {
      if (spark.life <= 0) continue;
      spark.life -= dt;
      spark.v.y -= 9 * dt;
      spark.mesh.position.addScaledVector(spark.v, dt);
      (spark.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, spark.life * 2.6);
      if (spark.life <= 0) spark.mesh.visible = false;
    }
  }
}

declare global {
  interface Window {
    __glassTide?: {
      backend: string;
      ssr: boolean;
      traa: boolean;
      grade: boolean;
      hp: number;
      x: number;
      z: number;
      mode: string;
      facing: number;
      crystals: number;
      mirrors: number[];
      gate: boolean;
      phase: string;
      foes: { name: string; hp: number; state: string; x: number; z: number }[];
    };
  }
}
