// Sortowanie listy (SPEC: Sortowanie listy, KA-O1–O6). Sortowanie nie jest filtrem:
// nie ma etykiety i „Wyczyść filtry” go nie zmienia.

import type { Place } from "../supabase";
import { openingKey, todayKey } from "./dates";
import type { Tab } from "./filters";
import { distanceKm, type LatLng } from "./geo";
import { comparePl } from "./text";

export type SortKey = "nearest" | "opening" | "recent" | "name" | "session";

export const SORT_LABEL: Record<SortKey, string> = {
  nearest: "Najbliżej mnie",
  opening: "Data otwarcia",
  recent: "Ostatnio dodane",
  name: "Nazwa A–Z",
  session: "Data sesji (najnowsze)",
};

export const UPCOMING_SORT_NOTE = "Nadchodzące sortują się po dacie";
export const NEEDS_LOCATION_NOTE = "włącz lokalizację";

export type SortContext = {
  now: Date;
  location: LatLng | null;
  /** Data ostatniej sesji zdjęciowej (rrrr-mm-dd) dla każdego sfotografowanego miejsca. */
  lastSession: Map<string, string>;
};

export function defaultSort(tab: Tab, hasLocation: boolean): SortKey {
  if (tab === "shot") return "session";
  return hasLocation ? "nearest" : "opening";
}

/** Sortowanie, które naprawdę obowiązuje: wybór użytkownika, o ile da się go teraz zastosować. */
export function effectiveSort(tab: Tab, chosen: SortKey | undefined, hasLocation: boolean, upcoming: boolean): SortKey {
  if (upcoming) return "opening";
  if (!chosen) return defaultSort(tab, hasLocation);
  if (chosen === "nearest" && !hasLocation) return defaultSort(tab, hasLocation);
  if (chosen === "session" && tab !== "shot") return defaultSort(tab, hasLocation);
  return chosen;
}

export type SortOption = { key: SortKey; label: string; disabled: boolean; note?: string };

/** Opcje w menu „Sortuj: … ▾”; całe menu jest nieaktywne przy „Nadchodzące” (KA-O6). */
export function sortMenu(tab: Tab, hasLocation: boolean, upcoming: boolean) {
  const keys: SortKey[] = ["nearest", "opening", "recent", "name"];
  if (tab === "shot") keys.push("session");
  const options: SortOption[] = keys.map((key) =>
    key === "nearest" && !hasLocation
      ? { key, label: SORT_LABEL[key], disabled: true, note: NEEDS_LOCATION_NOTE }
      : { key, label: SORT_LABEL[key], disabled: false },
  );
  return { options, disabled: upcoming, note: upcoming ? UPCOMING_SORT_NOTE : undefined };
}

const byName = (a: Place, b: Place) => comparePl(a.name, b.name);

export function sortPlaces(places: Place[], key: SortKey, ctx: SortContext): Place[] {
  const list = [...places];
  switch (key) {
    case "nearest": {
      const here = ctx.location;
      if (!here) return list.sort(byName);
      const d = new Map(list.map((p) => [p.id, distanceKm(here, p)]));
      return list.sort((a, b) => d.get(a.id)! - d.get(b.id)! || byName(a, b));
    }
    case "opening": {
      // Najpierw przyszłe od najbliższej, potem przeszłe od najświeższej, na końcu bez daty.
      const today = todayKey(ctx.now);
      const rank = (p: Place): [number, number] => {
        const k = openingKey(p);
        if (k === null) return [2, 0];
        return k >= today ? [0, k] : [1, -k];
      };
      return list.sort((a, b) => {
        const [ga, ka] = rank(a);
        const [gb, kb] = rank(b);
        return ga - gb || ka - kb || byName(a, b);
      });
    }
    case "recent":
      return list.sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? "") || byName(a, b));
    case "name":
      return list.sort(byName);
    case "session": {
      // Miejsca oznaczone przed wprowadzeniem sesji (bez daty) na końcu.
      const s = (p: Place) => ctx.lastSession.get(p.id) ?? "";
      return list.sort((a, b) => s(b).localeCompare(s(a)) || byName(a, b));
    }
  }
}
