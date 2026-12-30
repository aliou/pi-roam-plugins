import assert from "node:assert/strict";
import { it } from "node:test";
import { Group, PerspectiveCamera, Scene, Vector4 } from "three";
import { renderCadWipe } from "../src/web/viewer/cad-wipe.ts";

function stage() {
  const ratio = 1.5;
  const domElement = {
    width: Math.floor(101 * ratio),
    height: Math.floor(53 * ratio),
  };
  const left = new Group();
  left.name = "earlier";
  left.visible = false;
  const right = new Group();
  right.name = "selected";
  const grid = new Group();
  grid.name = "grid";
  const scene = new Scene().add(left, right, grid);
  const camera = new PerspectiveCamera(38, 101 / 53);
  const passes: {
    scissor: number[] | null;
    visible: string[];
    projection: number[];
  }[] = [];
  const savedScissor = new Vector4(2, 4, 40, 35);
  const scissor = savedScissor.clone();
  let scissorTest = false;
  const renderer = {
    domElement,
    getPixelRatio: () => ratio,
    getScissor: (target: Vector4) => target.copy(scissor),
    getScissorTest: () => scissorTest,
    setScissor(x: number | Vector4, y = 0, width = 0, height = 0) {
      if (x instanceof Vector4) scissor.copy(x);
      else scissor.set(x, y, width, height);
    },
    setScissorTest(enabled: boolean) {
      scissorTest = enabled;
    },
    render(scene: Scene, camera: PerspectiveCamera) {
      const visible: string[] = [];
      scene.traverseVisible((object) => {
        if (object.name) visible.push(object.name);
      });
      passes.push({
        scissor: scissorTest
          ? scissor.clone().multiplyScalar(ratio).round().toArray()
          : null,
        visible,
        projection: camera.projectionMatrix.toArray(),
      });
    },
  };
  return { renderer, scene, camera, left, right, passes, savedScissor };
}

it("covers an odd fractional-DPR drawing buffer once with one projection and shared grid", () => {
  const { renderer, scene, camera, left, right, passes } = stage();
  const projection = camera.projectionMatrix.toArray();

  renderCadWipe(renderer, scene, camera, { left, right }, 0.5);

  assert.deepEqual(passes, [
    { scissor: [0, 0, 76, 79], visible: ["earlier", "grid"], projection },
    { scissor: [76, 0, 75, 79], visible: ["selected", "grid"], projection },
  ]);
});

for (const [fraction, expected] of [
  [0, "selected"],
  [1, "earlier"],
] as const) {
  it(`renders only the ${expected} model at the ${fraction * 100}% endpoint`, () => {
    const { renderer, scene, camera, left, right, passes } = stage();

    renderCadWipe(renderer, scene, camera, { left, right }, fraction);

    assert.deepEqual(passes, [
      {
        scissor: [0, 0, 151, 79],
        visible: [expected, "grid"],
        projection: camera.projectionMatrix.toArray(),
      },
    ]);
  });
}

it("leaves the following single render unclipped with only the selected model", () => {
  const { renderer, scene, camera, left, right, passes } = stage();

  renderCadWipe(renderer, scene, camera, { left, right }, 0.7);
  renderer.render(scene, camera);

  assert.deepEqual(passes.at(-1), {
    scissor: null,
    visible: ["selected", "grid"],
    projection: camera.projectionMatrix.toArray(),
  });
});

it("restores visibility and renderer state when a pass fails", () => {
  const { renderer, scene, camera, left, right, savedScissor } = stage();
  renderer.render = () => {
    throw new Error("Graphics error");
  };

  assert.throws(
    () => renderCadWipe(renderer, scene, camera, { left, right }, 0.5),
    /Graphics error/,
  );

  assert.equal(left.visible, false);
  assert.equal(right.visible, true);
  assert.equal(renderer.getScissorTest(), false);
  assert.deepEqual(renderer.getScissor(new Vector4()), savedScissor);
});
