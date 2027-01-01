import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import {
  BACKGROUND_CONTEXT as context,
  type FolderPath,
  until,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { Machines } from "@earendil-works/pi-roam/v1/environments";
import {
  AgentConversation,
  ROOT_MAIN,
} from "@earendil-works/pi-roam/v1/sessions";
import {
  owner,
  TEST_MODEL_PROVIDER,
  testServer,
  thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import {
  type ChangedFile,
  ReviewComments,
  Vcs,
} from "@earendil-works/pi-roam/v1/vcs";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/web";
import { changesReader } from "../src/changes.ts";
import { changesBridge } from "../src/changes-bridge.ts";
import { browseFiles, openFile } from "../src/files.ts";
import { makeSession } from "../src/project-overview.ts";
import { messagesOf } from "../src/transcript.ts";

it("browses and opens real session files through the public host", async () => {
  const server = await testServer(
    { bases: "installed", plugins: [TEST_MODEL_PROVIDER] },
    context,
  );
  try {
    const identity = await owner(server, context);
    const client = await server.client(identity, context);
    const { pi } = await thingsStore(server.host, context);
    const machines = await client.get(Machines, { workspace: pi }, context);
    const { rows } = await until(
      machines.machines,
      (value) => value.rows.length > 0,
      context,
    );
    machines.release();
    const machine = rows[0]?.machine;
    assert.ok(machine);
    const folder = join(server.home, "files") as FolderPath;
    const nested = join(folder, "fixtures");
    const file = join(nested, "session.txt");
    await mkdir(nested, { recursive: true });
    await writeFile(file, "session\n");
    const session = await makeSession(client, pi, context, undefined, {
      kind: "folder",
      location: { machine, folder },
    });
    const browse = (path = "", query = "") =>
      browseFiles(
        client,
        session,
        ROOT_MAIN,
        path,
        query,
        1,
        { kind: "no-folder" },
        [],
        context,
      );
    const root = await browse();
    assert.deepEqual(
      root.rows?.map((row) => row.name),
      ["fixtures"],
    );
    const inside = await browse(nested);
    assert.deepEqual(
      inside.crumbs?.map((step) => step.name),
      ["files", "fixtures"],
    );
    assert.equal(inside.rows?.[0]?.size, 8);
    const found = await browse("", "session");
    assert.deepEqual(
      found.rows?.map((row) => row.path),
      [file],
    );
    const opened = await openFile(
      client,
      session,
      machine,
      file,
      false,
      context,
    );
    assert.deepEqual(opened, {
      kind: "text",
      name: "session.txt",
      size: 8,
      text: "session\n",
    });
  } finally {
    await server.close(context);
  }
});

it("keeps Vcs drafts across a line change and sends both as one review entry", async () => {
  const server = await testServer(
    { bases: "installed", plugins: [TEST_MODEL_PROVIDER] },
    context,
  );
  try {
    const identity = await owner(server, context);
    const client = await server.client(identity, context);
    const { pi } = await thingsStore(server.host, context);
    const machines = await client.get(Machines, { workspace: pi }, context);
    const { rows } = await until(
      machines.machines,
      (value) => value.rows.length > 0,
      context,
    );
    const machine = rows[0]?.machine;
    machines.release();
    assert.ok(machine);
    const folder = join(server.home, "review") as FolderPath;
    await mkdir(folder);
    const git = (...args: string[]) =>
      execFileSync(
        "git",
        [
          "-c",
          "user.name=Test",
          "-c",
          "user.email=test@example.invalid",
          ...args,
        ],
        { cwd: folder },
      );
    git("init", "-q");
    const file = join(folder, "example.txt");
    await writeFile(file, "original\ncontext\n");
    git("add", "-A");
    git("commit", "-qm", "Base");
    await writeFile(file, "changed\ncontext\n");
    const session = await makeSession(client, pi, context, undefined, {
      kind: "folder",
      location: { machine, folder },
    });
    const command = changesBridge(client, session, ROOT_MAIN, context);
    const changes = await command("read", "working");
    assert.equal(changes.kind, "ready");
    for (const [line, quote, body] of [
      [1, "changed", "Check this"],
      [2, "context", "Keep this"],
    ]) {
      const result = await command(
        "comment",
        JSON.stringify({
          anchor: {
            path: "example.txt",
            side: "new",
            line,
            endLine: line,
            quote: [quote],
          },
          body,
        }),
      );
      assert.equal(result.kind, "comments");
    }
    const vcs = await client.get(Vcs, { session }, context);
    try {
      const drafts = await vcs.list({}, context);
      assert.deepEqual(
        drafts.map(({ state, body, anchor }) => [
          state,
          body,
          anchor.line,
          anchor.quote,
        ]),
        [
          ["draft", "Check this", 1, ["changed"]],
          ["draft", "Keep this", 2, ["context"]],
        ],
      );
      const first = drafts[0];
      assert.ok(first);
      const edited = await command(
        "edit",
        JSON.stringify({
          comment: first.comment,
          body: "Check the replacement",
        }),
      );
      assert.equal(edited.kind, "comments");
      await writeFile(file, "replaced\ncontext\n");
      const patch = await command("patch", "example.txt");
      assert.equal(patch.kind, "patch");
      assert.ok("text" in patch);
      assert.match(patch.text, /^\+replaced$/m);
      const stale = await vcs.list({}, context);
      assert.deepEqual(stale[0]?.anchor.quote, ["changed"]);
      const sent = await command(
        "send",
        JSON.stringify({ requestId: "review-test" }),
      );
      assert.equal(sent.kind, "comments");
      const after = await vcs.list({}, context);
      assert.deepEqual(
        after.map(({ state, body }) => [state, body]),
        [
          ["open", "Check the replacement"],
          ["open", "Keep this"],
        ],
      );
      const feed = await client.get(
        AgentConversation,
        { session, conversation: ROOT_MAIN },
        context,
      );
      try {
        const read = withTicks<typeof AgentConversation, ["read"]>(
          feed,
          "read",
        );
        assert.ok(read);
        const entries = await read.entries(
          { limit: 20, order: "descending" },
          context,
        );
        const reviewEntries = (entries.items as readonly EntryRecord[]).filter(
          ({ kind }) => kind === ReviewComments.kind,
        );
        assert.equal(reviewEntries.length, 1);
        assert.equal(
          messagesOf(reviewEntries)[0]?.text,
          "example.txt:1\n> changed\n\nCheck the replacement\n\nexample.txt:2\n> context\n\nKeep this",
        );
      } finally {
        feed.release();
      }
    } finally {
      vcs.release();
    }
  } finally {
    await server.close(context);
  }
});

it("reads a session's Git changes and individual patches through Vcs", async () => {
  const server = await testServer({ bases: "installed" }, context);
  try {
    const identity = await owner(server, context);
    const client = await server.client(identity, context);
    const { pi } = await thingsStore(server.host, context);
    const machines = await client.get(Machines, { workspace: pi }, context);
    const { rows } = await until(
      machines.machines,
      (value) => value.rows.length > 0,
      context,
    );
    const machine = rows[0]?.machine;
    machines.release();
    assert.ok(machine);
    const folder = join(server.home, "sample") as FolderPath;
    const outside = join(server.home, "outside") as FolderPath;
    await mkdir(folder);
    await mkdir(outside);
    const git = (...args: string[]) =>
      execFileSync(
        "git",
        [
          "-c",
          "user.name=Test",
          "-c",
          "user.email=test@example.invalid",
          ...args,
        ],
        { cwd: folder },
      );
    git("init", "-q", "-b", "base");
    await writeFile(join(folder, "changed.txt"), "first\nold\n");
    await writeFile(join(folder, "deleted.txt"), "deleted\n");
    await writeFile(join(folder, "before.txt"), "rename only\n");
    git("add", "-A");
    git("commit", "-qm", "Base");
    git("switch", "-qc", "topic");
    const at = { machine, folder };
    const session = await makeSession(client, pi, context, undefined, {
      kind: "folder",
      location: at,
    });
    const review = changesReader(client, session, context);
    const clean = await review.read(at, "working");
    const notRepository = await review.read(
      { machine, folder: outside },
      "working",
    );
    assert.equal(clean.kind, "empty");
    assert.equal(notRepository.kind, "no-repository");

    await writeFile(join(folder, "added.txt"), "added\n");
    await writeFile(join(folder, "changed.txt"), "first\nreplacement\nextra\n");
    await rm(join(folder, "deleted.txt"));
    await rename(join(folder, "before.txt"), join(folder, "renamed.txt"));
    git("add", "-A");
    await writeFile(join(folder, "untracked.txt"), "untracked\n");
    const changes = await review.read(at, "working");
    assert.equal(changes.kind, "ready");
    assert.ok(changes.range);
    assert.deepEqual(
      changes.files.map(({ path, status, additions, deletions }) => [
        path,
        status,
        additions,
        deletions,
      ]),
      [
        ["added.txt", "added", 1, 0],
        ["changed.txt", "modified", 2, 1],
        ["deleted.txt", "deleted", 0, 1],
        ["renamed.txt", "renamed", 0, 0],
        ["untracked.txt", "added", 1, 0],
      ],
    );
    assert.equal(changes.additions, 4);
    assert.equal(changes.deletions, 2);
    const patterns = [
      /^\+added$/m,
      /^\+replacement$/m,
      /^-deleted$/m,
      /^rename from before\.txt$/m,
      /^\+untracked$/m,
    ];
    for (const [index, file] of changes.files.entries()) {
      const patch = await review.patch(at, changes.range, file);
      assert.equal(patch.kind, "patch");
      const expected = patterns[index];
      assert.ok(expected);
      assert.match(patch.text, expected);
    }
    const command = changesBridge(client, session, ROOT_MAIN, context);
    const snapshot = await command("read", "working");
    assert.equal(snapshot.kind, "ready");
    const selected = await command("patch", "changed.txt");
    assert.equal(selected.kind, "patch");

    await writeFile(join(folder, "binary.dat"), Buffer.from([0, 1, 2]));
    await writeFile(
      join(folder, "large.txt"),
      "a line in a large diff\n".repeat(9000),
    );
    const expanded = await review.read(at, "working");
    assert.equal(expanded.kind, "ready");
    assert.ok(expanded.range);
    for (const [path, kind] of [
      ["binary.dat", "binary"],
      ["large.txt", "large"],
    ]) {
      const file: ChangedFile | undefined = expanded.files.find(
        (entry) => entry.path === path,
      );
      assert.ok(file);
      const patch = await review.patch(at, expanded.range, file);
      assert.equal(patch.kind, kind);
    }
  } finally {
    await server.close(context);
  }
});
