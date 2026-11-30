import * as THREE from 'three/webgpu';
import type { Node } from 'three/webgpu';
import {
  abs,
  color,
  float,
  max,
  mix,
  positionGeometry,
  positionWorld,
  sin,
  smoothstep,
  step,
  time,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';

/** World XZ of the fox. Grass bends and water ripples from this. */
export const foxXZ = uniform(new THREE.Vector2());

/** Three-step toon ramp. Shared by every illustrated material in the slice. */
export const toonRamp = new THREE.DataTexture(new Uint8Array([78, 150, 235]), 3, 1, THREE.RedFormat);
toonRamp.minFilter = THREE.NearestFilter;
toonRamp.magFilter = THREE.NearestFilter;
toonRamp.colorSpace = THREE.NoColorSpace;
toonRamp.needsUpdate = true;

export function toonMaterial(hex: string, flash?: Node<'float'>): THREE.MeshToonNodeMaterial {
  const mat = new THREE.MeshToonNodeMaterial({ color: hex, gradientMap: toonRamp });
  if (flash) {
    mat.colorNode = mix(color(hex), color('#fff8ee'), flash.mul(0.92));
    mat.emissiveNode = color('#ffffff').mul(flash.mul(0.4));
  }
  return mat;
}

/**
 * Vertex wind. `phase` should vary per instance (an instanced buffer) so neighbours
 * don't sway in lockstep. The mask is local Y, so roots stay planted.
 */
export function windPosition(amount: number, phase: Node<'float'>): Node<'vec3'> {
  const mask = max(positionGeometry.y, float(0));
  const away = positionWorld.xz.sub(foxXZ);
  const near = smoothstep(float(2.3), float(0.2), away.length());
  const sway = sin(time.mul(1.45).add(phase).add(positionGeometry.x.mul(1.2)))
    .mul(mask)
    .mul(float(amount).add(near.mul(0.65)));
  const bend = away.mul(near).mul(mask).mul(0.12);
  return positionGeometry.add(vec3(sway.add(bend.x), float(0), sway.mul(0.42).add(bend.y)));
}

export function windMaterial(hex: string, amount: number, phase: Node<'float'>): THREE.MeshToonNodeMaterial {
  const mat = toonMaterial(hex);
  mat.positionNode = windPosition(amount, phase);
  return mat;
}

/** Lawn for a single diorama room: a pale path, no baked boss circle. */
export function lawnMaterial(): THREE.MeshToonNodeMaterial {
  const mat = new THREE.MeshToonNodeMaterial({ color: '#9ed48c', gradientMap: toonRamp });
  const wx = positionWorld.x;
  const wz = positionWorld.z;
  const blot = sin(wx.mul(0.37)).mul(sin(wz.mul(0.31))).mul(0.5).add(0.5);
  const lawn = mix(color('#b7e4a4'), color('#8bc97e'), blot);
  const path = float(1).sub(smoothstep(float(0.7), float(1.7), abs(wx)));
  mat.colorNode = mix(lawn, color('#ead7b8'), path.mul(0.7));
  return mat;
}

/** Pastel lawn with a pale path down the middle and a stone circle in the boss court. */
export function groundMaterial(): THREE.MeshToonNodeMaterial {
  const mat = new THREE.MeshToonNodeMaterial({ color: '#9ed48c', gradientMap: toonRamp });
  const wx = positionWorld.x;
  const wz = positionWorld.z;
  const blot = sin(wx.mul(0.37)).mul(sin(wz.mul(0.31))).mul(0.5).add(0.5);
  const lawn = mix(color('#b7e4a4'), color('#8bc97e'), blot);
  const path = float(1).sub(smoothstep(float(1.15), float(2.35), abs(wx)));
  const dx = wx;
  const dz = wz.add(17.2);
  const arena = float(1).sub(smoothstep(float(3.2), float(6.4), dx.mul(dx).add(dz.mul(dz)).sqrt()));
  const withPath = mix(lawn, color('#ead7b8'), path.mul(0.72));
  mat.colorNode = mix(withPath, color('#e7dcc8'), arena.mul(0.82));
  return mat;
}

export function waterMaterial(): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({
    transparent: true,
    roughness: 0.2,
    metalness: 0,
    depthWrite: false,
  });
  const wob = sin(time.mul(1.35).add(positionWorld.x.mul(0.85)).add(positionWorld.z.mul(0.4))).mul(0.5).add(0.5);
  const dist = positionWorld.xz.sub(foxXZ).length();
  const ripple = sin(dist.mul(5.5).sub(time.mul(3.2))).mul(smoothstep(float(3), float(0.15), dist));
  mat.colorNode = mix(color('#8ecfe0'), color('#e4f8fb'), wob.add(ripple.mul(0.35)));
  mat.positionNode = positionGeometry.add(vec3(0, ripple.mul(0.1), 0));
  mat.opacityNode = float(0.9);
  return mat;
}

export function ringMaterial(hex: string, fill: Node<'float'>): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.transparent = true;
  mat.depthWrite = false;
  mat.side = THREE.DoubleSide;
  const dist = uv().sub(vec2(0.5, 0.5)).length().mul(2);
  mat.colorNode = color(hex);
  mat.opacityNode = step(dist, fill).mul(0.5);
  return mat;
}

export function pulseMaterial(hex: string, glow: string): THREE.MeshToonNodeMaterial {
  const mat = toonMaterial(hex);
  const beat = sin(time.mul(2.6)).mul(0.5).add(0.5);
  mat.emissiveNode = color(glow).mul(beat.mul(0.4).add(0.45));
  return mat;
}

export function shade(mesh: THREE.Mesh, cast = true): THREE.Mesh {
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  return mesh;
}
