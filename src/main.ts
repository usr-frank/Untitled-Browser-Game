import * as THREE from 'three/webgpu';
import { Input } from './input';
import { createPilot } from './game/game';
import { Hud } from './game/hud';

/**
 * Little Fox Diorama — a proposal for usr-frank, not a locked direction.
 * WebGPURenderer falls back to WebGL2 on its own. `?webgl` forces that path.
 */

const hud = new Hud();
const input = new Input();
const params = new URLSearchParams(location.search);
const forceWebGL = params.has('webgl');

const renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.prepend(renderer.domElement);

const boot = document.querySelector('#start');
if (boot) boot.textContent = 'Growing the garden…';

try {
  await renderer.init();
} catch (error) {
  console.error(error);
  if (boot) boot.textContent = 'The garden could not start. See the console.';
  throw error;
}

const backend = renderer.backend as { isWebGPUBackend?: boolean };
const isWebGPU = backend.isWebGPUBackend === true;
const label = isWebGPU ? 'WebGPU' : 'WebGL2';
console.log(`Little Fox Diorama renderer: ${label}`);
hud.setRenderer(label);
if (boot) boot.textContent = "Today's garden";

let storedQuality: string | null = null;
try {
  storedQuality = localStorage.getItem('little-fox-quality');
} catch {
  storedQuality = null;
}
const pretty = params.has('lite') ? false : params.has('pretty') ? true : storedQuality !== 'lite';
const pilot = createPilot(renderer, input, hud, { webgpu: isWebGPU, pretty });

document.querySelector('#start')?.addEventListener('click', () => pilot.start());
document.querySelector('#fresh')?.addEventListener('click', () => pilot.fresh());
document.querySelector('#title')?.addEventListener('click', (event) => {
  if ((event.target as HTMLElement).closest('button')) return;
  pilot.start();
});
document.querySelector('#restart')?.addEventListener('click', () => pilot.restart());
document.querySelector('#same')?.addEventListener('click', () => pilot.again());
document.querySelector('#quality')?.addEventListener('click', () => pilot.toggleQuality());
document.querySelector('#unlock-heart')?.addEventListener('click', () => pilot.buyMeta('heart'));
document.querySelector('#unlock-ember')?.addEventListener('click', () => pilot.buyMeta('ember'));
document.querySelector('#offer')?.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest('button');
  if (!button) return;
  pilot.choose(Number(button.dataset.i));
});

window.addEventListener('resize', () => pilot.resize());
renderer.setAnimationLoop(() => pilot.frame());

window.__FOX_PILOT__ = {
  renderer: label,
  snapshot: () => pilot.snapshot(),
  project: (x: number, z: number) => pilot.project(x, z),
};

declare global {
  interface Window {
    __FOX_PILOT__?: {
      renderer: string;
      snapshot: () => ReturnType<typeof pilot.snapshot>;
      project: (x: number, z: number) => { x: number; y: number };
    };
  }
}
