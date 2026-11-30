import * as THREE from 'three/webgpu';
import { TUNE } from './tune';

export interface Rig {
  camera: THREE.OrthographicCamera;
  look: THREE.Vector3;
  snapped: boolean;
}

export function createRig(aspect: number): Rig {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.15, 80);
  fitRig(camera, aspect);
  return { camera, look: new THREE.Vector3(), snapped: false };
}

export function fitRig(camera: THREE.OrthographicCamera, aspect: number): void {
  const h = TUNE.frustumH * 0.5;
  camera.top = h;
  camera.bottom = -h;
  camera.left = -h * aspect;
  camera.right = h * aspect;
  camera.updateProjectionMatrix();
}

const desired = new THREE.Vector3();

/** Fixed-pitch orthographic follow. Returns the camera-to-look distance for the DOF focus. */
export function updateRig(
  rig: Rig,
  x: number,
  z: number,
  yaw: number,
  cameraDt: number,
  shakeX: number,
  shakeY: number,
  snap: boolean,
): number {
  desired.set(x + Math.sin(yaw) * TUNE.lookAhead, 0.7, z + Math.cos(yaw) * TUNE.lookAhead);
  if (snap || !rig.snapped) {
    rig.look.copy(desired);
    rig.snapped = true;
  } else if (cameraDt > 0) {
    const k = 1 - Math.exp(-TUNE.follow * cameraDt);
    rig.look.lerp(desired, k);
  }
  rig.camera.position.set(rig.look.x + shakeX, rig.look.y + TUNE.camHeight + shakeY, rig.look.z + TUNE.camBack);
  rig.camera.lookAt(rig.look.x, rig.look.y, rig.look.z);
  rig.camera.updateMatrixWorld();
  return rig.camera.position.distanceTo(rig.look);
}
