---
name: writing-partdown
description: Writes and debugs editable Partdown CAD projects for Studio. Use for dimensioned solids, assemblies, design comparisons and STEP export.
---

# Write Partdown for Studio

- Start each `.part` and `.asm` file with `partdown 3`. Use a `.asm` entry for multiple parts and include every referenced file. Reference files by their exact relative names. Keep visualization-only work in the scene tool.
- Put adjustable dimensions in named `param` declarations with a literal default, range, unit and readable label. To adjust multiple parts together, define the parameter at the assembly and pass it to each affected part; matching names alone do not link parameters. Use `let` for derived dimensions, not adjustable inputs.
- Use one assembly with separated placements and distinct names or colors to compare concepts. For a derived design, retain the chosen concept and its dependencies, not the comparison arrangement. Preserve the source artifact.

## Two-part project

`main.asm`

```partdown
partdown 3
assembly "Spacer comparison" {
  param height = 4 mm in 2..8 mm "Spacer height"
  use round = part("round.part", height: height)
  use square = part("square.part", height: height)
  frame left = place(origin: [-12 mm, 0, 0], z: [0, 0, 1])
  frame right = place(origin: [12 mm, 0, 0], z: [0, 0, 1])
  joint round_at = fixed(left, round.seat, same_way: true)
  joint square_at = fixed(right, square.seat, same_way: true)
}
```

`round.part`

```partdown
partdown 3
part "Round spacer" {
  color "#5093aa"
  param height = 4 mm in 2..8 mm "Spacer height"
  sketch plan on xy { outline = circle(r: 7 mm) - circle(r: 2 mm) }
  body = extrude(plan, height)
  frame seat = place(origin: [0, 0, 0], z: [0, 0, 1])
}
```

`square.part`

```partdown
partdown 3
part "Square spacer" {
  color "#c18452"
  param height = 4 mm in 2..8 mm "Spacer height"
  sketch plan on xy { outline = rect(12 mm, 12 mm) - circle(r: 2 mm) }
  body = extrude(plan, height)
  frame seat = place(origin: [0, 0, 0], z: [0, 0, 1])
}
```

## Debug before publishing

1. Compile the complete project. On a syntax error, use the file and location when reported; inspect the preceding line too. Prefer known forms over guessing from another CAD dialect. In particular, do not write `check size.z < ...`: it is rejected by the compiler. Do not silently drop a constraint the brief requires.
2. Resolve missing filenames, binding names, and frame references before changing dimensions. For a geometry error, isolate the failing feature: start with a closed sketch and extrusion, then restore features one at a time. Avoid zero thickness, tangent cuts, and fillets larger than adjacent features. Keep protected clearances explicit.
3. Check default dimensions and meaningful range endpoints before presenting a range as usable. Publish the exact corrected project. A successful compile and STEP export do not certify fit, strength, or printability.
