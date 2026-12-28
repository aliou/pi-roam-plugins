import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const check = process.argv.includes("--check");
const mismatches = [];

for (const entry of readdirSync("plugins", { withFileTypes: true })) {
	const manifestPath = `plugins/${entry.name}/package.json`;
	if (!entry.isDirectory() || !existsSync(manifestPath)) continue;
	const pkg = JSON.parse(readFileSync(manifestPath, "utf8"));
	const pluginPath = `plugins/${entry.name}/plugin.json`;
	if (!existsSync(pluginPath)) continue;
	const manifest = JSON.parse(readFileSync(pluginPath, "utf8"));
	if (manifest.version === pkg.version) continue;
	if (check) {
		mismatches.push(`${pluginPath}: plugin.json version ${manifest.version} != package.json version ${pkg.version}`);
		continue;
	}
	writeFileSync(pluginPath, `${JSON.stringify({ ...manifest, version: pkg.version }, null, 2)}\n`);
	console.log(`synced ${pluginPath} to ${pkg.version}`);
}

if (mismatches.length > 0) {
	for (const mismatch of mismatches) console.error(mismatch);
	console.error("Run `pnpm version` to sync plugin.json versions with package versions.");
	process.exitCode = 1;
}
