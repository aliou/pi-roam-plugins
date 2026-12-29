import type { PerspectiveCamera, Vector3 } from "three";

export function updateCameraDepth(
  camera: PerspectiveCamera,
  target: Vector3,
  center: Vector3,
  radius: number,
) {
  const distance = camera.position.distanceTo(target);
  camera.near = Math.max(distance / 4000, 1e-9);
  camera.far = Math.max(
    radius * 200,
    camera.position.distanceTo(center) + radius * 4,
  );
  camera.updateProjectionMatrix();
}
