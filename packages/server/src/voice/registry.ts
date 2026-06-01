/**
 * Family registries + cache sidecars.
 *  - people.json / events.json: the family-maintained "facts" the LLM resolves
 *    ("robin" -> born 2016-…, "svatba" -> a date). This is configuration, not AI.
 *  - faces.json / captions.json: written next to the cache by the local Python
 *    indexer (InsightFace person tags + content captions), merged in at query time.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  CAPTIONS_FILE,
  FACES_FILE,
  type FamilyEvent,
  type Person,
} from "@glassick/shared";
import { ROOT } from "../config.js";

async function readJson<T>(file: string, fallback: T): Promise<T> {
  if (!existsSync(file)) return fallback;
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

export interface Registries {
  people: Person[];
  events: FamilyEvent[];
}

export async function loadRegistries(
  peopleFile: string,
  eventsFile: string,
): Promise<Registries> {
  const people = await readJson<Person[]>(resolve(ROOT, peopleFile), []);
  const events = await readJson<FamilyEvent[]>(resolve(ROOT, eventsFile), []);
  return { people, events };
}

/** Person keys -> display name, for greetings and result captions. */
export function displayName(people: Person[], key: string): string {
  return people.find((p) => p.key === key)?.name ?? key;
}

export interface Sidecars {
  /** photoId -> person keys */
  faces: Record<string, string[]>;
  /** photoId -> content caption */
  captions: Record<string, string>;
}

export async function loadSidecars(cacheDir: string): Promise<Sidecars> {
  const faces = await readJson<Record<string, string[]>>(
    join(cacheDir, FACES_FILE),
    {},
  );
  const captions = await readJson<Record<string, string>>(
    join(cacheDir, CAPTIONS_FILE),
    {},
  );
  return { faces, captions };
}
