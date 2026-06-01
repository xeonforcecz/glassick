<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import { CalendarOptionsSchema, type ModuleConfig } from "@glassick/shared";
  import { getCalendar, type AppConfig, type CalEvent } from "../lib/api";

  let { module, app }: { module: ModuleConfig; app: AppConfig } = $props();
  const opts = CalendarOptionsSchema.parse(module.options ?? {});

  let events = $state<CalEvent[]>([]);
  let timer: ReturnType<typeof setInterval>;

  async function load(): Promise<void> {
    try {
      events = await getCalendar(module.id);
    } catch {
      /* keep last good data */
    }
  }
  onMount(() => {
    load();
    timer = setInterval(load, opts.refreshMin * 60_000);
  });
  onDestroy(() => clearInterval(timer));

  const dateFmt = $derived(
    new Intl.DateTimeFormat(app.locale, {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: app.timezone,
    }),
  );
  const timeFmt = $derived(
    new Intl.DateTimeFormat(app.locale, {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: app.timezone,
    }),
  );
</script>

<div class="calendar panel">
  <div class="events">
    {#each events as e (e.start + e.title)}
      <div class="event">
        <div class="when">
          {dateFmt.format(new Date(e.start))}{#if !e.allDay}
            · {timeFmt.format(new Date(e.start))}{/if}
        </div>
        <div class="title">{e.title}</div>
      </div>
    {/each}
  </div>
</div>

<style>
  /* A slim card under the clock, stretching down to the very bottom. */
  .calendar {
    display: flex;
    flex-direction: column;
    width: 18vw;
    flex: 1 1 auto;
    min-height: 0;
    margin-top: 2.2vmin;
    text-align: left;
  }
  /* The event list fades out at the bottom instead of being hard-cut. */
  .events {
    display: flex;
    flex-direction: column;
    gap: 1.3vmin;
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;
    -webkit-mask-image: linear-gradient(to bottom, #000 86%, transparent 100%);
    mask-image: linear-gradient(to bottom, #000 86%, transparent 100%);
  }
  .event { display: flex; flex-direction: column; gap: 0.25vmin; }
  .when {
    font-size: 1.35vmin;
    color: var(--fg-dim);
    text-transform: capitalize;
    letter-spacing: 0.03em;
  }
  /* Wrap long titles to two lines, then ellipsis. */
  .title {
    font-size: 1.85vmin;
    font-weight: 400;
    line-height: 1.25;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
</style>
