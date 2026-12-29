import {writeFile} from "node:fs/promises";
import {build} from "esbuild";

const dir="src/web/viewer";
const bundles=[];
for (const name of ["author","frame"]){
 const result=await build({entryPoints:[`${dir}/scene-${name}.ts`],bundle:true,format:"iife",platform:"browser",target:"es2022",minify:true,write:false,globalName:name==="author"?"SceneAuthor":"SceneFrame"});
 bundles.push(`export const ${name}Bundle = ${JSON.stringify(result.outputFiles[0].text)};`);
}
await writeFile(`${dir}/scene-runtime.generated.ts`,bundles.join("\n"));
