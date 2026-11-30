import * as THREE from 'three/webgpu';
import { Game } from './game';

// Glass Tide is a proposal slice for usr-frank, not a locked direction.
// Placeholder controls (mouse aim, click / J attack, Space dodge) are noted in docs/pilots/glass-tide.md.

const params = new URLSearchParams(location.search);

async function main(): Promise<void> {
  const renderer = new THREE.WebGPURenderer({
    antialias: false,
    forceWebGL: params.has('webgl'),
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.body.appendChild(renderer.domElement);

  await renderer.init();
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true ? 'WebGPU' : 'WebGL2';
  const game = new Game(renderer, backend);
  renderer.setAnimationLoop((time) => game.frame(time));
}

main().catch((error: unknown) => {
  const boot = document.getElementById('boot');
  const message = error instanceof Error ? error.message : String(error);
  if (boot) boot.textContent = `The basin failed to open. ${message}`;
  console.error(error);
});
