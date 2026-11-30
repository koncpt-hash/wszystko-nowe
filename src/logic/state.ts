// Stan widoku: zakładka, filtry i sortowanie. Jeden reduktor dla desktopu i telefonu,
// żeby zakładka i filtry były wspólne dla listy i mapy (KA-T1).

import type { Place, Voivodeship } from "../supabase";
import { EMPTY_FILTERS, initialFilters, removeChip, type Chip, type Filters, type Tab } from "./filters";
import type { Status } from "./labels";
import type { SortKey } from "./sort";

export type AtlasState = {
  tab: Tab;
  filters: Filters;
  /** Sortowanie wybrane w danej zakładce; zostaje do końca sesji (propozycja). */
  sortByTab: Partial<Record<Tab, SortKey>>;
};

export type Action =
  | { type: "setTab"; tab: Tab }
  | { type: "toggleUpcoming" }
  | { type: "toggleYear"; value: number }
  | { type: "toggleStatus"; value: Status }
  | { type: "toggleCat"; value: string }
  | { type: "toggleVoivodeship"; value: Voivodeship }
  | { type: "toggleRoute"; value: string }
  | { type: "removeChip"; chip: Chip }
  | { type: "setSearch"; query: string | null }
  | { type: "clearFilters" }
  | { type: "setSort"; sort: SortKey }
  | { type: "pickSuggestion"; place: Place }
  | { type: "replaceFilters"; filters: Filters };

/** Start: zakładka „Do zrobienia” z filtrem województwa (KA-W1, KA-W2). */
export function initialState(located: Voivodeship | null): AtlasState {
  return { tab: "todo", filters: initialFilters(located), sortByTab: {} };
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export function reducer(state: AtlasState, action: Action): AtlasState {
  const f = state.filters;
  const withFilters = (filters: Filters): AtlasState => ({ ...state, filters });
  switch (action.type) {
    case "setTab":
      return { ...state, tab: action.tab };
    case "toggleUpcoming":
      return withFilters({ ...f, upcoming: !f.upcoming });
    case "toggleYear":
      return withFilters({ ...f, years: toggle(f.years, action.value) });
    case "toggleStatus":
      return withFilters({ ...f, statuses: toggle(f.statuses, action.value) });
    case "toggleCat":
      return withFilters({ ...f, cats: toggle(f.cats, action.value) });
    case "toggleVoivodeship":
      return withFilters({ ...f, voivodeships: toggle(f.voivodeships, action.value) });
    case "toggleRoute":
      return withFilters({ ...f, routes: toggle(f.routes, action.value) });
    case "removeChip":
      return withFilters(removeChip(f, action.chip));
    case "setSearch": {
      // Wyczyszczenie pola zdejmuje wyszukiwanie, reszta filtrów zostaje (KA-S5).
      const q = action.query?.trim() ?? "";
      return withFilters({ ...f, search: q ? q : null });
    }
    case "clearFilters":
      // Zdejmuje wszystko z panelu, łącznie z domyślnym województwem i wyszukiwaniem;
      // zakładka i sortowanie zostają (KA-W3, KA-F1, KA-O5).
      return withFilters(EMPTY_FILTERS);
    case "setSort":
      // Przy „Nadchodzące” wybór jest nieaktywny (KA-O6).
      if (f.upcoming) return state;
      return { ...state, sortByTab: { ...state.sortByTab, [state.tab]: action.sort } };
    case "pickSuggestion": {
      // Miejsce z innej zakładki: przełącz na tę zakładkę; modal otwiera interfejs (KA-S7).
      const p = action.place;
      const fits = state.tab === "all" || (state.tab === "shot") === p.shot;
      return fits ? state : { ...state, tab: p.shot ? "shot" : "todo" };
    }
    case "replaceFilters":
      // Warstwa filtrów na telefonie edytuje kopię i zatwierdza ją przyciskiem „Pokaż X wyników” (KA-T2).
      return withFilters(action.filters);
  }
}
