import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PALETTES } from "../src/palettes/palettes.ts";
import { DARK_VARIANTS, LIGHT_VARIANTS } from "../src/palettes/variants.ts";
import { contrast } from "../src/web/colors/color.ts";
import { colorsOf, propertiesOf } from "../src/web/colors/tokens.ts";

const TEXT_ON_FILL = [
  ["text-primary", "background-canvas"],
  ["text-primary", "background-surface"],
  ["text-secondary", "background-canvas"],
  ["text-secondary", "background-surface"],
  ["text-link", "background-canvas"],
  ["text-negative", "background-canvas"],
  ["text-warning", "background-canvas"],
  ["text-positive", "background-canvas"],
  ["text-on-primary-fill", "background-fill-primary"],
  ["text-on-secondary-fill", "background-fill-secondary"],
  ["text-on-secondary-fill-negative", "background-fill-secondary-negative"],
  ["text-code-comment", "background-fill-secondary"],
  ["text-code-keyword", "background-fill-secondary"],
  ["text-code-string", "background-fill-secondary"],
] as const;

describe("the colours of every variant", () => {
  for (const palette of PALETTES) {
    it(`keeps text readable in ${palette.name}`, () => {
      const colors = colorsOf(palette);
      const faint = TEXT_ON_FILL.filter(([text, fill]) => {
        const [front, back] = [colors[text], colors[fill]];
        return (
          front === undefined ||
          back === undefined ||
          contrast(front, back) < 4.5
        );
      });
      assert.deepEqual(faint, []);
    });
  }
});

describe("the page's properties", () => {
  it("pairs any light variant with any dark one", () => {
    const dark = DARK_VARIANTS.at(-1);
    const light = LIGHT_VARIANTS[0];
    assert.ok(dark !== undefined && light !== undefined);
    const properties = propertiesOf(dark, light);
    assert.equal(
      properties["--semantic-color-background-canvas"],
      `light-dark(${light.background}, ${dark.background})`,
    );
    assert.ok(
      Object.values(properties).every((value) => !value.includes("undefined")),
    );
  });

  it("offers a dark and a light variant for every family", () => {
    assert.equal(DARK_VARIANTS.length, LIGHT_VARIANTS.length);
  });
});
