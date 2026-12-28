import { readFileSync } from "node:fs";
import { pluginFile } from "@earendil-works/chord/plugins";
import { SIGN_IN_STORAGE } from "@earendil-works/pi-roam/v1";
import type { SignInRoute } from "@earendil-works/pi-roam/v1/server/sign-in";

export function readPage(name: string): Buffer {
  return readFileSync(pluginFile(`src/server/sign-in/pages/${name}`));
}

export function servePage(head: { readonly value: string }): SignInRoute {
  const template = readPage("sign-in.html").toString();
  return async ({ nonce }) => ({
    kind: "html",
    body: template
      .replaceAll("{{nonce}}", nonce)
      .replace("{{tokenKey}}", SIGN_IN_STORAGE)
      .replace("{{head}}", () => head.value),
  });
}

export function serveFile(name: string, mime: string): SignInRoute {
  const file = readPage(name);
  return async () => ({
    kind: "bytes",
    mime,
    size: file.length,
    inline: true,
    read: async (offset, length) => file.subarray(offset, offset + length),
  });
}
