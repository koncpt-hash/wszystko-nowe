// Podpowiedzi wyszukiwarki, grupa „Miejsca” (SPEC: Wyszukiwarka, KA-S1, KA-S2, KA-S6, KA-S7).
// Grupa „Adresy i miejscowości” przychodzi z MapTiler i nie filtruje listy (krok 7).

import type { Place } from "../supabase";
import { inTab, type Tab } from "./filters";
import { comparePl, fold } from "./text";

export type Suggestion = {
  place: Place;
  /** Zakładka, w której miejsce leży, gdy jest inna niż bieżąca (np. „w Sfotografowanych”). */
  otherTab: Exclude<Tab, "all"> | null;
};

export const OTHER_TAB_HINT: Record<Exclude<Tab, "all">, string> = {
  todo: "w Do zrobienia",
  shot: "w Sfotografowanych",
};

export const NOTHING_FOUND = "Nic nie znaleziono";

/** Im mniejsza liczba, tym lepsze dopasowanie; null = brak dopasowania. */
function score(place: Place, q: string): number | null {
  const name = fold(place.name);
  if (name.startsWith(q)) return 0;
  if (name.split(/[\s,–-]+/).some((w) => w.startsWith(q))) return 1;
  if (name.includes(q)) return 2;
  if (fold(place.city).includes(q)) return 3;
  if (fold(place.note).includes(q)) return 4;
  return null;
}

/**
 * Pasujące miejsca: najpierw z bieżącej zakładki, potem z drugiej (z dopiskiem),
 * w każdej części od najlepszego dopasowania. Pusta lista = „Nic nie znaleziono”.
 */
export function searchSuggestions(places: Place[], query: string, tab: Tab, limit = 8): Suggestion[] {
  const q = fold(query);
  if (!q) return [];
  return places
    .map((place) => ({ place, s: score(place, q), here: inTab(place, tab) }))
    .filter((x): x is { place: Place; s: number; here: boolean } => x.s !== null)
    .sort((a, b) => Number(b.here) - Number(a.here) || a.s - b.s || comparePl(a.place.name, b.place.name))
    .slice(0, limit)
    .map(({ place, here }) => ({ place, otherTab: here ? null : place.shot ? "shot" : "todo" }));
}
