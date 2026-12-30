import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import {
  type SessionSide,
  SessionSideProvider,
  type ToolCall,
  ToolCards,
} from "@earendil-works/pi-roam/v1/web/transcript";
import ui from "../../ui/web.tsx";
import { DESIGN_TOOL } from "../src/contract.ts";
import { Pane } from "../src/web/pane-route.ts";

const artifact = "d18bbce8-a181-4d54-ae06-9da297ba1028";
const call: ToolCall = {
  name: DESIGN_TOOL,
  session: ids.session("studio-test"),
  toolCall: "call",
  status: "done",
  args: {
    kind: "object",
    value: { brief: "the brief", context: "the evidence" },
  },
  output: "the handoff",
  details: {
    conversationId: 2,
    publication: { artifact, version: 2, title: "Spacer", task: "publisher" },
  },
  images: [],
  diagnostics: [],
};

function studioPage(colorScheme: "light" | "dark") {
  return componentPage({
    colorScheme,
    facets: [{ name: "ad.ui", facet: ui }],
  });
}

for (const [colorScheme, surface] of [
  ["light", "transcript"],
  ["dark", "steps"],
] as const) {
  it(`opens the published design from the ${colorScheme} ${surface} card`, async () => {
    const page = await studioPage(colorScheme);
    const cards = await page.host.registry(ToolCards, context);
    const card = cards.value.get(DESIGN_TOOL)?.value.card;
    assert.equal(card?.standalone, undefined);
    const Card = surface === "transcript" ? card?.result : card?.detail;
    assert.ok(Card);
    const opened: unknown[] = [];
    const side: SessionSide = {
      area: "studio-test",
      open(entry: unknown, value?: unknown) {
        opened.push([entry, value]);
      },
    };
    page.render(
      <SessionSideProvider value={side}>
        <Card call={call} inline />
      </SessionSideProvider>,
    );

    const button = await page.screen.findByRole("button", {
      name: "Spacer Studio · 3D design",
    });
    await page.user.click(button);

    assert.deepEqual(opened, [[Pane, { artifact, task: "publisher" }]]);
    assert.equal(button.textContent, "SpacerStudio · 3D design");
  });
}

it("keeps private failure diagnostics and design inputs out of the expanded step", async () => {
  const page = await studioPage("light");
  const cards = await page.host.registry(ToolCards, context);
  const card = cards.value.get(DESIGN_TOOL)?.value.card;
  assert.ok(card?.detail);
  const Detail = card.detail;
  const failed: ToolCall = {
    ...call,
    status: "error",
    output: "internal diagnostic",
  };
  page.render(<Detail call={failed} />);

  await page.screen.findByText("Studio couldn't finish the design.");

  assert.equal(card.input?.(failed), null);
  assert.equal(card.description?.(failed), "");
  assert.equal(page.screen.queryByRole("button"), null);
  assert.equal(
    page.screen.queryByText(/brief|evidence|diagnostic|Spacer/),
    null,
  );
});

for (const scheme of ["light", "dark"] as const) {
  it(`uses native surface and preview colors in ${scheme} mode`, async () => {
    const page = await studioPage(scheme);
    const cards = await page.host.registry(ToolCards, context);
    const Result = cards.value.get(DESIGN_TOOL)?.value.card.result;
    assert.ok(Result);
    page.render(
      <div data-testid="theme">
        <Result call={call} inline />
      </div>,
    );
    const title = await page.screen.findByText("Spacer");
    const theme = page.screen.getByTestId("theme");
    const card = theme.firstElementChild;
    assert.ok(card);
    const thumbnail = card.firstElementChild;
    assert.ok(thumbnail);

    theme.style.setProperty("--semantic-color-text-primary", "rgb(1, 2, 3)");
    theme.style.setProperty(
      "--semantic-color-background-surface",
      "rgb(4, 5, 6)",
    );
    theme.style.setProperty(
      "--semantic-color-background-canvas",
      "rgb(7, 8, 9)",
    );

    assert.equal(getComputedStyle(title).color, "rgb(1, 2, 3)");
    assert.equal(getComputedStyle(card).backgroundColor, "rgb(4, 5, 6)");
    assert.equal(getComputedStyle(thumbnail).backgroundColor, "rgb(7, 8, 9)");
  });
}
