import * as THREE from 'three/webgpu';
import {
  builtinAOContext,
  color,
  float,
  mrt,
  normalView,
  orthographicDepthToViewZ,
  pass,
  renderOutput,
  uniform,
  vec2,
  vec4,
} from 'three/tsl';
import { outline } from 'three/addons/tsl/display/OutlineNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';

export interface FramePipeline {
  render: () => void;
  /** Positive distance from the camera to the focus point, in world units. */
  setFocus: (distance: number) => void;
  setBokeh: (amount: number) => void;
  /** Pretty keeps AO, bloom, and tilt-shift. Lite draws the scene and the outline. */
  setQuality: (pretty: boolean) => void;
}

/**
 * Orthographic diorama post: GTAO on a normal pre-pass, thick outline, tilt-shift DOF, FXAA.
 *
 * `PassNode.getViewZNode()` always runs a perspective depth conversion. This camera is
 * orthographic, so view Z is rebuilt with `orthographicDepthToViewZ` and our own near/far
 * uniforms (the post quad must not supply those).
 */
export function createPipeline(
  renderer: THREE.WebGPURenderer,
  scene: THREE.Scene,
  camera: THREE.OrthographicCamera,
  selected: THREE.Object3D[],
): FramePipeline {
  const prePass = pass(scene, camera);
  prePass.name = 'Normal pre-pass';
  prePass.transparent = false;
  prePass.setMRT(mrt({ output: normalView }));
  const preNormal = prePass.getTextureNode();
  const preDepth = prePass.getTextureNode('depth');

  const scenePass = pass(scene, camera);
  const aoPass = ao(preDepth, preNormal, camera);
  aoPass.samples.value = 8;
  aoPass.radius.value = 0.62;
  aoPass.thickness.value = 1.6;
  aoPass.scale.value = 0.62;
  aoPass.resolutionScale = 0.5;
  aoPass.useTemporalFiltering = false;
  // Half-res GTAO, then a separable blur. r187 denoise() wants the camera's inverse
  // projection, which fights this orthographic tilt-shift, so the grain fix is the blur.
  const aoTex = aoPass.getTextureNode();
  const aoSoft = gaussianBlur(gaussianBlur(aoTex, vec2(1, 0), 1.25), vec2(0, 1), 1.25);
  const aoMix = uniform(1);
  scenePass.contextNode = builtinAOContext(aoSoft.r.mul(aoMix).add(float(1).sub(aoMix)));

  const edges = outline(scene, camera, {
    selectedObjects: selected,
    edgeThickness: float(2.4),
    edgeGlow: float(0.08),
    downSampleRatio: 2,
  });
  const ink = color('#2c2636');
  const outlineColor = edges.visibleEdge.mul(ink).add(edges.hiddenEdge.mul(ink).mul(0.45)).mul(1.35);

  const nearU = uniform(camera.near);
  const farU = uniform(camera.far);
  const viewZ = orthographicDepthToViewZ(scenePass.getTextureNode('depth'), nearU, farU);
  const focus = uniform(20);
  const focal = uniform(5.5);
  const bokeh = uniform(6.5);
  const bloomAmt = uniform(1);
  const bloomPass = bloom(scenePass, 0.45, 0.38, 0.62);
  const composed = scenePass.add(vec4(outlineColor, 0)).add(bloomPass.mul(bloomAmt));
  const blurred = dof(composed, viewZ, focus, focal, bokeh);
  const prettyOut = fxaa(renderOutput(blurred));
  const liteOut = fxaa(renderOutput(scenePass.add(vec4(outlineColor, 0))));

  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  pipeline.outputNode = prettyOut;

  return {
    render: () => {
      nearU.value = camera.near;
      farU.value = camera.far;
      pipeline.render();
    },
    setFocus: (distance: number) => {
      focus.value = distance;
    },
    setBokeh: (amount: number) => {
      bokeh.value = amount;
    },
    setQuality: (pretty: boolean) => {
      aoMix.value = pretty ? 1 : 0;
      bloomAmt.value = pretty ? 1 : 0;
      pipeline.outputNode = pretty ? prettyOut : liteOut;
      pipeline.needsUpdate = true;
    },
  };
}
