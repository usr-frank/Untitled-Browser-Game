import * as THREE from 'three/webgpu';
import type { Node } from 'three/webgpu';
import {
  Fn,
  cameraPosition,
  color,
  dot,
  float,
  max,
  mix,
  normalize,
  positionWorld,
  pow,
  reflector,
  screenUV,
  sin,
  time,
  vec2,
  vec3,
  viewportSharedTexture,
} from 'three/tsl';

export type MirrorNode = ReturnType<typeof reflector>;
type Amount = Node<'float'> | number;

/** Planar reflector. This is the SSR fallback and the surface wraiths appear in. */
export function createMirror(): MirrorNode {
  return reflector({ resolutionScale: 0.75, bounces: false });
}

const waveHeight = Fn(([q]: [Node<'vec2'>]) => {
  const tt = time;
  return sin(q.x.mul(1.55).add(tt.mul(1.15)))
    .mul(0.42)
    .add(sin(q.y.mul(1.25).sub(tt.mul(0.9))).mul(0.36))
    .add(sin(q.x.mul(0.65).add(q.y.mul(0.8)).add(tt.mul(0.55))).mul(0.28));
});

/**
 * TSL basin water: animated height-field normal, screen-space refraction
 * through viewportSharedTexture, fresnel mix into the planar mirror.
 */
export function createWaterMaterial(mirror: MirrorNode): THREE.MeshBasicNodeMaterial {
  const uv = positionWorld.xz;
  const e = float(0.28);
  const hL = float(waveHeight(uv.sub(vec2(e, float(0)))));
  const hR = float(waveHeight(uv.add(vec2(e, float(0)))));
  const hD = float(waveHeight(uv.sub(vec2(float(0), e))));
  const hU = float(waveHeight(uv.add(vec2(float(0), e))));
  const normal = normalize(vec3(hL.sub(hR), float(1.35), hD.sub(hU)));

  // Keep the sample in vec2. A wider UV makes TextureNode build vec3(uv, 1) and the device dies.
  const refracted = viewportSharedTexture(screenUV.add(vec2(normal.x, normal.z).mul(0.042)));

  const viewDir = normalize(cameraPosition.sub(positionWorld));
  const ndv = max(dot(normal, viewDir), float(0));
  const fres = pow(float(1).sub(ndv), float(3));
  const reflectMix = fres.mul(0.3).add(0.6);

  const tint = color(new THREE.Color('#9ee8e4'));
  const basin = color(new THREE.Color('#1f7f86'));
  // Perturb in screen space. Do not write mirror.uvNode; a non-vec2 UV overflows vec3() and kills the device.
  const reflected = mirror.sample(screenUV.flipX().add(vec2(normal.x, normal.z).mul(0.035))).rgb.mul(color(new THREE.Color('#f4fffd')));
  const refractedTint = mix(basin, refracted.rgb.mul(tint), float(0.72));
  const sunDir = normalize(vec3(0.35, 0.86, 0.28));
  const halfV = normalize(viewDir.add(sunDir));
  const spec = pow(max(dot(normal, halfV), float(0)), float(80)).mul(0.55);

  const mat = new THREE.MeshBasicNodeMaterial();
  mat.transparent = true;
  mat.depthWrite = false;
  mat.colorNode = mix(refractedTint, reflected, reflectMix).add(spec);
  mat.opacity = 0.97;
  return mat;
}

/** Polished vestibule. SSR supplies the mirror; ssrAmount 0 swaps in the planar reflector. */
export function createMirrorStoneMaterial(mirror: MirrorNode, ssrAmount: Amount): THREE.MeshStandardNodeMaterial {
  const albedo = color(new THREE.Color('#d5ece8'));
  const amount = ssrAmount as Node<'float'>;
  const mat = new THREE.MeshStandardNodeMaterial();
  // Lit stone stays visible. SSR off adds the planar mirror as emissive so it is not multiplied away by the light.
  mat.colorNode = albedo;
  mat.emissiveNode = mirror.rgb.mul(float(1).sub(amount)).mul(0.92);
  mat.metalnessNode = amount.mul(0.94);
  mat.roughnessNode = mix(float(0.42), float(0.07), amount);
  mat.roughness = 0.2;
  mat.metalness = 0.2;
  return mat;
}
