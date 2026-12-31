import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { SkillSubject } from "../src/contract.ts";
import { hintOf } from "../src/worker/skill-expand.ts";

const SUBJECT: SkillSubject = {
  name: "pdf",
  description: "From the mention.",
  machine: "01a2c422-2786-74c6-bdce-183cac4a5533" as MachineId,
  path: "/home/ada/skills/pdf/SKILL.md",
};

function textOf(expanded: ReturnType<typeof hintOf>): string {
  assert.equal(expanded.kind, "expanded");
  if (expanded.kind !== "expanded") return "";
  const block = expanded.content[0];
  return block?.type === "text" ? block.text : "";
}

describe("the hint a mentioned skill reaches the agent as", () => {
  it("says the skill was mentioned as a possibility, not as its text", () => {
    const expanded = hintOf(
      SUBJECT,
      [
        "---",
        "name: pdf",
        "description: Fill in PDF forms.",
        "---",
        "",
        "SECRET BODY LINE",
      ].join("\n"),
    );
    assert.equal(expanded.kind, "expanded");
    const text = textOf(expanded);
    assert.match(text, /mentioned the skill "pdf", which may be relevant/);
    assert.match(text, /Fill in PDF forms\./);
    assert.match(
      text,
      /Read its SKILL\.md if you think it helps; it is not loaded\./,
    );
    assert.doesNotMatch(text, /SECRET BODY LINE/);
  });

  it("carries the skill's path as the mention's attribute", () => {
    const expanded = hintOf(SUBJECT, "---\ndescription: d\n---");
    assert.equal(expanded.kind, "expanded");
    if (expanded.kind === "expanded")
      assert.deepEqual(expanded.attributes, [["path", SUBJECT.path]]);
  });

  it("takes the description from the file when the mention has none", () => {
    const text = textOf(
      hintOf(
        { ...SUBJECT, description: "" },
        "---\ndescription: From the file.\n---",
      ),
    );
    assert.match(text, /From the file\./);
    assert.doesNotMatch(text, /From the mention\./);
  });

  it("leaves the description out when neither has one", () => {
    const text = textOf(
      hintOf({ ...SUBJECT, description: "" }, "no frontmatter"),
    );
    assert.equal(
      text,
      [
        'The person mentioned the skill "pdf", which may be relevant (not certainly).',
        "Read its SKILL.md if you think it helps; it is not loaded.",
      ].join("\n"),
    );
  });
});
