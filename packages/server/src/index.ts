import { existsSync, mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import {
  CalendarOptionsSchema,
  MANIFEST_FILE,
  STATUS_FILE,
  WeatherOptionsSchema,
  type PhotoEntry,
  type PhotoManifest,
  type SyncStatus,
} from "@glassick/shared";
import { cacheDirOf, findModule, loadConfig, sanitizeModules } from "./config.js";
import { fetchWeather } from "./weather.js";
import { fetchCalendar } from "./calendar.js";
import { loadVoiceEnv, requireEnv, hasEnv } from "./voice/env.js";
import { ViewStore } from "./voice/view.js";
import { handleUtterance, greetingText, vocativeName, type SessionDeps } from "./voice/session.js";
import { displayName, loadRegistries } from "./voice/registry.js";
import { synthesize, transcribe } from "./voice/elevenlabs.js";
import {
  birthdayToday,
  celebrationText,
  birthdaySong,
  namedayToday,
  namedayText,
  namedaySay,
} from "./voice/birthday.js";

const cfg = await loadConfig();
const cacheDir = cacheDirOf(cfg);
mkdirSync(cacheDir, { recursive: true });

const app = Fastify({ logger: true });

// Raw audio bodies for POST /api/voice/stt (Scribe expects bytes, not JSON).
app.addContentTypeParser(
  ["application/octet-stream", "audio/wav", "audio/x-wav", "audio/mpeg", "audio/webm"],
  { parseAs: "buffer", bodyLimit: 25 * 1024 * 1024 },
  (_req, body, done) => done(null, body),
);

/* ------------------------------ voice setup ---------------------------- */
// Voice is "ready" only when it is enabled in config AND every required secret
// is present. A missing key (e.g. a fresh public clone) does NOT crash the
// server — the voice endpoints just return 404 and the assistant overlay is
// dropped from the UI, so the rest of the frame works normally.
function computeVoiceReady(): { ready: boolean; missing: string[] } {
  if (!cfg.voice.enabled) return { ready: false, missing: [] };
  loadVoiceEnv();
  const missing: string[] = [];
  if (!hasEnv("GEMINI_API_KEY")) missing.push("GEMINI_API_KEY");
  if (!hasEnv("ELEVENLABS_API_KEY")) missing.push("ELEVENLABS_API_KEY");
  if (!cfg.voice.elevenlabs.voiceId && !hasEnv("ELEVENLABS_VOICE_ID")) {
    missing.push("ELEVENLABS_VOICE_ID (or voice.elevenlabs.voiceId in config)");
  }
  return { ready: missing.length === 0, missing };
}
const { ready: voiceReady, missing: voiceMissing } = computeVoiceReady();
if (cfg.voice.enabled && !voiceReady) {
  app.log.warn(
    `voice is enabled in config but stays OFF — missing ${voiceMissing.join(", ")}. ` +
      "Add the key(s) to secrets/voice.env to turn the assistant on.",
  );
}
const view = new ViewStore(cfg.voice.presence.timeoutSec * 1000);
const urlOf = (filename: string) => `/photos/${encodeURIComponent(filename)}`;

async function readManifestPhotos(): Promise<PhotoEntry[]> {
  const file = join(cacheDir, MANIFEST_FILE);
  if (!existsSync(file)) return [];
  try {
    return (JSON.parse(await readFile(file, "utf8")) as PhotoManifest).photos;
  } catch {
    return [];
  }
}

function geminiDeps() {
  return {
    apiKey: requireEnv("GEMINI_API_KEY"),
    model: cfg.voice.gemini.model,
    baseUrl: cfg.voice.gemini.baseUrl,
  };
}

async function weatherSummary() {
  const mod = cfg.modules.find((m) => m.type === "weather" && m.enabled);
  if (!mod) return undefined;
  const o = WeatherOptionsSchema.parse(mod.options);
  const w = await fetchWeather(
    o.lat, o.lon, o.units, o.refreshMin, o.place, o.forecastDays, o.hourlyHours,
  );
  return { place: o.place, tMax: w.daily[0]?.tMax, tMin: w.daily[0]?.tMin, code: w.current.code };
}

async function calendarEvents() {
  const mod = cfg.modules.find((m) => m.type === "calendar" && m.enabled);
  if (!mod) return [];
  const o = CalendarOptionsSchema.parse(mod.options);
  const evs = await fetchCalendar(o.icsUrls, o.maxEvents, o.refreshMin);
  return evs.map((e) => ({ title: e.title, start: e.start, allDay: e.allDay }));
}

function sessionDeps(): SessionDeps {
  return {
    cfg,
    cacheDir,
    gemini: geminiDeps(),
    loadPhotos: readManifestPhotos,
    urlOf,
    getWeatherSummary: weatherSummary,
    getEvents: calendarEvents,
  };
}

/* --------------------------------- API --------------------------------- */

app.get("/api/config", async () => ({
  app: cfg.app,
  // Drop the assistant overlay when voice isn't ready so the kiosk doesn't show
  // a dead listening UI on a keyless install.
  modules: sanitizeModules(cfg).filter((m) => voiceReady || m.type !== "assistant"),
}));

app.get("/api/photos", async () => {
  const file = join(cacheDir, MANIFEST_FILE);
  if (!existsSync(file)) return { version: 1, photos: [] };
  const manifest = JSON.parse(await readFile(file, "utf8")) as PhotoManifest;
  // Optional per-photo focal points (id -> {x,y} in 0..1), written by the face
  // indexer (services/voice/index_faces.py). The client anchors its crop here
  // so people aren't sliced; absent entries fall back to an orientation bias.
  let focal: Record<string, { x: number; y: number }> = {};
  const focalFile = join(cacheDir, "focal.json");
  if (existsSync(focalFile)) {
    try {
      focal = JSON.parse(await readFile(focalFile, "utf8")) as typeof focal;
    } catch {
      /* malformed sidecar — just skip focal points */
    }
  }
  return {
    version: 1,
    photos: manifest.photos.map((p) => ({
      ...p,
      url: `/photos/${encodeURIComponent(p.filename)}`,
      ...(focal[p.id] ? { focal: focal[p.id] } : {}),
    })),
  };
});

app.get("/api/status", async () => {
  const file = join(cacheDir, STATUS_FILE);
  if (!existsSync(file)) {
    return {
      adapter: cfg.photoSource.adapter,
      ok: false,
      lastRunAt: "",
      photoCount: 0,
      added: 0,
      removed: 0,
      message: "no sync yet",
    } satisfies SyncStatus;
  }
  return JSON.parse(await readFile(file, "utf8")) as SyncStatus;
});

app.get("/api/weather", async (req, reply) => {
  const id = (req.query as Record<string, string>).module;
  const mod = id
    ? findModule(cfg, id)
    : cfg.modules.find((m) => m.type === "weather" && m.enabled);
  if (!mod) return reply.code(404).send({ error: "weather module not found" });
  const opts = WeatherOptionsSchema.parse(mod.options);
  try {
    return await fetchWeather(
      opts.lat,
      opts.lon,
      opts.units,
      opts.refreshMin,
      opts.place,
      opts.forecastDays,
      opts.hourlyHours,
    );
  } catch (err) {
    app.log.warn({ err }, "weather upstream failed");
    return reply.code(502).send({ error: "weather upstream failed" });
  }
});

app.get("/api/calendar", async (req, reply) => {
  const id = (req.query as Record<string, string>).module;
  const mod = id
    ? findModule(cfg, id)
    : cfg.modules.find((m) => m.type === "calendar" && m.enabled);
  if (!mod) return reply.code(404).send({ error: "calendar module not found" });
  const opts = CalendarOptionsSchema.parse(mod.options);
  return { events: await fetchCalendar(opts.icsUrls, opts.maxEvents, opts.refreshMin) };
});

/* --------------------------------- voice ------------------------------- */

app.get("/api/view", async () => view.get());

// Server-Sent Events: the kiosk subscribes here for greeting / directed-view pushes.
app.get("/api/view/stream", (req, reply) => {
  reply.hijack();
  const raw = reply.raw;
  raw.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
  });
  const send = (s: unknown) => raw.write(`data: ${JSON.stringify(s)}\n\n`);
  send(view.get());
  const unsub = view.subscribe(send);
  const ping = setInterval(() => raw.write(": ping\n\n"), 25_000);
  req.raw.on("close", () => {
    clearInterval(ping);
    unsub();
  });
});

// Handle a recognized Czech utterance: understand -> act -> drive the view.
app.post("/api/voice/command", async (req, reply) => {
  if (!voiceReady) return reply.code(404).send({ error: "voice unavailable" });
  const body = (req.body ?? {}) as { text?: string; person?: string };
  const text = (body.text ?? "").trim();
  if (!text) return reply.code(400).send({ error: "text required" });
  const handled = await handleUtterance(text, body.person, sessionDeps());
  const dur = cfg.voice.greeting.durationSec;
  if (handled.intent === "photos" && handled.photos?.length) {
    view.showPhotos({
      title: handled.title,
      caption: handled.reply,
      say: handled.reply,
      photos: handled.photos,
      durationSec: dur,
    });
  } else {
    const titles: Record<string, string> = { news: "Zprávy", recap: "Shrnutí dne" };
    view.showMessage({
      title: titles[handled.intent] ?? "Rámeček",
      caption: handled.reply,
      say: handled.reply,
      durationSec: dur,
    });
  }
  return { intent: handled.intent, reply: handled.reply };
});

// Speech-to-text (ElevenLabs Scribe): raw audio bytes in, Czech text out.
app.post("/api/voice/stt", async (req, reply) => {
  if (!voiceReady) return reply.code(404).send({ error: "voice unavailable" });
  const audio = req.body as Buffer;
  if (!Buffer.isBuffer(audio) || audio.length === 0) {
    return reply.code(400).send({ error: "audio body required" });
  }
  const text = await transcribe(audio, "command.wav", {
    apiKey: requireEnv("ELEVENLABS_API_KEY"),
    model: cfg.voice.elevenlabs.sttModel,
  });
  return { text };
});

// Text-to-speech (ElevenLabs Flash v2.5): streams audio the kiosk plays.
app.post("/api/voice/tts", async (req, reply) => {
  if (!voiceReady) return reply.code(404).send({ error: "voice unavailable" });
  const { text } = (req.body ?? {}) as { text?: string };
  if (!text || !text.trim()) return reply.code(400).send({ error: "text required" });
  const voiceId = cfg.voice.elevenlabs.voiceId || requireEnv("ELEVENLABS_VOICE_ID");
  const { stream, contentType } = await synthesize(text, {
    apiKey: requireEnv("ELEVENLABS_API_KEY"),
    voiceId,
    model: cfg.voice.elevenlabs.ttsModel,
    outputFormat: cfg.voice.elevenlabs.outputFormat,
    stability: cfg.voice.elevenlabs.stability,
    similarityBoost: cfg.voice.elevenlabs.similarityBoost,
  });
  return reply.header("content-type", contentType).send(stream);
});

// Proactive greeting: the local face service POSTs who's standing at the frame.
app.post("/api/greeting", async (req, reply) => {
  if (!voiceReady) return reply.code(404).send({ error: "voice unavailable" });
  const { person, occasion } = (req.body ?? {}) as {
    person?: string;
    occasion?: "birthday" | "nameday";
  };
  if (!person) return reply.code(400).send({ error: "person required" });
  const { people } = await loadRegistries(cfg.voice.peopleFile, cfg.voice.eventsFile);
  const display = displayName(people, person);
  const personObj = people.find((p) => p.key === person);
  const voc = personObj ? vocativeName(personObj) : display;
  const today = new Date().toISOString().slice(0, 10);
  const bd = personObj
    ? birthdayToday(personObj, today)
    : { isBirthday: false, age: 0 };
  const isNd = personObj ? namedayToday(personObj, today) : false;
  const now = new Date().toISOString();
  const dur = cfg.voice.greeting.durationSec;

  if (occasion === "birthday" || (!occasion && bd.isBirthday)) {
    view.greet(
      {
        person: display,
        text: celebrationText(voc, bd.age),
        offer: [],
        at: now,
        celebrate: true,
        age: bd.age,
        occasion: "birthday",
      },
      Math.max(dur, 20),
      birthdaySong(voc, personObj?.gender),
    );
  } else if (occasion === "nameday" || (!occasion && isNd)) {
    view.greet(
      {
        person: display,
        text: namedayText(voc),
        offer: [],
        at: now,
        celebrate: true,
        occasion: "nameday",
      },
      Math.max(dur, 18),
      namedaySay(voc),
    );
  } else {
    view.greet(
      {
        person: display,
        text: greetingText(voc),
        offer: cfg.voice.greeting.offer,
        at: now,
      },
      dur,
    );
  }
  return { ok: true };
});

// Camera presence: light the panel when someone's there, dim when empty.
app.post("/api/presence", async (req, reply) => {
  if (!voiceReady) return reply.code(404).send({ error: "voice unavailable" });
  const { present } = (req.body ?? {}) as { present?: boolean };
  view.setAwake(present !== false);
  return { ok: true };
});

/* ------------------------------ static files --------------------------- */

// Cached photos (written by the importer). decorateReply:false so the client
// registration below owns reply.sendFile().
await app.register(fastifyStatic, {
  root: cacheDir,
  prefix: "/photos/",
  decorateReply: false,
});

// Built kiosk UI (production). In dev the Vite server serves it instead.
const here = dirname(fileURLToPath(import.meta.url));
const clientDist = process.env.GLASSICK_CLIENT_DIR
  ? resolve(process.env.GLASSICK_CLIENT_DIR)
  : resolve(here, "../../client/dist");
if (existsSync(clientDist)) {
  await app.register(fastifyStatic, { root: clientDist, prefix: "/" });
  app.setNotFoundHandler((req, reply) => {
    if (req.raw.url?.startsWith("/api")) {
      return reply.code(404).send({ error: "not found" });
    }
    return reply.sendFile("index.html"); // SPA fallback
  });
} else {
  app.log.warn("client build not found — Vite dev server should serve the UI");
}

const address = await app.listen({ port: cfg.server.port, host: cfg.server.host });
app.log.info(`Glassick server listening on ${address}`);
app.log.info(`voice assistant: ${voiceReady ? "ON" : "off"}`);
