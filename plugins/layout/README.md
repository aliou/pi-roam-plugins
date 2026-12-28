# Layout

A flat layout for Pi Roam's coding app: one chat pane with everything else at its side, a single-line composer and a sidebar of pinned sessions, projects and recents.

## What it changes

- **Side views**: the chat is always the main pane. Files, Changes, Terminals, Steps and things open as tabs beside it. One top bar holds the session's title, the side's tabs and the buttons that slide the sidebar and the side in or out. On a phone, a view fills the screen and Back returns to the chat.
- **Composer**: Enter sends, or steers a working agent. Cmd+Enter, Ctrl+Enter and Alt+Enter queue. **+** adds files or puts a command at the start of the message. The model and its thinking level are below the field, next to a circle showing how full the context is. Press the circle for context, cache, cost and the working folder, which copies when pressed.
- **Sidebar**: Pinned, Projects and Recents, each foldable. Recents lists every session but the pinned ones, the newest activity first. Your avatar, Inbox and Settings are at the foot.
- **Start screen**: the question, the project picker and the composer, without the logo and the tour button. Home still has the tour.
- **Hosts**: with two or more machines, the button beside Recents shows the sessions of one host, or groups recents by host. Pinned sessions always show.

The archive and Pi's own things are not in the sidebar. Find them in Settings and with Cmd+K. The Pi mark that led Home is gone too: use Cmd+K.

## Adding to the layout

Another plugin contributes to `LayoutParts` from `src/contract.web.ts`. Nothing shows while this plugin is off.

| Slot | Where | Props |
| --- | --- | --- |
| `above-composer` | above the composer, lowest `order` first | `session` |
| `session-status` | at the start of a session's row in the sidebar | `session` |
| `composer-menu` | in the **+** menu, as `Menu.Item`s | the composer button's |

```tsx
self.contribute(LayoutParts, [
  { slot: "above-composer", part: "acme.recap.card", order: 90, component: Recap },
]);
```
