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
  const cad = parts !== undefined;
  const [input, setInput] = useState({ source, cad, attempt: 0 });
  if (input.source !== source || input.cad !== cad)
    setInput({ source, cad, attempt: input.attempt + 1 });
  return (
    <Runtime
      key={input.attempt}
      source={source}
      parts={parts}
      onSelectPart={onSelectPart}
      retry={() => setInput({ source, cad, attempt: input.attempt + 1 })}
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
  const isCurrentPart = useEffectEvent(
    (id: string) => !parts || parts.some((part) => part.id === id),
  );
  const readyFrame = useRef<Window | null>(null);
  const start = useEffectEvent((child: Window, theme: ViewerTheme) => {
    child.postMessage({ scene: source, parts, theme }, "*");
  });
  const [url, setUrl] = useState<string>();
  useLayoutEffect(() => {
    const node = frame.current;
    if (!node || !url) return;
    const timer = setTimeout(() => fail(true), 15000);
    let theme: ViewerTheme;
    const unwatch = watchViewerTheme(node, (next) => {
      theme = next;
      readyFrame.current?.postMessage({ theme }, "*");
    });
    function receive(event: MessageEvent) {
      const child = frame.current?.contentWindow;
      if (!child || event.source !== child || event.origin !== "null") return;
      if (event.data === "ad.studio.accepted") clearTimeout(timer);
      if (event.data === "ad.studio.ready") {
        readyFrame.current = child;
        start(child, theme);
      }
      const id: unknown = event.data?.selectedPart;
      if (
        readyFrame.current &&
        (id === null || (validSceneLabel(id) && isCurrentPart(id)))
      )
        select(id);
    }
    window.addEventListener("message", receive);
    return () => {
      readyFrame.current = null;
      clearTimeout(timer);
      window.removeEventListener("message", receive);
      unwatch();
    };
  }, [url]);
  useLayoutEffect(() => {
    if (parts !== undefined) readyFrame.current?.postMessage({ parts }, "*");
  }, [parts]);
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
