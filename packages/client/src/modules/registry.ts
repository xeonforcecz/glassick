import type { Component } from "svelte";
import Photos from "./Photos.svelte";
import Clock from "./Clock.svelte";
import Weather from "./Weather.svelte";
import Calendar from "./Calendar.svelte";
import Assistant from "./Assistant.svelte";

/**
 * Module registry: maps a config `type` to its Svelte component.
 * Add new modules here — the layout engine picks them up automatically.
 */
export const REGISTRY: Record<string, Component<any>> = {
  photos: Photos,
  clock: Clock,
  weather: Weather,
  calendar: Calendar,
  assistant: Assistant,
};
