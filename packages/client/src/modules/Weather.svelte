<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import { WeatherOptionsSchema, type ModuleConfig } from "@glassick/shared";
  import { getWeather, type AppConfig, type WeatherData } from "../lib/api";
  import { wmo } from "../lib/weather";
  import WeatherIcon from "./WeatherIcon.svelte";

  let { module, app }: { module: ModuleConfig; app: AppConfig } = $props();
  const opts = WeatherOptionsSchema.parse(module.options ?? {});

  let data = $state<WeatherData | null>(null);
  let timer: ReturnType<typeof setInterval>;

  async function load(): Promise<void> {
    try {
      data = await getWeather(module.id);
    } catch {
      /* keep last good data; the badge surfaces persistent issues */
    }
  }
  onMount(() => {
    load();
    timer = setInterval(load, opts.refreshMin * 60_000);
  });
  onDestroy(() => clearInterval(timer));

  const unit = opts.units === "imperial" ? "°F" : "°C";
  const dayFmt = $derived(
    new Intl.DateTimeFormat(app.locale, { weekday: "short", timeZone: app.timezone }),
  );
  const hourLabel = (t: string) => t.slice(11, 16); // "HH:MM" from local ISO
</script>

{#if data}
  <div class="weather panel">
    <div class="now">
      <span class="icon"><WeatherIcon name={wmo(data.current.code, data.current.isDay).icon} /></span>
      <span class="temp">{data.current.temp}<span class="unit">{unit}</span></span>
      {#if opts.place}<span class="place">{opts.place}</span>{/if}
    </div>

    {#if data.hourly.length}
      <div class="hourly">
        {#each data.hourly as h (h.time)}
          <div class="hour">
            <span class="h-time">{hourLabel(h.time)}</span>
            <span class="h-icon"><WeatherIcon name={wmo(h.code, h.isDay).icon} /></span>
            <span class="h-temp">{h.temp}°</span>
            {#if h.precipProb && h.precipProb > 0}
              <span class="h-pop">{h.precipProb}%</span>
            {/if}
          </div>
        {/each}
      </div>
    {/if}

    <div class="forecast">
      {#each data.daily as d (d.date)}
        <div class="day">
          <span class="d-name">{dayFmt.format(new Date(d.date))}</span>
          <span class="d-icon"><WeatherIcon name={wmo(d.code, true).icon} /></span>
          <span class="d-temp">{d.tMax}° <em>{d.tMin}°</em></span>
        </div>
      {/each}
    </div>
  </div>
{/if}

<style>
  .weather { display: flex; flex-direction: column; align-items: var(--align, flex-start); gap: 1.2vmin; }

  .now { display: flex; align-items: center; gap: 0.8vw; }
  .icon { font-size: 4.4vmin; line-height: 1; }
  .temp { font-size: 4.4vmin; font-weight: 200; font-variant-numeric: tabular-nums; }
  .unit { font-size: 2vmin; font-weight: 300; vertical-align: super; opacity: 0.8; }
  .place { font-size: 2.2vmin; color: var(--fg-dim); margin-left: 0.4vw; }

  .hourly { display: flex; flex-wrap: wrap; justify-content: var(--align, flex-start); gap: 0.8vmin 1vw; max-width: 32vw; }
  .hour { display: flex; flex-direction: column; align-items: center; gap: 0.15vmin; font-size: 1.5vmin; }
  .h-time { color: var(--fg-dim); font-variant-numeric: tabular-nums; }
  .h-icon { font-size: 2vmin; }
  .h-temp { font-variant-numeric: tabular-nums; }
  .h-pop { font-size: 1.2vmin; color: #8ecbff; }

  .forecast { display: flex; flex-direction: column; gap: 0.5vmin; }
  .day { display: flex; align-items: center; justify-content: var(--align, flex-start); gap: 1vw; font-size: 1.8vmin; }
  .d-name { min-width: 4.5ch; text-transform: capitalize; color: var(--fg-dim); text-align: left; }
  .d-icon { font-size: 2.2vmin; width: 2.4vmin; text-align: center; }
  .d-temp { min-width: 7ch; text-align: right; font-variant-numeric: tabular-nums; }
  .d-temp em { color: var(--fg-dim); font-style: normal; }
</style>
