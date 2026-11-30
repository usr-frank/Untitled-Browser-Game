import * as THREE from 'three/webgpu';
import type { Node } from 'three/webgpu';
import { attribute, color, fract, mix, positionGeometry, positionWorld, sin, smoothstep, time, uniform, vec3, vec4 } from 'three/tsl';
import type { WeatherId } from '../game/run';

/**
 * One look for the whole run: sky dome, fog, and a field of points.
 * Rain and fireflies are vertex-animated so they exist on WebGL2 as well as WebGPU.
 */

interface Look {
  zenith: string;
  horizon: string;
  fog: string;
  density: number;
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  sun: string;
  sunI: number;
  rain: boolean;
  flies: boolean;
}

const LOOK: Record<WeatherId, Look> = {
  day: {
    zenith: '#c5e4fb',
    horizon: '#f7e7c8',
    fog: '#d7eefc',
    density: 0.02,
    hemiSky: '#fff6ea',
    hemiGround: '#8fbf86',
    hemi: 0.85,
    sun: '#fff8ef',
    sunI: 2.15,
    rain: false,
    flies: false,
  },
  gold: {
    zenith: '#f0b27a',
    horizon: '#ffe0b0',
    fog: '#f3d2a4',
    density: 0.028,
    hemiSky: '#ffe7c4',
    hemiGround: '#c4a06a',
    hemi: 0.7,
    sun: '#ffd7a1',
    sunI: 2.35,
    rain: false,
    flies: false,
  },
  night: {
    zenith: '#1c2438',
    horizon: '#3d4d68',
    fog: '#1a2233',
    density: 0.034,
    hemiSky: '#8aa0c8',
    hemiGround: '#243028',
    hemi: 0.45,
    sun: '#c9d7ef',
    sunI: 1.15,
    rain: false,
    flies: true,
  },
  rain: {
    zenith: '#8aa0b5',
    horizon: '#c5d0c8',
    fog: '#c9d5d2',
    density: 0.018,
    hemiSky: '#d5e0e4',
    hemiGround: '#7f9084',
    hemi: 0.55,
    sun: '#e4eef2',
    sunI: 1.35,
    rain: true,
    flies: false,
  },
};

export interface Weather {
  id: WeatherId;
  apply: (id: WeatherId) => void;
  follow: (x: number, z: number) => void;
}

export function createWeather(scene: THREE.Scene, hemi: THREE.HemisphereLight, sun: THREE.DirectionalLight): Weather {
  const zenith = uniform(new THREE.Color(LOOK.day.zenith));
  const horizon = uniform(new THREE.Color(LOOK.day.horizon));
  const skyMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
  skyMat.colorNode = mix(horizon, zenith, smoothstep(float(0), float(22), positionWorld.y));
  const sky = new THREE.Mesh(new THREE.SphereGeometry(70, 24, 16), skyMat);
  sky.frustumCulled = false;
  sky.receiveShadow = false;
  sky.castShadow = false;
  scene.add(sky);

  const rain = makePoints(420, '#e7f4ff', 2.6, (phase) => vec3(0, fract(time.mul(0.5).add(phase)).mul(-16), 0));
  const flies = makePoints(36, '#ffe7a0', 3.2, (phase) =>
    vec3(sin(time.mul(0.8).add(phase)).mul(0.45), sin(time.mul(1.4).add(phase.mul(2))).mul(0.25), sin(time.mul(0.6).add(phase)).mul(0.45)),
  );
  scene.add(rain, flies);

  const fog = new THREE.FogExp2(LOOK.day.fog, LOOK.day.density);
  scene.fog = fog;
  scene.background = new THREE.Color(LOOK.day.horizon);

  let id: WeatherId = 'day';

  return {
    get id() {
      return id;
    },
    apply: (next) => {
      id = next;
      const look = LOOK[next];
      zenith.value.set(look.zenith);
      horizon.value.set(look.horizon);
      fog.color.set(look.fog);
      fog.density = look.density;
      scene.background = new THREE.Color(look.horizon);
      hemi.color.set(look.hemiSky);
      hemi.groundColor.set(look.hemiGround);
      hemi.intensity = look.hemi;
      sun.color.set(look.sun);
      sun.intensity = look.sunI;
      rain.visible = look.rain;
      flies.visible = look.flies;
    },
    follow: (x, z) => {
      rain.position.set(x, 0, z);
      flies.position.set(x, 1.2, z);
    },
  };
}

function float(n: number) {
  return uniform(n);
}

function makePoints(count: number, hex: string, size: number, offset: (phase: Node<'float'>) => Node<'vec3'>): THREE.Points {
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 16;
    positions[i * 3 + 1] = 4 + Math.random() * 10;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 16;
    phases[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('phase', new THREE.BufferAttribute(phases, 1));
  const mat = new THREE.PointsNodeMaterial();
  mat.size = size;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.colorNode = color(hex);
  const phase = attribute('phase', 'float') as Node<'float'>;
  mat.positionNode = vec4(positionGeometry.add(offset(phase)), 1);
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return points;
}
