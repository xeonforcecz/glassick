<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import type { SyncStatus } from "@glassick/shared";
  import { getStatus } from "../lib/api";

  let s = $state<SyncStatus | null>(null);
  let timer: ReturnType<typeof setInterval>;

  async function load(): Promise<void> {
    try {
      s = await getStatus();
    } catch {
      /* ignore */
    }
  }
  onMount(() => {
    load();
    timer = setInterval(load, 5 * 60_000);
  });
  onDestroy(() => clearInterval(timer));

  function daysSince(iso?: string): number {
    if (!iso) return Infinity;
    return (Date.now() - new Date(iso).getTime()) / 86_400_000;
  }

  const stale = $derived(daysSince(s?.lastSuccessAt));
  const problem = $derived(!!s && (s.needsReauth || !s.ok || stale > 2));
  const msg = $derived(
    !s
      ? ""
      : s.needsReauth
        ? "Photos need re-login on the frame"
        : !s.ok
          ? `Photo sync issue${s.errorKind ? `: ${s.errorKind}` : ""}`
          : stale === Infinity
            ? "No photo sync yet"
            : `Photos last synced ${Math.floor(stale)}d ago`,
  );
</script>

{#if problem}
  <div class="status-badge">⚠ {msg}</div>
{/if}
