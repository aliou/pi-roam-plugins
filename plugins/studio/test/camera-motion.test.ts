import assert from "node:assert/strict";
import { it } from "node:test";
import { Vector3 } from "three";
import { createCameraMotion } from "../src/web/viewer/camera-motion.ts";

function cameraMotion() {
  const pose = { position: new Vector3(0, 0, 10), target: new Vector3() };
  const pending = new Map<number, FrameRequestCallback>();
  let next = 0;
  let reduced = false;
  const motion = createCameraMotion(
    pose,
    (position, target) => {
      pose.position.copy(position);
      pose.target.copy(target);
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
