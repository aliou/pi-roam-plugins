import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../index.ts";
import { files, nested } from "./fixture.mjs";

function bounds(positions) {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  positions.forEach((value, i) => {
    const axis = i % 3;
    low[axis] = Math.min(low[axis], value);
    high[axis] = Math.max(high[axis], value);
  });
  return [low, high];
}

test("standalone part exports its name, color, and Z-up triangles", async () => {
  const { parts } = await compile({ entry: "block.part", files });
  const [{ positions, ...metadata }] = parts;
  assert.deepEqual(metadata, { id: "block.part", name: "Block", color: "#aa8844" });
  assert.equal(positions.length, 12 * 9);
  assert.deepEqual(bounds(positions), [[-2, -1, 0], [2, 1, 2]]);
});

test("nested assembly transforms and identifies each leaf separately", async () => {
  const { parts } = await compile({
    entry: "placed.asm",
    files: { ...files, "placed.asm": nested },
  });
  assert.deepEqual(parts.map(({ id, positions }) => [id, bounds(positions)]), [
    ["pair.base", [[19, -2, 0], [21, 2, 2]]],
    ["pair.slider", [[19, -1.5, 10], [21, 1.5, 12]]],
  ]);
});

test("indexed copies keep distinct picking IDs and poses", async () => {
  const project = {
    ...files,
    "copies.asm": `partdown 3
assembly "Copies" {
  use blocks = part("block.part", copies: 2)
  frame left = place(origin: [-10 mm, 0, 0], z: [0, 0, 1])
  frame right = place(origin: [10 mm, 0, 0], z: [0, 0, 1])
  joint first = fixed(left, blocks[0].seat, same_way: true)
  joint second = fixed(right, blocks[1].seat, same_way: true)
}`,
  };
  const { parts } = await compile({ entry: "copies.asm", files: project });
  assert.deepEqual(parts.map(({ id, positions }) => [id, bounds(positions)]), [
    ["blocks[0]", [[-12, -1, 0], [-8, 1, 2]]],
    ["blocks[1]", [[8, -1, 0], [12, 1, 2]]],
  ]);
});

test("an assembly part can read a parameter from a named sibling part", async () => {
  const block = files["block.part"];
  const project = {
    ...files,
    "donor.part": block.replace("4 mm", "6 mm"),
    "block.part": block.replace('part "Block" {', 'part "Block" {\n  use donor = part("donor.part")')
      .replace("rect(width,", "rect(donor.width,"),
  };
  const { parts } = await compile({ entry: "main.asm", files: project });
  assert.deepEqual(bounds(parts[0].positions), [[-3, -1, 0], [3, 1, 2]]);
});

test("assembly returns a STEP file with both placed solids", async () => {
  const { step } = await compile({ entry: "main.asm", files });
  const text = new TextDecoder().decode(step);
  assert.match(text, /^ISO-10303-21;/);
  assert.match(text, /END-ISO-10303-21;\s*$/);
  assert.equal(Array.from(text.matchAll(/=\s*MANIFOLD_SOLID_BREP\(/g)).length, 2);
});

test("compiles the equivalent v2 part and assembly sources", async () => {
  const v2 = Object.fromEntries(Object.entries(files).map(([name, text]) => [
    name,
    text.replace("partdown 3", "partdown 2").replace(/param (width|travel) =/g, "param $1: length =").replaceAll(" mm", ""),
  ]));
  const { parts } = await compile({ entry: "main.asm", files: v2 });
  assert.deepEqual(parts.map(({ id, positions }) => [id, bounds(positions)]), [
    ["base", [[-2, -1, 0], [2, 1, 2]]],
    ["slider", [[-1.5, -1, 10], [1.5, 1, 12]]],
  ]);
});

test("fails a clearance check before returning an export", async () => {
  await assert.rejects(compile({
    entry: "main.asm",
    files: { ...files, "main.asm": files["main.asm"].replace("8 mm", "3 mm") },
  }), { name: "Error", message: /main\.asm:.*clearance/i });
});

test("a failed standalone part check rejects the export", async () => {
  const block = files["block.part"].replace(/}$/, "  check size.x <= 2 mm\n}");
  await assert.rejects(compile({
    entry: "block.part",
    files: { "block.part": block },
  }), { name: "Error", message: /block\.part:.*size\.x/i });
});

test("preserves source and location for a component parser error", async () => {
  await assert.rejects(compile({
    entry: "main.asm",
    files: { ...files, "block.part": files["block.part"].replace("rect(", "bogus(") },
  }), { name: "Error", message: /^block\.part: 5:\d+: unsupported profile bogus$/ });
});

test("rejects a missing sibling without a filesystem fallback", async () => {
  await assert.rejects(compile({
    entry: "main.asm",
    files: { "main.asm": files["main.asm"] },
  }), { name: "Error", message: /block\.part: missing in-memory component/ });
});

test("rejects directory traversal in a component reference", async () => {
  await assert.rejects(compile({
    entry: "main.asm",
    files: { ...files, "main.asm": files["main.asm"].replace("block.part", "../block.part") },
  }), { name: "Error", message: /main\.asm:.*expected sibling component/ });
});

test("rejects a cycle in named part dependencies", async () => {
  const block = files["block.part"].replace('part "Block" {', 'part "Block" {\n  use again = part("block.part")');
  await assert.rejects(compile({
    entry: "block.part",
    files: { "block.part": block },
  }), { name: "Error", message: /cyclic dependency block\.part/ });
});

test("rejects an external SVG asset instead of opening it", async () => {
  const block = files["block.part"].replace("rect(width, 2 mm)", 'import("shape.svg")');
  await assert.rejects(compile({
    entry: "block.part",
    files: { "block.part": block },
  }), { name: "Error", message: /SVG assets are unavailable in memory projects/ });
});

test("rejects files that exceed the UTF-8 byte limit", async () => {
  await assert.rejects(compile({
    entry: "block.part",
    files: { "block.part": "é".repeat(524_289) },
  }), { name: "Error", message: "block.part: CAD source exceeds 1 MiB" });
});
