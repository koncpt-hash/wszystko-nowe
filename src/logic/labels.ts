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

// Typy miejsc (SPEC: Typy miejsc): nazwa i ikona z tabeli categories, zarządzane w aplikacji.
// Rejestr ustawia useAtlasData przy każdym renderze; bez tabeli (przed migracją) działają nazwy zapasowe.
export type Category = { id: string; label: string; icon: string };

const FALLBACK_LABEL: Record<string, string> = {
  datacenter: "data center",
  park: "park handlowy",
};

let defs = new Map<string, Category>();

export function setCategoryDefs(list: Category[]) {
  defs = new Map(list.map((c) => [c.id, c]));
}

export function categoryLabel(cat: string): string {
  return defs.get(cat)?.label ?? FALLBACK_LABEL[cat] ?? cat;
}

/** Nazwa ikony typu; domyślnie ikona o nazwie pola cat (tak było przed tabelą typów). */
export function categoryIcon(cat: string): string {
  return defs.get(cat)?.icon ?? cat;
}

/** Czy typ jest na Twojej liście. Bez listy (przed migracją) każdy typ jest „znany”. */
export function isKnownCategory(cat: string): boolean {
  return defs.size === 0 || defs.has(cat);
}

/** Typy z danych, gdy w bazie nie ma jeszcze tabeli categories. */
export function derivedCategories(places: Place[]): Category[] {
  return [...new Set(places.map((p) => p.cat))].map((id) => ({ id, label: FALLBACK_LABEL[id] ?? id, icon: id }));
}

/** Identyfikator nowego typu z nazwy: „Centrum danych” → „centrum-danych”. */
export function categoryId(label: string): string {
  return label.trim().toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Ikony do wyboru dla typu: obecne ikony typów i dodatkowe z Phosphor (src/icons.ts). */
export const CATEGORY_ICONS = [
  "sklep", "park", "salon", "market", "hotel", "osiedle", "dom", "wiezowiec", "pustostan",
  "kultura", "kino", "muzyka", "sztuka", "biblioteka", "uczelnia", "sport", "silownia", "basen", "outdoor", "przestrzen", "drzewo", "las", "gory",
  "dworzec", "stacja", "transport", "lotnisko", "port", "garaz", "rower",
  "infrastruktura", "logistyka", "fabryka", "dzwig", "datacenter", "energia", "elektrownia",
  "kosciol", "szpital", "zdrowie", "restauracja", "kawiarnia", "latarnia",
];

export function sortCategories(list: Category[]): Category[] {
  return [...list].sort((a, b) => comparePl(a.label, b.label));
}

/** Kategorie obecne w danych, alfabetycznie według nazwy wyświetlanej (SPEC: Filtry, Typ). */
export function categories(places: Place[]): string[] {
  return [...new Set(places.map((p) => p.cat))].sort((a, b) => comparePl(categoryLabel(a), categoryLabel(b)));
}
