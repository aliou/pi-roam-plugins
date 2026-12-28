# Slots

How a plugin shows something in a place `ad.layout` owns.

Roam calls this adding at a place: the owner of a place declares a registry, and other plugins contribute parts to its slots. Use Roam's own registries first (`SessionParts` for side tabs, `CodingRailSections` for sidebar sections, `ComposerParts` for composer buttons); the layout shows what they hold. `LayoutParts` covers the places Roam has no registry for.

| Slot | Where | Props |
| --- | --- | --- |
| `above-composer` | above the composer | `SessionPlaceProps` |
| `session-status` | at the start of a session's row in the sidebar | `SessionPlaceProps` |
| `side-items` | in the side's **+** menu, and in the side while no view is open there | `SessionPlaceProps` |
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

## Adding to the side

A part in `side-items` shows in both places. It draws one row, several or none from what the session holds, each row with `SideItem` from the same contract, which looks right in either place:

```tsx
export function Notes({ session }: SessionPlaceProps) {
  const tabs = useSessionTabs();
  const notes = useNotes(session);
  return notes.map(({ thing, name }) => (
    <SideItem
      icon={NoteIcon}
      key={thing}
      onOpen={() => tabs?.open({ kind: "thing", thing })}
      title={name}
    />
  ));
}
```

To put rows under a title, wrap them in `SideGroup`, also from the contract. It always draws its title, so leave it out when there are no rows:

```tsx
if (notes.length === 0) return null;
return <SideGroup title="Notes">{rows}</SideGroup>;
```

`useSessionTabs` comes from `@earendil-works/pi-roam/v1/web/coding`.

`ad.layout` fills the slot too: Changes (`order` 10), Files (50) and Terminals (60). In the empty side the list grows upward, so a row that arrives late goes above the fixed ones with an `order` below 50. `usePaneShown` is false there while the side is closed.

The menu then lists Roam's other views and the session's things that are not open. A thing with a row in `side-items` is therefore in the menu twice while it is closed.

Phones don't show this slot yet; see `docs/phone.md`.

## Changing the contract

Changing the shape of a part needs a higher `version` on `LayoutParts`.
