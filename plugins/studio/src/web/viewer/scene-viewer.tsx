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
import type { CadWipe } from "../cad-comparison.ts";
import type { ViewerChrome } from "./scene-frame.ts";
import { validSceneLabel } from "./scene-label.ts";
import { type ViewerTheme, watchViewerTheme } from "./viewer-theme.ts";

type ViewerProps = {
  source: string;
  parts?: CadPart[];
  comparison?: CadWipe | null;
  floatingChrome?: boolean;
  menusBlocked?: boolean;
  onOpenParameters?: () => void;
  onPartsAvailable?: (focusParts: (() => void) | null) => void;
  onSelectPart?: (id: string | null) => void;
};

export function SceneViewer(props: ViewerProps) {
  const { source, parts } = props;
  const cad = parts !== undefined;
  const [input, setInput] = useState({ source, cad, attempt: 0 });
  if (input.source !== source || input.cad !== cad)
    setInput({ source, cad, attempt: input.attempt + 1 });
  return (
    <Runtime
      key={input.attempt}
      {...props}
      retry={() => setInput({ source, cad, attempt: input.attempt + 1 })}
    />
  );
}

function Runtime({
  source,
  parts,
  comparison = null,
  floatingChrome = false,
  menusBlocked = false,
  onOpenParameters,
  onPartsAvailable,
  onSelectPart,
  retry,
}: ViewerProps & { retry: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [failed, fail] = useState(false);
  const parameters = parts !== undefined && onOpenParameters !== undefined;
  const openParameters = useEffectEvent(() => {
    if (parameters && !menusBlocked) onOpenParameters?.();
  });
  const partsAvailable = useEffectEvent((focusParts: (() => void) | null) => {
    onPartsAvailable?.(focusParts);
  });
  const select = useEffectEvent((id: string | null) => onSelectPart?.(id));
  const isCurrentPart = useEffectEvent(
    (id: string) =>
      !comparison && (!parts || parts.some((part) => part.id === id)),
  );
  const readyFrame = useRef<Window | null>(null);
  const sentParts = useRef<CadPart[] | undefined>(undefined);
  const start = useEffectEvent((child: Window, theme: ViewerTheme) => {
    const chrome: ViewerChrome = { floatingChrome, parameters, menusBlocked };
    sentParts.current = parts;
    child.postMessage({ scene: source, parts, comparison, theme, chrome }, "*");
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
        partsAvailable(null);
        readyFrame.current = child;
        start(child, theme);
      }
      if (readyFrame.current !== child) return;
      if (event.data === "ad.studio.parts-ready") {
        partsAvailable(() => {
          frame.current?.focus();
          child.postMessage("ad.studio.focus-parts", "*");
        });
        return;
      }
      if (event.data === "ad.studio.open-parameters") {
        openParameters();
        return;
      }
      const id: unknown = event.data?.selectedPart;
      if (id === null || (validSceneLabel(id) && isCurrentPart(id))) select(id);
    }
    window.addEventListener("message", receive);
    return () => {
      readyFrame.current = null;
      partsAvailable(null);
      sentParts.current = undefined;
      clearTimeout(timer);
      window.removeEventListener("message", receive);
      unwatch();
    };
  }, [url]);
  useLayoutEffect(() => {
    const child = readyFrame.current;
    if (!child || parts === undefined) return;
    child.postMessage(
      { parts: parts === sentParts.current ? undefined : parts, comparison },
      "*",
    );
    sentParts.current = parts;
  }, [parts, comparison]);
  useLayoutEffect(() => {
    const chrome: ViewerChrome = { floatingChrome, parameters, menusBlocked };
    readyFrame.current?.postMessage({ chrome }, "*");
  }, [floatingChrome, parameters, menusBlocked]);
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
      data-studio-floating-chrome={floatingChrome ? "" : undefined}
      style={{
        border: 0,
        display: "block",
        width: "100%",
        height: "100%",
        background: "var(--semantic-color-background-canvas)",
      }}
    />
  );
}
