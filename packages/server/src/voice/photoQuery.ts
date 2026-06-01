/**
 * Resolve a structured PhotoQuery over the cached library.
 *
 * Filtering is "precise first, rank second": date + person + place are hard
 * filters (from EXIF + the face sidecar), then `semantic` softly ranks what
 * survives by matching caption/place/tag keywords. Embedding-based ranking can
 * slot in here later; for v1 keyword overlap is plenty at family scale.
 */
import type { DirectedPhoto, PhotoEntry, PhotoQuery } from "@glassick/shared";
import type { Sidecars } from "./registry.js";

const DAY = 86_400_000;

interface Scored extends DirectedPhoto {
  score: number;
}

function scoreOne(p: PhotoEntry, q: PhotoQuery, sc: Sidecars): number | null {
  const when = p.takenAt ? Date.parse(p.takenAt) : NaN;

  // --- hard date bounds ---
  if (q.dateFrom) {
    const from = Date.parse(q.dateFrom);
    if (Number.isFinite(from) && (!Number.isFinite(when) || when < from)) {
      return null;
    }
  }
  if (q.dateTo) {
    const to = Date.parse(q.dateTo) + DAY; // inclusive through end of that day
    if (Number.isFinite(to) && (!Number.isFinite(when) || when > to)) {
      return null;
    }
  }

  // --- hard people filter (uses the face sidecar, falling back to entry tags) ---
  const people = sc.faces[p.id] ?? p.people ?? [];
  if (q.people?.length && !q.people.some((k) => people.includes(k))) {
    return null;
  }

  let s = 0;

  // --- place: requested but absent -> drop ---
  if (q.place) {
    if (p.place && p.place.toLowerCase().includes(q.place.toLowerCase())) s += 3;
    else return null;
  }

  // --- soft semantic keyword overlap ---
  if (q.semantic) {
    const hay = `${sc.captions[p.id] ?? p.caption ?? ""} ${p.place ?? ""} ${(p.tags ?? []).join(" ")}`.toLowerCase();
    for (const term of q.semantic.toLowerCase().split(/[\s,]+/)) {
      if (term.length > 2 && hay.includes(term)) s += 1;
    }
  }

  // recency nudge so ties resolve to newer photos
  if (Number.isFinite(when)) {
    s += Math.max(0, 1 - (Date.now() - when) / (3650 * DAY));
  }
  return s;
}

export function resolveQuery(
  photos: PhotoEntry[],
  q: PhotoQuery,
  sc: Sidecars,
  urlOf: (filename: string) => string,
): DirectedPhoto[] {
  const scored: Scored[] = [];
  for (const p of photos) {
    const s = scoreOne(p, q, sc);
    if (s == null) continue;
    scored.push({
      id: p.id,
      url: urlOf(p.filename),
      takenAt: p.takenAt,
      place: p.place,
      caption: sc.captions[p.id] ?? p.caption,
      score: s,
    });
  }
  scored.sort(
    (a, b) =>
      b.score - a.score || (b.takenAt ?? "").localeCompare(a.takenAt ?? ""),
  );
  const limit = Math.min(Math.max(q.limit ?? 30, 1), 60);
  return scored.slice(0, limit).map(({ score: _drop, ...rest }) => rest);
}
