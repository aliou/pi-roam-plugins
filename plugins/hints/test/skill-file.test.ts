import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { skillFile } from "../src/skill-file.ts";

describe("a skill file's frontmatter", () => {
  it("reads the name, description and disable-model-invocation", () => {
    const text = [
      "---",
      "name: release",
      "description: Cut a release: bump the version.",
      "disable-model-invocation: true",
      "---",
      "",
      "# Release",
    ].join("\n");
    assert.deepEqual(skillFile(text), {
      name: "release",
      description: "Cut a release: bump the version.",
      disableModelInvocation: true,
    });
  });

  it("unquotes quoted values", () => {
    const text = [
      "---",
      'name: "pdf"',
      "description: 'Fill in PDF forms.'",
      "---",
    ].join("\n");
    assert.deepEqual(skillFile(text), {
      name: "pdf",
      description: "Fill in PDF forms.",
      disableModelInvocation: false,
    });
  });

  it("joins a folded description", () => {
    const text = [
      "---",
      "name: notes",
      "description: >",
      "  Keep notes",
      "  in one place.",
      "---",
    ].join("\n");
    assert.equal(skillFile(text).description, "Keep notes in one place.");
  });

  it("joins a folded description that strips its last line break", () => {
    const text = "---\ndescription: >-\n  Keep notes\n  in one place.\n---";
    assert.equal(skillFile(text).description, "Keep notes in one place.");
  });

  it("keeps a literal description's lines", () => {
    const text = [
      "---",
      "name: notes",
      "description: |",
      "  First line",
      "  Second line",
      "---",
    ].join("\n");
    assert.equal(skillFile(text).description, "First line\nSecond line");
  });

  it("reads a file without frontmatter as no name and no description", () => {
    assert.deepEqual(skillFile("# Just text"), {
      name: undefined,
      description: undefined,
      disableModelInvocation: false,
    });
  });

  it("reads disable-model-invocation: false as not disabled", () => {
    const text = [
      "---",
      "name: notes",
      "description: d",
      "disable-model-invocation: false",
      "---",
    ].join("\n");
    assert.equal(skillFile(text).disableModelInvocation, false);
  });
});
