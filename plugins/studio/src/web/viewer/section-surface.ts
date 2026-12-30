import {
  BufferGeometry,
  type Color,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  ShaderMaterial,
} from "three";
import type { loadParts } from "./load-parts.ts";
import { isClosedMesh, sliceSection } from "./section-slice.ts";

export function createSectionSurface(
  object: ReturnType<typeof loadParts>["parts"][number]["object"],
  radius: number,
) {
  const contour = new LineSegments(
    new BufferGeometry(),
    new LineBasicMaterial({ depthWrite: false }),
  );
  contour.renderOrder = 2;
  const uniforms = {
    surfaceColor: { value: object.material.color.clone() },
    spacing: { value: radius / 37 },
    opacity: { value: 1 },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 localPosition;
      void main() {
        localPosition = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 surfaceColor;
      uniform float spacing;
      uniform float opacity;
      varying vec3 localPosition;
      void main() {
        float phase = (localPosition.x + localPosition.y + localPosition.z) / spacing;
        float width = max(fwidth(phase), 0.001);
        float line = 1.0 - smoothstep(0.06, 0.06 + width, abs(fract(phase) - 0.5));
        float ink = line * (1.0 - smoothstep(0.2, 0.6, width));
        gl_FragColor = vec4(surfaceColor * mix(0.9, 0.43, ink), opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const cap = new Mesh(new BufferGeometry(), material);
  object.add(cap, contour);
  contour.visible = cap.visible = false;
  let closed: boolean | undefined;
  let previous: { axis: number; position: number; facing: number } | undefined;

  function geometry(values: number[]) {
    const mesh = new BufferGeometry();
    if (values.length)
      mesh.setAttribute("position", new Float32BufferAttribute(values, 3));
    return mesh;
  }

  function update(lines: number[], faces: number[]) {
    contour.geometry.dispose();
    cap.geometry.dispose();
    contour.geometry = geometry(lines);
    cap.geometry = geometry(faces);
    contour.visible = lines.length > 0;
    cap.visible = faces.length > 0;
  }

  return {
    cap,
    clear() {
      if (!previous) return;
      previous = undefined;
      update([], []);
    },
    cut(axis: number, position: number, facing: number) {
      if (
        previous?.axis === axis &&
        previous.position === position &&
        previous.facing === facing
      )
        return;
      previous = { axis, position, facing };
      const { lines, faces } = sliceSection(
        object.geometry,
        axis,
        position,
        facing,
        () => (closed ??= isClosedMesh(object.geometry)),
      );
      update(lines, faces);
    },
    highlight(color: Color | null) {
      contour.material.color.copy(color ?? object.material.color);
      if (!color) contour.material.color.multiplyScalar(0.27);
    },
    display(ghosted: boolean) {
      material.transparent = ghosted;
      material.depthWrite = !ghosted;
      uniforms.opacity.value = ghosted ? 0.48 : 1;
      material.needsUpdate = true;
    },
  };
}
