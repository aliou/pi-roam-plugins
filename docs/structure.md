# Structure

How the code of a plugin is organized.

## What Roam looks for

These stay at the plugin's root. Roam finds them by name; everything else is ours to place.

| File | Rule |
| --- | --- |
| `plugin.json` | name, title, description and version |
| `plugin.ts` | one plain `export const notesPlugin = plugin("ad.notes")`: Roam reads it as text |
| `server.ts`, `worker.ts`, `web.tsx` | one for each place the plugin runs, with `defineFacet(...)` as default export |
| `package.json` | dependencies |

`server.ts`, `worker.ts` and `web.tsx` only register things. What they register is in `src/`.

## Folders

```text
plugins/notes/
  plugin.json  plugin.ts  package.json
  server.ts  web.tsx
  src/
    contract.ts            what the server and the page share
    contract.web.ts        what other plugins' pages may use
    messages.ts            texts people read
    server/
      <feature>/
    web/
      components/          only draw
      <feature>/
        note-list.tsx      view: connects a hook to components
        use-notes.ts       hook: Roam data, state and actions
        notes.ts           plain functions
  test/
```

- **`src/`** itself holds what more than one side uses. Code for one side goes in `server/`, `worker/` or `web/`.
- **A feature** is a part of the plugin a person would name: the composer, the sidebar, the settings.
- Add a folder or a file when there is something to put in it. A small plugin has few.

## Views, hooks and components

| Kind | Does | Doesn't |
| --- | --- | --- |
| **Component** (`components/`) | draws its props and calls their functions; may translate, and keep state that is only visual, such as "Copied" for a second | read Roam data, or know which feature uses it |
| **Hook** (`use-*.ts`) | reads Roam data, holds state, returns values and actions | return elements |
| **Plain functions** (`notes.ts`) | calculate, sort and format; tested without React | import React |
| **View** (`<feature>/`) | calls hooks and passes the result to components | calculate more than a condition or two |

A view that reads one value and draws one element needs no hook or component of its own.

Roam sometimes hands data over through a component instead of a hook. The hook then returns the data, and a component next to it that draws nothing collects it.

## Sharing between plugins

Code moves to `shared/` at the repository's root when a second plugin needs it, imported by relative path. Each plugin gets its own copy at build, so shared code can't hold state both see. For that, use a contract; see `docs/slots.md`.
