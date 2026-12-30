import {
  Box2,
  type Box3,
  type PerspectiveCamera,
  Vector2,
  Vector3,
} from "three";

export function setPartsProjection(camera: PerspectiveCamera, inset: number) {
  camera.zoom = 1 - inset;
  const halfWidth = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
  camera.filmOffset = (inset * halfWidth * camera.getFilmWidth()) / camera.zoom;
}

export function partsProjectionInset(
  camera: PerspectiveCamera,
  bounds: Box3,
  panel: Box2,
) {
  const inset = (1 - panel.min.x) / 2;
  if (inset < 1 / 3 || bounds.isEmpty()) return 0;
  const projected = new Box2();
  const point = new Vector3();
  for (const x of [bounds.min.x, bounds.max.x]) {
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) {
        point.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
        if (point.z >= 0) return Math.min(inset, 0.56);
        point.applyMatrix4(camera.projectionMatrix);
        projected.expandByPoint(new Vector2(point.x, point.y));
      }
    }
  }
  return projected.intersectsBox(panel) ? Math.min(inset, 0.56) : 0;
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
