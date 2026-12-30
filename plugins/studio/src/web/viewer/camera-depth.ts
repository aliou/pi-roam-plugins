import type { PerspectiveCamera, Vector3 } from "three";

export function setPartsProjection(camera: PerspectiveCamera, inset: number) {
  camera.zoom = 1 - inset;
  const halfWidth = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
  camera.filmOffset = (inset * halfWidth * camera.getFilmWidth()) / camera.zoom;
}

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
