/**
 * The orchestrator. Takes a recognized Czech utterance (+ optionally who is
 * standing there), asks Gemini for a structured intent, and routes it:
 *   photos -> query the cache and return a directed photo set
 *   news   -> a spoken briefing
 *   recap  -> a spoken "your day" summary
 *   else   -> a short spoken reply
 * Returns what to SAY and what to SHOW; the endpoint layer handles TTS + view.
 */
import type {
  Config,
  DirectedPhoto,
  PhotoEntry,
  Person,
  PhotoQuery,
  VoiceIntent,
} from "@glassick/shared";
import { parseUtterance, type GeminiDeps } from "./gemini.js";
import { vocative } from "./czech.js";
import { newsBriefing } from "./news.js";
import { recapBriefing } from "./recap.js";
import { resolveQuery } from "./photoQuery.js";
import { displayName, loadRegistries, loadSidecars } from "./registry.js";

export interface SessionDeps {
  cfg: Config;
  cacheDir: string;
  gemini: GeminiDeps;
  loadPhotos: () => Promise<PhotoEntry[]>;
  urlOf: (filename: string) => string;
  /** Optional providers reused from the existing weather/calendar modules. */
  getWeatherSummary?: () => Promise<
    { place?: string; tMax?: number; tMin?: number; code?: number } | undefined
  >;
  getEvents?: () => Promise<
    Array<{ title: string; start: string; allDay: boolean }>
  >;
}

export interface HandledUtterance {
  intent: VoiceIntent;
  /** Spoken Czech reply. */
  reply: string;
  /** Overlay title for a directed photo view. */
  title?: string;
  photos?: DirectedPhoto[];
  query?: PhotoQuery;
}

/** Czech vocative (5. pád) for a person: explicit field wins, else a heuristic. */
export function vocativeName(person: Person): string {
  return person.vocative ?? vocative(person.name);
}

/** "Ahoj Pavle!" — `voc` is already in the vocative. */
export function greetingText(voc: string): string {
  return `Ahoj ${voc}!`;
}

export async function handleUtterance(
  text: string,
  person: string | undefined,
  deps: SessionDeps,
): Promise<HandledUtterance> {
  const { voice } = deps.cfg;
  const { people, events } = await loadRegistries(
    voice.peopleFile,
    voice.eventsFile,
  );
  const today = new Date().toISOString().slice(0, 10);
  const personVoc = person
    ? vocativeName(people.find((p) => p.key === person) ?? { key: person, name: person })
    : undefined;
  const q = await parseUtterance(text, { people, events, today }, deps.gemini);

  if (q.intent === "news") {
    const reply = await newsBriefing(
      voice.news.feeds,
      voice.news.maxItems,
      deps.gemini,
    );
    return { intent: "news", reply };
  }

  if (q.intent === "recap") {
    const photos = await deps.loadPhotos();
    const md = today.slice(5); // MM-DD
    const thisYear = Number(today.slice(0, 4));
    const onThisDay = photos
      .filter(
        (p) =>
          p.takenAt &&
          p.takenAt.slice(5, 10) === md &&
          Number(p.takenAt.slice(0, 4)) < thisYear,
      )
      .slice(0, 3)
      .map((p) => ({
        yearsAgo: thisYear - Number(p.takenAt!.slice(0, 4)),
        place: p.place,
        caption: p.caption,
      }));
    const weather = deps.getWeatherSummary
      ? await deps.getWeatherSummary().catch(() => undefined)
      : undefined;
    const evs = deps.getEvents ? await deps.getEvents().catch(() => []) : [];
    const tmrw = new Date(today);
    tmrw.setUTCDate(tmrw.getUTCDate() + 1);
    const tmrwIso = tmrw.toISOString().slice(0, 10);
    const birthdays = people.flatMap((p) => {
      if (!p.born) return [];
      const md = p.born.slice(5, 10);
      const when =
        md === today.slice(5, 10)
          ? "dnes"
          : md === tmrwIso.slice(5, 10)
            ? "zítra"
            : null;
      if (!when) return [];
      const year = when === "dnes" ? today.slice(0, 4) : tmrwIso.slice(0, 4);
      return [{ name: p.name, age: Number(year) - Number(p.born.slice(0, 4)), when }];
    });
    const namedays = people.flatMap((p) => {
      if (!p.nameday) return [];
      const md = p.nameday.slice(-5);
      const when =
        md === today.slice(5, 10)
          ? "dnes"
          : md === tmrwIso.slice(5, 10)
            ? "zítra"
            : null;
      return when ? [{ name: p.name, when }] : [];
    });
    const reply = await recapBriefing(
      { person: personVoc, today, weather, events: evs, onThisDay, birthdays, namedays },
      deps.gemini,
    );
    return { intent: "recap", reply };
  }

  if (q.intent === "photos") {
    const [photos, sc] = await Promise.all([
      deps.loadPhotos(),
      loadSidecars(deps.cacheDir),
    ]);
    const results = resolveQuery(photos, q, sc, deps.urlOf);
    const title = q.eventRef
      ? events.find((e) => e.key === q.eventRef)?.label
      : q.people?.length
        ? q.people.map((k) => displayName(people, k)).join(", ")
        : undefined;
    const reply =
      q.reply ||
      (results.length
        ? `Našla jsem ${results.length} fotek.`
        : "K tomu jsem žádné fotky nenašla.");
    return { intent: "photos", reply, title, photos: results, query: q };
  }

  return {
    intent: q.intent,
    reply: q.reply || "Promiň, nerozuměla jsem. Zkus to prosím znovu.",
  };
}
