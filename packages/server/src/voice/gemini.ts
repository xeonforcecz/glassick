/**
 * Gemini = the Glassick "brain". Two jobs:
 *  - parseUtterance: a Czech sentence + the family registries -> a structured
 *    PhotoQuery (guaranteed JSON via responseSchema).
 *  - summarize: free-form Czech generation for the news / daily-recap briefings.
 * Plain REST over fetch — no SDK. Key from GEMINI_API_KEY (secrets/voice.env).
 */
import type { FamilyEvent, Person, PhotoQuery } from "@glassick/shared";

export interface GeminiDeps {
  apiKey: string;
  model: string;
  baseUrl: string;
}

/** OpenAPI-subset schema Gemini fills in (responseSchema). */
const QUERY_SCHEMA = {
  type: "object",
  properties: {
    intent: {
      type: "string",
      enum: ["photos", "news", "recap", "chitchat", "unknown"],
    },
    dateFrom: { type: "string", description: "ISO date YYYY-MM-DD, inclusive" },
    dateTo: { type: "string", description: "ISO date YYYY-MM-DD, inclusive" },
    people: { type: "array", items: { type: "string" } },
    place: { type: "string" },
    semantic: { type: "string" },
    eventRef: { type: "string" },
    limit: { type: "integer" },
    reply: { type: "string" },
  },
  required: ["intent"],
};

function buildSystemPrompt(
  people: Person[],
  events: FamilyEvent[],
  today: string,
): string {
  const peopleLines =
    people
      .map(
        (p) =>
          `- key="${p.key}" jméno="${p.name}"` +
          (p.born ? ` narozen(a)=${p.born}` : "") +
          (p.aliases?.length ? ` přezdívky=[${p.aliases.join(", ")}]` : ""),
      )
      .join("\n") || "(žádné)";
  const eventLines =
    events
      .map(
        (e) =>
          `- key="${e.key}" popis="${e.label}" ` +
          (e.date ? `datum=${e.date}` : `od=${e.from ?? "?"} do=${e.to ?? "?"}`) +
          (e.aliases?.length ? ` aliasy=[${e.aliases.join(", ")}]` : ""),
      )
      .join("\n") || "(žádné)";

  return [
    "Jsi mozek rodinného fotorámečku. Uživatel mluví česky. Z jeho věty urči záměr a vytvoř strukturovaný dotaz.",
    "intent: 'photos' (chce vidět fotky), 'news' (zprávy), 'recap' (shrnutí dne / co mě čeká), 'chitchat' (pozdrav, řeč), 'unknown'.",
    "Pro fotky vyplň co nejvíc z: dateFrom/dateTo (ISO YYYY-MM-DD), people (KLÍČE osob ze seznamu), place, semantic (česká nápověda obsahu, např. 'miminko, porodnice'), eventRef.",
    `Dnešní datum je ${today}. Relativní výrazy ('loni', 'minulý týden', 'na Vánoce') převeď na konkrétní data.`,
    "Když věta odkazuje na událost ze seznamu (např. 'když se narodil Robin'), použij datum té události a rozumné okno kolem něj (±6 týdnů u narození) a nastav eventRef i people.",
    "Do 'reply' napiš krátkou vřelou českou větu, kterou rámeček řekne nahlas (tykej).",
    "Když oslovuješ osobu jménem, použij VŽDY 5. pád (vokativ): Pavel→Pavle, Petr→Petře, Tomáš→Tomáši, babička→babičko; René zůstává René.",
    "",
    "OSOBY:",
    peopleLines,
    "",
    "UDÁLOSTI:",
    eventLines,
  ].join("\n");
}

interface GenerateResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
}

async function generate(body: unknown, deps: GeminiDeps): Promise<string> {
  const url = `${deps.baseUrl}/models/${deps.model}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      // API keys (AIza…) use this header. An OAuth access token would instead
      // need `authorization: Bearer <token>` — swap here if the key 401s.
      "x-goog-api-key": deps.apiKey,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const json = (await res.json()) as GenerateResponse;
  return (
    json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? ""
  );
}

export async function parseUtterance(
  text: string,
  ctx: { people: Person[]; events: FamilyEvent[]; today: string },
  deps: GeminiDeps,
): Promise<PhotoQuery> {
  const out = await generate(
    {
      systemInstruction: {
        parts: [{ text: buildSystemPrompt(ctx.people, ctx.events, ctx.today) }],
      },
      contents: [{ role: "user", parts: [{ text }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: QUERY_SCHEMA,
        temperature: 0.2,
      },
    },
    deps,
  );
  try {
    const q = JSON.parse(out) as PhotoQuery;
    if (!q.intent) q.intent = "unknown";
    return q;
  } catch {
    return { intent: "unknown" };
  }
}

/** Free-form Czech generation for the news / recap briefings. */
export async function summarize(
  systemPrompt: string,
  userText: string,
  deps: GeminiDeps,
): Promise<string> {
  const out = await generate(
    {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userText }] }],
      generationConfig: { temperature: 0.6 },
    },
    deps,
  );
  return out.trim();
}
