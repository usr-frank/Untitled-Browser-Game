import * as THREE from 'three/webgpu';

export const GRADE_SIZE = 16;

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/**
 * 16³ LUT. Teal in the shadows, a little gold in the highlights, mild contrast.
 * Sampled in display space after the pipeline's tone map would be ideal; this
 * one is gentle enough to sit in front of ACES and still read.
 */
export function createGradeLut(): THREE.Data3DTexture {
  const size = GRADE_SIZE;
  const data = new Uint8Array(size * size * size * 4);
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const l = (r * 0.2126 + g * 0.7152 + b * 0.0722) / (size - 1);
        const contrast = (v: number) => clamp01((v - 0.5) * 1.12 + 0.5);
        let R = contrast(r / (size - 1));
        let G = contrast(g / (size - 1));
        let B = contrast(b / (size - 1));
        const shadow = Math.pow(1 - l, 1.55);
        const high = Math.pow(l, 1.3);
        R = clamp01(R - shadow * 0.09 + high * 0.11);
        G = clamp01(G + shadow * 0.035 + high * 0.04);
        B = clamp01(B + shadow * 0.1 - high * 0.055);
        const i = (r + g * size + b * size * size) * 4;
        data[i] = Math.round(R * 255);
        data[i + 1] = Math.round(G * 255);
        data[i + 2] = Math.round(B * 255);
        data[i + 3] = 255;
      }
    }
  }
  const lut = new THREE.Data3DTexture(data, size, size, size);
  lut.format = THREE.RGBAFormat;
  lut.type = THREE.UnsignedByteType;
  lut.minFilter = THREE.LinearFilter;
  lut.magFilter = THREE.LinearFilter;
  lut.wrapS = THREE.ClampToEdgeWrapping;
  lut.wrapT = THREE.ClampToEdgeWrapping;
  lut.wrapR = THREE.ClampToEdgeWrapping;
  lut.colorSpace = THREE.NoColorSpace;
  lut.flipY = false;
  lut.generateMipmaps = false;
  lut.needsUpdate = true;
  return lut;
}
