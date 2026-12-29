# Setup

How to run these plugins on a Pi, and update them.

## Install

Roam loads the plugins from a clone, so keep the folder where it is. This needs the Node version in `package.json` and pnpm, both in `nix develop`.
Studio also needs the generated CAD kernel. Follow [Build and bundle](../cad/README.md#build-and-bundle)
to generate `cad/generated/` before `pnpm install`, which runs Studio's build.

```sh
git clone https://github.com/aliou/pi-roam-plugins
cd pi-roam-plugins
pnpm install
pnpm build
pi-roam plugin install "$PWD"
```

`pi-roam plugin list` shows each plugin and whether it runs.

## Update

```sh
git pull
pnpm install
pnpm build
pi-roam apply
```

Run `pi-roam apply` after editing a plugin too. Run `pnpm build` first when
changing Studio's viewer or compiler. The build bundles Three.js for the scene
frame and packages the CAD kernel into a separate worker for the session host
and the browser. The browser does not need a separate WASM download or a change
to the scene frame's content security policy. The signed-in page requests a
single-use URL for each CAD worker; the worker response is not cached.

## Reopen 3D Builds prototype sessions

Studio (`ad.studio`) uses a separate Roam namespace from 3D Builds
(`ad.builds`). It does not migrate or delete prototype history or sources.
To reopen a prototype design, you need a local checkout that contains commit
`fc871f2` and access to the Roam instance that holds the original session.
Build `fc871f2` in a separate worktree. Disable Studio before loading
`ad.builds` from that worktree, then reopen the same session and design pane.
Do not load both plugins together: they register the same tools. You do not
need to reset a checkout or delete any Roam data.

## Dependencies

A plugin lists its dependencies in its own `package.json`. pnpm installs them at the repository root, and Roam accepts them there because the root `package.json` lists `plugins/*` in `workspaces`. `pnpm-workspace.yaml` lists the same folders for pnpm.

`@earendil-works/pi-roam` is a peer and a dev dependency, never a regular one: a plugin gets the running Pi's copy.
