<script lang="ts">
  // Inline SVG weather icons — font-independent, so they render identically on
  // the Raspberry Pi kiosk (which has no color-emoji font) and everywhere else.
  let { name }: { name: string } = $props();

  const cloud =
    `<g fill="#cfd8e6"><circle cx="8.5" cy="14" r="4"/><circle cx="13.5" cy="11.5" r="5.2"/>` +
    `<circle cx="17" cy="14.5" r="3.6"/><rect x="5" y="13.5" width="14" height="6" rx="3"/></g>`;
  const cloudTop =
    `<g fill="#cfd8e6"><circle cx="8.5" cy="10" r="3.4"/><circle cx="13" cy="8" r="4.4"/>` +
    `<circle cx="16.5" cy="10.5" r="3"/><rect x="5.5" y="9.5" width="12.5" height="5" rx="2.5"/></g>`;
  const sun =
    `<g stroke="#ffd166" stroke-width="2" stroke-linecap="round">` +
    `<line x1="12" y1="1.5" x2="12" y2="4.5"/><line x1="12" y1="19.5" x2="12" y2="22.5"/>` +
    `<line x1="1.5" y1="12" x2="4.5" y2="12"/><line x1="19.5" y1="12" x2="22.5" y2="12"/>` +
    `<line x1="4.6" y1="4.6" x2="6.7" y2="6.7"/><line x1="17.3" y1="17.3" x2="19.4" y2="19.4"/>` +
    `<line x1="4.6" y1="19.4" x2="6.7" y2="17.3"/><line x1="17.3" y1="6.7" x2="19.4" y2="4.6"/></g>` +
    `<circle cx="12" cy="12" r="5" fill="#ffd166"/>`;

  const icons: Record<string, string> = {
    "clear-day": sun,
    "clear-night": `<path d="M20.5 15A8.5 8.5 0 1 1 11 3.3a6.7 6.7 0 0 0 9.5 11.7Z" fill="#e6ebf5"/>`,
    "partly-day":
      `<g stroke="#ffd166" stroke-width="1.7" stroke-linecap="round">` +
      `<line x1="7.5" y1="2" x2="7.5" y2="3.8"/><line x1="2" y1="7.5" x2="3.8" y2="7.5"/>` +
      `<line x1="3.4" y1="3.4" x2="4.7" y2="4.7"/><line x1="11.6" y1="3.4" x2="10.3" y2="4.7"/></g>` +
      `<circle cx="7.5" cy="7.5" r="3" fill="#ffd166"/>` + cloud,
    "partly-night": `<path d="M9.6 7A4 4 0 1 1 6 3.4 3.2 3.2 0 0 0 9.6 7Z" fill="#e6ebf5"/>` + cloud,
    cloudy: cloud,
    fog:
      `<g stroke="#cfd8e6" stroke-width="2.2" stroke-linecap="round">` +
      `<line x1="4" y1="7" x2="20" y2="7"/><line x1="6" y1="11" x2="18" y2="11"/>` +
      `<line x1="4" y1="15" x2="20" y2="15"/><line x1="7" y1="19" x2="17" y2="19"/></g>`,
    drizzle:
      cloudTop +
      `<g stroke="#8ecbff" stroke-width="2" stroke-linecap="round">` +
      `<line x1="10" y1="16.5" x2="9.3" y2="18.8"/><line x1="14" y1="16.5" x2="13.3" y2="18.8"/></g>`,
    rain:
      cloudTop +
      `<g stroke="#8ecbff" stroke-width="2" stroke-linecap="round">` +
      `<line x1="9" y1="16.5" x2="8" y2="20"/><line x1="13" y1="16.5" x2="12" y2="20"/>` +
      `<line x1="17" y1="16.5" x2="16" y2="20"/></g>`,
    snow:
      cloudTop +
      `<g fill="#dbeafe"><circle cx="9" cy="18" r="1.3"/><circle cx="13" cy="20" r="1.3"/>` +
      `<circle cx="16.5" cy="17.8" r="1.3"/></g>`,
    sleet:
      cloudTop +
      `<g stroke="#8ecbff" stroke-width="2" stroke-linecap="round"><line x1="10" y1="16.5" x2="9.2" y2="19"/></g>` +
      `<circle cx="14.5" cy="18.5" r="1.3" fill="#dbeafe"/>`,
    thunder: cloudTop + `<path d="M13 15 L9.4 20 H12 L10.6 23.2 L15.6 17.6 H12.8 Z" fill="#ffd166"/>`,
  };

  const svg = $derived(icons[name] ?? icons["clear-day"]);
</script>

<svg class="wi" viewBox="0 0 24 24" aria-hidden="true">{@html svg}</svg>

<style>
  .wi {
    width: 1em;
    height: 1em;
    display: inline-block;
    vertical-align: -0.15em;
    overflow: visible;
  }
</style>
