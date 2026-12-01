import type { Material, Mesh, Object3D } from 'three/webgpu';

/**
 * Free the GPU geometry and material of an object and everything under it.
 * Textures are NOT disposed: they come from the shared bank (assets.ts) and
 * outlive any room or enemy. Call this after removing the object from the scene.
 */
export function disposeTree(root: Object3D): void {
  root.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const mat = mesh.material as Material | Material[];
    if (Array.isArray(mat)) for (const m of mat) m.dispose();
    else mat.dispose();
  });
}
