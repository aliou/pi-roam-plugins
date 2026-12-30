import assert from "node:assert/strict";
import { it } from "node:test";
import { BROWSER_SKIP } from "@earendil-works/pi-roam/v1/testing";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { RailFoot } from "../src/web/rail/rail-foot.tsx";

it("links the sidebar's foot to Home", {
  skip: BROWSER_SKIP || false,
}, async () => {
  const page = await componentPage();
  page.render(
    <RailFoot
      model={{
        frame: { kind: "drawer", close: () => {} },
        inbox: undefined,
        settings: undefined,
        things: { shown: "none", show: () => {} },
      }}
    />,
  );
  const link = await page.screen.findByRole("link", { name: "Home" });
  assert.equal(link.getAttribute("href"), "/");
});
