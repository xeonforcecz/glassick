<script lang="ts">
  // Hidden test panel — only appears with ?debug=1 on the URL. Buttons drive the
  // voice/presence endpoints so you can exercise the assistant without a mic.
  import { onMount } from "svelte";

  const debug =
    typeof location !== "undefined" &&
    new URLSearchParams(location.search).has("debug");

  let present = $state(true);

  async function post(path: string, body: unknown): Promise<void> {
    try {
      await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch (err) {
      console.error(err);
    }
  }

  function toggleDim(): void {
    present = !present;
    void post("/api/presence", { present });
  }

  onMount(() => {
    // Restore the cursor (the kiosk hides it) so the panel is clickable.
    if (debug) document.body.style.cursor = "auto";
  });
</script>

{#if debug}
  <div class="devpanel">
    <button onclick={() => post("/api/greeting", { person: "alex" })}>👋 Greet</button>
    <button onclick={() => post("/api/greeting", { person: "robin", occasion: "birthday" })}>🎂 Narozky</button>
    <button onclick={() => post("/api/greeting", { person: "robin", occasion: "nameday" })}>🎉 Svátek</button>
    <button onclick={() => post("/api/voice/command", { text: "ukaž mi fotky z minulého léta" })}>🖼 Photos</button>
    <button onclick={() => post("/api/voice/command", { text: "přečti mi zprávy" })}>📰 News</button>
    <button onclick={() => post("/api/voice/command", { text: "co mě dnes čeká" })}>📅 Recap</button>
    <button onclick={toggleDim}>{present ? "🌙 Dim" : "☀️ Wake"}</button>
  </div>
{/if}

<style>
  .devpanel {
    position: fixed;
    left: 1vmin;
    bottom: 1vmin;
    z-index: 100;
    display: flex;
    gap: 0.5vmin;
    flex-wrap: wrap;
    padding: 0.6vmin;
    border-radius: 1vmin;
    background: rgba(0, 0, 0, 0.55);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
  }
  .devpanel button {
    font-family: inherit;
    font-size: 1.6vmin;
    color: #fff;
    background: rgba(255, 255, 255, 0.12);
    border: 1px solid rgba(255, 255, 255, 0.2);
    border-radius: 0.8vmin;
    padding: 0.6vmin 1vmin;
    cursor: pointer;
  }
  .devpanel button:hover {
    background: rgba(255, 255, 255, 0.22);
  }
</style>
