# Setup

How to run these plugins on a Pi, and update them.

## Install

Roam loads the plugins from a clone, so keep the folder where it is. This needs the Node version in `package.json` and pnpm, both in `nix develop`.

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
changing the 3D viewer: it bundles Three.js for the isolated scene frame.

## Dependencies

A plugin lists its dependencies in its own `package.json`. pnpm installs them at the repository root, and Roam accepts them there because the root `package.json` lists `plugins/*` in `workspaces`. `pnpm-workspace.yaml` lists the same folders for pnpm.

`@earendil-works/pi-roam` is a peer and a dev dependency, never a regular one: a plugin gets the running Pi's copy.
