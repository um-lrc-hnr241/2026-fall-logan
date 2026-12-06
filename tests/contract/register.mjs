// Lets node resolve the bare "three" specifier the way index.html's import map does.
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const map = {
  three: pathToFileURL(resolve(root, "vendor/three/three.module.js")).href,
};
registerHooks({
  resolve(specifier, context, next) {
    if (map[specifier]) return { url: map[specifier], shortCircuit: true };
    if (specifier.startsWith("three/addons/")) {
      return { url: pathToFileURL(resolve(root, "vendor/three/addons", specifier.slice(13))).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});
