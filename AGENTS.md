# pi-roam-plugins

Personal Pi Roam plugins; never published to npm. Roam plugins persist state and run code inside a Roam host, so careless edits lose stored data or repeat side effects.

## Checks

Run from the repository root inside `nix develop`. Build before typechecking: packages consume each other's generated declarations.

`pnpm build`, `pnpm typecheck`, `pnpm test`, `pnpm lint`.

For `apps/roam-ios`, use FlowDeck on the target iPhone simulator. The shell suite covers one main path per area and protects drafts, queued messages, credentials, and notification routing. Use the web integration tests for Roam contract behavior; Paper previews are not live checks.

## Invariants

- Every `plugins/*` package is a Roam plugin, not a Pi coding-agent extension: no Pi coding-agent discovery metadata or installation instructions.
- Every plugin package name must be in the `fixed` group of `.changeset/config.json` (all plugins share one version) or in `ignore`.
- Each plugin's `plugin.json` version must match its `package.json` version; `pnpm version` syncs them.

## Conventions

- Plugin package manifests declare `chord.plugins: ["."]`; the root manifest lists `chord.plugins: ["plugins/*"]`.
- Plugin names use the `ad.` prefix (e.g. `ad.notes` in `plugin.json`).
- A plugin adds a document, entry, or extension name only after checking it does not collide with Pi Roam's own or another installed plugin's.

## Documentation

- Before adding or moving a plugin's files, read `docs/structure.md`.
- Before adding a part to `ad.ui` or changing `UiParts`, read `docs/slots.md`.
- When `ad.ui` gains something that phones don't get, or a phone gap is closed, update `docs/phone.md`.
- When changing how the plugins are installed or how dependencies resolve, update `docs/setup.md`.
- For iPhone client UI work, read `docs/design.md` and use the `using-paper` skill. If an approved change affects Paper or code outside the task, record the update that remains.
- For the iPhone client, read `docs/mobile-client.md` before changing its Chord/auth/WebKit interfaces or adding plugin-specific views.
- For push notification setup and the device contract, read `docs/notifications.md`.
