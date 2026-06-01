/**
 * The kiosk's current view. The frame is normally in "ambient" mode (the
 * recency-weighted slideshow). A voice command or face greeting flips it to a
 * "directed" view (specific photos and/or a spoken line) for a while, then it
 * auto-reverts. Separately, camera presence toggles `awake` (panel lit vs
 * dimmed). Subscribers (SSE clients) get every change.
 */
import type { DirectedPhoto, GreetingState, ViewState } from "@glassick/shared";

type Subscriber = (state: ViewState) => void;

function until(sec: number): string {
  return new Date(Date.now() + sec * 1000).toISOString();
}

/** "Chceš fotky, zprávy nebo shrnutí dne?" */
export function offerLine(offer: string[]): string {
  if (offer.length === 0) return "";
  if (offer.length === 1) return `Chceš ${offer[0]}?`;
  const last = offer[offer.length - 1];
  return `Chceš ${offer.slice(0, -1).join(", ")} nebo ${last}?`;
}

export class ViewStore {
  private rev = 0;
  private awake = true;
  private greeting: GreetingState | null = null;
  private current: ViewState = {
    mode: "ambient",
    rev: 0,
    awake: true,
    greeting: null,
  };
  private subs = new Set<Subscriber>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private presenceTimer: ReturnType<typeof setTimeout> | undefined;

  /** presenceTimeoutMs > 0 enables the camera-offline failsafe (0 = disabled). */
  constructor(private presenceTimeoutMs = 0) {}

  get(): ViewState {
    return this.current;
  }

  subscribe(fn: Subscriber): () => void {
    this.subs.add(fn);
    return () => {
      this.subs.delete(fn);
    };
  }

  private emit(): void {
    for (const fn of this.subs) {
      try {
        fn(this.current);
      } catch {
        /* a broken SSE write shouldn't take down the others */
      }
    }
  }

  /** Bump rev + re-emit; use for real view changes (so the kiosk speaks once). */
  private push(next: Omit<ViewState, "rev" | "awake" | "greeting">): void {
    this.rev += 1;
    this.current = {
      ...next,
      rev: this.rev,
      awake: this.awake,
      greeting: this.greeting,
    };
    this.emit();
  }

  private armRevert(sec: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.revert(), sec * 1000);
  }

  showPhotos(o: {
    title?: string;
    caption?: string;
    say?: string;
    photos: DirectedPhoto[];
    durationSec: number;
  }): void {
    this.greeting = null;
    this.armRevert(o.durationSec);
    this.push({
      mode: "directed",
      directed: {
        kind: "photos",
        title: o.title,
        caption: o.caption,
        say: o.say,
        photos: o.photos,
        until: until(o.durationSec),
      },
    });
  }

  showMessage(o: {
    title?: string;
    caption?: string;
    say?: string;
    durationSec: number;
  }): void {
    this.greeting = null;
    this.armRevert(o.durationSec);
    this.push({
      mode: "directed",
      directed: {
        kind: "message",
        title: o.title,
        caption: o.caption,
        say: o.say,
        until: until(o.durationSec),
      },
    });
  }

  greet(g: GreetingState, durationSec: number, sayOverride?: string): void {
    this.greeting = g;
    const say = sayOverride ?? `${g.text} ${offerLine(g.offer)}`.trim();
    this.armRevert(durationSec);
    this.push({
      mode: "directed",
      directed: {
        kind: "message",
        title: g.text,
        caption: offerLine(g.offer),
        say,
        until: until(durationSec),
      },
    });
  }

  revert(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.greeting = null;
    this.push({ mode: "ambient" });
  }

  /** Camera presence (also a heartbeat). Toggles `awake` WITHOUT bumping rev,
   *  so dimming/waking never re-triggers a spoken reply on the kiosk. Each call
   *  re-arms the camera-offline watchdog. */
  setAwake(present: boolean): void {
    this.armPresenceWatchdog();
    if (this.awake === present) return;
    this.awake = present;
    this.current = { ...this.current, awake: present };
    this.emit();
  }

  private armPresenceWatchdog(): void {
    if (!this.presenceTimeoutMs) return;
    if (this.presenceTimer) clearTimeout(this.presenceTimer);
    this.presenceTimer = setTimeout(
      () => this.onPresenceLost(),
      this.presenceTimeoutMs,
    );
  }

  /** No presence heartbeat for a while -> camera/greeter is down. Fail SAFE to
   *  a lit panel so the frame never gets stuck dark. */
  private onPresenceLost(): void {
    this.presenceTimer = undefined;
    if (!this.awake) {
      this.awake = true;
      this.current = { ...this.current, awake: true };
      this.emit();
    }
  }
}
