// Copy the assets the standalone server does not bundle into its own folder.
// The Dockerfile does the same inside the runtime image; this makes `npm start`
// behave the same way on a development machine.
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const standalone = resolve(root, ".next/standalone");

if (!existsSync(standalone)) {
  console.error("No standalone build found. Run `npm run build` before `npm start`.");
  process.exit(1);
}

mkdirSync(resolve(standalone, ".next"), { recursive: true });
cpSync(resolve(root, ".next/static"), resolve(standalone, ".next/static"), { recursive: true });
cpSync(resolve(root, "public"), resolve(standalone, "public"), { recursive: true });
