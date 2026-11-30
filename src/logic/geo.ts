// Odległości: od użytkownika (sortowanie „Najbliżej mnie”) i od zapisanej trasy (filtr Trasy).

export type LatLng = { lat: number; lng: number };

const R = 6371; // km
const rad = (deg: number) => (deg * Math.PI) / 180;

export function distanceKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Trasa zapisana w bazie jako "lat,lng;lat,lng;…". Błędne punkty są pomijane. */
export function parseRoutePoints(points: string): LatLng[] {
  return points
    .split(";")
    .map((pair) => pair.split(",").map((v) => Number(v.trim())))
    .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng))
    .map(([lat, lng]) => ({ lat, lng }));
}

/**
 * Najmniejsza odległość punktu od łamanej, w km. Dla odcinków rzędu kilkudziesięciu km
 * wystarcza rzut równoodległościowy wokół punktu (błąd poniżej 1%).
 */
export function distanceToLineKm(p: LatLng, line: LatLng[]): number {
  if (line.length === 0) return Infinity;
  if (line.length === 1) return distanceKm(p, line[0]);
  const kx = R * rad(1) * Math.cos(rad(p.lat));
  const ky = R * rad(1);
  const xy = (q: LatLng) => [(q.lng - p.lng) * kx, (q.lat - p.lat) * ky] as const;
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = xy(line[i - 1]);
    const [bx, by] = xy(line[i]);
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/** Odległość na karcie: „850 m”, „3,4 km”, „34 km”. */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000 / 10) * 10} m`;
  if (km < 10) return `${km.toFixed(1).replace(".", ",")} km`;
  return `${Math.round(km)} km`;
}
