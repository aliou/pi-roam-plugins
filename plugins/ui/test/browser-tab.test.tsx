import assert from "node:assert/strict";
import { it } from "node:test";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP } from "@earendil-works/pi-roam/v1/testing";
import {
  type ComponentPageOptions,
  componentPage,
} from "@earendil-works/pi-roam/v1/testing/component";
import { FaviconHold } from "../src/web/favicon/favicon-hold.ts";
import { PageTitleHold } from "../src/web/page-title/page-title-hold.ts";

async function sessionPage() {
  const made: WorkspaceId[] = [];
  const address: ComponentPageOptions["address"] = async (world, things) => {
    const session = await things.makeWorkspace({
      kind: SessionWorkspace.name,
      workspace: world.team,
      name: "Fix login",
      input: {},
      by: { kind: "person", person: world.person },
    });
    made.push(session);
    return `/w/${world.pi}/${world.team}/${session}`;
  };
  const page = await componentPage({ address });
  const [session] = made;
  assert.ok(session);
  return { page, session };
}

async function until(done: () => boolean) {
  for (let tries = 0; tries < 200 && !done(); tries++)
    await new Promise((next) => setTimeout(next, 50));
}

function icon() {
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  assert.ok(link);
  return decodeURIComponent(link.href);
}

it("renames the window with its session", {
  skip: BROWSER_SKIP || false,
}, async () => {
  const { page, session } = await sessionPage();
  page.render(<PageTitleHold />);
  await until(() => document.title === `Fix login · ${location.hostname}`);

  await page.things.renameWorkspace({ workspace: session, name: "Fix logout" });

  await until(() => document.title === `Fix logout · ${location.hostname}`);
  assert.equal(document.title, `Fix logout · ${location.hostname}`);
});

it("badges the icon while the open session works", {
  skip: BROWSER_SKIP || false,
}, async () => {
  const { page, session } = await sessionPage();
  page.render(<FaviconHold />);
  await page.loaded();
  await until(() => icon().includes("<svg"));
  assert.doesNotMatch(icon(), /<circle/);

  await page.things.setFacts({
    row: session,
    kind: SessionWorkspace.name,
    attention: "working",
  });

  await until(() => icon().includes("<circle"));
  assert.match(icon(), /<circle/);
});
