import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [themes] = process.argv.slice(2);
if (themes === undefined) {
  console.error("Usage: pnpm generate <senzu checkout>/themes");
  process.exit(1);
}

const read = (file) => JSON.parse(readFileSync(join(themes, file), "utf8"));
const variants = new Map(
  readdirSync(themes)
    .filter((file) => file.endsWith(".json") && file !== "index.json")
    .flatMap((file) => read(file).variants)
    .map(({ key, palette }) => [key, palette]),
);

const palettes = read("index.json").variants.map((key) => {
  const { name, appearance, background, foreground, ui, semantic, syntax, accents } = variants.get(key);
  return {
    key,
    name,
    appearance,
    background,
    foreground,
    raised: ui["elevated_surface.background"],
    border: ui.border,
    accent: ui["link_text.hover"],
    error: semantic.error,
    warning: semantic.warning,
    ok: semantic.ok,
    comment: syntax.comment,
    function: syntax.function,
    keyword: syntax.keyword,
    number: syntax.number,
    string: syntax.string,
    type: syntax.type,
    accents,
  };
});

writeFileSync(
  new URL("../src/palettes/palettes.ts", import.meta.url),
  `import type { Palette } from "./palette.ts";\n\nexport const PALETTES = ${JSON.stringify(palettes, null, 2)} as const satisfies readonly Palette[];\n`,
);
