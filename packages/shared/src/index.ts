/**
 * @glassick/shared — types + config schema shared by the server, importer and client.
 *
 * The whole app is driven by a single `config.json` validated here with zod, so
 * the server, the kiosk UI and the photo importer always agree on its shape.
 */
import { z } from "zod";

/* ------------------------------------------------------------------ *
 * Layout regions (MagicMirror-style) — modules are placed in these.
 * ------------------------------------------------------------------ */
export const REGIONS = [
  "top-left",
  "top-center",
  "top-right",
  "middle-left",
  "middle-center",
  "middle-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
  "left", // full-height left column (spans all three rows)
  "right", // full-height right column (spans all three rows)
  "fullscreen", // the photo slideshow lives here, behind everything else
] as const;
export const RegionSchema = z.enum(REGIONS);
export type Region = (typeof REGIONS)[number];

/* ------------------------------------------------------------------ *
 * A single dashboard module instance.
 * `type` selects the component; `options` is validated by that module.
 * ------------------------------------------------------------------ */
export const ModuleSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  region: RegionSchema.default("top-left"),
  enabled: z.boolean().default(true),
  order: z.number().int().default(0),
  options: z.record(z.string(), z.unknown()).default({}),
});
export type ModuleConfig = z.infer<typeof ModuleSchema>;

/* ------------------------------------------------------------------ *
 * Photo source — a discriminated union of pluggable importer adapters.
 * ------------------------------------------------------------------ */
export const GooglePhotosScrapeSourceSchema = z.object({
  adapter: z.literal("google-photos-scrape"),
  /** The album's URL — own-account `/album/<id>` page or `/share/<id>` link. */
  albumUrl: z.string().url(),
  /** Persisted Chromium profile (cookies/session). NEVER put this in /tmp. */
  profileDir: z.string().default("./secrets/google-profile"),
  /** Use the system Chromium ("chromium") or Google Chrome ("chrome"). */
  chromeChannel: z.enum(["chromium", "chrome"]).optional(),
  /** Explicit browser binary, e.g. /usr/bin/chromium on a Pi. */
  chromeExecutablePath: z.string().optional(),
  /** Keyboard/locale-sensitive flows assume this UI language. */
  locale: z.string().default("en-US"),
  /** Per-photo download deadline before skipping (ms). */
  perItemTimeoutMs: z.number().int().positive().default(60_000),
  /** Human-like pause between photos (ms). */
  pacingMs: z.number().int().nonnegative().default(500),
  /** Abort the run if free disk space is below this (MB). */
  minFreeMB: z.number().int().nonnegative().default(500),
  /** Optional cap, mostly for first-run/testing. */
  maxPhotos: z.number().int().positive().optional(),
  /** Optional ntfy topic URL: POSTed a message on every run (high prio on fail). */
  ntfyUrl: z.string().url().optional(),
  /** Optional healthchecks.io-style URL: pinged ONLY on success (dead-man switch). */
  healthcheckUrl: z.string().url().optional(),
});

export const LocalFolderSourceSchema = z.object({
  adapter: z.literal("local-folder"),
  /** Absolute or project-relative folder to mirror into the cache. */
  folder: z.string().min(1),
});

export const PhotoSourceSchema = z.discriminatedUnion("adapter", [
  GooglePhotosScrapeSourceSchema,
  LocalFolderSourceSchema,
]);
export type PhotoSourceConfig = z.infer<typeof PhotoSourceSchema>;
export type GooglePhotosScrapeConfig = z.infer<
  typeof GooglePhotosScrapeSourceSchema
>;
export type LocalFolderConfig = z.infer<typeof LocalFolderSourceSchema>;

/* ------------------------------------------------------------------ *
 * Voice assistant ("Rámečku") — STT / NLU / TTS + proactive greeting.
 * Cloud API keys live in secrets/voice.env (never here). All optional;
 * with `voice.enabled` false the frame behaves exactly as before.
 * ------------------------------------------------------------------ */
export const VoiceConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    /** Wake phrase the openWakeWord model is trained on. */
    wakeWord: z.string().default("Rámečku"),
    /** Gemini = the "brain": Czech understanding + tool-calling + scene vision. */
    gemini: z
      .object({
        model: z.string().default("gemini-2.5-flash"),
        baseUrl: z
          .string()
          .url()
          .default("https://generativelanguage.googleapis.com/v1beta"),
      })
      .default({}),
    /** ElevenLabs does BOTH ends: Scribe (STT) + Flash v2.5 (TTS). */
    elevenlabs: z
      .object({
        sttModel: z.string().default("scribe_v1"),
        ttsModel: z.string().default("eleven_flash_v2_5"),
        /** Overrides ELEVENLABS_VOICE_ID from the env when set. */
        voiceId: z.string().optional(),
        outputFormat: z.string().default("mp3_44100_128"),
        stability: z.number().min(0).max(1).default(0.45),
        similarityBoost: z.number().min(0).max(1).default(0.75),
      })
      .default({}),
    /** Family registries the LLM uses to resolve "robin" / "když se narodil…". */
    peopleFile: z.string().default("config/people.json"),
    eventsFile: z.string().default("config/events.json"),
    /** Proactive greeting behaviour. */
    greeting: z
      .object({
        /** Don't greet the same person again within this many minutes. */
        cooldownMin: z.number().positive().default(20),
        /** How long a directed (voice/greeting) view lingers before reverting. */
        durationSec: z.number().positive().default(45),
        /** The things the frame offers after greeting. */
        offer: z.array(z.string()).default(["fotky", "zprávy", "shrnutí dne"]),
      })
      .default({}),
    /** Camera-offline failsafe: if no presence heartbeat arrives within this
     *  many seconds, the panel forces back on (never gets stuck dark). */
    presence: z
      .object({
        timeoutSec: z.number().positive().default(120),
      })
      .default({}),
    /** Czech news briefing sources (public broadcasters preferred). */
    news: z
      .object({
        feeds: z
          .array(z.string().url())
          .default([
            "https://www.irozhlas.cz/rss/irozhlas",
            "https://ct24.ceskatelevize.cz/rss",
          ]),
        maxItems: z.number().int().positive().default(6),
        refreshMin: z.number().positive().default(30),
      })
      .default({}),
  })
  .default({});
export type VoiceConfig = z.infer<typeof VoiceConfigSchema>;

/* ------------------------------------------------------------------ *
 * "Calm" layout — frame-level knobs (the full-bleed collage wall).
 * Only consulted when app.layout === "calm"; the region grid ignores it.
 * ------------------------------------------------------------------ */
export const CalmConfigSchema = z
  .object({
    /** Background tone behind/around the photos (letterbox + collage gaps). */
    theme: z.enum(["midnight", "charcoal", "warm", "slate"]).default("midnight"),
    /** Accent for "today", the agenda kicker, and event dots (any CSS color). */
    accent: z.string().default("#e8b84b"),
    /**
     * Edge-wedge darkening behind the text, 0 (none) – 10 (strong). Concentrated
     * in the clock/weather/agenda corners so photo centres stay pure. Default 7
     * keeps white text legible even over a pure-white photo (brief constraint #1).
     */
    scrim: z.number().min(0).max(10).default(7),
    /** Numeral font for the clock. */
    clockFont: z.enum(["thin", "mono", "serif", "condensed"]).default("thin"),
  })
  .default({});
export type CalmConfig = z.infer<typeof CalmConfigSchema>;

/* ------------------------------------------------------------------ *
 * Top-level config.
 * ------------------------------------------------------------------ */
export const ConfigSchema = z
  .object({
    app: z
      .object({
        title: z.string().default("Glassick"),
        locale: z.string().default("en-US"),
        timezone: z.string().default("UTC"),
        theme: z.enum(["dark", "light"]).default("dark"),
        /**
         * Kiosk layout engine.
         *  - "grid": the MagicMirror-style region grid with glass panels.
         *  - "calm": the full-bleed photo-collage wall — a quiet clock + weather
         *    above and an always-on "Program rodiny" agenda below, no glass.
         * Intended for the portrait 4K wall; landscape screens keep "grid".
         */
        layout: z.enum(["grid", "calm"]).default("grid"),
        /** Frame-level knobs for the "calm" layout (ignored by "grid"). */
        calm: CalmConfigSchema,
      })
      .default({}),
    server: z
      .object({
        port: z.number().int().positive().default(8080),
        host: z.string().default("0.0.0.0"),
      })
      .default({}),
    /** Where the importer writes photos + manifest + status. */
    cacheDir: z.string().default("./cache/photos"),
    /** Image processing applied at import time — keeps the Pi snappy. */
    image: z
      .object({
        /** Downscale to fit within this many px on the longest edge. */
        maxEdge: z.number().int().positive().default(1920),
        /** JPEG quality (1-100). */
        quality: z.number().int().min(1).max(100).default(82),
        /** Disable to keep originals byte-for-byte (heavier on the Pi). */
        downscale: z.boolean().default(true),
      })
      .default({}),
    photoSource: PhotoSourceSchema,
    /** Optional voice + camera assistant. Off by default. */
    voice: VoiceConfigSchema,
    modules: z.array(ModuleSchema).default([]),
  })
  .strict();
export type Config = z.infer<typeof ConfigSchema>;

export function parseConfig(raw: unknown): Config {
  return ConfigSchema.parse(raw);
}

/* ------------------------------------------------------------------ *
 * Per-module option schemas (built-in modules use these to validate
 * their own `options` blob). Exported so both client and config tooling
 * can reuse them.
 * ------------------------------------------------------------------ */
export const PhotosOptionsSchema = z.object({
  intervalSec: z.number().positive().default(20),
  transition: z.enum(["fade", "kenburns", "slide"]).default("kenburns"),
  shuffle: z.boolean().default(true),
  showCaption: z.boolean().default(false),
  /** Overlay each photo's capture date + place (when known). */
  showMeta: z.boolean().default(true),
  /** Dim the photo so overlay modules stay readable (0 = none, 1 = black). */
  scrim: z.number().min(0).max(1).default(0.25),
  /** Fewest photos a slide may show (low end of the collage range). */
  minPerView: z.number().int().min(1).max(8).default(1),
  /** Most photos a slide may show; each slide picks within [minPerView, maxPerView]. 2+ become a collage. */
  maxPerView: z.number().int().min(1).max(8).default(3),
  /**
   * Collage tiling for the "calm" layout: "mosaic" (a large hero + supporting
   * tiles) or "grid" (an even grid). Ignored by the grid layout's own mosaic.
   */
  collageStyle: z.enum(["mosaic", "grid"]).default("mosaic"),
  /** Bias the slideshow toward recent photos (by capture date). */
  recencyBias: z
    .object({
      /** Chance the next photo comes from the last 30 days. */
      monthProb: z.number().min(0).max(1).default(0.8),
      /** Of the rest, chance it comes from the last year. */
      yearProb: z.number().min(0).max(1).default(0.6),
    })
    .default({}),
});
export type PhotosOptions = z.infer<typeof PhotosOptionsSchema>;

export const ClockOptionsSchema = z.object({
  showSeconds: z.boolean().default(false),
  showDate: z.boolean().default(true),
  hour12: z.boolean().default(false),
});
export type ClockOptions = z.infer<typeof ClockOptionsSchema>;

export const WeatherOptionsSchema = z.object({
  lat: z.number(),
  lon: z.number(),
  units: z.enum(["metric", "imperial"]).default("metric"),
  refreshMin: z.number().positive().default(30),
  /** Optional label, e.g. "Praha". */
  place: z.string().optional(),
  /** Days in the forecast list (Open-Meteo supports up to 16). */
  forecastDays: z.number().int().min(1).max(16).default(10),
  /** Hours shown in today's hourly strip (rolling from now). */
  hourlyHours: z.number().int().min(0).max(48).default(12),
  /**
   * Detail level for the "calm" layout's weather block:
   *  - "minimal": current conditions only
   *  - "hourly":  + today's hourly strip (anchored at "teď")
   *  - "full":    + a short multi-day forecast row
   */
  detail: z.enum(["minimal", "hourly", "full"]).default("full"),
});
export type WeatherOptions = z.infer<typeof WeatherOptionsSchema>;

export const CalendarOptionsSchema = z.object({
  /** Google Calendar "secret address in iCal format" URLs work great here. */
  icsUrls: z.array(z.string().url()).default([]),
  maxEvents: z.number().int().positive().default(8),
  refreshMin: z.number().positive().default(60),
  /** Row spacing for the "calm" layout agenda: "comfy" (airy) or "compact". */
  density: z.enum(["compact", "comfy"]).default("comfy"),
});
export type CalendarOptions = z.infer<typeof CalendarOptionsSchema>;

/* ------------------------------------------------------------------ *
 * Cache artifacts shared between importer (writer) and server (reader).
 * ------------------------------------------------------------------ */
export interface PhotoEntry {
  /** Stable id (source id or content hash) used for dedup. */
  id: string;
  /** File name within the cache dir. */
  filename: string;
  width?: number;
  height?: number;
  /** When the photo was taken, if known (ISO 8601). */
  takenAt?: string;
  /** When the importer first cached it (ISO 8601). */
  addedAt: string;
  mime?: string;
  caption?: string;
  /** Capture location from EXIF GPS, if present. */
  lat?: number;
  lon?: number;
  /** Human-readable place (reverse-geocoded from lat/lon at import). */
  place?: string;
  /** Person keys (config/people.json) from the local face indexer (sidecar merge). */
  people?: string[];
  /** Content keywords/caption tokens from the local indexer (sidecar merge). */
  tags?: string[];
}

export interface PhotoManifest {
  version: 1;
  photos: PhotoEntry[];
}

export interface SyncStatus {
  adapter: string;
  ok: boolean;
  /** ISO 8601 of the most recent run (success or failure). */
  lastRunAt: string;
  /** ISO 8601 of the most recent successful run. */
  lastSuccessAt?: string;
  photoCount: number;
  added: number;
  removed: number;
  durationMs?: number;
  message?: string;
  /** True when the scrape adapter detected it is logged out / challenged. */
  needsReauth?: boolean;
  /** Machine-readable failure class; undefined when ok. */
  errorKind?:
    | "logged-out"
    | "challenge"
    | "ui-break"
    | "disk-full"
    | "timeout"
    | "no-items"
    | "unknown";
}

export const MANIFEST_FILE = "manifest.json";
export const STATUS_FILE = "status.json";

/** Sidecar index files the local (Python) indexer writes next to the cache. */
export const FACES_FILE = "faces.json"; // { [photoId]: string[] }  person keys
export const CAPTIONS_FILE = "captions.json"; // { [photoId]: string }

/* ------------------------------------------------------------------ *
 * Assistant overlay module options (greeting + listening UI).
 * ------------------------------------------------------------------ */
export const AssistantOptionsSchema = z.object({
  /** Show the recognized Czech transcript under the greeting. */
  showText: z.boolean().default(true),
  /** Play the ElevenLabs reply audio in the kiosk. */
  playAudio: z.boolean().default(true),
});
export type AssistantOptions = z.infer<typeof AssistantOptionsSchema>;

/* ------------------------------------------------------------------ *
 * Family registries (config/people.json, config/events.json).
 * ------------------------------------------------------------------ */
export interface Person {
  /** Stable key referenced by face tags + queries, e.g. "robin". */
  key: string;
  /** Display/greeting name, e.g. "Robin". */
  name: string;
  /** Czech vocative (5. pád) for greetings, e.g. "Pavle". Heuristic if absent. */
  vocative?: string;
  /** "m" | "f" — for gendered Czech phrasing (milý/milá in the birthday song). */
  gender?: "m" | "f";
  /** Czech name-day (svátek) as MM-DD, e.g. "06-29". Celebrated like a birthday. */
  nameday?: string;
  fullName?: string;
  /** Birth date (ISO) — anchors "když se narodil Robin". */
  born?: string;
  /** Other spellings/nicknames the ASR or speaker might use. */
  aliases?: string[];
}

export interface FamilyEvent {
  key: string;
  /** Human label, e.g. "Svatba", "Dovolená Chorvatsko 2023". */
  label: string;
  /** A single day (ISO) … */
  date?: string;
  /** … or a span. */
  from?: string;
  to?: string;
  aliases?: string[];
}

/* ------------------------------------------------------------------ *
 * Structured query the LLM emits from a Czech utterance.
 * ------------------------------------------------------------------ */
export type VoiceIntent = "photos" | "news" | "recap" | "chitchat" | "unknown";

export interface PhotoQuery {
  intent: VoiceIntent;
  /** Inclusive ISO date bounds (resolved from events/relative phrases). */
  dateFrom?: string;
  dateTo?: string;
  /** Person keys from the registry. */
  people?: string[];
  place?: string;
  /** Czech content hint for semantic ranking, e.g. "miminko, porodnice". */
  semantic?: string;
  /** Event key the phrase mapped to, if any. */
  eventRef?: string;
  limit?: number;
  /** A short spoken Czech reply the model suggests (orchestrator may override). */
  reply?: string;
}

/* ------------------------------------------------------------------ *
 * Directed view + greeting state, streamed to the kiosk over SSE.
 * ------------------------------------------------------------------ */
export interface DirectedPhoto {
  id: string;
  url: string;
  takenAt?: string;
  place?: string;
  caption?: string;
}

export interface GreetingState {
  /** Display name, e.g. "Pavel". */
  person: string;
  /** Spoken/shown greeting, e.g. "Ahoj Pavle!". */
  text: string;
  offer: string[];
  at: string;
  /** Birthday: the kiosk shows confetti + plays/sings the birthday song. */
  celebrate?: boolean;
  age?: number;
  /** Which occasion is being celebrated (drives the song vs. a plain congrats). */
  occasion?: "birthday" | "nameday";
}

export interface ViewState {
  mode: "ambient" | "directed";
  /** Monotonic revision so SSE clients can ignore stale frames. */
  rev: number;
  /** Panel lit (someone present) vs dimmed (room empty). Camera-driven. */
  awake: boolean;
  directed?: {
    kind: "photos" | "message";
    title?: string;
    caption?: string;
    /** Text the kiosk should speak aloud (TTS) for this update. */
    say?: string;
    photos?: DirectedPhoto[];
    /** ISO time the frame auto-reverts to ambient. */
    until: string;
  };
  greeting?: GreetingState | null;
}
