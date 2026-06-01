<script lang="ts">
  /* CalmClock — large, quiet time + Czech date for the top-left of the wall. */
  import { clockParts, czLongDate } from "./cs";

  let {
    now,
    seconds = false,
    clockFont = "thin",
    locale,
    timezone,
  }: {
    now: Date;
    seconds?: boolean;
    clockFont?: "thin" | "mono" | "serif" | "condensed";
    locale: string;
    timezone: string;
  } = $props();

  const FONTS: Record<string, { font: string; weight: number }> = {
    thin: { font: "var(--font)", weight: 300 },
    mono: { font: '"JetBrains Mono", ui-monospace, monospace', weight: 300 },
    serif: { font: '"Newsreader", Georgia, serif', weight: 300 },
    condensed: { font: '"Oswald", var(--font)', weight: 300 },
  };

  const cf = $derived(FONTS[clockFont] ?? FONTS.thin);
  const t = $derived(clockParts(now, timezone));
  const date = $derived(czLongDate(now, locale, timezone));
</script>

<div class="calm-clock" style="--clock-font:{cf.font};--clock-weight:{cf.weight}">
  <div class="calm-time">
    {t.hh}<span class="colon">:</span>{t.mm}{#if seconds}<span class="sec">{t.ss}</span>{/if}
  </div>
  <div class="calm-date">{date}</div>
</div>
