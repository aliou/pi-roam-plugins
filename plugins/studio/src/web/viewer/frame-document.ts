import { authorBundle, frameBundle } from "./scene-runtime.generated.ts";

export function frameDocument() {
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const args = JSON.stringify(authorBundle);
  const script = JSON.stringify(
    `${frameBundle}\n;const nonce = document.currentScript.nonce;
    const author = ${args};
    window.addEventListener("message", function accept(event) {
      if(event.source!==parent || typeof event.data?.scene!=="string") return;
      window.removeEventListener("message",accept);
      if (event.data.thumbnail === true) {
        SceneFrame.renderThumbnail(author,event.data.scene,event.data.parts)
          .then(image => parent.postMessage({ thumbnail: image }, "*"),
                () => parent.postMessage({ thumbnail: null }, "*"));
        return;
      }
      SceneFrame.install(nonce);
      parent.postMessage("ad.studio.accepted","*");
      SceneFrame.mount(author,event.data.scene,event.data.parts,event.data.theme,event.data.chrome,event.data.comparison);
    });
    parent.postMessage("ad.studio.ready","*");`,
  ).replaceAll("<", "\\u003c");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; script-src 'nonce-${nonce}'; worker-src blob:; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body>
<main id="stage" class="stage"><div id="status" class="status" role="status">Preparing scene…</div></main>
<script nonce="${nonce}">{
  const runtime = document.createElement("script");
  runtime.nonce = document.currentScript.nonce;
  runtime.textContent = ${script};
  document.head.append(runtime);
}</script></body></html>`;
}
