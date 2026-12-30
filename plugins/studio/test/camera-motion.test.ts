import assert from "node:assert/strict";
import { it } from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import type { OrbitControls as OrbitControlsType } from "three/addons";
import { createCameraMotion } from "../src/web/viewer/camera-motion.ts";

const { OrbitControls }: { OrbitControls: typeof OrbitControlsType } =
  await import(import.meta.resolve("three/addons/controls/OrbitControls.js"));

function cameraMotion(
  pose = { position: new Vector3(0, 0, 10), target: new Vector3() },
  update = () => {},
) {
  const pending = new Map<number, FrameRequestCallback>();
  let next = 0;
  let reduced = false;
  const motion = createCameraMotion(
    pose,
    (position, target) => {
      pose.position.copy(position);
      pose.target.copy(target);
      update();
    },
    () => reduced,
    {
      requestAnimationFrame(callback) {
        pending.set(++next, callback);
        return next;
      },
      cancelAnimationFrame(id) {
        pending.delete(id);
      },
    },
  );
  return {
    ...motion,
    pose,
    reduceMotion() {
      reduced = true;
    },
    frame(time: number) {
      const callbacks = Array.from(pending.values());
      pending.clear();
      for (const callback of callbacks) callback(time);
    },
  };
}

it("orbits without shrinking the camera distance between opposing views", () => {
  const camera = cameraMotion();
  camera.move(new Vector3(0, 0, -10), new Vector3(), true);

  camera.frame(0);
  camera.frame(150);

  assert.equal(camera.pose.position.length().toFixed(5), "10.00000");
  assert.equal(Math.abs(camera.pose.position.z).toFixed(5), "0.00000");
  camera.frame(300);
  assert.deepEqual(camera.pose.position.toArray(), [0, 0, -10]);
});

it("does not undo a manual orbit after cancellation", () => {
  const camera = cameraMotion();
  camera.move(new Vector3(10, 0, 0), new Vector3(), true);
  camera.frame(0);
  camera.frame(150);

  camera.cancel();
  camera.pose.position.set(0, 10, 0);
  camera.frame(400);

  assert.deepEqual(camera.pose.position.toArray(), [0, 10, 0]);
});

it("starts a replacement move from the visible pose, not the superseded destination", () => {
  const camera = cameraMotion();
  camera.move(new Vector3(10, 0, 0), new Vector3(), true);
  camera.frame(0);
  camera.frame(100);
  const before = camera.pose.position.clone();

  camera.move(new Vector3(0, 10, 0), new Vector3(), true);
  camera.frame(125);

  assert.equal(camera.pose.position.distanceTo(before).toFixed(5), "0.00000");
  camera.frame(425);
  assert.deepEqual(camera.pose.position.toArray(), [0, 10, 0]);
});

it("moves to the final pose immediately with reduced motion", () => {
  const camera = cameraMotion();
  camera.reduceMotion();

  camera.move(new Vector3(4, 12, 0), new Vector3(4, 2, 0), true);

  assert.deepEqual(camera.pose.position.toArray(), [4, 12, 0]);
  assert.deepEqual(camera.pose.target.toArray(), [4, 2, 0]);
});

it("keeps OrbitControls oriented through the last frame of Top from behind", () => {
  const camera = new PerspectiveCamera();
  camera.position.set(0, 0, -10);
  const orbit = new OrbitControls(camera);
  const motion = cameraMotion(
    { position: camera.position, target: orbit.target },
    () => orbit.update(),
  );
  const top = new Vector3(0, 10, 0.00001);
  motion.move(top, new Vector3(), true);
  const orientation = camera.quaternion.clone();
  for (let time = 0; time <= 300; time += 5) {
    motion.frame(time);
    assert.ok(
      camera.quaternion.angleTo(orientation) < 0.12,
      `Jump at ${time} ms`,
    );
    assert.ok(Math.abs(camera.position.length() - 10) < 1e-8);
    orientation.copy(camera.quaternion);
  }
  assert.ok(camera.position.distanceTo(top) < 1e-8);
  assert.ok(camera.getWorldDirection(new Vector3()).y < -0.99999);
  assert.ok(
    new Vector3(1, 0, 0).applyQuaternion(camera.quaternion).x > 0.99999,
  );
});
