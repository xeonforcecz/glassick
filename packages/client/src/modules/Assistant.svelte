<script lang="ts">
  import { fly } from "svelte/transition";
  import { AssistantOptionsSchema, type ModuleConfig } from "@glassick/shared";
  import type { AppConfig } from "../lib/api";
  import { viewState } from "../lib/view";

  // Rendered as a placed module (region layout) or globally (calm layout) —
  // both props are optional.
  let { module }: { module?: ModuleConfig; app?: AppConfig } = $props();
  const opts = AssistantOptionsSchema.parse(module?.options ?? {});

  let audioEl: HTMLAudioElement | undefined;
  let handledRev = -1;
  let celebrating = $state(false);
  let celebrateTimer: ReturnType<typeof setTimeout> | undefined;

  // Confetti pieces — precomputed; only mounted while celebrating.
  const COLORS = ["#e8b84b", "#ff6b6b", "#5ad6a0", "#6aa9ff", "#f78fff", "#ffd93d"];
  const CONFETTI = Array.from({ length: 44 }, (_, i) => ({
    left: Math.round(Math.random() * 100),
    delay: +(Math.random() * 0.9).toFixed(2),
    dur: +(2.6 + Math.random() * 2.4).toFixed(2),
    rot: Math.round(Math.random() * 360),
    color: COLORS[i % COLORS.length],
  }));

  // Once per view revision: speak the line, and on a birthday fire the confetti.
  $effect(() => {
    const v = $viewState;
    if (v.mode !== "directed" || v.rev === handledRev) return;
    handledRev = v.rev;
    if (v.greeting?.celebrate) {
      celebrating = true;
      clearTimeout(celebrateTimer);
      celebrateTimer = setTimeout(() => (celebrating = false), 36000);
    }
    const say = v.directed?.say;
    if (!opts.playAudio || !say) return;
    // Birthday → address the person, then play the song; name-day / other → say it.
    if (v.greeting?.occasion === "birthday") {
      void playBirthday(v.greeting?.text ?? "", say);
    } else {
      void speak(say);
    }
  });

  // Speak via TTS. Resolves when playback FINISHES, so we can chain the song.
  function speak(text: string): Promise<void> {
    return new Promise((resolve) => {
      fetch("/api/voice/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      })
        .then(async (res) => {
          if (!res.ok) return resolve();
          const url = URL.createObjectURL(await res.blob());
          if (!audioEl) audioEl = new Audio();
          audioEl.onended = () => {
            URL.revokeObjectURL(url);
            resolve();
          };
          audioEl.onerror = () => resolve();
          audioEl.src = url;
          await audioEl.play().catch(() => resolve());
        })
        .catch(() => resolve());
    });
  }

  // Birthday: address the birthday person, then play /birthday.mp3 if present,
  // otherwise fall back to singing the lyrics via TTS.
  async function playBirthday(addressing: string, lyrics: string): Promise<void> {
    let hasSong = false;
    try {
      hasSong = (await fetch("/birthday.mp3", { method: "HEAD" })).ok;
    } catch {
      hasSong = false;
    }
    if (!hasSong) {
      void speak(lyrics);
      return;
    }
    if (addressing) await speak(addressing); // "Všechno nejlepší, Robine!"
    if (!audioEl) audioEl = new Audio();
    audioEl.onended = null;
    audioEl.src = "/birthday.mp3";
    await audioEl.play().catch(() => {});
  }
</script>

{#if $viewState.mode === "directed"}
  {@const v = $viewState}
  <div
    class="assistant"
    class:celebrate={celebrating}
    transition:fly={{ y: 24, duration: 400 }}
  >
    <div class="assistant-dot" aria-hidden="true"></div>
    <div class="assistant-body">
      {#if v.greeting}
        <div class="assistant-title">{v.greeting.text}</div>
      {:else if v.directed?.title}
        <div class="assistant-title">{v.directed.title}</div>
      {/if}
      {#if v.directed?.caption && opts.showText}
        <div class="assistant-caption">{v.directed.caption}</div>
      {/if}
    </div>
  </div>
{/if}

{#if celebrating}
  <div class="confetti" aria-hidden="true">
    {#each CONFETTI as c}
      <span
        style="left:{c.left}%; background:{c.color}; animation-delay:{c.delay}s; animation-duration:{c.dur}s; --rot:{c.rot}deg"
      ></span>
    {/each}
  </div>
{/if}
