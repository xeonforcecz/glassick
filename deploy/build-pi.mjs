// Bundles the Fastify server into a single self-contained ESM file for the Pi
// (no node_modules, no Playwright/sharp). The Pi just needs Node + this file +
// the built client + config + photo cache.
import { build } from "esbuild";

await build({
  entryPoints: ["packages/server/src/index.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  outfile: "deploy/pi/server.mjs",
  // Shim CJS globals for deps that expect them inside an ESM bundle.
  banner: {
    js: "import{fileURLToPath as ___f}from'url';import{dirname as ___d}from'path';import{createRequire as ___c}from'module';const require=___c(import.meta.url);const __filename=___f(import.meta.url);const __dirname=___d(__filename);",
  },
});
console.log("bundled -> deploy/pi/server.mjs");
