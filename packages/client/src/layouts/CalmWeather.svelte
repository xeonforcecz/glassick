<script lang="ts">
  /* CalmWeather — quiet current conditions + (today's hourly strip) + (a short
     multi-day row) for the top-right of the wall. Real Open-Meteo data. */
  import { onMount, onDestroy } from "svelte";
  import { getWeather, type WeatherData } from "../lib/api";
  import { wmoToCalm, czCondition } from "./wx";
  import { shortWeekday } from "./cs";
  import CalmWeatherIcon from "./CalmWeatherIcon.svelte";

  let {
    moduleId,
    place,
    detail = "full",
    refreshMin = 30,
    hourlyHours = 7,
    locale,
    timezone,
  }: {
    moduleId: string;
    place?: string;
    detail?: "minimal" | "hourly" | "full";
    refreshMin?: number;
    hourlyHours?: number;
    locale: string;
    timezone: string;
  } = $props();

  let data = $state<WeatherData | null>(null);
  let timer: ReturnType<typeof setInterval>;

  async function load(): Promise<void> {
    try {
      data = await getWeather(moduleId);
    } catch {
      /* keep last good data; the status badge surfaces persistent issues */
    }
  }
  onMount(() => {
    load();
    timer = setInterval(load, Math.max(1, refreshMin) * 60_000);
  });
  onDestroy(() => clearInterval(timer));

  const nowCode = $derived(data ? wmoToCalm(data.current.code, data.current.isDay) : "cloud");

  // Today's hourly strip. The server already starts the array at the current
  // hour, so the first entry is "teď"; the rest take the hour straight from the
  // local "YYYY-MM-DDTHH:MM" string (no timezone re-parsing).
  const hours = $derived.by(() => {
    if (!data) return [];
    return data.hourly.slice(0, Math.max(1, hourlyHours)).map((h, i) => ({
      label: i === 0 ? "teď" : h.time.slice(11, 13),
      code: wmoToCalm(h.code, h.isDay),
      temp: Math.round(h.temp),
      isNow: i === 0,
    }));
  });

  const days = $derived.by(() => {
    if (!data) return [];
    return data.daily.slice(0, 5).map((d, i) => ({
      // noon avoids any midnight/DST boundary when picking the weekday name
      name: i === 0 ? "dnes" : shortWeekday(new Date(d.date + "T12:00"), locale, timezone),
      code: wmoToCalm(d.code, true),
      hi: Math.round(d.tMax),
      isToday: i === 0,
    }));
  });
</script>

{#if data}
  <div class="calm-wx">
    <div class="calm-wx-now">
      <div class="calm-wx-meta">
        {#if place}<div class="calm-wx-place">{place}</div>{/if}
        <div class="calm-wx-cond">{czCondition(nowCode)}</div>
      </div>
      <CalmWeatherIcon code={nowCode} class="calm-wx-icon" />
      <div class="calm-wx-temp">{Math.round(data.current.temp)}°</div>
    </div>

    {#if detail !== "minimal" && hours.length}
      <div class="calm-wx-hours">
        {#each hours as h, i (i)}
          <div class="calm-wx-hour {h.isNow ? 'is-now' : ''}">
            <span class="calm-wx-hour-t">{h.label}</span>
            <CalmWeatherIcon code={h.code} class="calm-wx-hour-icon" />
            <span class="calm-wx-hour-temp">{h.temp}°</span>
          </div>
        {/each}
      </div>
    {/if}

    {#if detail === "full" && days.length}
      <div class="calm-wx-days">
        {#each days as d, i (i)}
          <div class="calm-wx-day {d.isToday ? 'is-today' : ''}">
            <span class="calm-wx-day-name">{d.name}</span>
            <CalmWeatherIcon code={d.code} class="calm-wx-day-icon" />
            <span class="calm-wx-day-hi">{d.hi}°</span>
          </div>
        {/each}
      </div>
    {/if}
  </div>
{/if}
