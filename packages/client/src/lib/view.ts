import { readable } from "svelte/store";
import type { ViewState } from "@glassick/shared";

const AMBIENT: ViewState = { mode: "ambient", rev: 0, awake: true, greeting: null };

/**
 * One shared SSE connection to /api/view/stream, exposed as a Svelte store.
 * Both the Photos slideshow and the Assistant overlay read it, so a voice
 * command or face greeting drives the whole kiosk from a single stream.
 * Auto-reconnects; when voice is disabled the endpoint just never pushes.
 */
export const viewState = readable<ViewState>(AMBIENT, (set) => {
  let es: EventSource | null = null;
  let stopped = false;

  const connect = () => {
    es = new EventSource("/api/view/stream");
    es.onmessage = (e) => {
      try {
        set(JSON.parse(e.data) as ViewState);
      } catch {
        /* ignore malformed frame */
      }
    };
    es.onerror = () => {
      es?.close();
      if (!stopped) setTimeout(connect, 3000);
    };
  };
  connect();

  return () => {
    stopped = true;
    es?.close();
  };
});
