import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { CadPart } from "../../cad-output.ts";
import { Frame } from "../../frame.ts";
import { validSceneLabel } from "./scene-label.ts";
import { type ViewerTheme, watchViewerTheme } from "./viewer-theme.ts";

type ViewerProps = {
  source: string;
  parts?: CadPart[];
  onSelectPart?: (id: string | null) => void;
};

export function SceneViewer({ source, parts, onSelectPart }: ViewerProps) {
  const [input, setInput] = useState({ source, parts, attempt: 0 });
  if (input.source !== source || input.parts !== parts)
    setInput({ source, parts, attempt: input.attempt + 1 });
  return (
    <Runtime
      key={input.attempt}
      source={source}
      parts={parts}
      onSelectPart={onSelectPart}
      retry={() => setInput({ source, parts, attempt: input.attempt + 1 })}
    />
  );
}

function Runtime({
  source,
  parts,
  onSelectPart,
  retry,
}: ViewerProps & { retry: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [failed, fail] = useState(false);
  const select = useEffectEvent((id: string | null) => onSelectPart?.(id));
  const [url, setUrl] = useState<string>();
  useLayoutEffect(() => {
    const node = frame.current;
    if (!node || !url) return;
    const timer = setTimeout(() => fail(true), 15000);
    let ready = false;
    let theme: ViewerTheme;
    const unwatch = watchViewerTheme(node, (next) => {
      theme = next;
      if (ready) node.contentWindow?.postMessage({ theme }, "*");
    });
    function receive(event: MessageEvent) {
      const child = frame.current?.contentWindow;
      if (!child || event.source !== child || event.origin !== "null") return;
      if (event.data === "ad.studio.accepted") clearTimeout(timer);
      if (event.data === "ad.studio.ready") {
        ready = true;
        child.postMessage({ scene: source, parts, theme }, "*");
      }
      const id: unknown = event.data?.selectedPart;
      if (
        ready &&
        (id === null ||
          (validSceneLabel(id) &&
            (!parts || parts.some((part) => part.id === id))))
      )
        select(id);
    }
    window.addEventListener("message", receive);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("message", receive);
      unwatch();
    };
  }, [source, parts, url]);
  const hold = useHeld(Frame, {}, []);
  const plain = hold.kind === "ready" ? hold.held.plain : undefined;
  const action = useAction(plain);
  const ask = useEffectEvent(action.overlap);
  useEffect(() => {
    if (!plain) return;
    let active = true;
    void ask((ctx) => plain.address({}, ctx)).then((result) => {
      if (!active) return;
      if (result.kind === "done") setUrl(result.value);
      else fail(true);
    });
    return () => {
      active = false;
    };
  }, [plain]);
  if (failed)
    return (
      <button type="button" onClick={retry}>
        Retry loading 3D view
      </button>
    );
  if (!url) return <p>Loading 3D view…</p>;
  return (
    <iframe
      ref={frame}
      title="Interactive 3D scene"
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      src={url}
      style={{
        border: 0,
        borderRadius: 12,
        display: "block",
        width: "100%",
        height: "100%",
        background: "var(--semantic-color-background-canvas)",
      }}
    />
  );
}
