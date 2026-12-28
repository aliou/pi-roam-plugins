# Slots

How a plugin shows something in a place `ad.layout` owns.

Roam calls this adding at a place: the owner of a place declares a registry, and other plugins contribute parts to its slots. Use Roam's own registries first (`SessionParts` for side tabs, `CodingRailSections` for sidebar sections, `ComposerParts` for composer buttons); the layout shows what they hold. `LayoutParts` covers the places Roam has no registry for.

| Slot | Where | Props |
| --- | --- | --- |
| `above-composer` | above the composer | `SessionPlaceProps` |
| `session-status` | at the start of a session's row in the sidebar | `SessionPlaceProps` |
| `composer-menu` | in the **+** menu, as `Menu.Item`s | `ComposerButtonProps` |

The types are in `plugins/layout/src/contract.web.ts`.

## Adding a part

Contribute from the plugin's `web.tsx`:

```tsx
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { LayoutParts } from "../layout/src/contract.web.ts";
import { notesPlugin } from "./plugin.ts";
import { Note } from "./src/note.tsx";

export default defineFacet((_host, self) => {
  self.contribute(LayoutParts, [
    {
      slot: "above-composer",
      part: notesPlugin.id("note"),
      order: 50,
      component: Note,
    },
  ]);
});
```

- **Import the contract by relative path.** Roam refuses to build a workspace dependency on `@aliou/pi-roam-layout`. Each plugin gets its own copy of the file, and Roam matches the registry by name and version.
- **`part`** is unique across plugins. A second part with the same name is reported and not shown.
- **`order`** sorts the parts of a slot, lowest first.
- **With `ad.layout` off**, the parts don't show and the plugin still loads, so leave `ad.layout` out of `requires`.
- **A part that throws while rendering takes the whole view down.** Handle loading and failed states inside the component.

Changing the shape of a part needs a higher `version` on `LayoutParts`.
