/**
 * Birthday helpers: detect "today is X's birthday", phrase the celebration and
 * the Czech birthday song ("Hodně štěstí, zdraví") with correct gender + age.
 */
import type { Person } from "@glassick/shared";

export function ageWord(n: number): string {
  if (n === 1) return "rok";
  if (n >= 2 && n <= 4) return "roky";
  return "let";
}

/** Is `today` (ISO YYYY-MM-DD) this person's birthday? Returns their new age. */
export function birthdayToday(
  person: Person,
  today: string,
): { isBirthday: boolean; age: number } {
  if (!person.born) return { isBirthday: false, age: 0 };
  const age = Number(today.slice(0, 4)) - Number(person.born.slice(0, 4));
  return { isBirthday: person.born.slice(5, 10) === today.slice(5, 10), age };
}

export function celebrationText(voc: string, age: number): string {
  return `Všechno nejlepší k narozeninám, ${voc}! Je ti ${age} ${ageWord(age)}!`;
}

/** The Czech "Happy Birthday" lyrics, addressed in the vocative with gender. */
export function birthdaySong(voc: string, gender?: "m" | "f"): string {
  const mily = gender === "m" ? "milý" : "milá";
  return (
    `Hodně štěstí, zdraví, hodně štěstí, zdraví, ` +
    `hodně štěstí, ${mily} ${voc}, hodně štěstí, zdraví!`
  );
}

/** Is `today` (ISO) this person's name-day (svátek)? (nameday is MM-DD.) */
export function namedayToday(person: Person, today: string): boolean {
  if (!person.nameday) return false;
  return person.nameday.slice(-5) === today.slice(5, 10);
}

export function namedayText(voc: string): string {
  return `Všechno nejlepší k svátku, ${voc}!`;
}

export function namedaySay(voc: string): string {
  return `Všechno nejlepší k svátku, ${voc}! Ať se ti dnes daří.`;
}
