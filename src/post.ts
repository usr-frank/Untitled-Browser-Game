import * as THREE from 'three/webgpu';
import {
  mrt,
  metalness,
  normalView,
  output,
  packNormalToRGB,
  pass,
  roughness,
  sample,
  texture3D,
  uniform,
  unpackRGBToNormal,
  vec2,
  velocity,
} from 'three/tsl';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { lut3D } from 'three/addons/tsl/display/Lut3DNode.js';
import { GRADE_SIZE, createGradeLut } from './grade';

/**
 * SSR and TRAA are experimental in r187. Each can be removed from the graph.
 * SSR off leaves the planar reflector. TRAA off uses FXAA. The LUT stays a uniform mix.
 */
export class Post {
  readonly pipeline: THREE.RenderPipeline;
  ssrEnabled = true;
  traaEnabled = true;
  gradeOn = true;

  private readonly camera: THREE.PerspectiveCamera;
  private readonly colorNode: ReturnType<ReturnType<typeof pass>['getTextureNode']>;
  private readonly depthNode: ReturnType<ReturnType<typeof pass>['getTextureNode']>;
  private readonly velocityNode: ReturnType<ReturnType<typeof pass>['getTextureNode']>;
  private readonly ssrNode: ReturnType<typeof ssr>;
  private readonly gradeIntensity = uniform(1);
  // texture3D ignores the 2D uv matrix. A plain texture() node samples the LUT as 2D and flattens the grade.
  private readonly lutNode = texture3D(createGradeLut());

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.camera = camera;
    this.pipeline = new THREE.RenderPipeline(renderer);

    const scenePass = pass(scene, camera);
    scenePass.setMRT(mrt({
      output,
      normal: packNormalToRGB(normalView),
      metalrough: vec2(metalness, roughness),
      velocity,
    }));

    scenePass.getTexture('normal').type = THREE.UnsignedByteType;
    scenePass.getTexture('metalrough').type = THREE.UnsignedByteType;

    this.colorNode = scenePass.getTextureNode('output');
    const packedNormal = scenePass.getTextureNode('normal');
    const normalNode = sample((uv) => unpackRGBToNormal(packedNormal.sample(uv)));
    this.depthNode = scenePass.getTextureNode('depth');
    this.velocityNode = scenePass.getTextureNode('velocity');
    const metalRough = scenePass.getTextureNode('metalrough');

    this.ssrNode = ssr(this.colorNode, this.depthNode, normalNode, {
      metalnessNode: metalRough.r,
      roughnessNode: metalRough.g,
    });
    this.ssrNode.resolutionScale = 0.5;
    this.ssrNode.quality.value = 0.42;
    this.ssrNode.maxDistance.value = 0.8;
    this.ssrNode.thickness.value = 0.04;
    this.ssrNode.blurQuality = 1;

    this.rebuild();
  }

  setSsr(on: boolean): void {
    this.ssrEnabled = on;
    this.rebuild();
  }

  setTraa(on: boolean): void {
    this.traaEnabled = on;
    if (!on) this.camera.clearViewOffset();
    this.rebuild();
  }

  setGrade(on: boolean): void {
    this.gradeOn = on;
    this.gradeIntensity.value = on ? 1 : 0;
  }

  render(): void {
    this.pipeline.render();
  }

  private rebuild(): void {
    const beauty = this.ssrEnabled ? this.colorNode.add(this.ssrNode.rgb) : this.colorNode;
    const aa = this.traaEnabled
      ? traa(beauty, this.depthNode, this.velocityNode, this.camera)
      : fxaa(beauty);
    this.pipeline.outputNode = lut3D(aa, this.lutNode, GRADE_SIZE, this.gradeIntensity);
    this.pipeline.needsUpdate = true;
  }
}
