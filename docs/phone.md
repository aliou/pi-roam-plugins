# Missing on the phone

What `ad.ui` does on a wide screen and not yet on a phone. Remove an entry when it is done.

On a phone there is no side. The views button in the top bar opens a menu (`plugins/ui/src/web/views/views-button.tsx`), and a view covers the chat, with Back and close buttons.

`useWideSide()` has no effect on phones. **Expand side view** and **Show chat**
are desktop split controls, not part of phone view navigation.

## Views menu

- **`side-items` parts don't show.** Rows and groups from other plugins are missing. The menu lists Roam's own views and the session's things instead.
- **Changes has no counts**, and is listed even when the session's folder is in no repository.
- **No dot for things that are not open.** The side's **+** has one.
- **No mark on a view with something new.** The side's tabs have one.
- **No error when the session's things can't be loaded.** They are just missing from the menu.
- **A preview can't be kept.** In the side, a double click on a tab keeps a view that the next one would replace.

## Touch

- **The full folder path is out of reach.** It shows on hover in the context details; a tap copies it.
- **Some buttons are small.** The views button and the context circle are drawn at 24 px and the composer's **+** at 36 px, against 44 px for the buttons at the foot of the sidebar.

## Top bar

- **The views button is before the title.** On a wide screen the side's button is at the end of the bar.
