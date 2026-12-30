import {
  Color,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  type Vector3,
} from "three";

export function createFloorGrid() {
  const uniforms = {
    grid: { value: new Color() },
    axis: { value: new Color() },
    majorStep: { value: 1 },
    stepBlend: { value: 0 },
  };
  const mesh = new Mesh(
    new PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 floorPosition;
        varying vec2 floorOffset;
        varying vec4 clipPosition;
        void main() {
          floorOffset = position.xz;
          floorPosition = (modelMatrix * vec4(position, 1.0)).xz;
          clipPosition = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = clipPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 grid;
        uniform vec3 axis;
        uniform float majorStep;
        uniform float stepBlend;
        varying vec2 floorPosition;
        varying vec2 floorOffset;
        varying vec4 clipPosition;

        vec2 lines(vec2 point, vec2 pixel, float spacing) {
          vec2 spacingPixels = spacing / pixel;
          vec2 distanceToLine = abs(fract(point / spacing + 0.5) - 0.5) * spacingPixels;
          return (1.0 - smoothstep(0.0, 0.9, distanceToLine))
            * smoothstep(2.0, 5.5, spacingPixels);
        }

        void main() {
          vec2 pixel = max(fwidth(floorPosition), vec2(0.000001));
          vec2 minorLines = lines(floorPosition, pixel, majorStep * 0.1);
          vec2 majorLines = lines(floorPosition, pixel, majorStep);
          vec2 nextLines = lines(floorPosition, pixel, majorStep * 10.0);
          float blend = smoothstep(0.45, 0.95, stepBlend);
          float fine = max(minorLines.x, minorLines.y) * (1.0 - blend) * 0.10;
          float mid = max(majorLines.x, majorLines.y) * mix(0.24, 0.10, blend);
          float coarse = max(nextLines.x, nextLines.y) * blend * 0.24;
          vec2 origin = abs(floorPosition) / pixel;
          float axes = 1.0 - smoothstep(0.0, 1.0, min(origin.x, origin.y));
          vec2 ticks = mix(majorLines.yx, nextLines.yx, blend) * (1.0 - smoothstep(1.0, 3.2, origin));
          axes = max(axes, max(ticks.x, ticks.y));
          float vertical = abs(clipPosition.y / clipPosition.w);
          float fade = (1.0 - smoothstep(0.18, 0.96, length(floorOffset)))
            * (1.0 - smoothstep(0.38, 1.02, vertical));
          gl_FragColor = vec4(mix(grid, axis, axes), max(max(fine, max(mid, coarse)), axes * 0.76) * fade);
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  mesh.renderOrder = -1;

  return {
    mesh,
    setColors(grid: number, axis: number) {
      uniforms.grid.value.setHex(grid);
      uniforms.axis.value.setHex(axis);
    },
    place(target: Vector3, distance: number, radius: number, floor: number) {
      const extent = Math.max(distance * 1.75, radius * 2.5);
      mesh.scale.setScalar(extent);
      mesh.position.set(target.x, floor - radius * 0.002, target.z);
      const step = Math.log10(Math.max(distance / 9, 0.000001));
      uniforms.majorStep.value = 10 ** Math.floor(step);
      uniforms.stepBlend.value = step - Math.floor(step);
    },
  };
}
