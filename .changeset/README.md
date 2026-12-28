# Changesets

All plugins share one version. Add every new plugin package to the `fixed`
group in `config.json` (or `ignore` if it should never be versioned).

```sh
pnpm changeset   # record a change
pnpm version     # bump versions, sync plugin.json files, update the lockfile
```
