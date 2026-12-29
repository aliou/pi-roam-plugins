import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Frame } from "../../frame.ts";

export function SceneViewer({ source }: { source: string }) {
  const [attempt, retry] = useState(0);
  return (
    <Runtime
      key={`${attempt}:${source}`}
      source={source}
      retry={() => retry(attempt + 1)}
    />
  );
}

function Runtime({ source, retry }: { source: string; retry: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [failed, fail] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => fail(true), 15000);
    function receive(event: MessageEvent) {
      const child = frame.current?.contentWindow;
      if (!child || event.source !== child || event.origin !== "null") return;
      if (event.data === "ad.builds.accepted") clearTimeout(timer);
      if (event.data === "ad.builds.ready")
        child.postMessage({ scene: source }, "*");
    }
    window.addEventListener("message", receive);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("message", receive);
    };
  }, [source]);
  const hold = useHeld(Frame, {}, []);
  const plain = hold.kind === "ready" ? hold.held.plain : undefined;
  const action = useAction(plain);
  const ask = useEffectEvent(action.overlap);
  const [url, setUrl] = useState<string>();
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
        background: "#151a22",
      }}
    />
  );
}
