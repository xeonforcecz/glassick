/**
 * Weather via Open-Meteo — free, no API key, perfect for an always-on appliance.
 * Returns current conditions, a rolling hourly strip for today, and a multi-day
 * forecast. Cached in-memory per (lat,lon,units,days,hours) for refreshMin.
 */
export interface WeatherHour {
  time: string; // local "YYYY-MM-DDTHH:MM"
  temp: number;
  code: number;
  isDay: boolean;
  precipProb?: number;
}

export interface WeatherDay {
  date: string; // YYYY-MM-DD
  code: number; // WMO weather code
  tMax: number;
  tMin: number;
}

export interface WeatherResult {
  units: "metric" | "imperial";
  place?: string;
  current: {
    temp: number;
    code: number;
    humidity: number;
    wind: number;
    isDay: boolean;
  };
  hourly: WeatherHour[];
  daily: WeatherDay[];
  fetchedAt: string;
}

const cache = new Map<string, { at: number; data: WeatherResult }>();

export async function fetchWeather(
  lat: number,
  lon: number,
  units: "metric" | "imperial",
  ttlMin: number,
  place: string | undefined,
  forecastDays: number,
  hourlyHours: number,
): Promise<WeatherResult> {
  const key = `${lat},${lon},${units},${forecastDays},${hourlyHours}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMin * 60_000) return hit.data;

  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current:
      "temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,is_day",
    hourly: "temperature_2m,weather_code,is_day,precipitation_probability",
    daily: "weather_code,temperature_2m_max,temperature_2m_min",
    timezone: "auto",
    forecast_days: String(forecastDays),
  });
  if (units === "imperial") {
    params.set("temperature_unit", "fahrenheit");
    params.set("wind_speed_unit", "mph");
  }

  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`open-meteo ${res.status}`);
  const j = (await res.json()) as any;

  // Today's hourly: start at the current hour, take the next `hourlyHours`.
  // Compare on the hour prefix ("YYYY-MM-DDTHH") — open-meteo rounds
  // current.time to the nearest 15 min (e.g. "…T19:45"), so a raw string
  // compare against on-the-hour entries ("…T19:00") would skip the current
  // hour and label the *next* hour as "now".
  const times: string[] = j.hourly?.time ?? [];
  const nowHour: string = (j.current?.time ?? "").slice(0, 13);
  let start = times.findIndex((t) => t.slice(0, 13) >= nowHour);
  if (start < 0) start = 0;
  const hourly: WeatherHour[] = [];
  for (let i = start; i < Math.min(start + hourlyHours, times.length); i++) {
    hourly.push({
      time: times[i]!,
      temp: Math.round(j.hourly.temperature_2m[i]),
      code: j.hourly.weather_code[i],
      isDay: j.hourly.is_day[i] === 1,
      precipProb: j.hourly.precipitation_probability?.[i],
    });
  }

  const data: WeatherResult = {
    units,
    place,
    current: {
      temp: Math.round(j.current.temperature_2m),
      code: j.current.weather_code,
      humidity: j.current.relative_humidity_2m,
      wind: Math.round(j.current.wind_speed_10m),
      isDay: j.current.is_day === 1,
    },
    hourly,
    daily: (j.daily.time as string[]).map((date, i) => ({
      date,
      code: j.daily.weather_code[i],
      tMax: Math.round(j.daily.temperature_2m_max[i]),
      tMin: Math.round(j.daily.temperature_2m_min[i]),
    })),
    fetchedAt: new Date().toISOString(),
  };

  cache.set(key, { at: Date.now(), data });
  return data;
}
