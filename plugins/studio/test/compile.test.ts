import assert from "node:assert/strict";
import { it } from "node:test";
import { compile } from "../src/compile.ts";

function block(width: number) {
  const entry = "block.part";
  return {
    entry,
    files: {
      [entry]: `partdown 3
part "Block" {
  color "#AA8844"
  sketch outline on xy { shape = rect(${width} mm, 2 mm) }
  body = extrude(outline, 2 mm)
}`,
    },
  };
}

it("compiles the source dimensions to preview triangles and STEP", async () => {
  const { parts, step } = await compile(block(5));

  assert.equal(parts.length, 1);
  const [part] = parts;
  assert.ok(part);
  assert.equal(part.name, "Block");
  assert.equal(part.color, "#aa8844");
  const x = part.positions.filter((_, index) => index % 3 === 0);
  assert.equal(Math.max(...x) - Math.min(...x), 5);
  const text = new TextDecoder().decode(step);
  assert.match(text, /^ISO-10303-21;/);
  assert.match(text, /END-ISO-10303-21;\s*$/);
});

it("rejects syntax errors from the compiler", async () => {
  const { entry, files } = block(5);
  files["block.part"] = files["block.part"].replace("rect(", "bogus(");

  await assert.rejects(compile({ entry, files }), {
    message: /^block\.part: 4:\d+: unsupported profile bogus$/,
  });
});

it("compiles placed parts from sibling sources in the project", async () => {
  const { files } = block(5);
  const entry = "main.asm";
  const { parts } = await compile({
    entry,
    files: {
      ...files,
      [entry]:
        'partdown 3\nassembly "Main" {\n  use base = part("block.part")\n}',
    },
  });

  assert.deepEqual(
    parts.map(({ id, name }) => [id, name]),
    [["base", "Block"]],
  );
});

for (const path of [
  "../block.part",
  "https://example.test/block.part",
  "missing.part",
]) {
  it(`rejects a component reference to ${path}`, async () => {
    const entry = "main.asm";
    await assert.rejects(
      compile({
        entry,
        files: {
          ...block(5).files,
          [entry]: `partdown 3\nassembly "Main" {\n  use base = part("${path}")\n}`,
        },
      }),
      /Invalid project reference/,
    );
  });
}

it("does not run JavaScript source as CAD", async () => {
  const { entry } = block(5);
  await assert.rejects(
    compile({
      entry,
      files: { [entry]: "globalThis.postMessage({ result: {} });" },
    }),
    /Unsupported Partdown header/,
  );
});

it("rejects part labels the viewer cannot display", async () => {
  const { entry, files } = block(5);
  files["block.part"] = files["block.part"].replace(
    '"Block"',
    `"${"x".repeat(121)}"`,
  );

  await assert.rejects(compile({ entry, files }), /Invalid CAD part/);
});

it("terminates a compile that exceeds the deadline", async (test) => {
  test.mock.timers.enable({ apis: ["setTimeout"] });

  const pending = compile(block(5));
  test.mock.timers.tick(15_000);

  await assert.rejects(pending, /CAD compilation timed out/);
});

it("releases worker slots after aborting in-flight compiles", async () => {
  const controller = new AbortController();
  const reason = new Error("Preview replaced");

  const pending = [4, 5, 6].map((width) =>
    compile(block(width), { signal: controller.signal }),
  );
  controller.abort(reason);

  await Promise.all(
    pending.map((job) => assert.rejects(job, (error) => error === reason)),
  );
  const { parts } = await compile(block(5));
  assert.equal(parts[0]?.id, "block.part");
});
