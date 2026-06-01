<script lang="ts">
  /* CalmPhotos — full-bleed photo layer for the calm wall. One persistent
     collage (mosaic hero + tiles, or an even grid); every interval a single
     random tile crossfades to a fresh photo, so the wall changes one picture
     at a time rather than all at once. In "single" mode it shows one contained
     photo (with a blurred letterbox fill) that crossfades as a whole. Photos
     come from the cache API with recency weighting; a voice command/greeting
     can pin a directed set until the server reverts to ambient. */
  import { onMount, onDestroy, untrack } from "svelte";
  import { fade } from "svelte/transition";
  import { getPhotos, type PhotoItem } from "../lib/api";
  import { viewState } from "../lib/view";
  import { czLongDate } from "./cs";

  let {
    mode,
    collageStyle,
    collageCount,
    intervalSec,
    fadeMs = 1500,
    showCaption = false,
    locale,
    timezone,
    title,
  }: {
    mode: "single" | "collage";
    collageStyle: "mosaic" | "grid";
    collageCount: number;
    intervalSec: number;
    fadeMs?: number;
    showCaption?: boolean;
    locale: string;
    timezone: string;
    title: string;
  } = $props();

  // ── collage tiling ─────────────────────────────────────────────────────────
  const GRID_COUNTS = [2, 4, 6, 8];
  const MOSAIC_COUNTS = [3, 5, 7, 8];
  const AREA = "abcdefgh".split("");

  function snapCount(n: number, style: "mosaic" | "grid"): number {
    const allowed = style === "mosaic" ? MOSAIC_COUNTS : GRID_COUNTS;
    return allowed.reduce((b, c) => (Math.abs(c - n) < Math.abs(b - n) ? c : b), allowed[0]);
  }
  function template(style: "mosaic" | "grid", count: number): { n: number; c: string; r: string; a: string } {
    const n = snapCount(count, style);
    const T: Record<string, { c: string; r: string; a: string }> = {
      "grid-2": { c: "1fr", r: "1fr 1fr", a: '"a" "b"' },
      "grid-4": { c: "1fr 1fr", r: "1fr 1fr", a: '"a b" "c d"' },
      "grid-6": { c: "1fr 1fr", r: "1fr 1fr 1fr", a: '"a b" "c d" "e f"' },
      "grid-8": { c: "1fr 1fr", r: "1fr 1fr 1fr 1fr", a: '"a b" "c d" "e f" "g h"' },
      "mosaic-3": { c: "1fr 1fr", r: "1.5fr 1fr", a: '"a a" "b c"' },
      "mosaic-5": { c: "1fr 1fr", r: "1.5fr 1fr 1fr", a: '"a a" "b c" "d e"' },
      "mosaic-7": { c: "1fr 1fr", r: "1.6fr 1fr 1fr 1fr", a: '"a a" "b c" "d e" "f g"' },
      // hero on top + three pairs + a full-width panoramic footer = exactly 8.
      "mosaic-8": { c: "1fr 1fr", r: "1.5fr 1fr 1fr 1fr 1.1fr", a: '"a a" "b c" "d e" "f g" "h h"' },
    };
    return { n, ...T[`${style}-${n}`] };
  }

  // ── recency-weighted picking (80% last 30d, then 60% last year, else older) ─
  let list = $state<PhotoItem[]>([]);
  const DAY = 86_400_000;

  function buckets(): { month: PhotoItem[]; year: PhotoItem[]; older: PhotoItem[] } {
    const month: PhotoItem[] = [];
    const year: PhotoItem[] = [];
    const older: PhotoItem[] = [];
    for (const p of list) {
      if (!p.takenAt) { year.push(p); continue; }
      const age = Date.now() - new Date(p.takenAt).getTime();
      if (age <= 30 * DAY) month.push(p);
      else if (age <= 365 * DAY) year.push(p);
      else older.push(p);
    }
    return { month, year, older };
  }
  const rand = <T,>(a: T[]): T | undefined =>
    a.length ? a[Math.floor(Math.random() * a.length)] : undefined;

  function pickPhoto(): PhotoItem | undefined {
    const { month, year, older } = buckets();
    if (Math.random() < 0.8) { const p = rand(month); if (p) return p; }
    if (Math.random() < 0.6) { const p = rand(year); if (p) return p; }
    return rand(older) ?? rand(year) ?? rand(month);
  }
  function pickDistinct(exclude: Set<string>): PhotoItem | undefined {
    for (let i = 0; i < 24; i++) {
      const p = pickPhoto();
      if (p && !exclude.has(p.id)) return p;
    }
    return pickPhoto();
  }

  // ── one persistent collage; tiles crossfade INDIVIDUALLY ─────────────────────
  let tiles = $state<PhotoItem[]>([]);
  let tpl = $state(template(collageStyle, collageCount));
  const single = $derived(mode === "single");

  // Directed mode: a voice command / greeting pins a result set; the wall shows
  // those photos until the server reverts to ambient.
  let directed = $state(false);
  let directedItems = $state<PhotoItem[]>([]);
  let dirPtr = 0;
  let wasDirected = false;

  // (Re)build the whole grid — used on first load and when entering/leaving
  // directed mode. Steady-state changes go through swapOne (one tile at a time).
  function fill(): void {
    if (single) {
      const p = directed ? directedItems[0] : (pickDistinct(new Set()) ?? list[0]);
      tiles = p ? [p] : [];
      return;
    }
    const count = directed ? Math.max(2, directedItems.length) : collageCount;
    tpl = template(collageStyle, count);
    const source = directed ? directedItems : list;
    const n = Math.min(tpl.n, source.length || tpl.n);
    const used = new Set<string>();
    const items: PhotoItem[] = [];
    let guard = 0;
    while (items.length < n && guard++ < 300) {
      const p = directed ? directedItems[items.length % directedItems.length] : pickDistinct(used);
      if (!p) break;
      if (!directed && used.has(p.id)) continue;
      used.add(p.id);
      items.push(p);
    }
    tiles = items;
  }

  // Swap exactly one tile (or the single photo) for a fresh pick — the crossfade
  // happens in the {#key} block, so only that one tile dissolves.
  function swapOne(): void {
    if (single) {
      const p = directed
        ? directedItems[dirPtr++ % Math.max(1, directedItems.length)]
        : pickDistinct(new Set(tiles.map((t) => t.id)));
      if (p) tiles = [p];
      return;
    }
    if (!tiles.length) { fill(); return; }
    const i = Math.floor(Math.random() * tiles.length);
    let p: PhotoItem | undefined;
    if (directed) {
      if (directedItems.length <= tiles.length) return; // everything already shown
      p = directedItems[dirPtr++ % directedItems.length];
    } else {
      p = pickDistinct(new Set(tiles.map((t) => t.id)));
    }
    if (p) { const next = tiles.slice(); next[i] = p; tiles = next; }
  }

  $effect(() => {
    const v = $viewState;
    untrack(() => {
      const dp =
        v.mode === "directed" && v.directed?.kind === "photos"
          ? v.directed.photos
          : null;
      if (dp && dp.length) {
        directedItems = dp.map((p) => ({
          id: p.id, filename: "", url: p.url,
          takenAt: p.takenAt, place: p.place, caption: p.caption,
        }));
        directed = true;
        wasDirected = true;
        dirPtr = 0;
        fill();
      } else if (wasDirected) {
        wasDirected = false;
        directed = false;
        directedItems = [];
        fill();
      }
    });
  });

  function fmtDate(iso?: string): string {
    if (!iso) return "";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : czLongDate(d, locale, timezone);
  }

  // Where to anchor object-fit:cover so people aren't sliced. Prefer a
  // face-derived focal point (server merges it from the face indexer); else
  // bias portraits toward the top third, where faces almost always sit.
  function cropPos(p: PhotoItem): string {
    if (p.focal) return `${Math.round(p.focal.x * 100)}% ${Math.round(p.focal.y * 100)}%`;
    const portrait = !!(p.width && p.height && p.height > p.width);
    return portrait ? "50% 26%" : "50% 42%";
  }

  let swapTimer: ReturnType<typeof setInterval> | undefined;
  let pollTimer: ReturnType<typeof setInterval> | undefined;

  async function load(initial = false): Promise<void> {
    let fetched: PhotoItem[];
    try {
      fetched = await getPhotos();
    } catch {
      // Keep the last good list. On a cold start with the server still coming
      // up, retry soon so the wall fills in without waiting for the 10-min poll.
      if (initial) setTimeout(() => load(true), 5000);
      return;
    }
    if (!initial && fetched.length === list.length) return;
    list = fetched;
    if (!directed && !tiles.length) fill();
  }

  onMount(() => {
    load(true);
    swapTimer = setInterval(swapOne, Math.max(2, intervalSec) * 1000);
    pollTimer = setInterval(() => load(false), 10 * 60 * 1000);
  });
  onDestroy(() => {
    if (swapTimer) clearInterval(swapTimer);
    if (pollTimer) clearInterval(pollTimer);
  });
</script>

<div class="ph-layer" style="--ph-fade:{fadeMs}ms">
  {#if !tiles.length}
    <div class="ph-empty">
      <div class="ph-empty-title">{title}</div>
      <div class="ph-empty-sub">Zatím žádné fotky…</div>
    </div>
  {:else if single}
    {@const p = tiles[0]}
    <div class="ph-cell">
      {#key p.id}
        <div class="ph-keyed" in:fade={{ duration: fadeMs }} out:fade={{ duration: fadeMs }}>
          <div class="ph-fill" style="background-image:url({p.url})"></div>
          <img class="ph-img contain" src={p.url} alt="" loading="eager" />
        </div>
      {/key}
      {#if showCaption && (p.place || p.takenAt)}
        <div class="ph-cap">
          {#if p.place}<span class="ph-cap-place">{p.place}</span>{/if}
          {#if p.takenAt}<span class="ph-cap-date">{fmtDate(p.takenAt)}</span>{/if}
        </div>
      {/if}
    </div>
  {:else}
    <div
      class="ph-collage"
      style="grid-template-columns:{tpl.c};grid-template-rows:{tpl.r};grid-template-areas:{tpl.a}"
    >
      {#each tiles as p, i (i)}
        <div class="ph-cell" style="grid-area:{AREA[i]}">
          {#key p.id}
            <img
              class="ph-img cover"
              src={p.url}
              alt=""
              loading="eager"
              style="object-position:{cropPos(p)}"
              in:fade={{ duration: fadeMs }}
              out:fade={{ duration: fadeMs }}
            />
          {/key}
        </div>
      {/each}
    </div>
  {/if}
</div>
