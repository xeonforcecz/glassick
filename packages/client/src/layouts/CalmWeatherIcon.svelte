<script lang="ts">
  /* Minimal line weather icons (stroke = currentColor) for the calm layout.
     Ported from the design's WIcon; adds a crescent moon for clear nights so
     night conditions read correctly while staying in the line aesthetic. */
  import type { CalmWxCode } from "./wx";

  let { code, class: klass = "" }: { code: CalmWxCode; class?: string } = $props();

  type Ray = { x1: number; y1: number; x2: number; y2: number };
  function rays(cx: number, cy: number, r: number): Ray[] {
    return [0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
      const a = (deg * Math.PI) / 180;
      return {
        x1: cx + Math.cos(a) * (r + 2.5),
        y1: cy + Math.sin(a) * (r + 2.5),
        x2: cx + Math.cos(a) * (r + 5.5),
        y2: cy + Math.sin(a) * (r + 5.5),
      };
    });
  }
  // Cloud silhouette whose bottom edge sits at y.
  const cloud = (y: number) =>
    `M7 ${y}h9a3.2 3.2 0 0 0 .2-6.4 4.6 4.6 0 0 0-8.8-1.2A3.4 3.4 0 0 0 7 ${y}z`;
</script>

<svg class={klass} viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
  <g
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    {#if code === "sun" || code === "clear"}
      <circle cx="12" cy="12" r="4.5" />
      {#each rays(12, 12, 4.5) as l}
        <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} />
      {/each}
    {:else if code === "clear-night"}
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    {:else if code === "partly"}
      <circle cx="8.5" cy="8.5" r="3.2" />
      {#each rays(8.5, 8.5, 3.2) as l}
        <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} />
      {/each}
      <path d={cloud(17)} />
    {:else if code === "cloud"}
      <path d={cloud(15)} />
    {:else if code === "rain"}
      <path d={cloud(13)} />
      <line x1="9" y1="17" x2="8" y2="20" />
      <line x1="13" y1="17" x2="12" y2="20" />
      <line x1="17" y1="17" x2="16" y2="20" />
    {:else if code === "snow"}
      <path d={cloud(13)} />
      <line x1="9" y1="18" x2="9" y2="18.4" />
      <line x1="13" y1="19" x2="13" y2="19.4" />
      <line x1="17" y1="18" x2="17" y2="18.4" />
    {:else if code === "fog"}
      <path d={cloud(11)} />
      <line x1="6" y1="16" x2="18" y2="16" />
      <line x1="7" y1="19" x2="17" y2="19" />
    {:else}
      <path d={cloud(15)} />
    {/if}
  </g>
</svg>

<style>
  /* Keep the line weight a constant device-pixel hairline regardless of icon
     size or the frame's scale() transform (matches the design's per-element
     vector-effect; it does not inherit from the <g>, so set it on the shapes). */
  circle,
  line,
  path {
    vector-effect: non-scaling-stroke;
  }
</style>
