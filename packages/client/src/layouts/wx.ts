/* wx.ts — map Open-Meteo WMO weather codes to the calm layout's minimal icon
   vocabulary + a short Czech condition label. */

export type CalmWxCode =
  | "clear"
  | "clear-night"
  | "sun"
  | "partly"
  | "cloud"
  | "rain"
  | "snow"
  | "fog";

/** WMO code (+ day/night) → calm icon code. */
export function wmoToCalm(code: number, isDay: boolean): CalmWxCode {
  if (code === 0 || code === 1) return isDay ? "clear" : "clear-night";
  if (code === 2) return "partly";
  if (code === 3) return "cloud";
  if (code === 45 || code === 48) return "fog";
  if (code >= 71 && code <= 77) return "snow";
  if (code === 85 || code === 86) return "snow";
  // drizzle, rain, showers, freezing rain, thunderstorm — all read as rain in
  // this minimal set (no dedicated bolt glyph).
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if (code >= 95) return "rain";
  return "cloud";
}

/** Short Czech condition label for the calm icon code. */
export function czCondition(code: CalmWxCode): string {
  switch (code) {
    case "clear":
    case "clear-night":
    case "sun":
      return "Jasno";
    case "partly":
      return "Polojasno";
    case "cloud":
      return "Zataženo";
    case "rain":
      return "Déšť";
    case "snow":
      return "Sníh";
    case "fog":
      return "Mlha";
  }
}
