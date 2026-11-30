// Testy logiki według kryteriów akceptacji z docs/SPEC.md (nazwy testów = numery KA).

import { describe, expect, it } from "vitest";
import type { Place, Route } from "../supabase";
import backup from "../../backup/places.json";
import { openingKey, todayKey } from "./dates";
import {
  activeCount, chips, EMPTY_FILTERS, facetCounts, headerStats, initialFilters, resultCount,
  tabCounts, upcomingBar, visiblePlaces, type Context, type Filters,
} from "./filters";
import { distanceToLineKm, formatDistance } from "./geo";
import { searchSuggestions, OTHER_TAB_HINT } from "./search";
import { effectiveSort, sortMenu, sortPlaces, UPCOMING_SORT_NOTE, type SortContext } from "./sort";
import { initialState, reducer } from "./state";
import { fold } from "./text";

const NOW = new Date(2026, 10, 30, 12); // 30.11.2026
const WARSAW = { lat: 52.2297, lng: 21.0122 };

let seq = 0;
function place(over: Partial<Place> = {}): Place {
  seq += 1;
  return {
    id: `p${seq}`, name: `Miejsce ${seq}`, city: "Warszawa", region: "pl", cat: "sklep", status: "open",
    date: null, sort: "2025-01", lat: 52.23, lng: 21.01, approx: false, note: null, src: null, build: null,
    shot: false, updated: null, voivodeship: "mazowieckie", location_manual: false,
    created_at: "2026-11-01T00:00:00Z", ...over,
  };
}

const ctx: Context = { now: NOW, routes: [], routeRadiusKm: 10 };
const sctx = (over: Partial<SortContext> = {}): SortContext => ({ now: NOW, location: null, lastSession: new Map(), ...over });
const F = (over: Partial<Filters> = {}): Filters => ({ ...EMPTY_FILTERS, ...over });

// ---------------------------------------------------------------- daty

describe("daty otwarcia", () => {
  it("dzień z opisu, gdy zgadza się z polem sort", () => {
    expect(openingKey({ sort: "2026-12", date: "otwarcie 3.12.2026" })).toBe(20261203);
  });
  it("data w opisie, która nie jest datą otwarcia, jest ignorowana", () => {
    expect(openingKey({ sort: "2027-06", date: "wniosek o pozwolenie na budowę 14.08.2026" })).toBe(20270632);
  });
  it("dwie daty w opisie: tylko miesiąc", () => {
    expect(openingKey({ sort: "2027-11", date: "pawilon od 30.09.2026, całość 15.11.2027" })).toBe(20271132);
  });
  it("KA-F5: sam rok bez pola sort = grudzień, bez daty = pominięte", () => {
    expect(openingKey({ sort: null, date: "2027" })).toBe(20271232);
    expect(openingKey({ sort: null, date: "w budowie" })).toBeNull();
    const ps = [place({ status: "plan", sort: null, date: "2027" }), place({ status: "plan", sort: null, date: "—" })];
    expect(upcomingBar(ps, NOW).map((p) => p.id)).toEqual([ps[0].id]);
  });
  it("dzisiejszy klucz", () => expect(todayKey(NOW)).toBe(20261130));
});

describe("Nadchodzące", () => {
  it("otwarte i opóźnione nie są nadchodzące; bieżący miesiąc bez dnia jest", () => {
    const open = place({ status: "open", sort: "2026-12" });
    const late = place({ status: "build", sort: "2026-10" });
    const thisMonth = place({ status: "build", sort: "2026-11", date: "koniec listopada 2026" });
    const pastDay = place({ status: "build", sort: "2026-11", date: "otwarcie 12.11.2026" });
    expect(upcomingBar([open, late, thisMonth, pastDay], NOW)).toEqual([thisMonth]);
  });

  it("pasek na prawdziwej kopii bazy: 6 miejsc, od najbliższego", () => {
    const bar = upcomingBar(backup as unknown as Place[], NOW);
    expect(bar).toHaveLength(6);
    const keys = bar.map((p) => openingKey(p)!);
    expect([...keys].sort((a, b) => a - b)).toEqual(keys);
    expect(keys[0]).toBeGreaterThanOrEqual(20261130);
    expect(bar.every((p) => p.status !== "open")).toBe(true);
  });
});

// ---------------------------------------------------------------- widok startowy

describe("widok startowy", () => {
  it("KA-W1: start z lokalizacją = Do zrobienia + województwo", () => {
    const s = initialState("zachodniopomorskie");
    expect(s.tab).toBe("todo");
    expect(chips(s.filters, []).map((c) => c.label)).toEqual(["Zachodniopomorskie"]);
  });
  it("KA-W2: bez lokalizacji = mazowieckie", () => {
    expect(chips(initialState(null).filters, []).map((c) => c.label)).toEqual(["Mazowieckie"]);
  });
  it("KA-W3: Wyczyść filtry zdejmuje domyślne województwo i pokazuje całą Polskę", () => {
    const ps = [place({ voivodeship: "mazowieckie" }), place({ voivodeship: "pomorskie" })];
    const s = reducer(initialState(null), { type: "clearFilters" });
    expect(chips(s.filters, [])).toEqual([]);
    expect(visiblePlaces(ps, s.tab, s.filters, ctx)).toHaveLength(2);
  });
  it("KA-W4: pasek Nadchodzące nie zależy od filtrów", () => {
    const far = place({ status: "plan", sort: "2027-01", voivodeship: "pomorskie" });
    expect(upcomingBar([far], NOW)).toEqual([far]);
    expect(visiblePlaces([far], "todo", initialFilters("mazowieckie"), ctx)).toEqual([]);
  });
});

// ---------------------------------------------------------------- filtry

describe("filtry", () => {
  it("KA-F1: Wyczyść filtry nie zmienia zakładki", () => {
    let s = reducer(initialState(null), { type: "setTab", tab: "shot" });
    s = reducer(s, { type: "toggleStatus", value: "open" });
    s = reducer(s, { type: "toggleCat", value: "hotel" });
    s = reducer(s, { type: "clearFilters" });
    expect(s.tab).toBe("shot");
    expect(s.filters).toEqual(EMPTY_FILTERS);
  });

  it("KA-F2: krzyżyk na jednej etykiecie zdejmuje tylko ten filtr", () => {
    const ps = [
      place({ cat: "datacenter", voivodeship: "mazowieckie" }),
      place({ cat: "hotel", voivodeship: "mazowieckie" }),
      place({ cat: "datacenter", voivodeship: "pomorskie" }),
    ];
    let s = reducer(initialState("mazowieckie"), { type: "toggleCat", value: "datacenter" });
    expect(resultCount(ps, s.tab, s.filters, ctx)).toEqual({ shown: 1, total: 3 });
    const dc = chips(s.filters, []).find((c) => c.label === "data center")!;
    s = reducer(s, { type: "removeChip", chip: dc });
    expect(chips(s.filters, []).map((c) => c.label)).toEqual(["Mazowieckie"]);
    expect(resultCount(ps, s.tab, s.filters, ctx)).toEqual({ shown: 2, total: 3 });
  });

  it("KA-F3: Nadchodzące + Typ = najwyżej 6 z tej kategorii, od najbliższego; pasek globalny", () => {
    const dcs = [8, 3, 5, 1, 7, 2, 4, 6].map((m) => place({ cat: "datacenter", status: "build", sort: `2027-0${m}` }));
    const hotel = place({ cat: "hotel", status: "build", sort: "2026-12" });
    const all = [...dcs, hotel];
    const list = visiblePlaces(all, "todo", F({ upcoming: true, cats: ["datacenter"] }), ctx);
    expect(list.map((p) => p.sort)).toEqual(["2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06"]);
    expect(upcomingBar(all, NOW)[0]).toBe(hotel);
  });

  it("KA-F4: mniej niż 6 wyników to po prostu mniej", () => {
    const ps = [place({ status: "plan", sort: "2027-01" }), place({ status: "plan", sort: "2027-02" }), place()];
    expect(visiblePlaces(ps, "todo", F({ upcoming: true }), ctx)).toHaveLength(2);
  });

  it("KA-F6: brak wyników = pusta lista", () => {
    expect(visiblePlaces([place()], "todo", F({ cats: ["hotel"] }), ctx)).toEqual([]);
  });

  it("w grupie „lub”, między grupami „i”", () => {
    const a = place({ status: "open", cat: "hotel" });
    const b = place({ status: "build", cat: "hotel" });
    const c = place({ status: "build", cat: "sklep" });
    const f = F({ statuses: ["open", "build"], cats: ["hotel"] });
    expect(visiblePlaces([a, b, c], "all", f, ctx)).toEqual([a, b]);
  });

  it("filtr roku otwarcia", () => {
    const a = place({ sort: "2026-03" });
    const b = place({ sort: "2027-03" });
    expect(visiblePlaces([a, b], "all", F({ years: [2027] }), ctx)).toEqual([b]);
  });

  it("filtr trasy: miejsca w promieniu od zapisanej trasy", () => {
    const route: Route = { id: "s7", name: "S7", via: null, order: 0, points: "52.23,21.01;53.0,20.9" };
    const near = place({ lat: 52.6, lng: 21.0 });
    const far = place({ lat: 52.6, lng: 22.0 });
    const rctx = { ...ctx, routes: [route] };
    expect(visiblePlaces([near, far], "all", F({ routes: ["s7"] }), rctx)).toEqual([near]);
    expect(chips(F({ routes: ["s7"] }), [route]).map((c) => c.label)).toEqual(["S7"]);
  });

  it("liczby przy opcjach uwzględniają pozostałe filtry (Hotel (4) → po województwie mniej)", () => {
    const ps = [
      ...[1, 2, 3].map(() => place({ cat: "hotel", voivodeship: "pomorskie" })),
      place({ cat: "hotel", voivodeship: "mazowieckie" }),
    ];
    expect(facetCounts(ps, "all", EMPTY_FILTERS, ctx).cats.get("hotel")).toBe(4);
    const f = F({ voivodeships: ["mazowieckie"] });
    expect(facetCounts(ps, "all", f, ctx).cats.get("hotel")).toBe(1);
    // grupa nie zawęża samej siebie: widać, ile da dołożenie innego województwa
    expect(facetCounts(ps, "all", f, ctx).voivodeships.get("pomorskie")).toBe(3);
  });

  it("KA-T3: licznik przy przycisku Filtry", () => {
    expect(activeCount(F({ voivodeships: ["mazowieckie"], statuses: ["build"] }))).toBe(2);
  });
});

describe("zakładki i nagłówek", () => {
  const ps = [place({ shot: true }), place(), place(), place({ shot: true, voivodeship: "pomorskie" })];
  it("liczniki zakładek przy obecnych filtrach", () => {
    expect(tabCounts(ps, EMPTY_FILTERS, ctx)).toEqual({ todo: 2, shot: 2, all: 4 });
    expect(tabCounts(ps, F({ voivodeships: ["mazowieckie"] }), ctx)).toEqual({ todo: 2, shot: 1, all: 3 });
  });
  it("nagłówek 100/10 (10%)", () => {
    const hundred = Array.from({ length: 100 }, (_, i) => place({ shot: i < 10 }));
    expect(headerStats(hundred)).toBe("100/10 (10%)");
  });
  it("KA-T1: zakładka jest w stanie wspólnym, nie w widoku", () => {
    const s = reducer(initialState(null), { type: "setTab", tab: "shot" });
    expect(visiblePlaces(ps, s.tab, EMPTY_FILTERS, ctx).every((p) => p.shot)).toBe(true);
  });
});

// ---------------------------------------------------------------- wyszukiwarka

describe("wyszukiwarka", () => {
  const dinoA = place({ name: "Dino Garwolin", voivodeship: "mazowieckie" });
  const dinoB = place({ name: "Dino Słupsk", voivodeship: "pomorskie" });
  const lochow = place({ name: "Dworzec", city: "Łochów" });
  const atman = place({ name: "Biurowiec", note: "Inwestor: Atman" });
  const ps = [dinoA, dinoB, lochow, atman];

  it("KA-S1: wyszukiwanie miejsca i etykieta „Szukaj: dino”", () => {
    expect(searchSuggestions(ps, "dino", "todo").map((s) => s.place)).toEqual([dinoA, dinoB]);
    const s = reducer({ ...initialState(null), filters: EMPTY_FILTERS }, { type: "setSearch", query: "dino" });
    expect(chips(s.filters, []).map((c) => c.label)).toEqual(["Szukaj: dino"]);
    expect(visiblePlaces(ps, "todo", s.filters, ctx)).toEqual([dinoA, dinoB]);
  });

  it("KA-S2: polskie znaki i wielkość liter są ignorowane", () => {
    expect(fold("Łochów")).toBe("lochow");
    expect(searchSuggestions(ps, "lochow", "todo").map((s) => s.place)).toEqual([lochow]);
    expect(searchSuggestions(ps, "ŁOCHÓW", "todo").map((s) => s.place)).toEqual([lochow]);
  });

  it("szuka też w notatce", () => {
    expect(searchSuggestions(ps, "atman", "todo").map((s) => s.place)).toEqual([atman]);
  });

  it("KA-S4: wyszukiwanie razem z filtrami", () => {
    const f = F({ voivodeships: ["mazowieckie"], search: "dino" });
    expect(resultCount(ps, "todo", f, ctx)).toEqual({ shown: 1, total: 4 });
  });

  it("KA-S5: czyszczenie wyszukiwania zostawia pozostałe filtry", () => {
    let s = reducer({ ...initialState("mazowieckie") }, { type: "setSearch", query: "dino" });
    s = reducer(s, { type: "setSearch", query: "" });
    expect(s.filters).toEqual(initialFilters("mazowieckie"));
    s = reducer(s, { type: "setSearch", query: "dino" });
    const chip = chips(s.filters, []).find((c) => c.kind === "search")!;
    expect(reducer(s, { type: "removeChip", chip }).filters).toEqual(initialFilters("mazowieckie"));
  });

  it("Wyczyść filtry zdejmuje też wyszukiwanie", () => {
    const s = reducer(reducer(initialState(null), { type: "setSearch", query: "dino" }), { type: "clearFilters" });
    expect(s.filters.search).toBeNull();
  });

  it("KA-S6: brak wyników = pusta lista", () => {
    expect(searchSuggestions(ps, "xyzzy", "todo")).toEqual([]);
  });

  it("KA-S7: miejsce z innej zakładki ma dopisek, a jego wybór przełącza zakładkę", () => {
    const shot = place({ name: "Dino Łomża", shot: true });
    const [sug] = searchSuggestions([shot], "dino lomza", "todo");
    expect(sug.otherTab).toBe("shot");
    expect(OTHER_TAB_HINT[sug.otherTab!]).toBe("w Sfotografowanych");
    expect(reducer(initialState(null), { type: "pickSuggestion", place: shot }).tab).toBe("shot");
  });

  it("najpierw bieżąca zakładka, potem dopasowanie nazwy przed miastem", () => {
    const inCity = place({ name: "Stacja", city: "Dinowo" });
    const other = place({ name: "Dino Kraków", shot: true });
    const res = searchSuggestions([inCity, other, dinoA], "dino", "todo").map((s) => s.place);
    expect(res).toEqual([dinoA, inCity, other]);
  });
});

// ---------------------------------------------------------------- sortowanie

describe("sortowanie", () => {
  it("KA-O1: z lokalizacją domyślnie Najbliżej mnie", () => {
    expect(effectiveSort("todo", undefined, true, false)).toBe("nearest");
    expect(effectiveSort("all", undefined, true, false)).toBe("nearest");
    const near = place({ lat: 52.24, lng: 21.0 });
    const far = place({ lat: 54.35, lng: 18.65 });
    expect(sortPlaces([far, near], "nearest", sctx({ location: WARSAW }))).toEqual([near, far]);
  });

  it("KA-O2: bez lokalizacji Data otwarcia, a Najbliżej mnie z dopiskiem", () => {
    expect(effectiveSort("todo", undefined, false, false)).toBe("opening");
    expect(effectiveSort("todo", "nearest", false, false)).toBe("opening");
    const nearest = sortMenu("todo", false, false).options.find((o) => o.key === "nearest")!;
    expect(nearest).toMatchObject({ disabled: true, note: "włącz lokalizację" });
  });

  it("KA-O3: Sfotografowane domyślnie po dacie sesji, od najnowszej", () => {
    expect(effectiveSort("shot", undefined, true, false)).toBe("session");
    const a = place({ shot: true });
    const b = place({ shot: true });
    const legacy = place({ shot: true });
    const lastSession = new Map([[a.id, "2026-05-01"], [b.id, "2026-11-20"]]);
    expect(sortPlaces([a, legacy, b], "session", sctx({ lastSession }))).toEqual([b, a, legacy]);
    expect(sortMenu("todo", true, false).options.some((o) => o.key === "session")).toBe(false);
  });

  it("KA-O4: Ostatnio dodane na górze", () => {
    const old = place({ created_at: "2026-11-01T00:00:00Z" });
    const mon = [1, 2, 3].map((i) => place({ created_at: `2026-11-30T0${i}:00:00Z` }));
    expect(sortPlaces([old, ...mon], "recent", sctx()).slice(0, 3)).toEqual([...mon].reverse());
  });

  it("KA-O5: Wyczyść filtry nie zmienia sortowania", () => {
    let s = reducer(initialState(null), { type: "setSort", sort: "name" });
    s = reducer(s, { type: "toggleCat", value: "hotel" });
    s = reducer(s, { type: "clearFilters" });
    expect(s.sortByTab.todo).toBe("name");
  });

  it("KA-O6: przy Nadchodzące sortowanie po dacie i wybór nieaktywny", () => {
    expect(effectiveSort("todo", "name", true, true)).toBe("opening");
    expect(sortMenu("todo", true, true)).toMatchObject({ disabled: true, note: UPCOMING_SORT_NOTE });
    const s = reducer(reducer(initialState(null), { type: "toggleUpcoming" }), { type: "setSort", sort: "name" });
    expect(s.sortByTab.todo).toBeUndefined();
  });

  it("sortowanie zapamiętane osobno dla każdej zakładki", () => {
    let s = reducer(initialState(null), { type: "setSort", sort: "name" });
    s = reducer(s, { type: "setTab", tab: "shot" });
    expect(effectiveSort(s.tab, s.sortByTab[s.tab], true, false)).toBe("session");
    s = reducer(s, { type: "setTab", tab: "todo" });
    expect(effectiveSort(s.tab, s.sortByTab[s.tab], true, false)).toBe("name");
  });

  it("Data otwarcia: przyszłe od najbliższej, potem przeszłe od najświeższej, bez daty na końcu", () => {
    const next = place({ status: "build", sort: "2026-12" });
    const later = place({ status: "plan", sort: "2028-01" });
    const recentPast = place({ sort: "2026-10" });
    const oldPast = place({ sort: "2021-01" });
    const none = place({ sort: null, date: null });
    expect(sortPlaces([none, oldPast, later, recentPast, next], "opening", sctx())).toEqual([
      next, later, recentPast, oldPast, none,
    ]);
  });

  it("Nazwa A–Z z polskimi znakami", () => {
    const names = ["Łódź Fabryczna", "Lublin", "Śródmieście", "Sopot", "Zakopane"].map((name) => place({ name }));
    expect(sortPlaces(names, "name", sctx()).map((p) => p.name)).toEqual([
      "Lublin", "Łódź Fabryczna", "Sopot", "Śródmieście", "Zakopane",
    ]);
  });
});

describe("geometria", () => {
  it("odległość od trasy", () => {
    const line = [{ lat: 52, lng: 21 }, { lat: 53, lng: 21 }];
    expect(distanceToLineKm({ lat: 52.5, lng: 21 }, line)).toBeLessThan(0.01);
    expect(distanceToLineKm({ lat: 52.5, lng: 21.1 }, line)).toBeCloseTo(6.77, 1);
  });
  it("format odległości", () => {
    expect(formatDistance(0.853)).toBe("850 m");
    expect(formatDistance(3.42)).toBe("3,4 km");
    expect(formatDistance(34.4)).toBe("34 km");
  });
});
