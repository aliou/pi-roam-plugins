import { existsSync, readFileSync, readdirSync } from "node:fs";

const config = JSON.parse(readFileSync(".changeset/config.json", "utf8"));
const fixed = new Set(config.fixed.flat());
const ignored = new Set(config.ignore ?? []);

const missing = [];
for (const entry of readdirSync("plugins", { withFileTypes: true })) {
	const path = `plugins/${entry.name}/package.json`;
	if (!entry.isDirectory() || !existsSync(path)) continue;
	const manifest = JSON.parse(readFileSync(path, "utf8"));
	if (ignored.has(manifest.name) || fixed.has(manifest.name)) continue;
	missing.push(manifest.name);
}

if (missing.length > 0) {
	for (const name of missing) {
		console.error(`${name} is not in the "fixed" group of .changeset/config.json`);
	}
	console.error(
		"All plugin packages share one version. Add the package to the \"fixed\" group, or to \"ignore\" if it should never be versioned.",
	);
	process.exitCode = 1;
}
