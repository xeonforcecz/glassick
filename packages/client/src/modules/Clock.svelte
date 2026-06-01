<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import { ClockOptionsSchema, type ModuleConfig } from "@glassick/shared";
  import type { AppConfig } from "../lib/api";

  let { module, app }: { module: ModuleConfig; app: AppConfig } = $props();
  const opts = ClockOptionsSchema.parse(module.options ?? {});

  let now = $state(new Date());
  let timer: ReturnType<typeof setInterval>;
  onMount(() => {
    timer = setInterval(() => (now = new Date()), 1000);
  });
  onDestroy(() => clearInterval(timer));

  const timeFmt = $derived(
    new Intl.DateTimeFormat(app.locale, {
      hour: "2-digit",
      minute: "2-digit",
      ...(opts.showSeconds ? { second: "2-digit" } : {}),
      hour12: opts.hour12,
      timeZone: app.timezone,
    }),
  );
  const dateFmt = $derived(
    new Intl.DateTimeFormat(app.locale, {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: app.timezone,
    }),
  );
</script>

<div class="clock panel">
  <div class="time">{timeFmt.format(now)}</div>
  {#if opts.showDate}<div class="date">{dateFmt.format(now)}</div>{/if}
</div>

<style>
  .clock { line-height: 1.05; }
  .time {
    font-size: 7vmin;
    font-weight: 200;
    letter-spacing: 0.01em;
    font-variant-numeric: tabular-nums;
  }
  .date {
    font-size: 2.4vmin;
    font-weight: 400;
    color: var(--fg-dim);
    margin-top: 0.4vmin;
    text-transform: capitalize;
  }
</style>
