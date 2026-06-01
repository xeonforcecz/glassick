<script lang="ts">
  /* CalmCalendar — the always-on "Program rodiny" agenda along the bottom of the
     wall. Real ICS events, grouped by relative day (dnes / zítra / weekday). */
  import { onMount, onDestroy } from "svelte";
  import { getCalendar, type CalEvent } from "../lib/api";
  import { relDayFor, dayNumber, hm } from "./cs";

  let {
    moduleId,
    count = 8,
    density = "comfy",
    refreshMin = 60,
    now,
    locale,
    timezone,
  }: {
    moduleId: string;
    count?: number;
    density?: "compact" | "comfy";
    refreshMin?: number;
    now: Date;
    locale: string;
    timezone: string;
  } = $props();

  let events = $state<CalEvent[]>([]);
  let timer: ReturnType<typeof setInterval>;

  async function load(): Promise<void> {
    try {
      events = await getCalendar(moduleId);
    } catch {
      /* keep last good data */
    }
  }
  onMount(() => {
    load();
    timer = setInterval(load, Math.max(1, refreshMin) * 60_000);
  });
  onDestroy(() => clearInterval(timer));

  // Day-granular "today" index: recomputed every tick but only *changes* at
  // midnight, so the agenda below stays off the per-second clock.
  const today = $derived(dayNumber(now, timezone));

  // Sort, take the next `count`, and stamp each with its relative-day label and
  // a flag marking the first row of a new day (so we can print a day header).
  // Depends on `today` (not `now`), so it rebuilds on data refresh + day rollover.
  const rows = $derived.by(() => {
    const sorted = [...events]
      .filter((e) => e.start)
      .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())
      .slice(0, Math.max(1, count));
    let last: string | null = null;
    return sorted.map((e) => {
      const d = new Date(e.start);
      const rel = relDayFor(d, today, locale, timezone);
      const head = rel !== last ? rel : null;
      last = rel;
      return {
        key: e.start + e.title,
        head,
        time: e.allDay ? "—" : hm(d, timezone),
        title: e.title,
      };
    });
  });
</script>

<div class="calm-cal calm-cal--{density}">
  <div class="calm-cal-kicker">Program rodiny</div>
  <div class="calm-cal-list">
    {#each rows as r (r.key)}
      {#if r.head}<div class="calm-day">{r.head}</div>{/if}
      <div class="calm-ev">
        <!-- Real ICS events carry no per-calendar category, so dots use the
             design's muted fallback (accent is reserved for the kicker + today). -->
        <span class="calm-ev-dot" style="background:var(--fg-dim)"></span>
        <span class="calm-ev-time">{r.time}</span>
        <span class="calm-ev-title">{r.title}</span>
      </div>
    {/each}
  </div>
</div>
