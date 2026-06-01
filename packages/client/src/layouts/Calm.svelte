<script lang="ts">
  /* Calm — the full-bleed photo-collage wall layout (design direction "D").
     A fixed 1080×1920 portrait stage, scaled to fit the viewport: a crossfading
     photo collage behind, soft corner scrims for legibility, and a quiet
     clock + weather above an always-on "Program rodiny" agenda below.

     Modules are looked up by type from the same config the grid layout uses, so
     their options (interval, collage size, weather detail, event count, …) still
     drive the wall — only the placement is fixed. */
  import { onMount } from "svelte";
  import {
    PhotosOptionsSchema,
    ClockOptionsSchema,
    WeatherOptionsSchema,
    CalendarOptionsSchema,
    type CalmConfig,
    type ModuleConfig,
  } from "@glassick/shared";
  import type { AppConfig } from "../lib/api";
  import CalmPhotos from "./CalmPhotos.svelte";
  import CalmClock from "./CalmClock.svelte";
  import CalmWeather from "./CalmWeather.svelte";
  import CalmCalendar from "./CalmCalendar.svelte";
  import "./calm.css";

  let { app, modules }: { app: AppConfig; modules: ModuleConfig[] } = $props();

  const calm: CalmConfig = $derived(
    app.calm ?? { theme: "midnight", accent: "#e8b84b", scrim: 7, clockFont: "thin" },
  );

  const find = (type: string) => modules.find((m) => m.type === type);

  const photosMod = $derived(find("photos"));
  const clockMod = $derived(find("clock"));
  const weatherMod = $derived(find("weather"));
  const calMod = $derived(find("calendar"));

  const photo = $derived(photosMod ? PhotosOptionsSchema.parse(photosMod.options ?? {}) : null);
  const clock = $derived(clockMod ? ClockOptionsSchema.parse(clockMod.options ?? {}) : null);
  const weather = $derived(weatherMod ? WeatherOptionsSchema.parse(weatherMod.options ?? {}) : null);
  const cal = $derived(calMod ? CalendarOptionsSchema.parse(calMod.options ?? {}) : null);

  const photoMode = $derived(photo && photo.maxPerView <= 1 ? "single" : "collage");

  let now = $state(new Date());
  let scale = $state(1);

  onMount(() => {
    const tick = setInterval(() => (now = new Date()), 1000);
    const fit = () => {
      scale = Math.min(window.innerWidth / 1080, window.innerHeight / 1920);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => {
      clearInterval(tick);
      window.removeEventListener("resize", fit);
    };
  });
</script>

<div class="calm">
  <div
    class="frame"
    data-theme={calm.theme}
    style="transform:scale({scale});--ss:{(calm.scrim / 10).toFixed(3)};--accent:{calm.accent}"
  >
    {#if photo}
      <CalmPhotos
        mode={photoMode}
        collageStyle={photo.collageStyle}
        collageCount={photo.maxPerView}
        intervalSec={photo.intervalSec}
        showCaption={photo.showCaption}
        locale={app.locale}
        timezone={app.timezone}
        title={app.title}
      />
    {/if}

    <div class="calm-scrim"></div>

    <div class="calm-overlay">
      <div class="calm-top">
        {#if clock}
          <CalmClock
            {now}
            seconds={clock.showSeconds}
            clockFont={calm.clockFont}
            locale={app.locale}
            timezone={app.timezone}
          />
        {/if}
        {#if weather}
          <CalmWeather
            moduleId={weatherMod!.id}
            place={weather.place}
            detail={weather.detail}
            refreshMin={weather.refreshMin}
            hourlyHours={Math.min(weather.hourlyHours, 8)}
            locale={app.locale}
            timezone={app.timezone}
          />
        {/if}
      </div>

      <div></div>

      {#if cal}
        <CalmCalendar
          moduleId={calMod!.id}
          count={cal.maxEvents}
          density={cal.density}
          refreshMin={cal.refreshMin}
          {now}
          locale={app.locale}
          timezone={app.timezone}
        />
      {/if}
    </div>
  </div>
</div>
