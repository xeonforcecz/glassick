/**
 * ElevenLabs — both ends of the conversation.
 *  - transcribe (Scribe): an audio Buffer -> Czech text.
 *  - synthesize (Flash v2.5): Czech text -> an audio stream the kiosk plays.
 * Plain REST over fetch — no SDK. Key from ELEVENLABS_API_KEY.
 */
import { Readable } from "node:stream";

const API = "https://api.elevenlabs.io/v1";

export async function transcribe(
  audio: Buffer,
  filename: string,
  opts: { apiKey: string; model: string },
): Promise<string> {
  const fd = new FormData();
  fd.append("model_id", opts.model);
  fd.append("file", new Blob([audio]), filename);
  const res = await fetch(`${API}/speech-to-text`, {
    method: "POST",
    headers: { "xi-api-key": opts.apiKey },
    body: fd,
  });
  if (!res.ok) {
    throw new Error(
      `elevenlabs stt ${res.status}: ${(await res.text()).slice(0, 200)}`,
    );
  }
  const json = (await res.json()) as { text?: string };
  return (json.text ?? "").trim();
}

export interface TtsOptions {
  apiKey: string;
  voiceId: string;
  model: string;
  outputFormat: string;
  stability: number;
  similarityBoost: number;
}

export interface TtsResult {
  stream: Readable;
  contentType: string;
}

/**
 * Stream TTS audio. Uses the HTTP streaming endpoint (not the WebSocket) so we
 * stay dependency-free and Node-20 friendly; the kiosk plays it via <audio>.
 */
export async function synthesize(
  text: string,
  opts: TtsOptions,
): Promise<TtsResult> {
  const url =
    `${API}/text-to-speech/${encodeURIComponent(opts.voiceId)}/stream` +
    `?output_format=${encodeURIComponent(opts.outputFormat)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "xi-api-key": opts.apiKey,
      "content-type": "application/json",
      accept: "audio/mpeg",
    },
    body: JSON.stringify({
      text,
      model_id: opts.model,
      voice_settings: {
        stability: opts.stability,
        similarity_boost: opts.similarityBoost,
      },
    }),
  });
  if (!res.ok || !res.body) {
    throw new Error(
      `elevenlabs tts ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`,
    );
  }
  const contentType = opts.outputFormat.startsWith("mp3")
    ? "audio/mpeg"
    : "application/octet-stream";
  // Web ReadableStream -> Node Readable so Fastify can pipe it to the client.
  return { stream: Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), contentType };
}
