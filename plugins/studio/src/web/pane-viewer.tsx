import type { ComponentProps } from "react";
import styles from "./pane.module.css";
import { SceneViewer } from "./viewer/scene-viewer.tsx";

export function PaneViewer(
  scene: Omit<ComponentProps<typeof SceneViewer>, "floatingChrome">,
) {
  return (
    <div className={styles.canvas}>
      <SceneViewer {...scene} floatingChrome />
    </div>
  );
}
