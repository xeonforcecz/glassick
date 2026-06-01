/* cs.ts — Czech locale + time helpers for the "calm" layout.
   Everything is timezone-aware (driven by app.timezone, e.g. Europe/Prague) so
   the wall shows correct local times regardless of the host clock's zone. */

const cap = (s: string): string => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Hour / minute / second as zero-padded strings in the given timezone. */
export function clockParts(
  now: Date,
  tz: string,
): { hh: string; mm: string; ss: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: tz,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  // en-GB renders midnight as "24"; normalise to "00".
  const hh = get("hour") === "24" ? "00" : get("hour");
  return { hh, mm: get("minute"), ss: get("second") };
}

/** "pátek 30. května" — long Czech date for the clock. */
export function czLongDate(now: Date, locale: string, tz: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: tz,
  }).format(now);
}

/** "HH:MM" in the given timezone (used for hour strips + event times). */
export function hm(d: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: tz,
  }).format(d);
}

/** Just the hour ("14") in the given timezone. */
export function hourLabel(d: Date, tz: string): string {
  return clockParts(d, tz).hh;
}

/** Capitalised short weekday, e.g. "Po", in the given timezone. */
export function shortWeekday(d: Date, locale: string, tz: string): string {
  return cap(
    new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: tz }).format(d),
  );
}

/** Days-since-epoch index for a date as seen in `tz` — lets us diff calendar
 *  days without DST/zone drift. Stable within a day, so callers can derive a
 *  cheap "which day is it" signal from a fast-ticking clock. */
export function dayNumber(d: Date, tz: string): number {
  const p = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: tz,
  }).formatToParts(d);
  const get = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return Math.floor(Date.UTC(get("year"), get("month") - 1, get("day")) / 86_400_000);
}

/** Relative day label given a precomputed "today" index (from dayNumber). This
 *  keeps the agenda off the per-second clock: the index only changes at midnight. */
export function relDayFor(d: Date, todayNum: number, locale: string, tz: string): string {
  const diff = dayNumber(d, tz) - todayNum;
  if (diff === 0) return "dnes";
  if (diff === 1) return "zítra";
  if (diff > 1 && diff < 7) {
    return cap(
      new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: tz }).format(d),
    );
  }
  // "30. 5."
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "numeric",
    timeZone: tz,
  }).format(d);
}

/** Relative day label for the agenda: dnes / zítra / "Pondělí" / "30. 5.". */
export function relDay(d: Date, now: Date, locale: string, tz: string): string {
  return relDayFor(d, dayNumber(now, tz), locale, tz);
}
