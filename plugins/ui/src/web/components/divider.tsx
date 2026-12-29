import type { KeyboardEvent, PointerEvent } from "react";
import styles from "./divider.module.css";

export function Divider({
  label,
  value,
  min,
  max,
  onCancel,
  onDrag,
  onDrop,
  onStep,
}: {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly onCancel: () => void;
  readonly onDrag: (x: number) => void;
  readonly onDrop: (x: number) => void;
  readonly onStep: (direction: number) => void;
}) {
  const drag = (event: PointerEvent) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      onDrag(event.clientX);
  };
  const step = (event: KeyboardEvent) => {
    const direction = { ArrowLeft: 1, ArrowRight: -1 }[event.key];
    if (direction === undefined) return;
    event.preventDefault();
    onStep(direction);
  };
  return (
    // biome-ignore lint/a11y/useSemanticElements: a focusable separator is the ARIA pattern for a splitter
    <div
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemax={max}
      aria-valuemin={min}
      aria-valuenow={value}
      className={styles.divider}
      onKeyDown={step}
      onLostPointerCapture={onCancel}
      onPointerDown={(event) =>
        event.currentTarget.setPointerCapture(event.pointerId)
      }
      onPointerMove={drag}
      onPointerUp={(event) => onDrop(event.clientX)}
      role="separator"
      tabIndex={0}
    />
  );
}
