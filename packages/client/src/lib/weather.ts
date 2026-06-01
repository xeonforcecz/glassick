/** Map a WMO weather code to a WeatherIcon name + short label. */
export function wmo(code: number, isDay: boolean): { icon: string; text: string } {
  const clear = isDay ? "clear-day" : "clear-night";
  const partly = isDay ? "partly-day" : "partly-night";
  const tbl: Record<number, [string, string]> = {
    0: [clear, "Clear"],
    1: [clear, "Mostly clear"],
    2: [partly, "Partly cloudy"],
    3: ["cloudy", "Overcast"],
    45: ["fog", "Fog"],
    48: ["fog", "Rime fog"],
    51: ["drizzle", "Light drizzle"],
    53: ["drizzle", "Drizzle"],
    55: ["rain", "Heavy drizzle"],
    61: ["rain", "Light rain"],
    63: ["rain", "Rain"],
    65: ["rain", "Heavy rain"],
    66: ["sleet", "Freezing rain"],
    67: ["sleet", "Freezing rain"],
    71: ["snow", "Light snow"],
    73: ["snow", "Snow"],
    75: ["snow", "Heavy snow"],
    77: ["snow", "Snow grains"],
    80: ["rain", "Showers"],
    81: ["rain", "Showers"],
    82: ["thunder", "Violent showers"],
    85: ["snow", "Snow showers"],
    86: ["snow", "Snow showers"],
    95: ["thunder", "Thunderstorm"],
    96: ["thunder", "Thunderstorm"],
    99: ["thunder", "Thunderstorm"],
  };
  const hit = tbl[code];
  return hit ? { icon: hit[0], text: hit[1] } : { icon: clear, text: "" };
}
