import {
  BufferAttribute,
  BufferGeometry,
  Color,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from "three";
import { validateParts } from "../../cad-output.ts";

const zUpToYUp = new Matrix4().set(
  1,
  0,
  0,
  0,
  0,
  0,
  1,
  0,
  0,
  -1,
  0,
  0,
  0,
  0,
  0,
  1,
);

const crease = 20;

function smoothCurves(geometry: BufferGeometry) {
  geometry.computeVertexNormals();
  const position = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const groups = new Map<string, number[] | null>();
  const point = new Vector3();
  for (let index = 0; index < position.count; index++) {
    point.fromBufferAttribute(position, index);
    const key = `${point.x},${point.y},${point.z}`;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [index]);
    else if (group?.length === 32) groups.set(key, null);
    else group?.push(index);
  }

  const smoothed = normals.clone();
  const face = new Vector3();
  const candidate = new Vector3();
  const sum = new Vector3();
  const threshold = Math.cos((crease * Math.PI) / 180);
  for (const group of groups.values()) {
    if (!group || group.length < 2) continue;
    for (const index of group) {
      face.fromBufferAttribute(normals, index);
      sum.copy(face);
      for (const neighbor of group) {
        if (index === neighbor) continue;
        candidate.fromBufferAttribute(normals, neighbor);
        if (candidate.dot(face) > threshold) sum.add(candidate);
      }
      sum.normalize();
      smoothed.setXYZ(index, sum.x, sum.y, sum.z);
    }
  }
  geometry.setAttribute("normal", smoothed);
}

export function loadParts(input: unknown) {
  const root = new Group();
  const parts = validateParts(input).map(({ id, name, color, positions }) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new BufferAttribute(positions.slice(), 3),
    );
    geometry.applyMatrix4(zUpToYUp);
    smoothCurves(geometry);
    const outline = new LineSegments(
      new EdgesGeometry(geometry, crease),
      new LineBasicMaterial({
        color: new Color(color).multiplyScalar(0.22),
        opacity: 0.65,
        transparent: true,
        depthWrite: false,
      }),
    );
    const object = new Mesh(
      geometry,
      new MeshStandardMaterial({
        color,
        roughness: 0.85,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    );
    outline.renderOrder = 1;
    object.add(outline);
    root.add(object);
    return { id, label: name, object, outline };
  });
  return { root, parts, views: [], layers: [] };
}
