import {
  Box3,
  type Color,
  DoubleSide,
  FrontSide,
  MathUtils,
  Plane,
  Vector3,
} from "three";
import type { loadParts } from "./load-parts.ts";
import { createSectionSurface } from "./section-surface.ts";
import type { SectionAxis } from "./viewer-controls.ts";

type Parts = ReturnType<typeof loadParts>["parts"];

const axes = {
  x: { normal: new Vector3(1, 0, 0), component: 0 },
  y: { normal: new Vector3(0, 0, -1), component: 2 },
  z: { normal: new Vector3(0, 1, 0), component: 1 },
};
const formatter = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 3,
});

function dimensions(box: Box3) {
  const { x, y, z } = box.getSize(new Vector3());
  return `${[x, z, y].map((value) => formatter.format(value)).join(" × ")} mm`;
}

export function createCadInspection() {
  const layout = new Map<
    string,
    {
      part: Parts[number];
      box: Box3;
      direction: Vector3;
      color: Color;
      section: ReturnType<typeof createSectionSurface>;
    }
  >();
  const plane = new Plane();
  const activePlanes = [plane];
  const noPlanes: Plane[] = [];
  const moved = new Box3();
  const box = new Box3();
  let radius = 0;
  let amount = 0;
  let enabled = false;
  let axis: SectionAxis = "z";
  let offset = 50;
  let flipped = false;
  let ghosted = false;
  let showEdges = true;

  function positionCut() {
    if (!enabled) {
      for (const { section } of layout.values()) section.clear();
      return;
    }
    const { normal, component } = axes[axis];
    const start = normal.dot(moved.min);
    const end = normal.dot(moved.max);
    const position = MathUtils.lerp(
      Math.min(start, end),
      Math.max(start, end),
      offset / 100,
    );
    plane.normal.copy(normal).multiplyScalar(flipped ? 1 : -1);
    plane.constant = flipped ? -position : position;
    const facing = -plane.normal.getComponent(component);
    const coordinate = position * normal.getComponent(component);
    for (const { part, box, section } of layout.values()) {
      const local = coordinate - part.object.position.getComponent(component);
      if (
        local > box.min.getComponent(component) &&
        local < box.max.getComponent(component)
      )
        section.cut(component, local, facing);
      else section.clear();
    }
  }

  function positionParts() {
    moved.makeEmpty();
    const spacing = layout.size > 1 ? (radius * amount * 0.75) / 100 : 0;
    for (const { part, box: rest, direction } of layout.values()) {
      part.object.position.copy(direction).multiplyScalar(spacing);
      moved.union(box.copy(rest).translate(part.object.position));
    }
    positionCut();
  }

  function appearance() {
    const clipping = enabled ? activePlanes : noPlanes;
    for (const {
      part: { object, outline },
      section,
    } of layout.values()) {
      object.material.clippingPlanes = outline.material.clippingPlanes =
        clipping;
      object.material.side = enabled || ghosted ? DoubleSide : FrontSide;
      object.material.transparent = ghosted;
      object.material.opacity = ghosted ? 0.28 : 1;
      object.material.depthWrite = !ghosted;
      object.material.needsUpdate = true;
      outline.visible = showEdges;
      outline.material.opacity = ghosted ? 0.32 : 0.65;
      section.display(ghosted);
    }
  }

  return {
    setParts(parts: Parts, bounds: Box3, center: Vector3, size: number) {
      layout.clear();
      radius = size;
      for (const [index, part] of parts.entries()) {
        const box = new Box3().setFromObject(part.object);
        const direction = box.getCenter(new Vector3()).sub(center);
        if (direction.length() < radius * 0.01) {
          const angle = (index * 2 * Math.PI) / parts.length;
          direction.set(Math.cos(angle), 0, Math.sin(angle));
        }
        const color = part.object.material.color.clone();
        layout.set(part.id, {
          part,
          box,
          direction: direction.normalize(),
          color,
          section: createSectionSurface(part.object, radius),
        });
      }
      positionParts();
      appearance();
      return dimensions(bounds);
    },
    size(id: string) {
      const entry = layout.get(id);
      return entry ? dimensions(entry.box) : "";
    },
    highlight(id: string, accent: Color) {
      for (const [partId, { part, color, section }] of layout) {
        const { object, outline } = part;
        object.material.color.copy(color);
        if (partId === id) object.material.color.lerp(accent, 0.87);
        outline.material.color.copy(object.material.color).multiplyScalar(0.22);
        section.highlight(object.material.color);
      }
    },
    explode(value: number) {
      amount = value;
      positionParts();
    },
    clip(
      cut: boolean,
      direction: SectionAxis,
      position: number,
      flip: boolean,
    ) {
      if (enabled !== cut) {
        enabled = cut;
        appearance();
      }
      axis = direction;
      offset = position;
      flipped = flip;
      positionCut();
    },
    display(transparent: boolean, edges: boolean) {
      ghosted = transparent;
      showEdges = edges;
      appearance();
    },
    includes(point: Vector3) {
      return !enabled || plane.distanceToPoint(point) >= 0;
    },
    cutFaces() {
      return Array.from(layout.values())
        .filter(
          ({ part, section }) => part.object.visible && section.cap.visible,
        )
        .map(({ section }) => section.cap);
    },
  };
}
