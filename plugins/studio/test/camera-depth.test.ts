import assert from "node:assert/strict";
import { it } from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import { updateCameraDepth } from "../src/web/viewer/camera-depth.ts";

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
