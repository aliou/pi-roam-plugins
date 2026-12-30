import type { CadPart } from "../../cad-output.ts";

export const thumbnailSize = { width: 144, height: 104 } as const;

export type ThumbnailInput = { scene: string; parts?: CadPart[] };

export function captureThumbnail(
  url: string,
  input: ThumbnailInput,
  signal: AbortSignal,
): Promise<ImageData | null> {
  signal.throwIfAborted();
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.hidden = true;
    frame.sandbox.add("allow-scripts");
    frame.referrerPolicy = "no-referrer";
    let sent = false;
    function finish(image: ImageData | null) {
      signal.removeEventListener("abort", abort);
      window.removeEventListener("message", receive);
      frame.remove();
      resolve(image);
    }
    function abort() {
      finish(null);
    }
    function receive(event: MessageEvent) {
      const child = frame.contentWindow;
      if (!child || event.source !== child || event.origin !== "null") return;
      if (!sent && event.data === "ad.studio.ready") {
        sent = true;
        child.postMessage({ ...input, thumbnail: true }, "*");
      } else if (
        sent &&
        event.data !== null &&
        typeof event.data === "object" &&
        "thumbnail" in event.data
      ) {
        const image: unknown = event.data.thumbnail;
        finish(
          image instanceof ImageData &&
            image.width === thumbnailSize.width &&
            image.height === thumbnailSize.height
            ? image
            : null,
        );
      }
    }
    signal.addEventListener("abort", abort, { once: true });
    window.addEventListener("message", receive);
    frame.src = url;
    document.body.append(frame);
  });
}
