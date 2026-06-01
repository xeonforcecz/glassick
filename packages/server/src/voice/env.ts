import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ROOT } from "../config.js";

/**
 * Minimal `.env` loader (no dependency). Reads secrets/voice.env (git-ignored)
 * into process.env WITHOUT overwriting anything already set, so real env vars
 * win over the file. Safe to call repeatedly.
 *
 * Expected keys: ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID, GEMINI_API_KEY.
 */
let loaded = false;
export function loadVoiceEnv(): void {
  if (loaded) return;
  loaded = true;
  const file = resolve(ROOT, "secrets/voice.env");
  if (!existsSync(file)) return;
  for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && !(key in process.env)) process.env[key] = val;
  }
}

/** Read a required secret, throwing a clear error if it's missing. */
export function requireEnv(name: string): string {
  loadVoiceEnv();
  const v = process.env[name];
  if (!v) {
    throw new Error(
      `${name} is not set — add it to secrets/voice.env or the environment.`,
    );
  }
  return v;
}

/** Soft check: is a secret present and non-empty? Never throws. */
export function hasEnv(name: string): boolean {
  loadVoiceEnv();
  const v = process.env[name];
  return typeof v === "string" && v.trim() !== "";
}
