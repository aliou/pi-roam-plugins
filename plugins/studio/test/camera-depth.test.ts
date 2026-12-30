import assert from "node:assert/strict";
import { it } from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import {
  setPartsProjection,
  updateCameraDepth,
} from "../src/web/viewer/camera-depth.ts";

it("keeps a tiny isolated part inside the depth range of a large assembly", () => {
  const camera = new PerspectiveCamera(38, 1, 1, 200_000);
  const target = new Vector3();
  camera.position.set(0, 0, 0.003);
  camera.lookAt(target);
  camera.updateMatrixWorld();

  updateCameraDepth(camera, target, target, 1000);

  for (const z of [-0.001, 0.001]) {
    const projected = new Vector3(0, 0, z).project(camera);
    assert.ok(
      projected.z > -1 && projected.z < 1,
      `Depth at ${z}: ${projected.z}`,
    );
  }
});

it("keeps the orbit target centered in the uncovered canvas when Parts is open", () => {
  const camera = new PerspectiveCamera(38, 1.4);
  const target = new Vector3();
  const point = new Vector3(0, 1, 0);
  camera.position.set(0, 0, 10);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const before = point.clone().project(camera).y;

  setPartsProjection(camera, 0.3);
  updateCameraDepth(camera, target, target, 4);

  assert.equal(target.clone().project(camera).x.toFixed(5), "-0.30000");
  assert.equal(
    (point.clone().project(camera).y / before).toFixed(5),
    "0.70000",
  );
  assert.deepEqual(camera.position.toArray(), [0, 0, 10]);
});
