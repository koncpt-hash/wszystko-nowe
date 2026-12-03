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
  const [sessions, setSessions] = useState<{ place_id: string; shot_on: string }[]>([]);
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
    supabase.from("photo_sessions").select("place_id, shot_on").then(({ data }) => data && setSessions(data));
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

  /** Zapisuje sesję zdjęciową z wybraną datą i zdjęciami; miejsce staje się sfotografowane (KA-S). */
  const saveSession = useCallback(async (placeId: string, shotOn: string, files: File[], onProgress: (done: number) => void): Promise<string | null> => {
    const markShot = () => setPlaces((cur) => cur && cur.map((p) => (p.id === placeId ? { ...p, shot: true } : p)));
    const addSession = () => setSessions((cur) => [...cur, { place_id: placeId, shot_on: shotOn }]);
    if (DEMO) {
      for (let i = 0; i < files.length; i++) { await new Promise((r) => setTimeout(r, 150)); onProgress(i + 1); }
      markShot(); addSession(); return null;
    }
    const { data: session, error } = await supabase.from("photo_sessions").insert({ place_id: placeId, shot_on: shotOn }).select("id").single();
    if (error || !session) return `Nie udało się zapisać sesji: ${error?.message ?? "brak odpowiedzi"}`;
    const failed: string[] = [];
    for (let i = 0; i < files.length; i++) {
      try {
        const img = await prepareImage(files[i]);
        const path = `${placeId}/${session.id}/${String(i + 1).padStart(3, "0")}-${safeName(files[i].name)}.${img.ext}`;
        const up = await supabase.storage.from("photos").upload(path, img.blob, { contentType: img.blob.type, upsert: false });
        if (up.error) throw up.error;
        const row = await supabase.from("photos").insert({ session_id: session.id, path, width: img.width, height: img.height });
        if (row.error) throw row.error;
      } catch { failed.push(files[i].name); }
      onProgress(i + 1);
    }
    const { error: e2 } = await supabase.from("places").update({ shot: true }).eq("id", placeId);
    if (e2) { loadPlaces(); return `Sesja zapisana, ale nie udało się oznaczyć miejsca: ${e2.message}`; }
    markShot(); addSession();
    return failed.length ? `Nie wysłano ${failed.length} z ${files.length} zdjęć: ${failed.join(", ")}` : null;
  }, [loadPlaces]);

  /** Cofa oznaczenie; sesje i zdjęcia zostają w archiwum. */
  const unmarkShot = useCallback(async (placeId: string): Promise<string | null> => {
    setPlaces((cur) => cur && cur.map((p) => (p.id === placeId ? { ...p, shot: false } : p)));
    if (DEMO) return null;
    const { error } = await supabase.from("places").update({ shot: false }).eq("id", placeId);
    if (error) { loadPlaces(); return `Nie udało się zapisać: ${error.message}`; }
    return null;
  }, [loadPlaces]);

  /** Data ostatniej sesji (rrrr-mm-dd) dla każdego miejsca. */
  const lastSession = new Map<string, string>();
  for (const s of sessions) if ((lastSession.get(s.place_id) ?? "") < s.shot_on) lastSession.set(s.place_id, s.shot_on);

  return { places, routes, stops, error, toggleStop, clearStops, saveSession, unmarkShot, lastSession };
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

// ---------- zdjęcia ----------

/** Dłuższy bok zdjęcia w archiwum. Oryginały zostają u Ciebie; tu trafia kopia do przeglądania. */
const MAX_EDGE = 2560;

function safeName(name: string): string {
  return name.replace(/\.[^.]+$/, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 60) || "zdjecie";
}

/** Zmniejsza zdjęcie do MAX_EDGE (JPEG 0,85). Gdy przeglądarka nie umie go odczytać (np. HEIC), wysyła oryginał. */
async function prepareImage(file: File): Promise<{ blob: Blob; width: number | null; height: number | null; ext: string }> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
    const width = Math.round(bmp.width * scale), height = Math.round(bmp.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, width, height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob) throw new Error("toBlob");
    return { blob, width, height, ext: "jpg" };
  } catch {
    return { blob: file, width: null, height: null, ext: (file.name.split(".").pop() || "bin").toLowerCase() };
  }
}
