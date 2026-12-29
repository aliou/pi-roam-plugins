export const files = {
  "main.asm": `partdown 3
assembly "Two blocks" {
  param travel = 8 mm in 0..12 mm "Travel"
  use base = part("block.part")
  use slider = part("block.part", width: 3 mm)
  joint slide = prismatic(base.mount, slider.seat, same_way: true, limit: 0..12 mm, at: travel)
  check clearance(base, slider) >= 5 mm
}`,
  "block.part": `partdown 3
part "Block" {
  param width = 4 mm in 1..6 mm "Width"
  color "#AA8844"
  sketch outline on xy { shape = rect(width, 2 mm) }
  body = extrude(outline, 2 mm)
  frame seat = place(origin: [0, 0, 0], z: [0, 0, 1])
  frame mount = place(origin: [0, 0, 2 mm], z: [0, 0, 1])
}`,
};

export const nested = `partdown 3
assembly "Placed blocks" {
  use pair = assembly("main.asm")
  frame target = place(origin: [20 mm, 0, 0], z: [0, 0, 1], x: [0, 1, 0])
  joint upright = fixed(target, pair.base.seat, same_way: true)
}`;
