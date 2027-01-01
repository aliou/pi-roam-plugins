# Pi Roam plugins

Plugins for [Pi Roam](https://github.com/earendil-works/pi), plus a native iPhone client.

The repository includes workspace layouts, theming, session environment helpers, Tailscale authentication and a SwiftUI client. The iPhone client has its own custom Chord browser bundle; it does not download Roam's frontend.

## Set up

Use [Nix](https://nixos.org) with flakes enabled:

```sh
nix develop
pnpm install
```

This provides the workspace's Node and pnpm versions. On macOS, the shell also includes XcodeGen and build tools.

## Verify plugins

Run `pnpm build` before typechecking. Then run the repository checks:

```sh
pnpm build
pnpm typecheck
pnpm test
pnpm lint
```

See `docs/setup.md` for plugin setup, `docs/structure.md` for contributing a plugin, and `docs/testing.md` for testing conventions.

## iPhone client

`apps/roam-ios` provides a native session list, composer, transcript navigation and settings. `transcript.ts` and `render.ts` form a TypeScript rendering layer shared with a local browser preview.

From the repository root:

```sh
cp .env.example .env
just --justfile apps/roam-ios/justfile dev
```

The command prints the browser-preview URL. Use `just --justfile apps/roam-ios/justfile build` on macOS with Xcode and an iPhone simulator installed.

See `apps/roam-ios/README.md` for configuration and `docs/mobile-client.md` for the client architecture and its verification limits.
