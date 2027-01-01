import { build, context } from "esbuild";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveTheme } from "./src/theme.ts";

const web = fileURLToPath(new URL("./", import.meta.url));
const app = path.resolve(web, "..");
const destination = path.join(app, "Native/Resources/Web");
const previewDestination = path.join(web, "dist");
const watching = process.argv.includes("--watch");
await mkdir(destination, { recursive: true });
await writeFile(path.join(destination, "theme.json"), JSON.stringify(resolveTheme()));
const options = {
  entryPoints: [path.join(web, "src/main.ts")],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  minify: true,
  sourcemap: true,
  outfile: path.join(destination, "app.js"),
  logLevel: "info",
};
if (watching) {
  const watcher = await context(options);
  await watcher.watch();
} else {
  await build(options);
  await build({
    ...options,
    entryPoints: [path.join(web, "src/preview.ts")],
    outfile: path.join(destination, "preview.js"),
    sourcemap: false,
  });
}
for (const file of ["index.html", "style.css"]) {
  await copyFile(path.join(web, file), path.join(destination, file));
}
if (!watching) console.log(`Bundled for WKWebView in ${destination}`);

if (watching) {
  await mkdir(previewDestination, { recursive: true });
  for (const entryPoint of ["preview", "studio"]) {
    const watcher = await context({
      entryPoints: [path.join(web, `src/${entryPoint}.ts`)],
      bundle: true,
      format: "iife",
      platform: "browser",
      target: "es2022",
      sourcemap: true,
      outfile: path.join(previewDestination, `${entryPoint}.js`),
      logLevel: "info",
    });
    await watcher.watch();
  }
  const files = new Map([
    ["/", [path.join(web, "preview.html"), "text/html; charset=utf-8"]],
    ["/frame.html", [path.join(web, "frame.html"), "text/html; charset=utf-8"]],
    ["/style.css", [path.join(web, "style.css"), "text/css; charset=utf-8"]],
    ["/preview.css", [path.join(web, "preview.css"), "text/css; charset=utf-8"]],
    ["/preview.js", [path.join(previewDestination, "preview.js"), "text/javascript; charset=utf-8"]],
    ["/studio.js", [path.join(previewDestination, "studio.js"), "text/javascript; charset=utf-8"]],
  ]);
  const server = createServer(async (request, response) => {
    const file = files.get(new URL(request.url ?? "/", "http://localhost").pathname);
    if (!file) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }
    try {
      response.writeHead(200, {
        "Content-Type": file[1],
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      response.end(await readFile(file[0]));
    } catch {
      response.writeHead(503);
      response.end("The preview is still building.");
    }
  });
  const port = Number(process.env.ROAM_DEV_PORT ?? 4173);
  server.listen(port, "127.0.0.1", () => {
    console.log(`Browser preview: http://127.0.0.1:${port}/`);
  });
}
