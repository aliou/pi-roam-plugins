import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BACKGROUND_CONTEXT as context,
  type EpochMs,
  type FolderPath,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type {
  FilesCompleted,
  FoundEntry,
} from "@earendil-works/pi-roam/v1/files";
import {
  matchingSkills,
  type SkillFiles,
  type SkillHint,
  scanSkills,
} from "../src/web/skill-scan.ts";

const MACHINE = "01a2c422-2786-74c6-bdce-183cac4a5533" as MachineId;
const HOME = "/home/ada";
const MODIFIED = 0 as EpochMs;
const COMPLETION = "/home/ada/.pi/agent/settings/completion.json";
function machine(files: Record<string, string>): SkillFiles {
  const paths = new Map(Object.entries(files));
  const children = (folder: string): string[] => {
    const prefix = folder.endsWith("/") ? folder : `${folder}/`;
    return [...paths.keys()].filter((path) => path.startsWith(prefix));
  };
  return {
    read: async ({ path }) => {
      const text = paths.get(path);
      if (text === undefined) throw new Error(`no file ${path}`);
      return { kind: "text", text, size: text.length };
    },
    entry: async ({ folder, name }) => {
      const path = folder.endsWith("/") ? folder + name : `${folder}/${name}`;
      if (paths.has(path))
        return {
          kind: "present",
          entry: { name, path, kind: "file", size: 0, modified: MODIFIED },
        };
      const isFolder = children(path).length > 0;
      return (
        isFolder
          ? {
              kind: "present",
              entry: {
                name,
                path,
                kind: "directory",
                size: 0,
                modified: MODIFIED,
              },
            }
          : { kind: "absent" }
      ) satisfies FoundEntry;
    },
    complete: async ({ folder }) => {
      const prefix = folder.endsWith("/") ? folder : `${folder}/`;
      const entries = new Map<
        string,
        { name: string; kind: "file" | "directory" }
      >();
      for (const path of paths.keys()) {
        if (!path.startsWith(prefix)) continue;
        const rest = path.slice(prefix.length).split("/");
        const name = rest[0];
        if (name === undefined || name === "") continue;
        const kind = rest.length > 1 ? "directory" : "file";
        if (entries.get(name)?.kind !== "directory")
          entries.set(name, { name, kind });
      }
      return {
        folder: folder as FolderPath,
        entries: [...entries.values()],
        partial: false,
      } satisfies FilesCompleted;
    },
  };
}
function skillMd(name: string, description: string, body = "Do it."): string {
  return [
    "---",
    `name: ${name}`,
    `description: ${description}`,
    "---",
    "",
    body,
  ].join("\n");
}
function completion(config: {
  skillsRoots?: { path: string; label: string }[];
  pinned?: string[];
}): string {
  return JSON.stringify(config);
}

async function scanned(
  files: Record<string, string>,
): Promise<readonly SkillHint[]> {
  const result = await scanSkills(machine(files), MACHINE, HOME, "", context);
  assert.equal(result.kind, "skills");
  return result.kind === "skills" ? result.skills : [];
}

describe("scanning a machine's skills", () => {
  it("lists a root's skills with its label and their SKILL.md path", async () => {
    const skills = await scanned({
      [COMPLETION]: completion({
        skillsRoots: [{ path: "~/skills", label: "personal" }],
      }),
      "/home/ada/skills/pdf/SKILL.md": skillMd("pdf", "Fill in PDF forms."),
    });
    assert.deepEqual(skills, [
      {
        name: "pdf",
        description: "Fill in PDF forms.",
        machine: MACHINE,
        path: "/home/ada/skills/pdf/SKILL.md",
        source: "personal",
      },
    ]);
  });

  it("names a skill by its folder when its frontmatter has no name", async () => {
    const skills = await scanned({
      [COMPLETION]: completion({
        skillsRoots: [{ path: "~/skills", label: "personal" }],
      }),
      "/home/ada/skills/pdf/SKILL.md": [
        "---",
        "description: Fill in PDF forms.",
        "---",
      ].join("\n"),
    });
    assert.equal(skills[0]?.name, "pdf");
  });

  it("reads the skills a folder's package.json declares in pi.skills", async () => {
    const skills = await scanned({
      [COMPLETION]: completion({
        skillsRoots: [{ path: "~/skills", label: "library" }],
      }),
      "/home/ada/skills/obsidian/package.json": JSON.stringify({
        pi: { skills: ["json-canvas"] },
      }),
      "/home/ada/skills/obsidian/json-canvas/SKILL.md": skillMd(
        "json-canvas",
        "Draw JSON canvases.",
      ),
    });
    assert.deepEqual(
      skills.map(({ name, path }) => ({ name, path })),
      [
        {
          name: "json-canvas",
          path: "/home/ada/skills/obsidian/json-canvas/SKILL.md",
        },
      ],
    );
  });

  it("skips hidden folders and node_modules", async () => {
    const skills = await scanned({
      [COMPLETION]: completion({
        skillsRoots: [{ path: "~/skills", label: "personal" }],
      }),
      "/home/ada/skills/.hidden/pdf/SKILL.md": skillMd("pdf", "d"),
      "/home/ada/skills/node_modules/pdf/SKILL.md": skillMd("pdf", "d"),
    });
    assert.deepEqual(skills, []);
  });

  it("puts pinned folders first, labelled pin, winning name clashes", async () => {
    const skills = await scanned({
      [COMPLETION]: completion({
        skillsRoots: [{ path: "~/skills", label: "personal" }],
        pinned: ["~/pins/pdf"],
      }),
      "/home/ada/pins/pdf/SKILL.md": skillMd("pdf", "From the pin."),
      "/home/ada/skills/pdf/SKILL.md": skillMd("pdf", "From the root."),
      "/home/ada/skills/notes/SKILL.md": skillMd("notes", "Keep notes."),
    });
    assert.deepEqual(
      skills.map(({ name, path, source }) => ({ name, path, source })),
      [
        {
          name: "pdf",
          path: "/home/ada/pins/pdf/SKILL.md",
          source: "pin",
        },
        {
          name: "notes",
          path: "/home/ada/skills/notes/SKILL.md",
          source: "personal",
        },
      ],
    );
  });

  it("listens to the configured path instead of the default", async () => {
    const result = await scanSkills(
      machine({
        "/home/ada/dots/completion.json": completion({
          skillsRoots: [{ path: "/srv/skills", label: "srv" }],
        }),
        "/srv/skills/deploy/SKILL.md": skillMd("deploy", "Ship it."),
      }),
      MACHINE,
      HOME,
      "~/dots/completion.json",
      context,
    );
    assert.equal(result.kind, "skills");
    assert.deepEqual(
      result.kind === "skills" ? result.skills.map(({ name }) => name) : [],
      ["deploy"],
    );
  });

  it("finds no skills when the completion file is not there", async () => {
    const skills = await scanned({});
    assert.deepEqual(skills, []);
  });

  it("refuses a completion file that is not JSON", async () => {
    const result = await scanSkills(
      machine({ [COMPLETION]: "{nope" }),
      MACHINE,
      HOME,
      "",
      context,
    );
    assert.deepEqual(result, { kind: "invalid", why: "json" });
  });

  it("skips a root folder that is not on the machine", async () => {
    const files = machine({
      [COMPLETION]: completion({
        skillsRoots: [{ path: "~/missing", label: "gone" }],
      }),
    });
    const absent: SkillFiles = {
      ...files,
      complete: async () => {
        throw Object.assign(new Error("missing"), {
          details: {
            message: { namespace: "pi.files", key: "notFound", params: [] },
          },
        });
      },
    };
    const result = await scanSkills(absent, MACHINE, HOME, "", context);
    assert.deepEqual(result, { kind: "skills", skills: [] });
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

  it("offers every skill, in their order, for a bare query", () => {
    const items = matchingSkills([skill("pdf"), skill("notes")], "");
    assert.deepEqual(
      items.map(({ label, score }) => ({ label, score })),
      [
        { label: "pdf", score: 1 },
        { label: "notes", score: 1 },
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
      ["[library] Fill in PDF forms.", "[pin]"],
    );
  });

  it("reports at most 20 items", () => {
    const skills = Array.from({ length: 25 }, (_, index) =>
      skill(`skill${index < 10 ? `0${index}` : index}`),
    );
    assert.equal(matchingSkills(skills, "").length, 20);
  });
});
