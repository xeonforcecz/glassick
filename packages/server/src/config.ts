import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseConfig,
  type Config,
  type ModuleConfig,
} from "@glassick/shared";

/**
 * Find the repo root by walking up from this module (and, as a fallback, the
 * cwd) until we hit the directory that holds both `config/` and `package.json`.
 * This makes paths correct whether started from the repo root, via
 * `npm start` (cwd = packages/server), or by systemd.
 */
function findProjectRoot(): string {
  for (const start of [dirname(fileURLToPath(import.meta.url)), process.cwd()]) {
    let dir = start;
    for (let i = 0; i < 8; i++) {
      if (existsSync(resolve(dir, "config")) && existsSync(resolve(dir, "package.json"))) {
        return dir;
      }
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return process.cwd();
}

/** Everything (config, cache) is resolved relative to the repo root.
 *  GLASSICK_ROOT overrides it so a bundled server can live anywhere (e.g. the Pi). */
export const ROOT = process.env.GLASSICK_ROOT
  ? resolve(process.env.GLASSICK_ROOT)
  : findProjectRoot();

export function configPath(): string {
  // GLASSICK_CONFIG selects an alternate layout (e.g. the 4K wall). Absolute paths
  // are honored as-is; relative ones resolve against the repo root.
  const override = process.env.GLASSICK_CONFIG;
  if (override) {
    const p = resolve(ROOT, override);
    if (existsSync(p)) return p;
    console.warn(`GLASSICK_CONFIG="${override}" not found at ${p}; using default config.`);
  }
  const main = resolve(ROOT, "config/config.json");
  if (existsSync(main)) return main;
  // Fall back to the committed example so `npm run dev` works out of the box.
  return resolve(ROOT, "config/config.example.json");
}

export async function loadConfig(): Promise<Config> {
  const raw = await readFile(configPath(), "utf8");
  return parseConfig(JSON.parse(raw));
}

export function cacheDirOf(cfg: Config): string {
  return resolve(ROOT, cfg.cacheDir);
}

export function findModule(cfg: Config, id: string): ModuleConfig | undefined {
  return cfg.modules.find((m) => m.id === id && m.enabled);
}

/**
 * Strip server-only secrets (e.g. calendar ICS URLs) before sending modules to
 * the kiosk client. The client renders layout/options it needs and fetches the
 * rest of its data from the API.
 */
export function sanitizeModules(cfg: Config): ModuleConfig[] {
  return cfg.modules
    .filter((m) => m.enabled)
    .map((m) => {
      if (m.type === "calendar") {
        const { icsUrls: _icsUrls, ...safe } = m.options as Record<string, unknown>;
        return { ...m, options: safe };
      }
      return m;
    });
}
