import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
  type MachineId,
  ThisDevice,
} from "@earendil-works/pi-roam/v1/environments";
import {
  owner,
  person,
  refused,
  type TestServer,
  testServer,
  thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import {
  type ScannedSkills,
  type SkillHint,
  SkillScan,
} from "../src/contract.ts";
import { matchingSkills } from "../src/web/matching-skills.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const MACHINE = "01a2c422-2786-74c6-bdce-183cac4a5533" as MachineId;

function skillMd(name: string, description = "d"): string {
  return `---\nname: ${name}\ndescription: ${description}\n---\n\nDo it.`;
}

describe("scanning a machine's skills", () => {
  let server: TestServer;
  let machine: MachineId;
  let me: Awaited<ReturnType<typeof owner>>;
  let folder: string;

  before(async () => {
    server = await testServer({ plugins: [ROOT] }, context);
    me = await owner(server, context);
    const store = await thingsStore(server.host, context);
    const rows = await store.placesIn(store.pi, context);
    const row = rows.find(({ kind }) => kind === ThisDevice.name);
    assert.ok(row);
    machine = row.thing as MachineId;
  });
  after(async () => {
    await server?.close(context);
  });
  beforeEach(async () => {
    folder = await mkdtemp(join(server.home, "case-"));
  });
  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  async function write(files: Record<string, string>): Promise<void> {
    for (const [path, text] of Object.entries(files)) {
      const full = join(folder, path);
      await mkdir(dirname(full), { recursive: true });
      await writeFile(full, text);
    }
  }
  async function scan(
    completion: unknown,
    principal = me,
  ): Promise<ScannedSkills> {
    await write({
      "completion.json":
        typeof completion === "string"
          ? completion
          : JSON.stringify(completion),
    });
    const store = await thingsStore(server.host, context);
    return server.host.root(
      async (ctx) => {
        const held = await ctx.get(SkillScan, {
          workspace: store.pi,
          machine,
        });
        return held.scan(
          { "completion-file": join(folder, "completion.json") },
          ctx,
        );
      },
      context,
      { principal },
    );
  }
  async function skillsOf(completion: unknown): Promise<readonly SkillHint[]> {
    const scanned = await scan(completion);
    assert.equal(scanned.kind, "skills");
    return scanned.kind === "skills" ? scanned.skills : [];
  }
  const library = () => ({
    skillsRoots: [{ path: join(folder, "skills"), label: "library" }],
  });
  const names = (skills: readonly SkillHint[]) =>
    skills.map(({ name }) => name).sort();

  it("finds every skill of a root with a hundred folders", async () => {
    const expected = Array.from(
      { length: 100 },
      (_, index) => `s${100 + index}`,
    );
    await write(
      Object.fromEntries(
        expected.map((name) => [`skills/${name}/SKILL.md`, skillMd(name)]),
      ),
    );
    const skills = await skillsOf(library());
    assert.deepEqual(names(skills), expected);
  });

  it("gives a skill its root's label and its SKILL.md path", async () => {
    await write({ "skills/pdf/SKILL.md": skillMd("pdf", "Fill in forms.") });
    const skills = await skillsOf(library());
    assert.deepEqual(skills, [
      {
        name: "pdf",
        description: "Fill in forms.",
        machine,
        path: join(folder, "skills/pdf/SKILL.md"),
        source: "library",
      },
    ]);
  });

  it("names a skill by its folder when its frontmatter has no name", async () => {
    await write({ "skills/pdf/SKILL.md": "---\ndescription: d\n---" });
    const skills = await skillsOf(library());
    assert.deepEqual(names(skills), ["pdf"]);
  });

  it("reads the files and folders a package.json declares in pi.skills", async () => {
    await write({
      "skills/wrapper/package.json": JSON.stringify({
        name: "wrapper",
        pi: {
          extensions: [],
          skills: ["./canvas/SKILL.md", "notes", "./gone/SKILL.md"],
        },
      }),
      "skills/wrapper/canvas/SKILL.md": skillMd("canvas"),
      "skills/wrapper/notes/SKILL.md": skillMd("notes"),
      "skills/wrapper/undeclared/SKILL.md": skillMd("undeclared"),
      "skills/pdf/SKILL.md": skillMd("pdf"),
    });
    const skills = await skillsOf(library());
    assert.deepEqual(names(skills), ["canvas", "notes", "pdf"]);
  });

  it("prefers a folder's own SKILL.md over its package.json", async () => {
    await write({
      "skills/pdf/SKILL.md": skillMd("pdf"),
      "skills/pdf/package.json": JSON.stringify({ pi: { skills: ["inner"] } }),
      "skills/pdf/inner/SKILL.md": skillMd("inner"),
    });
    const skills = await skillsOf(library());
    assert.deepEqual(names(skills), ["pdf"]);
  });

  it("passes over folders and files that hold no skill", async () => {
    await write({
      "skills/README.md": "text",
      "skills/empty/notes.txt": "text",
      "skills/broken/package.json": "{nope",
      "skills/plain/package.json": JSON.stringify({ name: "plain" }),
      "skills/.hidden/SKILL.md": skillMd("hidden"),
      "skills/node_modules/SKILL.md": skillMd("modules"),
      "skills/pdf/SKILL.md": skillMd("pdf"),
    });
    const skills = await skillsOf(library());
    assert.deepEqual(names(skills), ["pdf"]);
  });

  it("follows links to skill folders and passes over broken ones", async () => {
    await write({
      "elsewhere/pdf/SKILL.md": skillMd("pdf"),
      "skills/notes/SKILL.md": skillMd("notes"),
    });
    await symlink(join(folder, "elsewhere/pdf"), join(folder, "skills/pdf"));
    await symlink(join(folder, "gone"), join(folder, "skills/gone"));
    const skills = await skillsOf(library());
    assert.deepEqual(names(skills), ["notes", "pdf"]);
  });

  it("keeps a pin over a root, and an earlier root over a later one", async () => {
    await write({
      "pins/pdf/SKILL.md": skillMd("pdf"),
      "skills/pdf/SKILL.md": skillMd("pdf"),
      "skills/notes/SKILL.md": skillMd("notes"),
      "more/notes/SKILL.md": skillMd("notes"),
    });
    const skills = await skillsOf({
      skillsRoots: [
        ...library().skillsRoots,
        { path: join(folder, "more"), label: "more" },
      ],
      pinned: [join(folder, "pins/pdf")],
    });
    assert.deepEqual(
      skills.map(({ name, source }) => ({ name, source })),
      [
        { name: "pdf", source: "pin" },
        { name: "notes", source: "library" },
      ],
    );
  });

  it("finds the other roots' skills when a root is missing", async () => {
    await write({ "skills/pdf/SKILL.md": skillMd("pdf") });
    const skills = await skillsOf({
      skillsRoots: [
        { path: join(folder, "missing"), label: "gone" },
        ...library().skillsRoots,
      ],
    });
    assert.deepEqual(names(skills), ["pdf"]);
  });

  it("refuses a completion file that is not JSON", async () => {
    const scanned = await scan("{nope");
    assert.deepEqual(scanned, { kind: "invalid", why: "json" });
  });

  it("shows a person who only reads the machine nothing outside the place", async () => {
    await write({ "skills/pdf/SKILL.md": skillMd("pdf") });
    const store = await thingsStore(server.host, context);
    const viewer = await person(
      server,
      { name: "Ada", in: [store.pi], role: "viewer" },
      context,
    );
    const scanned = await scan(library(), viewer);
    assert.deepEqual(scanned, { kind: "skills", skills: [] });
  });

  it("refuses a person who can't reach the machine", async () => {
    const stranger = await person(server, { name: "Leo" }, context);
    const scanning = scan(library(), stranger);
    await refused(scanning, "forbidden");
  });
});

describe("ranking a query against the skills", () => {
  const skill = (name: string, description = "d"): SkillHint => ({
    name,
    description,
    machine: MACHINE,
    path: `/home/ada/skills/${name}/SKILL.md`,
    source: "personal",
  });

  it("offers every skill, by name, for a bare query", () => {
    const items = matchingSkills([skill("pdf"), skill("notes")], "");
    assert.deepEqual(
      items.map(({ label, score }) => ({ label, score })),
      [
        { label: "notes", score: 1 },
        { label: "pdf", score: 1 },
      ],
    );
  });

  it("ranks an exact name above a prefix above a part", () => {
    const items = matchingSkills(
      [skill("releases"), skill("release"), skill("pre-release")],
      "release",
    );
    assert.deepEqual(
      items.map(({ label, score }) => ({ label, score })),
      [
        { label: "release", score: 100 },
        { label: "releases", score: 80 },
        { label: "pre-release", score: 60 },
      ],
    );
  });

  it("matches a skill by its description when a word of the query starts one", () => {
    const items = matchingSkills(
      [skill("ship", "Cut a release: bump the version.")],
      "release",
    );
    assert.equal(items[0]?.label, "ship");
    assert.equal(items[0]?.hint, "[personal] Cut a release: bump the version.");
  });

  it("ranks a part of a name above the start of a description", () => {
    const items = matchingSkills(
      [skill("biome", "Writes lint plugins."), skill("rewriting", "d")],
      "writ",
    );
    assert.deepEqual(
      items.map(({ label }) => label),
      ["rewriting", "biome"],
    );
  });

  it("leaves out a description that only holds the query's letters in order", () => {
    assert.deepEqual(
      matchingSkills([skill("ship", "Cut a release")], "crl"),
      [],
    );
  });

  it("tags a skill with its root's label and description as the list's hint", () => {
    const items = matchingSkills(
      [
        { ...skill("pdf", "Fill in PDF forms."), source: "library" },
        { ...skill("notes", ""), source: "pin" },
      ],
      "",
    );
    assert.deepEqual(
      items.map(({ hint }) => hint),
      ["[pin]", "[library] Fill in PDF forms."],
    );
  });

  it("reports the first 20 of equal matches by name, whatever their order", () => {
    const names = Array.from({ length: 25 }, (_, index) => `s${10 + index}`);
    const items = matchingSkills(
      names.toReversed().map((name) => skill(name)),
      "",
    );
    assert.deepEqual(
      items.map(({ label }) => label),
      names.slice(0, 20),
    );
  });
});
