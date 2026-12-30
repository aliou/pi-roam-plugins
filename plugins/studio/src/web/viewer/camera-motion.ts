import { MathUtils, Spherical, Vector3 } from "three";

type Pose = { position: Vector3; target: Vector3 };
type Frames = Pick<Window, "requestAnimationFrame" | "cancelAnimationFrame">;

export function createTransition(frames: Frames, reduced: () => boolean) {
  let pending: number | undefined;

  function cancel() {
    if (pending !== undefined) frames.cancelAnimationFrame(pending);
    pending = undefined;
  }

  function run(duration: number, apply: (progress: number) => void) {
    cancel();
    if (reduced() || duration === 0) {
      apply(1);
      return;
    }
    let start: number | undefined;
    function tick(time: number) {
      start ??= time;
      const progress = (time - start) / duration;
      pending = undefined;
      if (progress >= 1 || reduced()) {
        apply(1);
        return;
      }
      apply(progress * progress * (3 - 2 * progress));
      pending = frames.requestAnimationFrame(tick);
    }
    pending = frames.requestAnimationFrame(tick);
  }

  return { run, cancel };
}

export function createCameraMotion(
  current: Pose,
  apply: (position: Vector3, target: Vector3) => void,
  reduced: () => boolean,
  frames: Frames,
) {
  const { run, cancel } = createTransition(frames, reduced);

  function move(position: Vector3, target: Vector3, animate: boolean) {
    cancel();
    const from = current.position.clone().sub(current.target);
    const to = position.clone().sub(target);
    const distance = from.length();
    const destination = to.length();
    if (!animate || reduced() || !distance) {
      apply(position, target);
      return;
    }

    const origin = current.target.clone();
    const start = new Spherical().setFromVector3(from).makeSafe();
    const end = new Spherical().setFromVector3(to).makeSafe();
    const turn = Math.atan2(
      Math.sin(end.theta - start.theta),
      Math.cos(end.theta - start.theta),
    );
    const nextTarget = new Vector3();
    const nextPosition = new Vector3();
    run(300, (progress) => {
      if (progress === 1) {
        apply(position, target);
        return;
      }
      nextTarget.lerpVectors(origin, target, progress);
      nextPosition
        .setFromSphericalCoords(
          MathUtils.lerp(distance, destination, progress),
          MathUtils.lerp(start.phi, end.phi, progress),
          start.theta + turn * progress,
        )
        .add(nextTarget);
      apply(nextPosition, nextTarget);
    });
  }

  return { move, cancel };
}
