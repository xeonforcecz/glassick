<script lang="ts">
  import { onMount } from "svelte";
  import type { ModuleConfig } from "@glassick/shared";
  import { getConfig, type AppConfig } from "./lib/api";
  import { REGISTRY } from "./modules/registry";
  import StatusBadge from "./modules/StatusBadge.svelte";
  import Assistant from "./modules/Assistant.svelte";
  import DevPanel from "./modules/DevPanel.svelte";
  import Calm from "./layouts/Calm.svelte";
  import { viewState } from "./lib/view";

  const REGIONS = [
    "top-left", "top-center", "top-right",
    "middle-left", "middle-center", "middle-right",
    "bottom-left", "bottom-center", "bottom-right",
    "left", "right",
  ] as const;

  let app = $state<AppConfig | null>(null);
  let modules = $state<ModuleConfig[]>([]);

  const fullscreen = $derived(modules.filter((m) => m.region === "fullscreen"));

  function inRegion(region: string): ModuleConfig[] {
    return modules
      .filter((m) => m.region === region && m.region !== "fullscreen")
      .sort((a, b) => a.order - b.order);
  }

  onMount(async () => {
    try {
      const cfg = await getConfig();
      app = cfg.app;
      modules = cfg.modules;
      document.title = cfg.app.title;
      document.documentElement.dataset.theme = cfg.app.theme;
    } catch (err) {
      console.error("failed to load config", err);
    }
  });
</script>

{#if app}
  {#if app.layout === "calm"}
    <!-- Full-bleed collage wall (portrait 4K): fixed clock/weather/agenda layout. -->
    <Calm {app} {modules} />
    <!-- The calm layout has no module grid, so render the greeting overlay here. -->
    <Assistant {app} />
  {:else}
    {#each fullscreen as m (m.id)}
      {@const Comp = REGISTRY[m.type]}
      {#if Comp}
        <div class="fullscreen-layer">
          <Comp module={m} app={app} />
        </div>
      {/if}
    {/each}

    <div class="regions">
      {#each REGIONS as region}
        <div class="region {region}">
          {#each inRegion(region) as m (m.id)}
            {@const Comp = REGISTRY[m.type]}
            {#if Comp}
              <Comp module={m} app={app} />
            {/if}
          {/each}
        </div>
      {/each}
    </div>
  {/if}

  <StatusBadge />

  <!-- Camera presence: black out the panel when the room is empty. -->
  <div class="dim-overlay" class:on={!$viewState.awake}></div>

  <!-- Dev-only test panel: append ?debug=1 to the URL. -->
  <DevPanel />
{/if}
