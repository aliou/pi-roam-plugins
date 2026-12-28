# Senzu theme

Senzu colours for Pi Roam. It follows Roam's own System, Light or Dark setting, with a variant to choose for each.

## Choosing variants

Open your settings, then **Preferences**. Under **Senzu**, pick a **Dark variant** and a **Light variant**. Any dark variant goes with any light one. The choice is saved per person.

## Limits

- Terminals take their text and background from the theme. Roam computes their other colours.
- HTML widgets run in frames of their own and keep their own colours.

## Updating the palettes

`src/palettes.ts` is generated from a Senzu checkout:

```sh
pnpm generate <senzu checkout>/themes
```
