import {
  arr,
  checkValue,
  obj,
  type Static,
  str,
} from "@earendil-works/pi-roam/v1";

export type Project = { entry: string; files: Record<string, string> };

const marker = "project:1\n";
const maxSource = 200000;
const filename = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,94}\.(?:part|asm)(?![\s\S])/;
const header = /^partdown[ \t]+([23])[ \t]*(?:\/\/[^\r\n]*)?\r?\n/;
const wireSchema = obj({
  entry: str(),
  files: arr(obj({ name: str(), source: str() }), { min: 1, max: 64 }),
});

function fromWire(wire: Static<typeof wireSchema>): Project {
  const files = Object.fromEntries(
    wire.files.map(({ name, source }) => [name, source]),
  );
  if (
    Object.keys(files).length !== wire.files.length ||
    !Object.hasOwn(files, wire.entry)
  ) {
    throw new Error("Project needs unique files and an existing entry file.");
  }
  return { entry: wire.entry, files };
}

function tokens(source: string) {
  return [
    ...source.matchAll(
      /\/\/[^\r\n]*|"(?:[^"\\\r\n]|\\[^\r\n])*"|[a-zA-Z_][\w]*|[^\s]/g,
    ),
  ].filter(([token]) => !token.startsWith("//"));
}

const closes = new Map([
  ["(", ")"],
  ["[", "]"],
  ["{", "}"],
]);

type Reference = { file: string; overrides: Set<string> };

function validateFiles({ files }: Project) {
  const graph = new Map<string, Reference[]>();
  for (const [file, source] of Object.entries(files)) {
    if (!filename.test(file))
      throw new Error(`Invalid project filename: ${file}`);
    if (!header.test(source))
      throw new Error(`Unsupported Partdown header in ${file}.`);

    const items = tokens(source).map(([token]) => token);
    const references: Reference[] = [];
    graph.set(file, references);
    const nesting: { end: string; call: string }[] = [];
    for (let i = 0; i < items.length; i++) {
      const token = items[i] ?? "";
      const endToken = closes.get(token);
      if (endToken)
        nesting.push({
          end: endToken,
          call: endToken === ")" ? (items[i - 1] ?? "") : "",
        });
      if (token === nesting.at(-1)?.end) nesting.pop();
      if (token === '"') throw new Error(`Unterminated string in ${file}.`);
      const next = items[i + 1];
      const target = items[i + 2];
      const call =
        next === "(" &&
        (token === "part" || token === "assembly" || token === "import");
      const enclosingCall = nesting.at(-1)?.call;
      const forwarded =
        items[i - 1] === "," &&
        (enclosingCall === "part" || enclosingCall === "assembly");
      const importOption = token === "import" && next === ":" && !forwarded;
      if (!call && !importOption) continue;

      const name = target?.startsWith('"') ? target.slice(1, -1) : "";
      const end = items[i + 3];
      const ended = end === "," || end === ")";
      if (importOption && ended && target && /^[a-z][a-z0-9_]*$/.test(target))
        continue;
      if (!filename.test(name) || !Object.hasOwn(files, name) || !ended) {
        throw new Error(
          `Invalid project reference in ${file}: ${target ?? "(missing)"}`,
        );
      }
      const use =
        (token === "part" || token === "assembly") &&
        items[i - 3] === "use" &&
        items[i - 1] === "=";
      references.push({
        file: name,
        overrides: use ? namedArguments(items, i + 3) : new Set(),
      });
    }
  }
  return graph;
}

function encodeProject(project: Project) {
  const wire = {
    entry: project.entry,
    files: Object.entries(project.files).map(([name, source]) => ({
      name,
      source,
    })),
  };
  const source = marker + JSON.stringify(wire);
  if (source.length > maxSource)
    throw new Error("Project exceeds the Draft source limit.");
  if (checkValue(wireSchema, wire) !== undefined)
    throw new Error("Invalid project files.");
  return { source, graph: validateFiles(fromWire(wire)) };
}

export function projectSource(project: Project): string {
  return encodeProject(project).source;
}

export function readProject(source: string): Project | undefined {
  if (!source.startsWith("project:")) {
    if (/^\s*partdown(?:\s|$)/.test(source))
      throw new Error("Partdown requires a project source.");
    return undefined;
  }
  if (!source.startsWith(marker))
    throw new Error("Unsupported project source format.");
  if (source.length > maxSource)
    throw new Error("Project exceeds the Draft source limit.");
  const wire: unknown = JSON.parse(source.slice(marker.length));
  if (checkValue(wireSchema, wire) !== undefined)
    throw new Error("Invalid project files.");
  const project = fromWire(wire as Static<typeof wireSchema>);
  validateFiles(project);
  return project;
}

const number = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)`;
const parameterLine = new RegExp(
  String.raw`^param[ \t]+(?<name>[a-z][a-z0-9_]*)(?:[ \t]*:[ \t]*(?<kind>length|angle))?[ \t]*=[ \t]*(?<value>${number})(?:[ \t]+(?<unit>mm|deg))?[ \t]+in[ \t]+(?<min>${number})[ \t]*\.\.[ \t]*(?<max>${number})(?:[ \t]+(?<rangeUnit>mm|deg))?(?:[ \t]+(?<label>"(?:[^"\\]|\\.)*"))?[ \t]*(?://.*)?$`,
  "d",
);

type Parameter = {
  file: string;
  name: string;
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
};

function normalizedDecimal(literal: string): string {
  const [whole = "", fraction = ""] = literal.replace(/^[+-]/, "").split(".");
  const integer = whole.replace(/^0+/, "");
  const decimal = fraction.replace(/0+$/, "");
  const sign = literal.startsWith("-") && (integer || decimal) ? "-" : "";
  return `${sign}${integer || "0"}.${decimal}`;
}

function literalNumber(literal: string | undefined): number {
  if (!literal) return NaN;
  const value = Number(literal);
  const roundTrip = String(value);
  if (!Number.isFinite(value) || roundTrip.includes("e")) return NaN;
  return normalizedDecimal(roundTrip) === normalizedDecimal(literal)
    ? value
    : NaN;
}

function literalParameters(file: string, source: string) {
  const version = header.exec(source)?.[1];
  const items = tokens(source);
  const names = new Set<string>();
  const duplicates = new Set<string>();
  const literals: { parameter: Parameter; start: number; end: number }[] = [];
  let depth = 0;
  let lineStart = 0;
  let lineEnd = source.indexOf("\n");
  for (const [i, item] of items.entries()) {
    const [token] = item;
    if (token === "{" || token === "(" || token === "[") depth++;
    if (token === "}" || token === ")" || token === "]") depth--;
    if (depth !== 1 || token !== "param") continue;
    const name = items[i + 1]?.[0];
    if (!name) continue;
    if (names.has(name)) duplicates.add(name);
    names.add(name);

    const offset = item.index;
    while (lineEnd !== -1 && lineEnd < offset) {
      lineStart = lineEnd + 1;
      lineEnd = source.indexOf("\n", lineStart);
    }
    if (source.slice(lineStart, offset).trim()) continue;
    const limit = lineEnd === -1 ? source.length : lineEnd;
    const match = parameterLine.exec(source.slice(offset, limit).trimEnd());
    const fields = match?.groups;
    const span = match?.indices?.groups?.value;
    if (!fields || !span) continue;

    const kindUnit =
      fields.kind === "length"
        ? "mm"
        : fields.kind === "angle"
          ? "deg"
          : undefined;
    const unit = version === "2" ? kindUnit : fields.unit;
    if (!unit || (version === "2" && (fields.unit || fields.rangeUnit)))
      continue;
    if (
      version === "3" &&
      (fields.rangeUnit !== unit || (kindUnit && kindUnit !== unit))
    )
      continue;

    const value = literalNumber(fields.value);
    const min = literalNumber(fields.min);
    const max = literalNumber(fields.max);
    if (![value, min, max].every(Number.isFinite) || min > value || value > max)
      continue;
    let label = name.replaceAll("_", " ");
    if (fields.label) {
      try {
        label = JSON.parse(fields.label) || label;
      } catch {
        label = "";
      }
    }
    if (!label) continue;
    literals.push({
      parameter: { file, name, label, value, min, max, unit },
      start: offset + span[0],
      end: offset + span[1],
    });
  }
  return literals.filter(({ parameter }) => !duplicates.has(parameter.name));
}

function namedArguments(items: string[], start: number) {
  const names = new Set<string>();
  let depth = 1;
  for (let i = start; i < items.length && depth > 0; i++) {
    const token = items[i] ?? "";
    const name = items[i + 1];
    if (depth === 1 && token === "," && name && items[i + 2] === ":")
      names.add(name);
    if (closes.has(token)) depth++;
    if (token === ")" || token === "]" || token === "}") depth--;
  }
  return names;
}

function editableParameters(project: Project) {
  const { graph } = encodeProject(project);
  const reachable = new Set([project.entry]);
  const overrides = new Map<string, Set<string>>();
  for (const file of reachable) {
    for (const reference of graph.get(file) ?? []) {
      reachable.add(reference.file);
      const current = overrides.get(reference.file);
      const names = reference.overrides;
      overrides.set(
        reference.file,
        current
          ? new Set([...names].filter((name) => current.has(name)))
          : names,
      );
    }
  }
  return [...reachable].flatMap((file) =>
    literalParameters(file, project.files[file] ?? "").filter(
      ({ parameter }) =>
        file === project.entry || !overrides.get(file)?.has(parameter.name),
    ),
  );
}

export function parameters(project: Project): Parameter[] {
  return editableParameters(project).map(({ parameter }) => parameter);
}

export function withParameter(
  project: Project,
  file: string,
  name: string,
  value: number,
): Project {
  const edit = editableParameters(project).find(
    ({ parameter }) => parameter.file === file && parameter.name === name,
  );
  const source = project.files[file];
  if (!edit || source === undefined)
    throw new Error(`Parameter is not editable: ${file}:${name}`);
  if (
    !Number.isFinite(value) ||
    value < edit.parameter.min ||
    value > edit.parameter.max
  ) {
    throw new Error(`Parameter is outside its range: ${file}:${name}`);
  }
  if (value === edit.parameter.value) return project;
  const literal = String(value);
  if (literal.includes("e"))
    throw new Error("Parameter value needs a plain decimal.");
  const changed = {
    entry: project.entry,
    files: {
      ...project.files,
      [file]: source.slice(0, edit.start) + literal + source.slice(edit.end),
    },
  };
  projectSource(changed);
  return changed;
}
