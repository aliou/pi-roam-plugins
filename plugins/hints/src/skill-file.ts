export type SkillFile = {
  readonly name: string | undefined;
  readonly description: string | undefined;
  readonly disableModelInvocation: boolean;
};
export function skillFile(text: string): SkillFile {
  const fields = frontmatter(text);
  const name = fields.get("name") ?? "";
  const disable = fields.get("disable-model-invocation") ?? "";
  return {
    name: name === "" ? undefined : name,
    description: fields.get("description"),
    disableModelInvocation: disable === "true",
  };
}

const FENCE = "---";
function frontmatter(text: string): ReadonlyMap<string, string> {
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== FENCE) return new Map();
  const end = lines.findIndex(
    (line, index) => index > 0 && line.trim() === FENCE,
  );
  return end === -1 ? new Map() : fields(lines.slice(1, end));
}
function fields(lines: readonly string[]): ReadonlyMap<string, string> {
  const fields = new Map<string, string>();
  for (let index = 0; index < lines.length; index++) {
    const match = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(lines[index] ?? "");
    if (match === null) continue;
    const key = match[1] ?? "";
    const raw = (match[2] ?? "").trim();
    if (/^[|>][+-]?$/.test(raw)) {
      const collected: string[] = [];
      for (index++; index < lines.length; index++) {
        const line = lines[index] ?? "";
        if (line.trim() !== "" && !/^\s/.test(line)) {
          index--;
          break;
        }
        collected.push(line.trim());
      }
      fields.set(key, collected.join(raw.startsWith(">") ? " " : "\n").trim());
    } else {
      fields.set(key, unquote(raw));
    }
  }
  return fields;
}

function unquote(value: string): string {
  const first = value[0];
  if (
    value.length >= 2 &&
    (first === '"' || first === "'") &&
    value.endsWith(first)
  )
    return value.slice(1, -1);
  return value;
}
