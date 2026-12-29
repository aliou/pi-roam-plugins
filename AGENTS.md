# pi-roam-plugins

Personal Pi Roam plugins; never published to npm. Roam plugins persist state and run code inside a Roam host, so careless edits lose stored data or repeat side effects.

## Checks

Run from the repository root inside `nix develop`. Build before typechecking: packages consume each other's generated declarations.

`pnpm build`, `pnpm typecheck`, `pnpm test`, `pnpm lint`.

## Invariants

- Every `plugins/*` package is a Roam plugin, not a Pi coding-agent extension: no Pi coding-agent discovery metadata or installation instructions.
- Every plugin package name must be in the `fixed` group of `.changeset/config.json` (all plugins share one version) or in `ignore`.
- Each plugin's `plugin.json` version must match its `package.json` version; `pnpm version` syncs them.

## Conventions

- Plugin package manifests declare `chord.plugins: ["."]`; the root manifest lists `chord.plugins: ["plugins/*"]`.
- Plugin names use the `ad.` prefix (e.g. `ad.notes` in `plugin.json`).
- A plugin adds a document, entry, or extension name only after checking it does not collide with Pi Roam's own or another installed plugin's.
- Use Roam's `--semantic-color-*` properties for UI colors, including viewer controls, canvas backgrounds, grids and selection. For isolated frames and WebGL, resolve them in the host and pass updates on theme changes. Keep model materials independent of the UI theme.

## Documentation

- Before adding or moving a plugin's files, read `docs/structure.md`.
- Before adding a part to `ad.ui` or changing `UiParts`, read `docs/slots.md`.
- When `ad.ui` gains something that phones don't get, or a phone gap is closed, update `docs/phone.md`.
- When changing how the plugins are installed or how dependencies resolve, update `docs/setup.md`.
