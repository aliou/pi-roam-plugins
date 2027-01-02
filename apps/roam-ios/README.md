# Roam for iPhone

An iPhone-first Pi Roam client. SwiftUI and UIKit draw the app, including the conversation. A bundled TypeScript client handles Chord communication and draws nothing in the main screens.

It does not embed Node, download Roam's frontend or provide a second Roam protocol. Plugin-specific presentations consume typed Roam contracts rather than plugin web components.

This is a development client. App Store/TestFlight distribution and physical-device signing are not configured.

## Configure development

Use Nix with flakes enabled. From the repository root, run `nix develop` and `pnpm install`. Native compilation requires macOS, Xcode and an iPhone simulator.

Create the root `.env` from `.env.example` and set:

- `ROAM_BUNDLE_ID`: the app's bundle identifier.
- `ROAM_ORIGIN`: the HTTP(S) origin of a Roam server with the Tailscale IDP plugin, or an empty value to configure it in the app.
- `ROAM_DEVELOPMENT_TEAM`: the signing team supplied to Xcode. An actual team is not required for unsigned simulator builds.
- `ROAM_SIMULATOR`: optional simulator name; the default is `iPhone 16 Pro`.

`.env` is ignored by Git. Do not copy it into a commit. Runtime roles, tokens and signing certificates are not part of this configuration example.

Roaming tokens come from Tailscale sign-in and are stored in Keychain, not in `.env` or plaintext preferences. Simulator checks do not cover persistence on a signed physical device.

## Browser UI development

Start the preview server:

```sh
just --justfile apps/roam-ios/justfile dev
```

Open `http://127.0.0.1:4173/`. Change `ROAM_DEV_PORT` if that port is occupied.

The preview shows synthetic conversations, tool results, working states and an empty session. Edit TypeScript or CSS, then refresh the browser. No native rebuild is needed for visual work.

The phone shell is a development approximation of the native controls. The transcript model, DOM renderer, sanitization and shared stylesheet have the same implementation used by the native bundle. Preview messages and controls affect local fixture state only: they do not authenticate, open a Chord connection or submit work to Roam.

## Native build and checks

From the repository root:

```sh
just --justfile apps/roam-ios/justfile check
just --justfile apps/roam-ios/justfile build
just --justfile apps/roam-ios/justfile run
```

`build` generates browser resources and the Xcode project, then compiles an unsigned Debug app for the configured simulator. `run` installs and launches that app in the simulator. It does not register identifiers or configure distribution.

Inside `apps/roam-ios`, the corresponding commands are `just check`, `just build`, `just dev` and `just run`. Run `just --list` for generated-project and cleanup tasks.

Repository-wide verification is `pnpm build`, `pnpm typecheck`, `pnpm test` and `pnpm lint` from the root. Build the workspace before typechecking.

For the native shell suite, generate the project with `just --justfile apps/roam-ios/justfile project`. Then run FlowDeck with the simulator you intend to use:

```sh
flowdeck test --workspace apps/roam-ios/RoamNative.xcodeproj --scheme RoamNative --simulator 'iPhone 18 Pro' --headless --json
```

The shell tests use offline fixtures. The web integration tests exercise Roam contracts on a test server. See the [iPhone client guide](../../docs/mobile-client.md) for runtime ownership, feature behavior, and Debug previews.
