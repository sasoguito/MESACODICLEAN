/** Compat para `/verify`: delega a la suite `npm test`. */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const result = spawnSync("npm", ["test"], {
  cwd: webRoot,
  encoding: "utf8",
  stdio: "inherit",
  env: process.env,
});
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
console.log("ok");
