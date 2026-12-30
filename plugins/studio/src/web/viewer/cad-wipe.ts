import {
  type Camera,
  MathUtils,
  type Object3D,
  type Scene,
  Vector4,
  type WebGLRenderer,
} from "three";

type WipeRenderer = Pick<
  WebGLRenderer,
  | "getPixelRatio"
  | "getScissor"
  | "getScissorTest"
  | "setScissor"
  | "setScissorTest"
  | "render"
> & { domElement: Pick<WebGLRenderer["domElement"], "width" | "height"> };

export function renderCadWipe(
  renderer: WipeRenderer,
  scene: Scene,
  camera: Camera,
  { left, right }: { left: Object3D; right: Object3D },
  fraction: number,
) {
  const { width, height } = renderer.domElement;
  const ratio = renderer.getPixelRatio();
  const split = Math.round(width * MathUtils.clamp(fraction, 0, 1));
  const scissor = renderer.getScissor(new Vector4());
  const scissorTest = renderer.getScissorTest();
  const leftVisible = left.visible;
  const rightVisible = right.visible;

  try {
    renderer.setScissorTest(true);
    if (split > 0) {
      renderer.setScissor(0, 0, split / ratio, height / ratio);
      left.visible = true;
      right.visible = false;
      renderer.render(scene, camera);
    }
    if (split < width) {
      renderer.setScissor(
        split / ratio,
        0,
        (width - split) / ratio,
        height / ratio,
      );
      left.visible = false;
      right.visible = true;
      renderer.render(scene, camera);
    }
  } finally {
    left.visible = leftVisible;
    right.visible = rightVisible;
    renderer.setScissor(scissor);
    renderer.setScissorTest(scissorTest);
  }
}
