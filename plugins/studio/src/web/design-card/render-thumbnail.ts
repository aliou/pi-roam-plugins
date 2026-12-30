import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Line,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  OrthographicCamera,
  Points,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { validateParts } from "../../cad-output.ts";
import { loadScene } from "../viewer/load-scene.ts";
import { thumbnailSize } from "./thumbnail-frame.ts";

function cadModel(input: unknown) {
  const root = new Group();
  root.rotation.x = -Math.PI / 2;
  for (const { color, positions } of validateParts(input)) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    root.add(new Mesh(geometry, new MeshStandardMaterial({ color })));
  }
  return root;
}

function visibleBounds(root: Object3D) {
  root.updateMatrixWorld(true);
  const bounds = new Box3();
  const part = new Box3();
  root.traverseVisible((node) => {
    if (
      !(node instanceof Mesh || node instanceof Line || node instanceof Points)
    )
      return;
    const {
      geometry,
      material,
    }: {
      geometry: BufferGeometry;
      material: Material | Material[];
    } = node;
    const visible = Array.isArray(material)
      ? geometry.groups.some(
          ({ count, materialIndex }) =>
            count > 0 &&
            materialIndex !== undefined &&
            material[materialIndex]?.visible,
        )
      : material.visible;
    if (!visible) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (geometry.boundingBox?.isEmpty() === false)
      bounds.union(
        part.copy(geometry.boundingBox).applyMatrix4(node.matrixWorld),
      );
  });
  return bounds;
}

function thumbnailCamera(root: Object3D) {
  const bounds = visibleBounds(root);
  const size = bounds.getSize(new Vector3()).length();
  if (!Number.isFinite(size) || size <= 0) return null;
  const center = bounds.getCenter(new Vector3());
  const camera = new OrthographicCamera(-1, 1, 1, -1, size * 0.1, size * 4);
  camera.position
    .set(1, 0.85, 1.15)
    .normalize()
    .multiplyScalar(size * 2)
    .add(center);
  camera.lookAt(center);
  camera.updateMatrixWorld();
  bounds.applyMatrix4(camera.matrixWorldInverse);
  const { x, y } = bounds.getSize(new Vector3());
  const { x: cx, y: cy } = bounds.getCenter(new Vector3());
  const aspect = thumbnailSize.width / thumbnailSize.height;
  const halfHeight = Math.max(x / aspect, y) * 0.58;
  camera.left = cx - halfHeight * aspect;
  camera.right = cx + halfHeight * aspect;
  camera.bottom = cy - halfHeight;
  camera.top = cy + halfHeight;
  camera.updateProjectionMatrix();
  return camera;
}

export async function renderThumbnail(
  bundle: string,
  source: string,
  input: unknown,
) {
  const { width, height } = thumbnailSize;
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!gl) return null;
  const renderer = new WebGLRenderer({ canvas, context: gl, alpha: true });
  const resources = new Set<BufferGeometry | Material>();
  try {
    const { root } =
      input === undefined
        ? await loadScene(bundle, source)
        : { root: cadModel(input) };
    root.traverse((node) => {
      if ("geometry" in node && node.geometry instanceof BufferGeometry)
        resources.add(node.geometry);
      if (node instanceof Mesh) {
        for (const material of [node.material].flat()) resources.add(material);
      }
    });
    const camera = thumbnailCamera(root);
    if (!camera) return null;
    const scene = new Scene();
    const key = new DirectionalLight(0xffffff, 1.8);
    key.position.set(-2, 5, 3);
    scene.add(root, new HemisphereLight(0xffffff, 0x7d7770, 1.8), key);
    const output = document.createElement("canvas");
    output.width = width;
    output.height = height;
    const context = output.getContext("2d");
    if (!context) return null;
    renderer.setSize(width, height, false);
    renderer.render(scene, camera);
    context.drawImage(canvas, 0, 0);
    const image = context.getImageData(0, 0, width, height);
    return image.data.some((value, i) => i % 4 === 3 && value > 0)
      ? image
      : null;
  } finally {
    for (const resource of resources) resource.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
