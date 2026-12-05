// Tryb trasy (SPEC: Trasy, KA-R1): pozycja miejsca na trasie („km 118”), odległość od trasy,
// kierunek jazdy (tam / z powrotem) i upraszczanie przebiegu przed zapisem.

import type { Route } from "../supabase";
import { distanceKm, parseRoutePoints, type LatLng } from "./geo";

export type Direction = "there" | "back";

const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

export function routeLengthKm(line: LatLng[]): number {
  let sum = 0;
  for (let i = 1; i < line.length; i++) sum += distanceKm(line[i - 1], line[i]);
  return sum;
}

/** Rzut punktu na łamaną: km od początku trasy (wzdłuż) i odległość od trasy, w km. */
export function projectOnRoute(p: LatLng, line: LatLng[]): { alongKm: number; offKm: number } {
  if (line.length === 0) return { alongKm: 0, offKm: Infinity };
  if (line.length === 1) return { alongKm: 0, offKm: distanceKm(p, line[0]) };
  const kx = R * rad(1) * Math.cos(rad(p.lat));
  const ky = R * rad(1);
  const xy = (q: LatLng) => [(q.lng - p.lng) * kx, (q.lat - p.lat) * ky] as const;
  let best = { alongKm: 0, offKm: Infinity };
  let cum = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = xy(line[i - 1]);
    const [bx, by] = xy(line[i]);
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    const off = Math.hypot(ax + t * dx, ay + t * dy);
    const seg = distanceKm(line[i - 1], line[i]);
    if (off < best.offKm) best = { alongKm: cum + t * seg, offKm: off };
    cum += seg;
  }
  return best;
}

export type RoutePosition = { km: number; offKm: number };

/** Pozycje miejsc na trasie w wybranym kierunku: „km 0” to start kierunku. */
export function routePositions<T extends LatLng & { id: string }>(places: T[], line: LatLng[], dir: Direction): Map<string, RoutePosition> {
  const total = routeLengthKm(line);
  const out = new Map<string, RoutePosition>();
  for (const p of places) {
    const { alongKm, offKm } = projectOnRoute(p, line);
    out.set(p.id, { km: dir === "back" ? total - alongKm : alongKm, offKm });
  }
  return out;
}

/** Kolejność jazdy: rosnąco po kilometrze, przy remisie bliżej trasy pierwsze. */
export function sortByRoute<T extends { id: string }>(places: T[], pos: Map<string, RoutePosition>): T[] {
  return [...places].sort((a, b) => {
    const pa = pos.get(a.id)!, pb = pos.get(b.id)!;
    return pa.km - pb.km || pa.offKm - pb.offKm;
  });
}

/** Start i meta z nazwy „Warszawa → Ustronie Morskie”; bez strzałki: nazwa i „meta”. */
export function routeEnds(name: string): [string, string] {
  const parts = name.split(/\s*(?:→|->|–|—)\s*/).filter(Boolean);
  return parts.length >= 2 ? [parts[0], parts[parts.length - 1]] : [name, "meta"];
}

/** Uproszczenie przebiegu (Douglas–Peucker) z tolerancją w km; początek i koniec zostają. */
export function simplifyLine(line: LatLng[], tolKm = 0.03): LatLng[] {
  if (line.length <= 2) return line;
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let maxD = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = projectOnRoute(line[i], [line[a], line[b]]).offKm;
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (idx >= 0 && maxD > tolKm) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return line.filter((_, i) => keep[i]);
}

/** Zapis przebiegu w bazie: "lat,lng;lat,lng;…", 5 miejsc po przecinku (ok. 1 m). */
export function encodePoints(line: LatLng[]): string {
  return line.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join(";");
}

export const routeLine = (r: Route) => parseRoutePoints(r.points);

/** Długość trasy na ekranie: „412 km”. */
export const formatRouteKm = (km: number) => `${Math.round(km)} km`;
