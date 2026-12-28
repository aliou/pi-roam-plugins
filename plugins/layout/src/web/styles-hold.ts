import { useLayoutEffect } from "react";
import bar from "./bar/title-bar.module.css";
import composer from "./composer/composer.module.css";
import styles from "./layout.module.css";
import start from "./start/start.module.css";

export function StylesHold() {
  useLayoutEffect(() => {
    const { classList } = document.documentElement;
    const names = [
      styles.layout,
      bar.bar,
      composer.composer,
      start.start,
    ].filter((name) => name !== undefined);
    classList.add(...names);
    return () => classList.remove(...names);
  }, []);
  return null;
}
