import * as THREE from 'three/webgpu';
import { color, float, mix, uniform } from 'three/tsl';
import { LAYER_WRAITH } from './config';
import { knock, moveCircle, type AABB, type Circle } from './collision';

export type Target = { x: number; z: number; radius: number; alive: boolean; invulnerable: boolean };

export type FoeEvent =
  | { type: 'hit'; dmg: number; heavy: boolean; x: number; z: number }
  | { type: 'telegraph'; slam: boolean }
  | { type: 'roar' }
  | { type: 'died'; x: number; z: number };

type Kind = 'wraith' | 'warden';

type Tune = {
  hp: number;
  speed: number;
  aggro: number;
  radius: number;
  scale: number;
  slam: boolean;
  tint: string;
  windup: number;
  recover: number;
};

const TUNE: Record<Kind, Tune> = {
  wraith: { hp: 100, speed: 3.2, aggro: 3.6, radius: 0.5, scale: 1, slam: false, tint: '#c9fff6', windup: 0.55, recover: 0.48 },
  warden: { hp: 320, speed: 2.65, aggro: 11, radius: 0.82, scale: 1.72, slam: true, tint: '#e7fff8', windup: 0.46, recover: 0.38 },
};

export class Foe {
  x: number;
  z: number;
  px: number;
  pz: number;
  hp: number;
  maxHp: number;
  state: 'idle' | 'chase' | 'windup' | 'lunge' | 'slam' | 'recover' | 'hurt' | 'dead' = 'idle';
  private stateT = 0;
  private cd = 0.4;
  private awake = false;
  private roared = false;
  private kx = 0;
  private kz = 0;
  private facing = 0;
  private lungeX = 0;
  private lungeZ = 1;
  private didHit = false;
  private next: 'lunge' | 'slam' = 'lunge';
  private windupDur = 0.5;
  private slamRadius = 4.2;
  private patrol = Math.random() * 6;
  private sink = 0;
  readonly kind: Kind;
  readonly name: string;
  readonly radius: number;
  readonly root = new THREE.Group();
  private readonly tune: Tune;
  private readonly flash = uniform(0);
  private readonly ripple: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private homeX: number;
  private homeZ: number;

  constructor(kind: Kind, name: string, x: number, z: number) {
    this.kind = kind;
    this.name = name;
    this.tune = TUNE[kind];
    this.homeX = this.x = this.px = x;
    this.homeZ = this.z = this.pz = z;
    this.hp = this.maxHp = this.tune.hp;
    this.radius = this.tune.radius;

    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.22, metalness: 0.08, transparent: true, opacity: 0.94, side: THREE.DoubleSide });
    const tint = new THREE.Color(this.tune.tint);
    mat.colorNode = mix(color(tint), color(new THREE.Color('#ffffff')), this.flash);
    mat.emissiveNode = color(tint).mul(float(2.4).add(this.flash.mul(4)));

    const visual = new THREE.Group();
    visual.scale.setScalar(this.tune.scale);
    const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.15, 7), mat);
    cloak.position.y = 0.72;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), mat);
    head.position.y = 1.32;
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.55, 0.07), mat);
    armL.position.set(-0.32, 0.9, 0.05);
    armL.rotation.z = 0.5;
    const armR = armL.clone();
    armR.position.x = 0.32;
    armR.rotation.z = -0.5;
    const parts: THREE.Mesh[] = [cloak, head, armL, armR];
    if (kind === 'warden') {
      for (let i = 0; i < 5; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 5), mat);
        const a = (i / 5) * Math.PI * 2;
        spike.position.set(Math.cos(a) * 0.2, 1.5, Math.sin(a) * 0.2);
        parts.push(spike);
      }
    }
    for (const mesh of parts) {
      mesh.layers.set(LAYER_WRAITH);
      mesh.castShadow = true;
      visual.add(mesh);
    }
    this.root.add(visual);

    const rippleMat = new THREE.MeshBasicMaterial({ color: kind === 'warden' ? 0xf0d48a : 0x9ee8e4, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
    this.ripple = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.52, 24), rippleMat);
    this.ripple.rotation.x = -Math.PI / 2;
    this.ripple.position.y = 0.1;
    this.root.add(this.ripple);

    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.02, 40), this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.14;
    this.ring.visible = false;
    this.root.add(this.ring);

    this.root.position.set(x, 0, z);
  }

  get alive(): boolean {
    return this.state !== 'dead';
  }

  get enraged(): boolean {
    return this.kind === 'warden' && this.hp < this.maxHp * 0.5;
  }

  reset(x: number, z: number): void {
    this.homeX = this.x = this.px = x;
    this.homeZ = this.z = this.pz = z;
    this.hp = this.maxHp;
    this.state = 'idle';
    this.stateT = 0;
    this.cd = 0.6;
    this.awake = false;
    this.roared = false;
    this.kx = this.kz = 0;
    this.sink = 0;
    this.flash.value = 0;
    this.ring.visible = false;
    this.root.visible = true;
    this.root.position.y = 0;
  }

  damage(amount: number, fromX: number, fromZ: number, heavy: boolean): boolean {
    if (!this.alive) return false;
    this.hp = Math.max(0, this.hp - amount);
    const push = knock(fromX, fromZ, this.x, this.z, heavy ? 9.5 : 5.5);
    this.kx = push.x;
    this.kz = push.z;
    this.flash.value = 1;
    this.awake = true;
    if (this.hp <= 0) {
      this.state = 'dead';
      this.stateT = 0;
      this.ring.visible = false;
      return true;
    }
    this.state = 'hurt';
    this.stateT = 0;
    this.didHit = true;
    return false;
  }

  update(dt: number, target: Target, boxes: readonly AABB[], circles: readonly Circle[], gateOpen: boolean): FoeEvent[] {
    const events: FoeEvent[] = [];
    this.px = this.x;
    this.pz = this.z;
    this.flash.value = Math.max(0, this.flash.value - dt * 5);
    if (!this.alive) {
      this.sink += dt;
      this.root.position.y = -this.sink * 0.8;
      if (this.sink > 1.6) this.root.visible = false;
      return events;
    }

    this.stateT += dt;
    this.cd = Math.max(0, this.cd - dt);
    this.x += this.kx * dt;
    this.z += this.kz * dt;
    const decay = Math.exp(-8 * dt);
    this.kx *= decay;
    this.kz *= decay;

    const dx = target.x - this.x;
    const dz = target.z - this.z;
    const dist = Math.hypot(dx, dz) || 0.0001;
    const canSee = this.kind === 'wraith' || gateOpen || target.z > 8.6;
    const engaged = target.alive && canSee && (this.awake || dist < this.tune.aggro) && dist < 16;

    if (this.kind === 'warden' && engaged && !this.roared) {
      this.roared = true;
      events.push({ type: 'roar' });
    }

    if (this.state === 'hurt') {
      if (this.stateT > (this.kind === 'warden' ? 0.18 : 0.28)) this.goto('chase');
    } else if (this.state === 'windup') {
      this.facing = Math.atan2(dx, dz);
      if (this.stateT >= this.windupDur) {
        this.lungeX = dx / dist;
        this.lungeZ = dz / dist;
        this.didHit = false;
        this.goto(this.next);
      }
    } else if (this.state === 'lunge') {
      const speed = this.enraged ? 14.5 : 12.2;
      this.x += this.lungeX * speed * dt;
      this.z += this.lungeZ * speed * dt;
      this.tryHit(target, dist, 1, false, events);
      if (this.stateT > 0.24) this.goto('recover');
    } else if (this.state === 'slam') {
      if (!this.didHit && dist < this.slamRadius + target.radius) this.tryHit(target, dist, 2, true, events);
      if (this.stateT > 0.16) this.goto('recover');
    } else if (this.state === 'recover') {
      if (this.stateT > this.tune.recover * (this.enraged ? 0.7 : 1)) this.goto('chase');
    } else if (!engaged) {
      this.awake = false;
      this.state = 'idle';
      this.patrol += dt * 0.55;
      const tx = this.homeX + Math.cos(this.patrol) * (this.kind === 'warden' ? 0.4 : 0.7);
      const tz = this.homeZ + Math.sin(this.patrol * 0.8) * (this.kind === 'warden' ? 0.4 : 0.7);
      this.x += (tx - this.x) * Math.min(1, dt * 1.4);
      this.z += (tz - this.z) * Math.min(1, dt * 1.4);
      this.facing = Math.atan2(tx - this.x, tz - this.z);
    } else {
      this.awake = true;
      this.state = 'chase';
      this.facing = Math.atan2(dx, dz);
      const stop = this.radius + 0.35;
      if (dist > stop) {
        const speed = this.tune.speed * (this.enraged ? 1.28 : 1);
        this.x += (dx / dist) * speed * dt;
        this.z += (dz / dist) * speed * dt;
      }
      if (this.cd <= 0 && dist < (this.enraged ? 6.4 : 5.1)) this.beginAttack(dist, events);
    }

    const moved = moveCircle(this.px, this.pz, this.radius, this.x - this.px, this.z - this.pz, boxes, circles);
    this.x = moved.x;
    this.z = moved.z;
    if (this.kind === 'wraith') this.z = Math.min(6.15, this.z);
    if (this.kind === 'warden') this.z = Math.max(10.3, this.z);
    return events;
  }

  private beginAttack(dist: number, events: FoeEvent[]): void {
    const slam = this.tune.slam && (dist > 2.5 || Math.random() < 0.5);
    this.next = slam ? 'slam' : 'lunge';
    this.windupDur = slam ? (this.enraged ? 0.48 : 0.66) : this.tune.windup * (this.enraged ? 0.72 : 1);
    this.slamRadius = this.enraged ? 4.7 : 4.15;
    this.goto('windup');
    events.push({ type: 'telegraph', slam });
  }

  private tryHit(target: Target, dist: number, dmg: number, heavy: boolean, events: FoeEvent[]): void {
    if (this.didHit || !target.alive || target.invulnerable) return;
    const reach = heavy ? this.slamRadius + target.radius : this.radius + target.radius + 0.2;
    if (dist > reach) return;
    this.didHit = true;
    events.push({ type: 'hit', dmg, heavy, x: this.x, z: this.z });
  }

  private goto(state: Foe['state']): void {
    this.state = state;
    this.stateT = 0;
    if (state === 'recover') this.cd = this.enraged ? 0.45 : 0.7;
  }

  sync(alpha: number, time: number): void {
    const x = this.px + (this.x - this.px) * alpha;
    const z = this.pz + (this.z - this.pz) * alpha;
    this.root.position.x = x;
    this.root.position.z = z;
    this.root.rotation.y = this.facing;
    const rippleMat = this.ripple.material as THREE.MeshBasicMaterial;
    const wind = this.state === 'windup';
    rippleMat.opacity = wind ? 0.62 : 0.16 + Math.sin(time * 3 + this.patrol) * 0.05;
    const pulse = 1 + Math.sin(time * 4) * 0.08;
    this.ripple.scale.setScalar(wind ? 1.4 : pulse);

    if (wind) {
      const u = Math.min(1, this.stateT / this.windupDur);
      const radius = this.next === 'slam' ? this.slamRadius : 1.35;
      this.ring.visible = true;
      this.ring.scale.setScalar(Math.max(0.2, radius * u));
      this.ringMat.opacity = 0.35 + u * 0.5;
      this.ringMat.color.set(u > 0.75 ? 0xfff2ea : 0xffd27a);
    } else if (this.state === 'slam') {
      this.ring.visible = true;
      this.ring.scale.setScalar(this.slamRadius);
      this.ringMat.opacity = 0.9;
      this.ringMat.color.set(0xfff6ff);
    } else {
      this.ring.visible = false;
    }
  }
}
