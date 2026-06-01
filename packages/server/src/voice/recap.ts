/**
 * Daily recap ("Shrnutí dne"): everything is already on the box — today's
 * calendar, weather, and "on this day" photo memories — assembled into a small
 * context blob and turned into a warm 4-sentence Czech briefing by Gemini.
 */
import { summarize, type GeminiDeps } from "./gemini.js";

export interface RecapInputs {
  /** Greet by name when the camera knows who's there. */
  person?: string;
  today: string; // ISO YYYY-MM-DD
  weather?: { place?: string; tMax?: number; tMin?: number; code?: number };
  events: Array<{ title: string; start: string; allDay: boolean }>;
  onThisDay: Array<{ yearsAgo: number; place?: string; caption?: string }>;
  nameday?: string;
  /** Birthdays today/tomorrow, for a warm congratulation. */
  birthdays?: Array<{ name: string; age: number; when: string }>;
  /** Name-days (svátek) today/tomorrow. */
  namedays?: Array<{ name: string; when: string }>;
}

export async function recapBriefing(
  inp: RecapInputs,
  deps: GeminiDeps,
): Promise<string> {
  const system = [
    "Jsi přátelský rodinný rámeček. Z dat níže vytvoř krátké, vřelé mluvené shrnutí dne v češtině, maximálně 4 věty, tykej, žádné odrážky, žádné emoji.",
    inp.person ? `Začni oslovením jménem: ${inp.person}.` : "",
    "Když jsou vzpomínkové fotky (onThisDay), zmiň jednu konkrétně (např. „před třemi lety…“).",
    "Pokud má dnes nebo zítra někdo narozeniny (birthdays), vřele poblahopřej a zmiň věk.",
    "Pokud má někdo svátek (namedays), zmiň to a poblahopřej k svátku.",
    "Mluv přirozeně, ne jako výčet.",
  ]
    .filter(Boolean)
    .join(" ");
  return summarize(system, JSON.stringify(inp), deps);
}
