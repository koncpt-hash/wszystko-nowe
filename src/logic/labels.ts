// Polskie nazwy wyświetlane w filtrach, etykietach i kartach.

import type { Place } from "../supabase";
import { comparePl } from "./text";

export type Status = Place["status"];

export const STATUSES: Status[] = ["open", "build", "plan"];

export const STATUS_LABEL: Record<Status, string> = {
  open: "otwarte",
  build: "w budowie",
  plan: "zapowiedziane",
};

// Kategorie w bazie są krótkimi słowami; tu tylko te, które w interfejsie brzmią inaczej.
const CATEGORY_LABEL: Record<string, string> = {
  datacenter: "data center",
  park: "park handlowy",
};

export function categoryLabel(cat: string): string {
  return CATEGORY_LABEL[cat] ?? cat;
}

/** Kategorie obecne w danych, alfabetycznie według nazwy wyświetlanej (SPEC: Filtry, Typ). */
export function categories(places: Place[]): string[] {
  return [...new Set(places.map((p) => p.cat))].sort((a, b) => comparePl(categoryLabel(a), categoryLabel(b)));
}
