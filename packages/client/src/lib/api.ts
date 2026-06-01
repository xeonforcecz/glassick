import type { CalmConfig, ModuleConfig, SyncStatus } from "@glassick/shared";

export interface AppConfig {
  title: string;
  locale: string;
  timezone: string;
  theme: "dark" | "light";
  /** Kiosk layout engine; "calm" is the full-bleed collage wall. */
  layout?: "grid" | "calm";
  /** Frame-level knobs for the "calm" layout. */
  calm?: CalmConfig;
}

export interface ConfigResponse {
  app: AppConfig;
  modules: ModuleConfig[];
}

export interface PhotoItem {
  id: string;
  filename: string;
  url: string;
  width?: number;
  height?: number;
  takenAt?: string;
  caption?: string;
  place?: string;
  /** Normalized (0..1) point to keep in frame when cropping — the centroid of
   *  detected faces, merged in by the server from the face indexer. Absent when
   *  no face data exists; the client then falls back to an orientation bias. */
  focal?: { x: number; y: number };
}

export interface WeatherData {
  units: "metric" | "imperial";
  place?: string;
  current: { temp: number; code: number; humidity: number; wind: number; isDay: boolean };
  hourly: Array<{ time: string; temp: number; code: number; isDay: boolean; precipProb?: number }>;
  daily: Array<{ date: string; code: number; tMax: number; tMin: number }>;
  fetchedAt: string;
}

export interface CalEvent {
  title: string;
  start: string;
  end?: string;
  allDay: boolean;
  location?: string;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return (await res.json()) as T;
}

export const getConfig = () => getJson<ConfigResponse>("/api/config");
export const getStatus = () => getJson<SyncStatus>("/api/status");

export async function getPhotos(): Promise<PhotoItem[]> {
  const j = await getJson<{ photos: PhotoItem[] }>("/api/photos");
  return j.photos ?? [];
}

export const getWeather = (moduleId: string) =>
  getJson<WeatherData>(`/api/weather?module=${encodeURIComponent(moduleId)}`);

export async function getCalendar(moduleId: string): Promise<CalEvent[]> {
  const j = await getJson<{ events: CalEvent[] }>(
    `/api/calendar?module=${encodeURIComponent(moduleId)}`,
  );
  return j.events ?? [];
}
