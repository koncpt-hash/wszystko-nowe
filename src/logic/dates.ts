// Daty otwarcia i „Nadchodzące” (SPEC: Filtry, KA-F3–F5).
//
// Źródło prawdy to pole `sort` ("YYYY-MM"), które cotygodniowy przegląd wypełnia zawsze,
// także gdy w opisie jest tylko rok. Dokładny dzień bierzemy z opisu (`date`) wyłącznie
// wtedy, gdy opis zawiera dokładnie jedną datę dd.mm.rrrr i zgadza się ona z `sort`:
// opisy w rodzaju „wniosek 14.08.2026, otwarcie do potwierdzenia” mają daty, które
// nie są datą otwarcia.
//
// Klucz daty to liczba rrrrmmdd. Nieznany dzień = 32, więc miejsce z samym miesiącem
// jest „nadchodzące” do końca tego miesiąca i w sortowaniu stoi po znanych dniach.

import type { Place } from "../supabase";

export type OpeningKey = number;

const UNKNOWN_DAY = 32;

function key(year: number, month: number, day: number): OpeningKey {
  return year * 10000 + month * 100 + day;
}

export function todayKey(now: Date): OpeningKey {
  return key(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

type DatedFields = Pick<Place, "sort" | "date">;

export function openingKey(place: DatedFields): OpeningKey | null {
  const m = /^(\d{4})-(\d{2})$/.exec(place.sort ?? "");
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const exact = [...(place.date ?? "").matchAll(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/g)];
    if (exact.length === 1) {
      const [, d, mo, y] = exact[0].map(Number);
      if (y === year && mo === month && d >= 1 && d <= 31) return key(year, month, d);
    }
    return key(year, month, UNKNOWN_DAY);
  }
  // Zapas na miejsca bez `sort` (KA-F5): sam rok w opisie = grudzień tego roku.
  const year = /\b(20\d{2})\b/.exec(place.date ?? "");
  if (year) return key(Number(year[1]), 12, UNKNOWN_DAY);
  return null;
}

/** Rok otwarcia dla filtra „Data otwarcia”. */
export function openingYear(place: DatedFields): number | null {
  const k = openingKey(place);
  return k === null ? null : Math.floor(k / 10000);
}

/**
 * Czy miejsce czeka na otwarcie: nie jest otwarte i data otwarcia jest dziś lub później.
 * Miejsca w budowie z datą z przeszłości (opóźnione) nie są nadchodzące, dopóki przegląd
 * nie poda nowej daty.
 */
export function isUpcoming(place: Place, today: OpeningKey): boolean {
  if (place.status === "open") return false;
  const k = openingKey(place);
  return k !== null && k >= today;
}

export const UPCOMING_LIMIT = 6;
