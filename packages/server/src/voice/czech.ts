/**
 * Czech vocative (5. pád) for addressing someone by name in a greeting.
 * Best-effort — for the family, set an explicit `vocative` in config/people.json
 * (it wins). Foreign / indeclinable names (René, Ronaldo) pass through.
 */
export function vocative(name: string): string {
  const n = (name ?? "").trim();
  if (!n) return n;

  // Indeclinable: ends in a vowel other than -a (Ronaldo, René…).
  if (/[eiouyáéíóúůý]$/i.test(n)) return n;

  // Feminine -a -> -o  (Pavla->Pavlo, máma->mámo, babička->babičko, Tereza->Terezo)
  if (/a$/i.test(n)) return n.slice(0, -1) + "o";

  // Masculine consonant endings:
  if (/el$/i.test(n)) return n.slice(0, -2) + "le"; // Pavel->Pavle, Karel->Karle
  if (/(š|č|ž|ř|c|j|ď|ť|ň)$/i.test(n)) return n + "i"; // Tomáš->Tomáši
  if (/r$/i.test(n)) return n.slice(0, -1) + "ře"; // Petr->Petře
  if (/ch$/i.test(n) || /[kgh]$/i.test(n)) return n + "u"; // Marek->Marku
  if (/[bcdflmnpqstvwxz]$/i.test(n)) return n + "e"; // Jan->Jane, David->Davide

  return n;
}
