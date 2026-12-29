export const sceneSkill = `
Build or revise interactive 3D scenes as a JavaScript function body, not a module or a function declaration. The viewer supplies THREE and api. Use millimeters, with +Y up and the ground at Y = 0. Register objects instead of returning them.

- api.part(id, label, object3d): register a detached Mesh or Group (ordinary geometry, no instancing or skins). Give each selectable assembly a unique, stable ID and a short human label. Group pieces that should select and hide together.
- api.material(colorHexNumber): create a MeshStandardMaterial from a numeric color, e.g. 0x517ad5. Use color to distinguish functions; reuse materials when useful.
- api.view(label, [x, y, z], [tx, ty, tz]): add a named camera position and look target in world millimeters. Add only views that clarify the model beyond the automatic overview.
- api.layer(label, [partId, ...]): group registered IDs for visibility controls. Put shared hardware in a meaningful layer; layers may overlap.

Build only geometry, transforms, materials, and these registrations. Do not add a scene, lights, grid, cameras, controls, DOM, animation loops, imports, textures, or network assets. Use procedural geometry and keep segment counts and object counts proportional to what is visible. Preserve part IDs and unaffected dimensions when revising a scene. Respect supplied measurements; distinguish approximations from known dimensions in your explanation, not by adding UI to the scene.

Example body:
const base = new THREE.Mesh(new THREE.BoxGeometry(80, 8, 50), api.material(0x517ad5));
base.position.y = 4;
api.part("base", "Base plate", base);
api.layer("Structure", ["base"]);
api.view("Front", [0, 27, 145], [0, 4, 0]);
`.trim();
