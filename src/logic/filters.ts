// Zakładki, filtry, etykiety aktywnych filtrów i liczniki (SPEC: Układ ekranu, Widok startowy, Filtry).
//
// Kolejność przetwarzania: zakładka → grupy filtrów (w grupie „lub”, między grupami „i”)
// → wyszukiwanie → „Nadchodzące” (6 najbliższych w obrębie reszty) → sortowanie (sort.ts).

import type { Place, Route, Voivodeship } from "../supabase";
import { isUpcoming, openingKey, openingYear, todayKey, UPCOMING_LIMIT } from "./dates";
import { distanceToLineKm, parseRoutePoints, type LatLng } from "./geo";
import { categoryLabel, STATUS_LABEL, type Status } from "./labels";
import { capitalize, comparePl, fold } from "./text";

export type Tab = "todo" | "shot" | "all";
export const TABS: Tab[] = ["todo", "shot", "all"];
export const TAB_LABEL: Record<Tab, string> = { todo: "Planowane", shot: "Zrobione", all: "Wszystkie" };

export type Filters = {
  upcoming: boolean;
  years: number[];
  statuses: Status[];
  cats: string[];
  voivodeships: Voivodeship[];
  routes: string[];
  /** Zatwierdzone wyszukiwanie (etykieta „Szukaj: …”); null = brak. */
  search: string | null;
};

/** Promień filtra Trasy. Specyfikacja podaje 5/10/20/40 km dla trybu trasy; 10 km domyślnie (propozycja). */
export const ROUTE_RADII = [5, 10, 20, 40] as const;
export type RouteRadius = (typeof ROUTE_RADII)[number];

export const EMPTY_FILTERS: Filters = {
  upcoming: false,
  years: [],
  statuses: [],
  cats: [],
  voivodeships: [],
  routes: [],
  search: null,
};

/** Widok startowy: województwo z geolokalizacji, bez zgody mazowieckie (KA-W1, KA-W2). */
export const FALLBACK_VOIVODESHIP: Voivodeship = "mazowieckie";

export function initialFilters(located: Voivodeship | null): Filters {
  return { ...EMPTY_FILTERS, voivodeships: [located ?? FALLBACK_VOIVODESHIP] };
}

/** Wszystko, czego filtry potrzebują poza samymi miejscami. */
export type Context = {
  now: Date;
  routes: Route[];
  routeRadiusKm: RouteRadius;
};

export function inTab(place: Place, tab: Tab): boolean {
  if (tab === "todo") return !place.shot;
  if (tab === "shot") return place.shot;
  return true;
}

export function matchesSearch(place: Place, query: string): boolean {
  const q = fold(query);
  if (!q) return true;
  return [place.name, place.city, place.note].some((field) => fold(field).includes(q));
}

type Group = "years" | "statuses" | "cats" | "voivodeships" | "routes" | "search";

function routeLines(ctx: Context, ids: string[]): LatLng[][] {
  return ctx.routes.filter((r) => ids.includes(r.id)).map((r) => parseRoutePoints(r.points));
}

/** Czy miejsce spełnia grupy filtrów (bez zakładki i bez „Nadchodzące”); `skip` pomija jedną grupę. */
function matchesGroups(place: Place, f: Filters, lines: LatLng[][], ctx: Context, skip?: Group): boolean {
  if (skip !== "years" && f.years.length) {
    const y = openingYear(place);
    if (y === null || !f.years.includes(y)) return false;
  }
  if (skip !== "statuses" && f.statuses.length && !f.statuses.includes(place.status)) return false;
  if (skip !== "cats" && f.cats.length && !f.cats.includes(place.cat)) return false;
  if (skip !== "voivodeships" && f.voivodeships.length) {
    if (!place.voivodeship || !f.voivodeships.includes(place.voivodeship)) return false;
  }
  if (skip !== "routes" && f.routes.length) {
    if (!lines.some((line) => distanceToLineKm(place, line) <= ctx.routeRadiusKm)) return false;
  }
  if (skip !== "search" && f.search !== null && !matchesSearch(place, f.search)) return false;
  return true;
}

function byOpening(a: Place, b: Place): number {
  return (openingKey(a) ?? Infinity) - (openingKey(b) ?? Infinity) || comparePl(a.name, b.name);
}

/** Najbliższe otwarcia od dziś, od najbliższego; najwyżej `limit` (KA-F3, KA-F4). */
export function nextOpenings(places: Place[], now: Date, limit = UPCOMING_LIMIT): Place[] {
  const today = todayKey(now);
  return places.filter((p) => isUpcoming(p, today)).sort(byOpening).slice(0, limit);
}

/** Pasek „Nadchodzące”: zawsze globalne 6, niezależnie od zakładki i filtrów. */
export function upcomingBar(places: Place[], now: Date): Place[] {
  return nextOpenings(places, now);
}

/**
 * Miejsca widoczne w liście i na mapie, jeszcze nieposortowane, chyba że aktywne jest
 * „Nadchodzące”: wtedy wynik jest już ułożony po dacie otwarcia i obcięty do 6.
 */
export function visiblePlaces(places: Place[], tab: Tab, f: Filters, ctx: Context): Place[] {
  const lines = routeLines(ctx, f.routes);
  const matched = places.filter((p) => inTab(p, tab) && matchesGroups(p, f, lines, ctx));
  return f.upcoming ? nextOpenings(matched, ctx.now) : matched;
}

/** Licznik przy każdej zakładce: ile miejsc pokazałaby przy obecnych filtrach (propozycja). */
export function tabCounts(places: Place[], f: Filters, ctx: Context): Record<Tab, number> {
  return {
    todo: visiblePlaces(places, "todo", f, ctx).length,
    shot: visiblePlaces(places, "shot", f, ctx).length,
    all: visiblePlaces(places, "all", f, ctx).length,
  };
}

/** Licznik „6 z 109”: widoczne w zakładce / wszystkie miejsca w bazie (KA-F2, KA-S4). */
export function resultCount(places: Place[], tab: Tab, f: Filters, ctx: Context) {
  return { shown: visiblePlaces(places, tab, f, ctx).length, total: places.length };
}

/** Nagłówek „100/10 (10%)”: wszystkie / sfotografowane (odsetek), bez względu na filtry. */
/** Postęp do nagłówka: liczby i odsetek osobno, żeby pokazać je graficznie (pasek u dołu nagłówka, od 9.12.2026). */
export function headerProgress(places: Place[]): { total: number; shot: number; pct: number } {
  const total = places.length;
  const shot = places.filter((p) => p.shot).length;
  return { total, shot, pct: total ? Math.round((shot / total) * 100) : 0 };
}

export function headerStats(places: Place[]): string {
  const total = places.length;
  const shot = places.filter((p) => p.shot).length;
  const pct = total ? Math.round((shot / total) * 100) : 0;
  return `${total}/${shot} (${pct}%)`;
}

/**
 * Liczby przy opcjach filtrów: każda grupa liczona z pozostałymi wybranymi filtrami,
 * ale bez siebie samej, żeby było widać, co da dołożenie opcji (propozycja z wersji na telefon).
 * „Nadchodzące” liczy, ile nadchodzących otwarć zostaje (najwyżej 6).
 */
export function facetCounts(places: Place[], tab: Tab, f: Filters, ctx: Context) {
  const lines = routeLines(ctx, f.routes);
  const base = places.filter((p) => inTab(p, tab));
  const count = <K extends string | number>(skip: Group, keyOf: (p: Place) => K[]) => {
    const out = new Map<K, number>();
    for (const p of base) {
      if (!matchesGroups(p, f, lines, ctx, skip)) continue;
      for (const k of keyOf(p)) out.set(k, (out.get(k) ?? 0) + 1);
    }
    return out;
  };
  const allLines = ctx.routes.map((r) => [r.id, parseRoutePoints(r.points)] as const);
  return {
    upcoming: nextOpenings(base.filter((p) => matchesGroups(p, f, lines, ctx)), ctx.now).length,
    years: count("years", (p) => {
      const y = openingYear(p);
      return y === null ? [] : [y];
    }),
    statuses: count("statuses", (p) => [p.status]),
    cats: count("cats", (p) => [p.cat]),
    voivodeships: count("voivodeships", (p) => (p.voivodeship ? [p.voivodeship] : [])),
    routes: count("routes", (p) =>
      allLines.filter(([, line]) => distanceToLineKm(p, line) <= ctx.routeRadiusKm).map(([id]) => id),
    ),
  };
}

/** Lata otwarcia obecne w danych, rosnąco (opcje filtra po „Nadchodzące”). */
export function openingYears(places: Place[]): number[] {
  return [...new Set(places.map(openingYear).filter((y): y is number => y !== null))].sort((a, b) => a - b);
}

// ---------- Etykiety aktywnych filtrów ----------

export type Chip =
  | { kind: "upcoming"; label: string }
  | { kind: "year"; value: number; label: string }
  | { kind: "status"; value: Status; label: string }
  | { kind: "cat"; value: string; label: string }
  | { kind: "voivodeship"; value: Voivodeship; label: string }
  | { kind: "route"; value: string; label: string }
  | { kind: "search"; label: string };

/** Etykiety w kolejności grup panelu (Data otwarcia, Status, Typ, Lokalizacja, Trasy), wyszukiwanie na końcu. */
export function chips(f: Filters, routes: Route[]): Chip[] {
  const out: Chip[] = [];
  if (f.upcoming) out.push({ kind: "upcoming", label: "Nadchodzące" });
  f.years.forEach((value) => out.push({ kind: "year", value, label: String(value) }));
  f.statuses.forEach((value) => out.push({ kind: "status", value, label: capitalize(STATUS_LABEL[value]) }));
  f.cats.forEach((value) => out.push({ kind: "cat", value, label: categoryLabel(value) }));
  f.voivodeships.forEach((value) => out.push({ kind: "voivodeship", value, label: capitalize(value) }));
  f.routes.forEach((value) =>
    out.push({ kind: "route", value, label: routes.find((r) => r.id === value)?.name ?? value }),
  );
  if (f.search !== null) out.push({ kind: "search", label: `Szukaj: ${f.search}` });
  return out;
}

/** Krzyżyk na etykiecie: zdejmuje tylko ten jeden filtr (KA-F2, KA-S5). */
export function removeChip(f: Filters, chip: Chip): Filters {
  switch (chip.kind) {
    case "upcoming":
      return { ...f, upcoming: false };
    case "year":
      return { ...f, years: f.years.filter((v) => v !== chip.value) };
    case "status":
      return { ...f, statuses: f.statuses.filter((v) => v !== chip.value) };
    case "cat":
      return { ...f, cats: f.cats.filter((v) => v !== chip.value) };
    case "voivodeship":
      return { ...f, voivodeships: f.voivodeships.filter((v) => v !== chip.value) };
    case "route":
      return { ...f, routes: f.routes.filter((v) => v !== chip.value) };
    case "search":
      return { ...f, search: null };
  }
}

/** Liczba aktywnych filtrów dla przycisku „Filtry (n)” na telefonie (KA-T3). */
export function activeCount(f: Filters): number {
  return chips(f, []).length;
}
