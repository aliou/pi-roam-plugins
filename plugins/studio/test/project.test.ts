import assert from "node:assert/strict";
import { it } from "node:test";
import {
  type Project,
  parameters,
  projectSource,
  readProject,
  withParameter,
} from "../src/project.ts";

function part(body: string, version = 3): Project {
  return {
    entry: "block.part",
    files: {
      "block.part": `partdown ${version}\npart "Block" {\n${body}\n}\n`,
    },
  };
}

it("round trips a bundled assembly without changing any file text", () => {
  const project = {
    entry: "main.asm",
    files: {
      ...part('  param wall = 4 mm in 2..6 mm "Wall"').files,
      "main.asm":
        'partdown 3\r\nassembly "Assembly" {\r\n  use b = part("block.part", copies: 2)\r\n}\r\n',
    },
  };
  assert.deepEqual(readProject(projectSource(project)), project);
});

for (const source of ["export default () => {}", 'plate:1\n{"width":30}']) {
  it(`leaves ${source.split(/[ :]/)[0]} source to its own reader`, () => {
    assert.equal(readProject(source), undefined);
  });
}

for (const [source, error] of [
  ["project:99\n{}", /Unsupported project/],
  ["project:1\n{", SyntaxError],
  ['project:1\n{"entry":"block.part","files":[]}', /Invalid project files/],
  ["partdown 4\n", /requires a project/],
] as const) {
  it(`rejects ${JSON.stringify(source)} instead of falling back to a scene`, () => {
    assert.throws(() => readProject(source), error);
  });
}

for (const name of [
  "../block.part",
  "a/block.part",
  "/block.part",
  "block.part\n",
  "block.js",
]) {
  it(`rejects unsafe filename ${JSON.stringify(name)}`, () => {
    assert.throws(
      () => projectSource({ entry: name, files: { [name]: "partdown 3\n" } }),
      /Invalid project filename/,
    );
  });
}

for (const statement of [
  'use a = part("../block.part")',
  'use a = assembly("/main.asm")',
  'use a = part("missing.part")',
  'body = import("..\\/block.part")',
  'body = cut(import: "external.step")',
  'body = import("block.part" + suffix)',
  "body = import(path)",
]) {
  it(`rejects unsafe reference ${statement}`, () => {
    assert.throws(
      () => projectSource(part(`  ${statement}`)),
      /Invalid project reference/,
    );
  });
}

it("does not mistake quoted labels or comments for references", () => {
  const project = part(
    '  material "see part(../other.part)"\n  // import("../other.part")',
  );
  assert.deepEqual(readProject(projectSource(project)), project);
});

it("rejects a project with an unsupported Partdown version", () => {
  assert.throws(
    () => projectSource(part("", 4)),
    /Unsupported Partdown header/,
  );
});

it("rejects a project with no entry file", () => {
  assert.throws(
    () => projectSource({ ...part(""), entry: "missing.part" }),
    /existing entry file/,
  );
});

it("rejects repeated filenames on decode", () => {
  const file = { name: "block.part", source: "partdown 3\n" };
  const source = `project:1\n${JSON.stringify({ entry: file.name, files: [file, file] })}`;
  assert.throws(() => readProject(source), /unique files/);
});

it("bounds the encoded payload, including JSON escapes", () => {
  const project = part(`  // ${"\\".repeat(100000)}`);
  assert.throws(() => projectSource(project), /Draft source limit/);
});

it("rejects unsafe references when reading stored project source", () => {
  const file = {
    name: "block.part",
    source:
      'partdown 3\npart "Block" {\n  body = cut(import: ("../block.part"))\n}\n',
  };
  const source = `project:1\n${JSON.stringify({ entry: file.name, files: [file] })}`;
  assert.throws(() => readProject(source), /Invalid project reference/);
});

it("does not treat a forwarded parameter named import as an import operation", () => {
  const project = {
    entry: "main.asm",
    files: {
      ...part("  param import = 2 mm in 1..4 mm").files,
      "main.asm":
        'partdown 3\nassembly "Main" {\n  use b = part("block.part", import: 3 mm)\n}\n',
    },
  };
  assert.deepEqual(readProject(projectSource(project)), project);
});

it("orders the entry first and hides defaults overridden by every use", () => {
  const project = {
    entry: "main.asm",
    files: {
      ...part(
        "  param wall = 2 mm in 1..4 mm\n  param height = 3 mm in 1..4 mm",
      ).files,
      "main.asm": [
        "partdown 3",
        'assembly "Main" {',
        "  param wall = 2 mm in 1..4 mm",
        '  use a = part("block.part", wall: max(wall, 1 mm), height: 3 mm)',
        '  use b = part("block.part", wall: wall)',
        "}",
      ].join("\n"),
    },
  };
  assert.deepEqual(
    parameters(project).map(({ file, name }) => [file, name]),
    [
      ["main.asm", "wall"],
      ["block.part", "height"],
    ],
  );
  assert.throws(
    () => withParameter(project, "block.part", "wall", 3),
    /not editable/,
  );
});

it("ignores unreachable files when resolving transitive defaults", () => {
  const project = {
    entry: "main.asm",
    files: {
      ...part(
        "  param width = 2 mm in 1..4 mm\n  param height = 3 mm in 1..4 mm",
      ).files,
      "main.asm":
        'partdown 3\nassembly "Main" {\n  use b = assembly("nested.asm")\n}\n',
      "nested.asm":
        'partdown 3\nassembly "Nested" {\n  use b = part("block.part", width: 3 mm)\n}\n',
      "alternate.asm":
        'partdown 3\nassembly "Alternate" {\n  param offset = 2 mm in 1..4 mm\n  use b = part("block.part")\n}\n',
    },
  };

  assert.deepEqual(
    parameters(project).map(({ file, name }) => [file, name]),
    [["block.part", "height"]],
  );
  assert.throws(
    () => withParameter(project, "block.part", "width", 4),
    /not editable/,
  );
  assert.throws(
    () => withParameter(project, "alternate.asm", "offset", 4),
    /not editable/,
  );
});

for (const declaration of [
  "param width = 2 mm in 1.00000000000000001..4 mm",
  "param width = 2 mm in 1..3.99999999999999999 mm",
  "param width = 2.00000000000000001 mm in 1..4 mm",
]) {
  it(`refuses edits when decimal precision would be lost: ${declaration}`, () => {
    const project = part(`  ${declaration}`);
    assert.deepEqual(parameters(project), []);
    assert.throws(
      () => withParameter(project, project.entry, "width", 1),
      /not editable/,
    );
  });
}

it("exposes literal dimensions with bounds and human labels", () => {
  const project = part(
    [
      '  param wall = 2.5 mm in .5..4 mm "Outer \\"wall\\""',
      "  param tilt_angle: angle = -15 deg in -30..30 deg",
    ].join("\n"),
  );

  assert.deepEqual(parameters(project), [
    {
      file: "block.part",
      name: "wall",
      label: 'Outer "wall"',
      value: 2.5,
      min: 0.5,
      max: 4,
      unit: "mm",
    },
    {
      file: "block.part",
      name: "tilt_angle",
      label: "tilt angle",
      value: -15,
      min: -30,
      max: 30,
      unit: "deg",
    },
  ]);
});

it("uses the declared units of typed unitless dimensions", () => {
  const project = part(
    '  param depth: length = 2 in 1..4 "Depth"\n  param lean: angle = 20 in -10..30',
    2,
  );

  assert.deepEqual(parameters(project), [
    {
      file: "block.part",
      name: "depth",
      label: "Depth",
      value: 2,
      min: 1,
      max: 4,
      unit: "mm",
    },
    {
      file: "block.part",
      name: "lean",
      label: "lean",
      value: 20,
      min: -10,
      max: 30,
      unit: "deg",
    },
  ]);
});

for (const declaration of [
  "param width = 2 mm + gap in 1..4 mm",
  "param width = 2 mm in 1..(4 * scale) mm",
  "param width = 2 inch in 1..4 inch",
  "param width: angle = 2 mm in 1..4 mm",
  "param width = 2 mm in 1..4 deg",
  "param width = 2 mm",
  "param width = 2 mm in 3..4 mm",
  "param width = 2 mm in 1..4 mm\n  param width = factor",
  "// param width = 2 mm in 1..4 mm",
  "sketch outline on xy {\n  param width = 2 mm in 1..4 mm\n  }",
]) {
  it(`does not edit ${declaration.replaceAll("\n", " ")}`, () => {
    const project = part(`  ${declaration}`);
    assert.deepEqual(parameters(project), []);
    assert.throws(
      () => withParameter(project, project.entry, "width", 3),
      /not editable/,
    );
  });
}

it("changes only the selected declaration's numeric bytes", () => {
  const source =
    'partdown 3\r\npart "Block" {\r\n\tparam  width = +2.00  mm  in 1..4 mm "Width"  // keep +2.00\r\n}\r\n';
  const entry =
    'partdown 3\nassembly "Main" {\n  use b = part("block.part")\n  use o = part("other.part")\n}\n';
  const project = {
    entry: "main.asm",
    files: { "main.asm": entry, "block.part": source, "other.part": source },
  };

  const changed = withParameter(project, "other.part", "width", 4);

  assert.deepEqual(changed, {
    entry: "main.asm",
    files: {
      "main.asm": entry,
      "block.part": source,
      "other.part": source.replace("+2.00  mm", "4  mm"),
    },
  });
  assert.equal(project.files["other.part"], source);
});

for (const value of [0.99, 4.01, NaN, Infinity]) {
  it(`refuses out-of-range value ${value}`, () => {
    const project = part("  param width = 2 mm in 1..4 mm");
    assert.throws(
      () => withParameter(project, project.entry, "width", value),
      /outside its range/,
    );
  });
}
