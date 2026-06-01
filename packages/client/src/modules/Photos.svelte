<script lang="ts">
  import { onMount, onDestroy, untrack } from "svelte";
  import { fade } from "svelte/transition";
  import { PhotosOptionsSchema, type ModuleConfig } from "@glassick/shared";
  import { getPhotos, type AppConfig, type PhotoItem } from "../lib/api";
  import { viewState } from "../lib/view";

  let { module, app }: { module: ModuleConfig; app: AppConfig } = $props();
  const opts = PhotosOptionsSchema.parse(module.options ?? {});

  const dateFmt = $derived(
    new Intl.DateTimeFormat(app.locale, {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: app.timezone,
    }),
  );
  function fmtDate(iso?: string): string {
    if (!iso) return "";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : dateFmt.format(d);
  }

  // A designed 6-tile mosaic (hero + supporting). Each tile holds one photo and
  // cycles INDEPENDENTLY, so the collage changes one picture at a time.
  const SLOTS = Math.min(7, Math.max(1, opts.maxPerView));
  const kb = opts.transition === "kenburns";

  let list = $state<PhotoItem[]>([]);
  let slots = $state<PhotoItem[]>([]);

  // Directed mode: a voice command / greeting pins a specific result set; the
  // mosaic shows it (gently rotating) until the server reverts to ambient.
  let directed = $state(false);
  let directedList = $state<PhotoItem[]>([]);
  let directedPtr = 0;
  let wasDirected = false;

  $effect(() => {
    const v = $viewState;
    untrack(() => {
      const dphotos =
        v.mode === "directed" && v.directed?.kind === "photos"
          ? v.directed.photos
          : null;
      if (dphotos && dphotos.length) {
        directed = true;
        wasDirected = true;
        fillDirected(
          dphotos.map((p) => ({
            id: p.id,
            filename: "",
            url: p.url,
            takenAt: p.takenAt,
            place: p.place,
            caption: p.caption,
          })),
        );
      } else if (wasDirected) {
        wasDirected = false;
        directed = false;
        directedList = [];
        fillSlots();
      }
    });
  });

  const DAY = 86_400_000;
  const buckets = $derived.by(() => {
    const month: PhotoItem[] = [];
    const year: PhotoItem[] = [];
    const older: PhotoItem[] = [];
    for (const p of list) {
      if (!p.takenAt) { year.push(p); continue; }
      const a = Date.now() - new Date(p.takenAt).getTime();
      if (a <= 30 * DAY) month.push(p);
      else if (a <= 365 * DAY) year.push(p);
      else older.push(p);
    }
    return { month, year, older };
  });

  const rand = <T,>(a: T[]): T | undefined =>
    a.length ? a[Math.floor(Math.random() * a.length)] : undefined;

  function pickPhoto(): PhotoItem | undefined {
    const { month, year, older } = buckets;
    if (Math.random() < opts.recencyBias.monthProb) { const p = rand(month); if (p) return p; }
    if (Math.random() < opts.recencyBias.yearProb)  { const p = rand(year);  if (p) return p; }
    return rand(older) ?? rand(year) ?? rand(month);
  }
  function pickDistinct(exclude: Set<string>): PhotoItem | undefined {
    for (let i = 0; i < 24; i++) {
      const p = pickPhoto();
      if (p && !exclude.has(p.id)) return p;
    }
    return pickPhoto();
  }

  function fillSlots(): void {
    if (!list.length) { slots = []; return; }
    const n = Math.min(SLOTS, list.length);
    const used = new Set<string>();
    const s: PhotoItem[] = [];
    for (let i = 0; i < n; i++) {
      const p = pickDistinct(used);
      if (p) { used.add(p.id); s.push(p); }
    }
    slots = s;
  }

  // Show a directed result set: first SLOTS photos, the rest cycled in by swapOne.
  function fillDirected(photos: PhotoItem[]): void {
    directedList = photos;
    const n = Math.min(SLOTS, photos.length);
    slots = photos.slice(0, n);
    directedPtr = n;
  }

  // Replace ONE random tile with a fresh photo (staggered single-tile change).
  function swapOne(): void {
    if (directed) {
      if (directedList.length <= slots.length) return;
      const i = Math.floor(Math.random() * slots.length);
      const next = slots.slice();
      next[i] = directedList[directedPtr % directedList.length];
      directedPtr++;
      slots = next;
      return;
    }
    if (slots.length < 1 || list.length <= slots.length) return;
    const i = Math.floor(Math.random() * slots.length);
    const used = new Set(slots.map((p) => p.id));
    const p = pickDistinct(used);
    if (p) { const next = slots.slice(); next[i] = p; slots = next; }
  }

  let swapTimer: ReturnType<typeof setTimeout> | undefined;
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  function scheduleSwap(): void {
    const base = Math.max(2, opts.intervalSec) * 1000;
    const ms = base * (0.35 + Math.random() * 0.5); // jittered, one tile at a time
    swapTimer = setTimeout(() => { swapOne(); scheduleSwap(); }, ms);
  }

  async function load(initial = false): Promise<void> {
    const fetched = await getPhotos();
    if (!initial && fetched.length === list.length) return;
    list = fetched;
    fillSlots();
  }

  onMount(async () => {
    await load(true);
    scheduleSwap();
    pollTimer = setInterval(() => load(false), 10 * 60 * 1000);
  });
  onDestroy(() => {
    if (swapTimer) clearTimeout(swapTimer);
    if (pollTimer) clearInterval(pollTimer);
  });
</script>

<div class="photos" style="--scrim:{opts.scrim}">
  {#if slots.length}
    <div class="mosaic" class:single={slots.length === 1}>
      {#each slots as p, i (i)}
        <div class="tile">
          {#key p.url}
            <div class="layer" in:fade={{ duration: 1300 }} out:fade={{ duration: 1300 }}>
              <img
                class="photo {kb ? 'kb' + (i % 4) : ''}"
                src={p.url}
                alt=""
                style="object-position: {p.width && p.height && p.height > p.width
                  ? '50% 26%'
                  : '50% 50%'};"
              />
              {#if opts.showMeta && (p.takenAt || p.place)}
                <div class="meta">
                  {#if p.takenAt}<span class="m-date">{fmtDate(p.takenAt)}</span>{/if}
                  {#if p.place}<span class="m-place">{p.place}</span>{/if}
                </div>
              {/if}
            </div>
          {/key}
        </div>
      {/each}
    </div>
  {:else}
    <div class="empty">
      <div class="empty-title">{app.title}</div>
      <div class="empty-sub">No photos yet…</div>
    </div>
  {/if}
  <div class="scrim"></div>
</div>

<style>
  .photos { position: absolute; inset: 0; overflow: hidden; background: #000; }

  /* Portrait mosaic (7 photos): a big hero (top-left), a stacked pair
     (top-right), a row of three, and a wide strip along the bottom. */
  .mosaic {
    position: absolute;
    inset: 0;
    display: grid;
    gap: 1vmin;
    padding: 1vmin;
    grid-template-columns: 1fr 1fr 1fr;
    grid-template-rows: 1.25fr 1fr 1fr 0.9fr;
    grid-template-areas:
      "h h a"
      "h h b"
      "c d e"
      "f f f";
  }
  .mosaic.single { grid-template-columns: 1fr; grid-template-rows: 1fr; grid-template-areas: "h"; gap: 0; padding: 0; }
  .tile:nth-child(1) { grid-area: h; }
  .tile:nth-child(2) { grid-area: a; }
  .tile:nth-child(3) { grid-area: b; }
  .tile:nth-child(4) { grid-area: c; }
  .tile:nth-child(5) { grid-area: d; }
  .tile:nth-child(6) { grid-area: e; }
  .tile:nth-child(7) { grid-area: f; }

  /* Landscape fallback (dev / non-wall screens): hero left + 6 supporting. */
  @media (orientation: landscape) {
    .mosaic {
      grid-template-columns: repeat(5, 1fr);
      grid-template-rows: 1fr 1fr;
      grid-template-areas:
        "h h a b c"
        "h h d e f";
    }
  }

  .tile {
    position: relative;
    overflow: hidden;
    border-radius: 1.6vmin;
    background: #050608;
    box-shadow: 0 1vmin 3vmin rgba(0, 0, 0, 0.5);
  }
  .layer { position: absolute; inset: 0; }
  .photo {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center;
    will-change: transform, opacity;
  }
  .photo.kb0 { animation: kb0 26s ease-in-out infinite alternate; }
  .photo.kb1 { animation: kb1 31s ease-in-out infinite alternate; }
  .photo.kb2 { animation: kb2 28s ease-in-out infinite alternate; }
  .photo.kb3 { animation: kb3 34s ease-in-out infinite alternate; }
  @keyframes kb0 { from { transform: scale(1.02) translate(0, 0); } to { transform: scale(1.13) translate(-2%, -2%); } }
  @keyframes kb1 { from { transform: scale(1.12) translate(2%, 1%); } to { transform: scale(1.01) translate(0, 0); } }
  @keyframes kb2 { from { transform: scale(1.04) translate(1%, -2%); } to { transform: scale(1.14) translate(-1%, 2%); } }
  @keyframes kb3 { from { transform: scale(1.12) translate(-2%, 2%); } to { transform: scale(1.03) translate(1%, -1%); } }

  .meta {
    position: absolute;
    z-index: 2;
    right: 1.2vmin;
    bottom: 1.2vmin;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.1vmin;
    padding: 0.6vmin 1vmin;
    border-radius: 1vmin;
    background: rgba(0, 0, 0, 0.4);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    text-align: right;
    text-shadow: 0 1px 6px rgba(0, 0, 0, 0.6);
  }
  .m-date { font-size: 1.5vmin; font-weight: 500; }
  .m-place { font-size: 1.3vmin; color: rgba(255, 255, 255, 0.8); }

  .scrim {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(
      to bottom,
      rgba(0, 0, 0, var(--scrim)) 0%,
      transparent 15%,
      transparent 80%,
      rgba(0, 0, 0, calc(var(--scrim) * 0.85)) 100%
    );
  }
  .empty {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1vmin;
  }
  .empty-title { font-size: 6vmin; font-weight: 300; }
  .empty-sub { font-size: 2.2vmin; color: rgba(255, 255, 255, 0.55); }
</style>
