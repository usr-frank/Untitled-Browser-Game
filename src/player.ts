import * as THREE from 'three/webgpu';
import { color, mix, uniform } from 'three/tsl';
import { ATTACK_BUFFER_MS, DODGE_BUFFER_MS, PLAYER_HP, PLAYER_RADIUS, PLAYER_SPEED } from './config';
import { dampAngle, knock, moveCircle, type AABB, type Circle } from './collision';
import type { Input } from './input';

const SWINGS = [
  { dur: 0.36, a0: 0.12, a1: 0.24, dmg: 34, heavy: false, reach: 0.95, radius: 0.8 },
  { dur: 0.36, a0: 0.11, a1: 0.23, dmg: 34, heavy: false, reach: 1.02, radius: 0.82 },
  { dur: 0.46, a0: 0.15, a1: 0.3, dmg: 56, heavy: true, reach: 1.18, radius: 1.08 },
];

export type AttackHit = { x: number; z: number; r: number; dmg: number; heavy: boolean };

export class Player {
  x: number;
  z: number;
  px: number;
  pz: number;
  facing = 0;
  facingDisplay = 0;
  hp = PLAYER_HP;
  mode: 'idle' | 'swing' | 'dodge' | 'flinch' | 'dead' = 'idle';
  modeT = 0;
  swing = 0;
  private comboTimer = 1;
  private dodgeCd = 0;
  private kx = 0;
  private kz = 0;
  private readonly hitIds = new Set<number>();
  private dodgeX = 0;
  private dodgeZ = 1;
  private ghostT = 0;
  readonly radius = PLAYER_RADIUS;
  readonly root = new THREE.Group();
  private readonly sword: THREE.Group;
  private readonly flash = uniform(0);
  private readonly ghosts: { mesh: THREE.Mesh; life: number }[] = [];

  constructor(x: number, z: number) {
    this.x = this.px = x;
    this.z = this.pz = z;
    const bodyMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0.08 });
    bodyMat.colorNode = mix(color(new THREE.Color('#1f6f78')), color(new THREE.Color('#ffffff')), this.flash);
    const skin = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color('#f0d2b4'), roughness: 0.6 });
    const gold = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color('#e2b15c'), roughness: 0.28, metalness: 1 });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.58, 5, 10), bodyMat);
    body.position.y = 0.78;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), skin);
    head.position.y = 1.38;
    head.castShadow = true;
    const sash = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 6, 14), gold);
    sash.rotation.x = Math.PI / 2;
    sash.position.y = 0.7;
    sash.castShadow = true;
    this.sword = new THREE.Group();
    this.sword.position.y = 0.92;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.92), gold);
    blade.position.z = 0.52;
    blade.castShadow = true;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.08), gold);
    guard.position.z = 0.08;
    this.sword.add(blade, guard);
    this.root.add(body, head, sash, this.sword);

    const ghostMat = new THREE.MeshBasicMaterial({ color: 0x9ee7e4, transparent: true, opacity: 0.35, depthWrite: false });
    for (let i = 0; i < 3; i++) {
      const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.58, 4, 8), ghostMat.clone());
      mesh.visible = false;
      mesh.position.y = 0.78;
      this.ghosts.push({ mesh, life: 0 });
    }
    this.root.position.set(x, 0.18, z);
  }

  get alive(): boolean {
    return this.mode !== 'dead';
  }

  get invulnerable(): boolean {
    if (this.mode === 'dead') return true;
    if (this.mode === 'dodge' && this.modeT < 0.2) return true;
    if (this.mode === 'flinch' && this.modeT < 0.16) return true;
    return false;
  }

  reset(x: number, z: number): void {
    this.x = this.px = x;
    this.z = this.pz = z;
    this.hp = PLAYER_HP;
    this.mode = 'idle';
    this.modeT = 0;
    this.swing = 0;
    this.comboTimer = 1;
    this.dodgeCd = 0;
    this.kx = this.kz = 0;
    this.hitIds.clear();
    this.flash.value = 0;
    this.root.position.y = 0.18;
    for (const ghost of this.ghosts) {
      ghost.life = 0;
      ghost.mesh.visible = false;
    }
  }

  claimHit(id: number): boolean {
    if (this.hitIds.has(id)) return false;
    this.hitIds.add(id);
    return true;
  }

  /** World-space hit circle during active frames, otherwise null. */
  attackHit(): AttackHit | null {
    if (this.mode !== 'swing') return null;
    const sw = SWINGS[this.swing];
    if (this.modeT < sw.a0 || this.modeT > sw.a1) return null;
    return {
      x: this.x + Math.sin(this.facing) * sw.reach,
      z: this.z + Math.cos(this.facing) * sw.reach,
      r: sw.radius,
      dmg: sw.dmg,
      heavy: sw.heavy,
    };
  }

  hurt(amount: number, fromX: number, fromZ: number): boolean {
    if (!this.alive || this.invulnerable) return false;
    this.hp = Math.max(0, this.hp - amount);
    const push = knock(fromX, fromZ, this.x, this.z, amount > 1 ? 8.5 : 6.2);
    this.kx = push.x;
    this.kz = push.z;
    this.flash.value = 1;
    if (this.hp <= 0) {
      this.mode = 'dead';
      this.modeT = 0;
      return true;
    }
    this.mode = 'flinch';
    this.modeT = 0;
    this.hitIds.clear();
    return true;
  }

  update(
    dt: number,
    input: Input,
    aim: number | null,
    boxes: readonly AABB[],
    circles: readonly Circle[],
    now: number,
  ): { swung: boolean; dodged: boolean } {
    let swung = false;
    let dodged = false;
    this.px = this.x;
    this.pz = this.z;
    this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    this.flash.value = Math.max(0, this.flash.value - dt * 6);
    if (!this.alive) {
      this.root.position.y = Math.max(-0.8, this.root.position.y - dt * 0.7);
      return { swung, dodged };
    }

    const attack = input.peekAttack(now, ATTACK_BUFFER_MS);
    const dodge = input.peekDodge(now, DODGE_BUFFER_MS);

    if (this.mode === 'swing') {
      const sw = SWINGS[this.swing];
      this.modeT += dt;
      if (dodge && this.dodgeCd <= 0 && this.modeT > sw.a1) {
        this.swing = 0;
        dodged = this.startDodge(input);
      } else if (this.modeT >= sw.dur) {
        if (this.swing < 2 && attack) {
          this.swing += 1;
          swung = this.startSwing(input);
        } else {
          this.swing = 0;
          this.mode = 'idle';
          this.comboTimer = 0;
          if (attack) swung = this.startSwing(input);
        }
      }
    } else if (this.mode === 'dodge') {
      this.modeT += dt;
      this.ghostT += dt;
      if (this.modeT >= 0.32) {
        this.mode = 'idle';
        this.comboTimer = 1;
        if (attack) swung = this.startSwing(input);
      }
    } else if (this.mode === 'flinch') {
      this.modeT += dt;
      if (this.modeT >= 0.2) {
        this.mode = 'idle';
        if (aim !== null) this.facing = aim;
        if (attack) swung = this.startSwing(input);
      }
    } else {
      this.comboTimer += dt;
      if (this.comboTimer > 0.5) this.swing = 0;
      if (dodge && this.dodgeCd <= 0) dodged = this.startDodge(input);
      else if (attack) swung = this.startSwing(input);
      if (aim !== null) this.facing = aim;
    }

    let mx = 0;
    let mz = 0;
    const axis = input.moveAxis();
    const moving = axis.x !== 0 || axis.y !== 0;
    if (this.mode === 'dodge') {
      mx = this.dodgeX * 15.5 * dt;
      mz = this.dodgeZ * 15.5 * dt;
    } else if (this.mode === 'idle' || this.mode === 'swing') {
      const speed = this.mode === 'swing' ? 2.3 : PLAYER_SPEED;
      if (moving) {
        const len = Math.hypot(axis.x, axis.y) || 1;
        mx = (axis.x / len) * speed * dt;
        mz = (axis.y / len) * speed * dt;
      }
    }
    mx += this.kx * dt;
    mz += this.kz * dt;
    const decay = Math.exp(-9 * dt);
    this.kx *= decay;
    this.kz *= decay;
    const next = moveCircle(this.x, this.z, this.radius, mx, mz, boxes, circles);
    this.x = next.x;
    this.z = next.z;
    this.facingDisplay = dampAngle(this.facingDisplay, this.facing, 14, dt);
    return { swung, dodged };
  }

  private startSwing(input: Input): boolean {
    input.consumeAttack();
    this.mode = 'swing';
    this.modeT = 0;
    this.hitIds.clear();
    this.comboTimer = 0;
    return true;
  }

  private startDodge(input: Input): boolean {
    input.consumeDodge();
    const axis = input.moveAxis();
    if (axis.x !== 0 || axis.y !== 0) {
      const len = Math.hypot(axis.x, axis.y) || 1;
      this.dodgeX = axis.x / len;
      this.dodgeZ = axis.y / len;
      this.facing = Math.atan2(this.dodgeX, this.dodgeZ);
    } else {
      this.dodgeX = Math.sin(this.facing);
      this.dodgeZ = Math.cos(this.facing);
    }
    this.mode = 'dodge';
    this.modeT = 0;
    this.dodgeCd = 0.48;
    this.ghostT = 0;
    this.hitIds.clear();
    return true;
  }

  sync(alpha: number, dt: number, scene: THREE.Scene): void {
    const x = this.px + (this.x - this.px) * alpha;
    const z = this.pz + (this.z - this.pz) * alpha;
    this.root.position.x = x;
    this.root.position.z = z;
    this.root.rotation.y = this.facingDisplay;
    if (this.mode === 'swing') {
      const sw = SWINGS[this.swing];
      const u = Math.min(1, this.modeT / sw.dur);
      const sign = this.swing === 1 ? -1 : 1;
      const eased = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      this.sword.rotation.y = sign * THREE.MathUtils.lerp(-1.15, 1.35, eased);
    } else {
      this.sword.rotation.y *= 0.6;
    }
    const lean = this.mode === 'dodge' ? 0.55 : 0;
    this.root.rotation.z = lean * 0.35;
    this.root.rotation.x = lean * 0.2;

    if (this.mode === 'dodge' && this.ghostT > 0.07) {
      this.ghostT = 0;
      const ghost = this.ghosts.find((g) => g.life <= 0);
      if (ghost) {
        if (ghost.mesh.parent !== scene) scene.add(ghost.mesh);
        ghost.mesh.position.set(x, 0.96, z);
        ghost.mesh.rotation.y = this.facingDisplay;
        ghost.mesh.visible = true;
        ghost.life = 0.28;
      }
    }
    for (const ghost of this.ghosts) {
      if (ghost.life <= 0) continue;
      ghost.life -= dt;
      const mat = ghost.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, ghost.life * 1.1);
      if (ghost.life <= 0) ghost.mesh.visible = false;
    }
  }
}
