// Korekta lokalizacji (SPEC: Korekta lokalizacji): współrzędne wklejone jako tekst albo link z Google Maps.
// Rozpoznaje: „52.2297, 21.0122”, polski przecinek dziesiętny „52,2297 21,0122”, stopnie z N/E
// („52°13'47.0"N 21°00'44.0"E”, „52.2297° N, 21.0122° E”) i linki Google Maps / Apple Mapy
// (!3d…!4d…, ?q=, ?query=, ?ll=, @lat,lng). Odwrócona kolejność (lng, lat) jest poprawiana.

import type { LatLng } from "./geo";

export type ParsedCoords =
  | { ok: true; lat: number; lng: number }
  | { ok: false; reason: "empty" | "short-link" | "unreadable" | "outside" };

/** Polska z marginesem: punkt poza tym prostokątem to prawie na pewno pomyłka. */
const PL = { s: 48.9, n: 55.0, w: 14.0, e: 24.2 };
const inPL = (lat: number, lng: number) => lat >= PL.s && lat <= PL.n && lng >= PL.w && lng <= PL.e;

const num = (s: string) => Number(s.replace(",", "."));

function decide(a: number, b: number): ParsedCoords {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return { ok: false, reason: "unreadable" };
  if (inPL(a, b)) return { ok: true, lat: a, lng: b };
  if (inPL(b, a)) return { ok: true, lat: b, lng: a };
  return { ok: false, reason: "outside" };
}

export function parseCoords(input: string): ParsedCoords {
  let text = input.trim();
  if (!text) return { ok: false, reason: "empty" };
  // Krótki link to przekierowanie; przeglądarka nie odczyta celu bez serwera.
  if (/maps\.app\.goo\.gl|goo\.gl\/maps/i.test(text)) return { ok: false, reason: "short-link" };
  try { text = decodeURIComponent(text); } catch { /* zostaje jak jest */ }

  const D = String.raw`-?\d{1,3}(?:\.\d+)?`;
  // Link: najpierw punkt samego miejsca (!3d!4d), potem parametry, na końcu środek widoku mapy (@).
  const linkPatterns = [
    new RegExp(String.raw`!3d(${D})!4d(${D})`),
    new RegExp(String.raw`[?&](?:q|query|ll|destination|daddr|center|sll)=(${D})\s*,\s*(${D})`),
    new RegExp(String.raw`@(${D}),(${D})`),
  ];
  for (const re of linkPatterns) {
    const m = text.match(re);
    if (m) return decide(Number(m[1]), Number(m[2]));
  }

  // Stopnie, minuty, sekundy z półkulą.
  const dms = text.match(/(\d{1,3})\s*°\s*(\d{1,2})\s*['′]\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:["″]|'')?\s*([NS])[\s,;]*(\d{1,3})\s*°\s*(\d{1,2})\s*['′]\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:["″]|'')?\s*([EW])/i);
  if (dms) {
    const v = (d: string, m: string, s: string, h: string) => (num(d) + num(m) / 60 + num(s) / 3600) * (/[SW]/i.test(h) ? -1 : 1);
    return decide(v(dms[1], dms[2], dms[3], dms[4]), v(dms[5], dms[6], dms[7], dms[8]));
  }
  // Stopnie dziesiętne z półkulą.
  const hemi = text.match(/(\d{1,3}(?:[.,]\d+)?)\s*°?\s*([NS])[\s,;]+(\d{1,3}(?:[.,]\d+)?)\s*°?\s*([EW])/i);
  if (hemi) {
    return decide(num(hemi[1]) * (/S/i.test(hemi[2]) ? -1 : 1), num(hemi[3]) * (/W/i.test(hemi[4]) ? -1 : 1));
  }

  // Dwie liczby dziesiętne (kropka albo przecinek), rozdzielone przecinkiem, średnikiem albo spacją.
  const plain = text.match(/^\(?\s*(-?\d{1,3}[.,]\d+)\s*(?:[,;]\s*|\s+)(-?\d{1,3}[.,]\d+)\s*\)?$/);
  if (plain) return decide(num(plain[1]), num(plain[2]));

  return { ok: false, reason: "unreadable" };
}

export const COORDS_ERROR: Record<Exclude<ParsedCoords, { ok: true }>["reason"], string> = {
  empty: "",
  "short-link": "Krótkiego linku maps.app.goo.gl nie da się odczytać. Otwórz go w przeglądarce i skopiuj pełny adres z paska albo współrzędne.",
  unreadable: "Nie rozpoznaję współrzędnych. Wklej np. 52.2297, 21.0122 albo link z Google Maps.",
  outside: "Ten punkt leży poza Polską. Sprawdź, czy to dobre współrzędne.",
};

/** Zapis w bazie i na ekranie: 6 miejsc po przecinku (ok. 10 cm). */
export const round6 = (p: LatLng): LatLng => ({ lat: Math.round(p.lat * 1e6) / 1e6, lng: Math.round(p.lng * 1e6) / 1e6 });

export const formatCoords = (p: LatLng) => `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;
