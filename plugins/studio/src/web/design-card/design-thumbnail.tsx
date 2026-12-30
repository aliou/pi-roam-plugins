import type { SessionId } from "@earendil-works/pi-roam/v1";
import { type Hold, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Library } from "../../contract.ts";
import { BuildIcon } from "../pane.tsx";
import type { RevisionTarget } from "../pane-route.ts";
import styles from "./design-card.module.css";
import { messages } from "./messages.ts";
import { thumbnailSize } from "./thumbnail-frame.ts";
import { useThumbnail } from "./use-thumbnail.ts";

type Props = {
  session: SessionId;
  target: RevisionTarget;
  library: Hold<typeof Library, readonly ["manifest"]>;
};

export function DesignThumbnail({ session, target, library }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(entry?.isIntersecting === true),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const held = library.kind === "ready" ? library.held : undefined;
  const known =
    visible &&
    held?.data.manifest.revisions.some(
      ({ artifact, task }) =>
        artifact === target.artifact && task === target.task,
    );
  const read = known ? held?.can.read : undefined;
  return (
    <span ref={ref} aria-hidden="true" className={styles.thumbnail}>
      {visible && read ? (
        <VisibleThumbnail session={session} target={target} read={read} />
      ) : (
        <Placeholder
          unavailable={visible && library.kind !== "loading" && !read}
        />
      )}
    </span>
  );
}

function VisibleThumbnail(props: Parameters<typeof useThumbnail>[0]) {
  const image = useThumbnail(props);
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (image) canvas.current?.getContext("2d")?.putImageData(image, 0, 0);
  }, [image]);
  return image ? (
    <canvas
      ref={canvas}
      width={thumbnailSize.width}
      height={thumbnailSize.height}
    />
  ) : (
    <Placeholder unavailable={image === null} />
  );
}

function Placeholder({ unavailable }: { unavailable: boolean }) {
  const { t } = useMessages(messages);
  return (
    <span title={unavailable ? t("previewUnavailable") : undefined}>
      <BuildIcon />
    </span>
  );
}
