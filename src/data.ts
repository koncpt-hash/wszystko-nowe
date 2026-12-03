// Dane atlasu z Supabase: miejsca, trasy, przystanki; plus lokalizacja użytkownika.

import { useCallback, useEffect, useState } from "react";
import { supabase, type Place, type Route, type Stop, type Voivodeship } from "./supabase";
import type { LatLng } from "./logic/geo";

/** Tylko lokalnie: `?demo` pokazuje atlas na kopii bazy z backup/, bez logowania. Na produkcji zawsze false. */
export const DEMO = import.meta.env.DEV && new URLSearchParams(window.location.search).has("demo");

/** Limit punktów pośrednich w linku Google Maps (SPEC: KA-P4). */
export const STOP_LIMIT = 10;

export function useAtlasData() {
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [stops, setStops] = useState<Stop[]>([]);
  const [error, setError] = useState("");

  const loadPlaces = useCallback(async () => {
    const { data, error } = await supabase.from("places").select("*");
    if (error) setError(error.message);
    else setPlaces(data as Place[]);
  }, []);

  const loadStops = useCallback(async () => {
    const { data } = await supabase.from("stops").select("*").order("added_at");
    if (data) setStops(data as Stop[]);
  }, []);

  useEffect(() => {
    if (DEMO) {
      import("../backup/places.json").then((m) => setPlaces(m.default as unknown as Place[]));
      import("../backup/routes.json").then((m) => setRoutes(m.default as unknown as Route[]));
      return;
    }
    loadPlaces();
    loadStops();
    supabase.from("routes").select("*").order("order").then(({ data }) => data && setRoutes(data as Route[]));
    const ch = supabase
      .channel("atlas")
      .on("postgres_changes", { event: "*", schema: "public", table: "places" }, loadPlaces)
      .on("postgres_changes", { event: "*", schema: "public", table: "stops" }, loadStops)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [loadPlaces, loadStops]);

  /** Dodaje albo usuwa przystanek. Zwraca komunikat, gdy dodanie jest niemożliwe. */
  const toggleStop = useCallback(async (placeId: string): Promise<string | null> => {
    const exists = stops.some((s) => s.place_id === placeId);
    if (!exists && stops.length >= STOP_LIMIT) return "Google Maps obsługuje do 10 przystanków";
    if (DEMO) { setStops((cur) => (exists ? cur.filter((s) => s.place_id !== placeId) : [...cur, { place_id: placeId, added_at: new Date().toISOString() }])); return null; }
    // Od razu w interfejsie, potem w bazie (wspólne dla laptopa i telefonu, KA-P5).
    setStops((cur) => (exists ? cur.filter((s) => s.place_id !== placeId) : [...cur, { place_id: placeId, added_at: new Date().toISOString() }]));
    const { error } = exists
      ? await supabase.from("stops").delete().eq("place_id", placeId)
      : await supabase.from("stops").insert({ place_id: placeId });
    if (error) { loadStops(); return `Nie udało się zapisać przystanku: ${error.message}`; }
    return null;
  }, [stops, loadStops]);

  const clearStops = useCallback(async () => {
    setStops([]);
    if (DEMO) return;
    await supabase.from("stops").delete().neq("place_id", "");
    loadStops();
  }, [loadStops]);

  /** Oznacza miejsce jako sfotografowane (z sesją z dzisiejszą datą) albo cofa oznaczenie. Sesje zostają w archiwum. */
  const toggleShot = useCallback(async (placeId: string): Promise<string | null> => {
    const place = places?.find((p) => p.id === placeId);
    if (!place) return null;
    const shot = !place.shot;
    setPlaces((cur) => cur && cur.map((p) => (p.id === placeId ? { ...p, shot } : p)));
    if (DEMO) return null;
    const { error } = await supabase.from("places").update({ shot }).eq("id", placeId);
    if (error) { loadPlaces(); return `Nie udało się zapisać: ${error.message}`; }
    if (shot) {
      const d = new Date();
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const { error: e2 } = await supabase.from("photo_sessions").insert({ place_id: placeId, shot_on: today });
      if (e2) return `Oznaczono, ale sesja nie zapisała się: ${e2.message}`;
    }
    return null;
  }, [places, loadPlaces]);

  return { places, routes, stops, error, toggleStop, clearStops, toggleShot };
}

export type Located = { status: "pending" | "denied" | "ok"; position: LatLng | null; voivodeship: Voivodeship | null };

/** Jedna próba geolokalizacji przy starcie; województwo liczy baza (voivodeship_at). */
export function useLocation(): Located {
  const [state, setState] = useState<Located>({ status: "pending", position: null, voivodeship: null });
  useEffect(() => {
    if (!("geolocation" in navigator)) { setState({ status: "denied", position: null, voivodeship: null }); return; }
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const position = { lat: coords.latitude, lng: coords.longitude };
        if (DEMO) { setState({ status: "ok", position, voivodeship: null }); return; }
        const { data } = await supabase.rpc("voivodeship_at", { lat: position.lat, lng: position.lng });
        setState({ status: "ok", position, voivodeship: (data as Voivodeship | null) ?? null });
      },
      () => setState({ status: "denied", position: null, voivodeship: null }),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60 * 1000 },
    );
  }, []);
  return state;
}

// ---------- nawigacja ----------

const at = (p: LatLng) => `${p.lat},${p.lng}`;

/** Trasa do jednego miejsca od bieżącej lokalizacji. */
export function navigateUrl(p: LatLng): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${at(p)}&travelmode=driving`;
}

/** Trasa przez przystanki w kolejności dodania (KA-P3); ostatni jest celem. */
export function routeUrl(points: LatLng[]): string {
  const dest = points[points.length - 1];
  const via = points.slice(0, -1).map(at).join("|");
  return `https://www.google.com/maps/dir/?api=1&destination=${at(dest)}${via ? `&waypoints=${encodeURIComponent(via)}` : ""}&travelmode=driving`;
}
