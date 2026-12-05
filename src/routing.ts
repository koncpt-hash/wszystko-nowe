// Wyznaczanie przebiegu trasy drogami (SPEC: Trasy, KA-R2, KA-R3): publiczny serwer OSRM, profil samochodowy.
// Bez konta i klucza; to serwer pokazowy bez gwarancji dostępności, więc błąd kończy się komunikatem
// i niczym nie w bazie. Do serwera idą tylko współrzędne punktów.

import type { LatLng } from "./logic/geo";
import { routeLengthKm, simplifyLine } from "./logic/route";

const OSRM = "https://router.project-osrm.org/route/v1/driving";

export type Routed = { line: LatLng[]; km: number };

export const ROUTE_FAILED = "Nie udało się wyznaczyć trasy. Spróbuj za chwilę albo zmień punkty";

export async function routeThrough(points: LatLng[], signal?: AbortSignal): Promise<Routed> {
  if (points.length < 2) throw new Error("za mało punktów");
  const coords = points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";");
  const res = await fetch(`${OSRM}/${coords}?overview=full&geometries=geojson&steps=false&alternatives=false`, { signal });
  if (!res.ok) throw new Error(`OSRM ${res.status}`);
  const json = (await res.json()) as { code?: string; routes?: { distance?: number; geometry: { coordinates: [number, number][] } }[] };
  const r = json.code === "Ok" ? json.routes?.[0] : undefined;
  if (!r || r.geometry.coordinates.length < 2) throw new Error(`OSRM ${json.code ?? "brak trasy"}`);
  const full = r.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
  const km = (r.distance ?? 0) / 1000 || routeLengthKm(full);
  // Kilka tysięcy punktów z serwera → kilkaset; odchyłka do 30 m nie zmienia „km 118” ani pasa.
  return { line: simplifyLine(full, 0.03), km };
}
