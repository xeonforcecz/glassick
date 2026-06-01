/**
 * Calendar via iCal/ICS feeds (e.g. a Google Calendar "secret address in iCal
 * format"). ICS URLs stay server-side; the client only ever sees rendered
 * events. Recurring events are expanded for the next ~60 days. A bad feed is
 * swallowed so the endpoint never breaks.
 */
import ical from "node-ical";

export interface CalEvent {
  title: string;
  start: string; // ISO 8601
  end?: string; // ISO 8601
  allDay: boolean;
  location?: string;
}

const cache = new Map<string, { at: number; data: CalEvent[] }>();
const HORIZON_DAYS = 60;

export async function fetchCalendar(
  icsUrls: string[],
  max: number,
  ttlMin: number,
): Promise<CalEvent[]> {
  const key = `${icsUrls.join("|")}|${max}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMin * 60_000) return hit.data;

  const now = new Date();
  const horizon = new Date(now.getTime() + HORIZON_DAYS * 24 * 3600 * 1000);
  const events: CalEvent[] = [];

  for (const url of icsUrls) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const parsed = ical.sync.parseICS(await res.text());

      for (const ev of Object.values(parsed) as any[]) {
        if (!ev || ev.type !== "VEVENT" || !ev.start) continue;
        const title = ev.summary ? String(ev.summary) : "(no title)";
        const location = ev.location ? String(ev.location) : undefined;
        const allDay = ev.start.dateOnly === true;

        if (ev.rrule) {
          const durationMs =
            ev.end && ev.start ? ev.end.getTime() - ev.start.getTime() : 0;
          const exdates = ev.exdate
            ? Object.values(ev.exdate).map((d: any) => new Date(d).getTime())
            : [];
          for (const d of ev.rrule.between(now, horizon, true) as Date[]) {
            if (exdates.includes(d.getTime())) continue;
            events.push({
              title,
              start: d.toISOString(),
              end: durationMs
                ? new Date(d.getTime() + durationMs).toISOString()
                : undefined,
              allDay,
              location,
            });
          }
        } else {
          const start = new Date(ev.start);
          if (start >= now && start <= horizon) {
            events.push({
              title,
              start: start.toISOString(),
              end: ev.end ? new Date(ev.end).toISOString() : undefined,
              allDay,
              location,
            });
          }
        }
      }
    } catch {
      // ignore this feed; keep the others
    }
  }

  events.sort((a, b) => a.start.localeCompare(b.start));
  const result = events.slice(0, max);
  cache.set(key, { at: Date.now(), data: result });
  return result;
}
