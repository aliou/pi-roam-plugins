import { createHash } from "node:crypto";
import {writeFile} from "node:fs/promises";
import {build} from "esbuild";

const dir="src/web/viewer";
const bundles=[];
for (const name of ["author","frame"]){
 const result=await build({entryPoints:[`${dir}/scene-${name}.ts`],bundle:true,format:"iife",platform:"browser",target:"es2022",minify:true,write:false,globalName:name==="author"?"SceneAuthor":"SceneFrame"});
 bundles.push(`export const ${name}Bundle = ${JSON.stringify(result.outputFiles[0].text)};`);
}
await writeFile(`${dir}/scene-runtime.generated.ts`,bundles.join("\n"));

const cad = await build({
  entryPoints: ["src/cad-worker.ts"],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  minify: true,
  write: false,
  loader: { ".wasm": "binary" },
  define: { "import.meta.url": "undefined" },
});
const program = cad.outputFiles[0].text;
const hash = createHash("sha256").update(program).digest("hex").slice(0, 24);
await writeFile(
  "src/cad-runtime.generated.ts",
  `export const cadBundle: string = ${JSON.stringify(program)};\n`,
);
await writeFile(
  "src/cad-route.generated.ts",
  `export const cadScript = "cad.${hash}.js";\n`,
);
