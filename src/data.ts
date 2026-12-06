// Dane atlasu z Supabase: miejsca, trasy, przystanki; plus lokalizacja użytkownika.

import { useCallback, useEffect, useMemo, useState } from "react";
import { EDITABLE_FIELDS, supabase, type Place, type PlaceDraft, type Route, type Stop, type Voivodeship, type Waypoint } from "./supabase";
import type { LatLng } from "./logic/geo";
import { categoryId, derivedCategories, setCategoryDefs, sortCategories, type Category } from "./logic/labels";

/** Tylko lokalnie: `?demo` pokazuje atlas na kopii bazy z backup/, bez logowania. Na produkcji zawsze false. */
export const DEMO = import.meta.env.DEV && new URLSearchParams(window.location.search).has("demo");

/** Limit punktów pośrednich w linku Google Maps (SPEC: KA-P4). */
export const STOP_LIMIT = 10;

export type Photo = { id: string; path: string; width: number | null; height: number | null; full: string; thumb: string };
/** `photos` są ułożone okładką do przodu; bez wybranej okładki okładką jest pierwsze zdjęcie. */
export type PhotoSession = { id: string; place_id: string; shot_on: string; note: string | null; created_at: string; cover_photo_id: string | null;
  /** Własna kolejność w Archiwum (rosnąco); null = jeszcze nieułożona, na końcu. */
  position: number | null; photos: Photo[] };

/** Zmiany z okna sesji: nowa sesja albo edycja istniejącej (SPEC: Sesja zdjęciowa). */
export type SessionInput = {
  placeId: string;
  session?: PhotoSession;
  shotOn: string;
  note: string;
  files: File[];
  removeIds: string[];
  /** Wybrana okładka: istniejące zdjęcie albo numer nowego pliku na liście `files`; brak = bez zmiany. */
  cover?: { photoId: string } | { fileIndex: number };
};

const coverFirst = (photos: Photo[], coverId: string | null) => {
  const i = coverId ? photos.findIndex((p) => p.id === coverId) : -1;
  return i > 0 ? [photos[i], ...photos.slice(0, i), ...photos.slice(i + 1)] : photos;
};

/** Miniatura leży obok zdjęcia: …/001-nazwa.jpg → …/001-nazwa.t.jpg (starsze zdjęcia jej nie mają). */
export const thumbPath = (path: string) => path.replace(/(\.[^./]+)?$/, ".t.jpg");

export function useAtlasData() {
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [stops, setStops] = useState<Stop[]>([]);
  const [sessions, setSessions] = useState<PhotoSession[]>([]);
  const [navApp, setNavAppState] = useState<NavApp>(() => (DEMO && localStorage.getItem("wn-nav-app") === "apple" ? "apple" : "google"));
  const [error, setError] = useState("");
  /** Typy z tabeli categories; null = tabeli jeszcze nie ma (typy z danych, bez zarządzania). */
  const [cats, setCats] = useState<Category[] | null>(null);

  const loadPlaces = useCallback(async () => {
    const { data, error } = await supabase.from("places").select("*");
    if (error) setError(error.message);
    else setPlaces(data as Place[]);
  }, []);

  const loadCategories = useCallback(async () => {
    const { data, error } = await supabase.from("categories").select("id, label, icon");
    setCats(error ? null : (data as Category[]));
  }, []);

  const loadStops = useCallback(async () => {
    const { data } = await supabase.from("stops").select("*").order("added_at");
    if (data) setStops(data as Stop[]);
  }, []);

  const loadRoutes = useCallback(async () => {
    const { data } = await supabase.from("routes").select("*").order("order");
    if (data) setRoutes(data as Route[]);
  }, []);

  /** Sesje ze zdjęciami i podpisanymi linkami do prywatnego magazynu (ważne godzinę). */
  const loadSessions = useCallback(async () => {
    // `photos!session_id`: od kroku 8 tabele łączą dwa klucze (zdjęcia sesji i okładka), więc wskazujemy który.
    const { data, error } = await supabase.from("photo_sessions").select("*, photos!session_id(id, path, width, height, created_at)");
    if (error) console.error("Nie udało się wczytać sesji:", error.message);
    if (!data) return;
    const rows = data as unknown as (Omit<PhotoSession, "photos"> & { photos: (Omit<Photo, "full" | "thumb"> & { created_at: string })[] })[];
    const paths = rows.flatMap((r) => r.photos.flatMap((ph) => [ph.path, thumbPath(ph.path)]));
    const urls = new Map<string, string>();
    for (let i = 0; i < paths.length; i += 200) {
      const { data: signed } = await supabase.storage.from("photos").createSignedUrls(paths.slice(i, i + 200), 3600);
      for (const u of signed ?? []) if (u.signedUrl && u.path) urls.set(u.path, u.signedUrl);
    }
    // Bez kolumny cover_photo_id w bazie (przed migracją) okładką jest pierwsze zdjęcie.
    setSessions(rows.map((r) => ({
      ...r,
      cover_photo_id: r.cover_photo_id ?? null,
      position: r.position ?? null,
      photos: coverFirst([...r.photos].sort((a, b) => a.path.localeCompare(b.path)).map((ph) => {
        const full = urls.get(ph.path) ?? "";
        return { id: ph.id, path: ph.path, width: ph.width, height: ph.height, full, thumb: urls.get(thumbPath(ph.path)) ?? full };
      }), r.cover_photo_id ?? null),
    })));
  }, []);

  useEffect(() => {
    if (DEMO) {
      // ?demo&proposals: pięć miejsc udaje propozycje z przeglądu (do sprawdzania skrzynki).
      const fakeProposals = new URLSearchParams(window.location.search).has("proposals");
      import("../backup/places.json").then((m) => {
        const all = (m.default as unknown as Place[]).map((p, i) => (fakeProposals && i % 20 === 7 ? { ...p, pending: true } : p));
        setPlaces(all);
        setCats(derivedCategories(all));
      });
      import("../backup/routes.json").then((m) => setRoutes(m.default as unknown as Route[]));
      return;
    }
    loadPlaces();
    loadCategories();
    loadStops();
    loadSessions();
    supabase.from("settings").select("nav_app").eq("id", 1).maybeSingle().then(({ data }) => data && setNavAppState(data.nav_app as NavApp));
    loadRoutes();
    const ch = supabase
      .channel("atlas")
      .on("postgres_changes", { event: "*", schema: "public", table: "places" }, loadPlaces)
      .on("postgres_changes", { event: "*", schema: "public", table: "stops" }, loadStops)
      .on("postgres_changes", { event: "*", schema: "public", table: "categories" }, loadCategories)
      .on("postgres_changes", { event: "*", schema: "public", table: "routes" }, loadRoutes)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [loadPlaces, loadCategories, loadStops, loadSessions, loadRoutes]);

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

  /**
   * Zapisuje sesję z okna sesji: nową (miejsce staje się sfotografowane) albo zmiany istniejącej
   * (data, notatka, okładka, usunięte i dodane zdjęcia).
   */
  const saveSession = useCallback(async (input: SessionInput, onProgress: (done: number) => void): Promise<string | null> => {
    const { placeId, session, shotOn, files, removeIds } = input;
    const note = input.note.trim() || null;
    const markShot = () => setPlaces((cur) => cur && cur.map((p) => (p.id === placeId ? { ...p, shot: true } : p)));
    const pickCover = (kept: Photo[], added: Photo[]): string | null => {
      const c = input.cover;
      const id = !c ? session?.cover_photo_id ?? null : "photoId" in c ? c.photoId : added[c.fileIndex]?.id ?? null;
      return id && (kept.some((p) => p.id === id) || added.some((p) => p.id === id)) ? id : null;
    };

    if (DEMO) {
      const added: Photo[] = [];
      for (let i = 0; i < files.length; i++) {
        await new Promise((r) => setTimeout(r, 150));
        const url = URL.createObjectURL(files[i]);
        added.push({ id: crypto.randomUUID(), path: files[i].name, width: null, height: null, full: url, thumb: url });
        onProgress(i + 1);
      }
      const kept = (session?.photos ?? []).filter((p) => !removeIds.includes(p.id));
      const cover = pickCover(kept, added);
      const next: PhotoSession = {
        id: session?.id ?? crypto.randomUUID(), place_id: placeId, shot_on: shotOn, note, cover_photo_id: cover, position: session?.position ?? null,
        created_at: session?.created_at ?? new Date().toISOString(), photos: coverFirst([...kept, ...added], cover),
      };
      setSessions((cur) => (session ? cur.map((x) => (x.id === session.id ? next : x)) : [...cur, next]));
      if (!session) markShot();
      return null;
    }

    let id = session?.id;
    if (!id) {
      const { data: row, error } = await supabase.from("photo_sessions").insert({ place_id: placeId, shot_on: shotOn, note }).select("id").single();
      if (error || !row) return `Nie udało się zapisać sesji: ${error?.message ?? "brak odpowiedzi"}`;
      id = row.id as string;
    } else if (shotOn !== session!.shot_on || note !== session!.note) {
      const { error } = await supabase.from("photo_sessions").update({ shot_on: shotOn, note }).eq("id", id);
      if (error) return `Nie udało się zapisać sesji: ${error.message}`;
    }

    const problems: string[] = [];
    if (session && removeIds.length) {
      const gone = session.photos.filter((p) => removeIds.includes(p.id));
      const { error } = await supabase.from("photos").delete().in("id", removeIds);
      if (error) problems.push(`nie usunięto zdjęć (${error.message})`);
      else await supabase.storage.from("photos").remove(gone.flatMap((p) => [p.path, thumbPath(p.path)]));
    }

    const added: Photo[] = [];
    const failed: string[] = [];
    const stamp = Date.now().toString(36);
    for (let i = 0; i < files.length; i++) {
      try {
        const img = await prepareImage(files[i]);
        const path = `${placeId}/${id}/${stamp}-${String(i + 1).padStart(3, "0")}-${safeName(files[i].name)}.${img.ext}`;
        const up = await supabase.storage.from("photos").upload(path, img.blob, { contentType: img.blob.type, upsert: false });
        if (up.error) throw up.error;
        if (img.thumb) await supabase.storage.from("photos").upload(thumbPath(path), img.thumb, { contentType: "image/jpeg", upsert: true });
        const row = await supabase.from("photos").insert({ session_id: id, path, width: img.width, height: img.height }).select("id").single();
        if (row.error) throw row.error;
        added.push({ id: row.data.id as string, path, width: img.width, height: img.height, full: "", thumb: "" });
      } catch { failed.push(files[i].name); }
      onProgress(i + 1);
    }
    if (failed.length) problems.push(`nie wysłano ${failed.length} z ${files.length} zdjęć: ${failed.join(", ")}`);

    const kept = (session?.photos ?? []).filter((p) => !removeIds.includes(p.id));
    const cover = pickCover(kept, added);
    if (cover !== (session?.cover_photo_id ?? null)) {
      const { error } = await supabase.from("photo_sessions").update({ cover_photo_id: cover }).eq("id", id);
      if (error) problems.push(/cover_photo_id/.test(error.message)
        ? "okładka wymaga aktualizacji bazy (kolumna cover_photo_id), do tego czasu okładką jest pierwsze zdjęcie"
        : `nie zapisano okładki (${error.message})`);
    }

    if (!session) {
      const { error } = await supabase.from("places").update({ shot: true }).eq("id", placeId);
      if (error) problems.push(`nie udało się oznaczyć miejsca (${error.message})`);
      else markShot();
    }
    await loadSessions();
    if (!session) loadPlaces();
    return problems.length ? `Sesja zapisana, ale ${problems.join("; ")}` : null;
  }, [loadPlaces, loadSessions]);

  /** Własna kolejność sesji w Archiwum: `ids` to wszystkie sesje w nowym porządku; zapisuje tylko zmienione. */
  const reorderSessions = useCallback(async (ids: string[]): Promise<string | null> => {
    const pos = new Map(ids.map((id, i) => [id, i + 1]));
    const changed = sessions.filter((s) => pos.has(s.id) && s.position !== pos.get(s.id));
    setSessions((cur) => cur.map((s) => (pos.has(s.id) ? { ...s, position: pos.get(s.id)! } : s)));
    if (DEMO || !changed.length) return null;
    const results = await Promise.all(changed.map((s) => supabase.from("photo_sessions").update({ position: pos.get(s.id) }).eq("id", s.id)));
    const err = results.find((r) => r.error)?.error;
    if (!err) return null;
    loadSessions();
    return /position/.test(err.message)
      ? "Własna kolejność wymaga aktualizacji bazy (kolumna position)"
      : `Nie udało się zapisać kolejności: ${err.message}`;
  }, [sessions, loadSessions]);

  /** Usuwa sesję razem ze zdjęciami. Miejsce zostaje sfotografowane; oznaczenie cofa się w menu ⋯. */
  const deleteSession = useCallback(async (session: PhotoSession): Promise<string | null> => {
    setSessions((cur) => cur.filter((x) => x.id !== session.id));
    if (DEMO) return null;
    const { error } = await supabase.from("photo_sessions").delete().eq("id", session.id);
    if (error) { loadSessions(); return `Nie udało się usunąć sesji: ${error.message}`; }
    if (session.photos.length) await supabase.storage.from("photos").remove(session.photos.flatMap((p) => [p.path, thumbPath(p.path)]));
    return null;
  }, [loadSessions]);

  /** Cofa oznaczenie; sesje i zdjęcia zostają w archiwum. */
  const unmarkShot = useCallback(async (placeId: string): Promise<string | null> => {
    setPlaces((cur) => cur && cur.map((p) => (p.id === placeId ? { ...p, shot: false } : p)));
    if (DEMO) return null;
    const { error } = await supabase.from("places").update({ shot: false }).eq("id", placeId);
    if (error) { loadPlaces(); return `Nie udało się zapisać: ${error.message}`; }
    return null;
  }, [loadPlaces]);

  /** Usunięcie miejsca (SPEC: Usuwanie miejsc): miękkie, wiersz zostaje z datą deleted_at, więc
   *  cotygodniowy przegląd go nie doda z powrotem (trigger protect_manual_fields). Sesje i zdjęcia
   *  zostają w Archiwum; przystanek znika. */
  const deletePlace = useCallback(async (placeId: string): Promise<string | null> => {
    const at = new Date().toISOString();
    setPlaces((cur) => cur && cur.map((p) => (p.id === placeId ? { ...p, deleted_at: at } : p)));
    setStops((cur) => cur.filter((s) => s.place_id !== placeId));
    if (DEMO) return null;
    const { error } = await supabase.from("places").update({ deleted_at: at }).eq("id", placeId);
    if (error) {
      loadPlaces();
      return error.message.includes("deleted_at")
        ? "Nie udało się usunąć: w bazie brakuje kolumny deleted_at (schema.sql)"
        : `Nie udało się usunąć: ${error.message}`;
    }
    await supabase.from("stops").delete().eq("place_id", placeId);
    return null;
  }, [loadPlaces]);

  /** Cofnięcie usunięcia: miejsce wraca do atlasu (bez przystanku). */
  const restorePlace = useCallback(async (placeId: string): Promise<string | null> => {
    setPlaces((cur) => cur && cur.map((p) => (p.id === placeId ? { ...p, deleted_at: null } : p)));
    if (DEMO) return null;
    const { error } = await supabase.from("places").update({ deleted_at: null }).eq("id", placeId);
    if (error) { loadPlaces(); return `Nie udało się przywrócić: ${error.message}`; }
    return null;
  }, [loadPlaces]);

  /** Nowe miejsce dodane ręcznie (SPEC: Dodawanie i edycja miejsc): od razu w atlasie, lokalizacja dokładna i ręczna.
   *  Id z przedrostkiem „m-”, więc przegląd (własne id) nigdy go nie nadpisze. */
  const addPlace = useCallback(async (d: PlaceDraft): Promise<{ id: string } | { error: string }> => {
    const id = `m-${Date.now().toString(36)}`;
    const row = {
      id, ...d, region: "pl" as const, approx: false, location_manual: true, shot: false, build: null,
      updated: null, pending: false, manual_fields: [] as string[],
    };
    if (DEMO) {
      setPlaces((cur) => cur && [...cur, { ...row, voivodeship: null, deleted_at: null, created_at: new Date().toISOString() }]);
      return { id };
    }
    const { data, error } = await supabase.from("places").insert(row).select().single();
    if (error) return { error: `Nie udało się dodać miejsca: ${error.message}` };
    setPlaces((cur) => cur && [...cur, data as Place]);
    return { id };
  }, []);

  /** Zmiana danych miejsca („Edytuj dane”, „Popraw i dodaj”). Zmienione pola trafiają do manual_fields,
   *  więc przegląd ich nie nadpisze; `accept` przyjmuje propozycję do atlasu. */
  const updatePlace = useCallback(async (placeId: string, d: PlaceDraft, opts: { accept?: boolean } = {}): Promise<string | null> => {
    const cur = places?.find((p) => p.id === placeId);
    if (!cur) return "Nie ma takiego miejsca";
    const changed = EDITABLE_FIELDS.filter((k) => (d[k] ?? null) !== (cur[k] ?? null));
    const moved = d.lat !== cur.lat || d.lng !== cur.lng;
    const patch: Partial<Place> = {};
    for (const k of changed) (patch as Record<string, unknown>)[k] = d[k];
    // Poprawki w propozycji przed przyjęciem też chronimy: to Twoja wersja danych.
    if (changed.length) patch.manual_fields = [...new Set([...(cur.manual_fields ?? []), ...changed])];
    if (moved) Object.assign(patch, { lat: d.lat, lng: d.lng, approx: false, location_manual: true });
    if (opts.accept) patch.pending = false;
    if (!Object.keys(patch).length) return null;
    setPlaces((all) => all && all.map((p) => (p.id === placeId ? { ...p, ...patch } : p)));
    if (DEMO) return null;
    const { error } = await supabase.from("places").update(patch).eq("id", placeId);
    if (error) {
      loadPlaces();
      return error.message.includes("pending") || error.message.includes("manual_fields")
        ? "Nie udało się zapisać: w bazie brakuje kolumn pending i manual_fields (schema.sql)"
        : `Nie udało się zapisać: ${error.message}`;
    }
    return null;
  }, [places, loadPlaces]);

  /** Przyjęcie propozycji bez zmian. */
  const acceptPlace = useCallback(async (placeId: string): Promise<string | null> => {
    setPlaces((all) => all && all.map((p) => (p.id === placeId ? { ...p, pending: false } : p)));
    if (DEMO) return null;
    const { error } = await supabase.from("places").update({ pending: false }).eq("id", placeId);
    if (error) { loadPlaces(); return `Nie udało się dodać: ${error.message}`; }
    return null;
  }, [loadPlaces]);

  /** Korekta lokalizacji (SPEC: Korekta lokalizacji): punkt staje się dokładny i ręczny,
   *  cotygodniowy przegląd go nie nadpisze (trigger protect_manual_fields). */
  const setPlaceLocation = useCallback(async (placeId: string, at: LatLng): Promise<string | null> => {
    setPlaces((cur) => cur && cur.map((p) => (p.id === placeId ? { ...p, lat: at.lat, lng: at.lng, approx: false, location_manual: true } : p)));
    if (DEMO) return null;
    const { error } = await supabase.from("places").update({ lat: at.lat, lng: at.lng, approx: false, location_manual: true }).eq("id", placeId);
    if (error) { loadPlaces(); return `Nie udało się zapisać lokalizacji: ${error.message}`; }
    return null;
  }, [loadPlaces]);

  /** Nowa trasa albo zmiana istniejącej (SPEC: Trasy, KA-R2). Zwraca id albo komunikat błędu. */
  const saveRoute = useCallback(async (input: { id?: string; name: string; waypoints: Waypoint[]; points: string }): Promise<{ id: string } | { error: string }> => {
    const id = input.id ?? `r-${Date.now().toString(36)}`;
    const order = input.id ? routes.find((r) => r.id === input.id)?.order ?? 0 : Math.max(0, ...routes.map((r) => r.order ?? 0)) + 1;
    const via = input.waypoints.length > 2 ? input.waypoints.slice(1, -1).map((w) => w.label).join(", ") : null;
    const row: Route = { id, name: input.name, via, order, points: input.points, waypoints: input.waypoints };
    setRoutes((cur) => (input.id ? cur.map((r) => (r.id === id ? row : r)) : [...cur, row]));
    if (DEMO) return { id };
    const { error } = await supabase.from("routes").upsert(row);
    if (error) { loadRoutes(); return { error: `Nie udało się zapisać trasy: ${error.message}` }; }
    return { id };
  }, [routes, loadRoutes]);

  /** Usunięcie trasy; miejsca zostają bez zmian. */
  const deleteRoute = useCallback(async (id: string): Promise<string | null> => {
    setRoutes((cur) => cur.filter((r) => r.id !== id));
    if (DEMO) return null;
    const { error } = await supabase.from("routes").delete().eq("id", id);
    if (error) { loadRoutes(); return `Nie udało się usunąć trasy: ${error.message}`; }
    return null;
  }, [loadRoutes]);

  /** Aplikacja do nawigacji, wspólna dla laptopa i telefonu (SPEC: Aplikacja do nawigacji). */
  const setNavApp = useCallback(async (app: NavApp): Promise<string | null> => {
    setNavAppState(app);
    if (DEMO) { localStorage.setItem("wn-nav-app", app); return null; }
    const { error } = await supabase.from("settings").update({ nav_app: app, updated_at: new Date().toISOString() }).eq("id", 1);
    return error ? `Nie udało się zapisać ustawienia: ${error.message}` : null;
  }, []);

  // ---------- typy miejsc (SPEC: Typy miejsc) ----------
  const MISSING_CATS = "Nie udało się zapisać: w bazie brakuje tabeli typów (schema.sql)";

  /** Nowy typ: identyfikator z nazwy, ikona z zestawu. */
  const addCategory = useCallback(async (label: string, icon: string): Promise<string | null> => {
    const name = label.trim();
    const id = categoryId(name);
    if (!id) return "Wpisz nazwę typu";
    if (cats?.some((c) => c.id === id || c.label.toLowerCase() === name.toLowerCase())) return "Taki typ już jest";
    const row = { id, label: name, icon };
    setCats((cur) => cur && [...cur, row]);
    if (DEMO) return null;
    const { error } = await supabase.from("categories").insert(row);
    if (error) { loadCategories(); return cats === null ? MISSING_CATS : `Nie udało się dodać typu: ${error.message}`; }
    return null;
  }, [cats, loadCategories]);

  /** Nazwa i ikona typu; miejsca zostają przy nim. */
  const updateCategory = useCallback(async (id: string, label: string, icon: string): Promise<string | null> => {
    const name = label.trim();
    if (!name) return "Wpisz nazwę typu";
    if (cats?.some((c) => c.id !== id && c.label.toLowerCase() === name.toLowerCase())) return "Taki typ już jest";
    setCats((cur) => cur && cur.map((c) => (c.id === id ? { ...c, label: name, icon } : c)));
    if (DEMO) return null;
    const { error } = await supabase.from("categories").update({ label: name, icon }).eq("id", id);
    if (error) { loadCategories(); return `Nie udało się zapisać typu: ${error.message}`; }
    return null;
  }, [cats, loadCategories]);

  /** Połączenie: wszystkie miejsca typu src przechodzą do dst (chronione przed przeglądem), src znika. */
  const mergeCategory = useCallback(async (src: string, dst: string): Promise<string | null> => {
    const local = () => {
      setPlaces((cur) => cur && cur.map((p) => (p.cat === src
        ? { ...p, cat: dst, manual_fields: [...new Set([...(p.manual_fields ?? []), "cat"])] } : p)));
      setCats((cur) => cur && cur.filter((c) => c.id !== src));
    };
    if (DEMO) { local(); return null; }
    const { error } = await supabase.rpc("merge_category", { src, dst });
    if (error) return `Nie udało się połączyć typów: ${error.message}`;
    local();
    return null;
  }, []);

  /** Usunięcie typu bez miejsc. */
  const deleteCategory = useCallback(async (id: string): Promise<string | null> => {
    if ((places ?? []).some((p) => p.cat === id && !p.deleted_at)) return "Ten typ ma miejsca: najpierw połącz go z innym";
    setCats((cur) => cur && cur.filter((c) => c.id !== id));
    if (DEMO) return null;
    const { error } = await supabase.from("categories").delete().eq("id", id);
    if (error) { loadCategories(); return `Nie udało się usunąć typu: ${error.message}`; }
    return null;
  }, [places, loadCategories]);

  /** Data ostatniej sesji (rrrr-mm-dd) dla każdego miejsca. */
  const lastSession = new Map<string, string>();
  for (const s of sessions) if ((lastSession.get(s.place_id) ?? "") < s.shot_on) lastSession.set(s.place_id, s.shot_on);

  // Atlas widzi tylko nieusunięte; Archiwum dostaje wszystkie, żeby sesje usuniętych miejsc zostały.
  const allPlaces = places;
  const live = useMemo(() => places && places.filter((p) => !p.deleted_at && !p.pending), [places]);
  // Propozycje z przeglądu: nieusunięte, czekające na decyzję; odrzucenie = deletePlace (deleted_at).
  const proposals = useMemo(() => (places ?? []).filter((p) => p.pending && !p.deleted_at), [places]);

  // Lista typów: z tabeli, a bez niej (przed migracją) z danych. Rejestr nazw i ikon dla etykiet w całej aplikacji.
  const categoryList = useMemo(() => sortCategories(cats ?? derivedCategories(places ?? [])), [cats, places]);
  setCategoryDefs(cats ? categoryList : []);

  return { categoryList, categoriesManaged: cats !== null, addCategory, updateCategory, mergeCategory, deleteCategory, places: live, allPlaces, proposals, addPlace, updatePlace, acceptPlace, deletePlace, restorePlace, routes, stops, sessions, navApp, setNavApp, error, toggleStop, clearStops, saveSession, deleteSession, reorderSessions, unmarkShot, setPlaceLocation, saveRoute, deleteRoute, lastSession };
}

export type Located = { status: "pending" | "denied" | "ok"; position: LatLng | null; voivodeship: Voivodeship | null };

/** Jedna próba geolokalizacji przy starcie; województwo liczy baza (voivodeship_at). */
export function useLocation(): Located {
  const [state, setState] = useState<Located>({ status: "pending", position: null, voivodeship: null });
  useEffect(() => {
    // Tylko lokalnie: `?demo&here=52.23,21.01` udaje lokalizację (testy karty startowej i odległości).
    const fake = DEMO ? new URLSearchParams(window.location.search).get("here")?.split(",").map(Number) : null;
    if (fake && fake.length === 2 && fake.every(Number.isFinite)) { setState({ status: "ok", position: { lat: fake[0], lng: fake[1] }, voivodeship: null }); return; }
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

export type NavApp = "google" | "apple";
export const NAV_APP_LABEL: Record<NavApp, string> = { google: "Google Maps", apple: "Apple Mapy" };

/** Trasa do jednego miejsca od bieżącej lokalizacji, w wybranej aplikacji. */
export function navigateUrl(p: LatLng, app: NavApp = "google"): string {
  if (app === "apple") return `https://maps.apple.com/?daddr=${at(p)}&dirflg=d`;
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

/** Zmniejsza zdjęcie do MAX_EDGE (JPEG 0,85) i robi miniaturę 640 px. Gdy przeglądarka nie umie go odczytać (np. HEIC), wysyła oryginał bez miniatury. */
async function prepareImage(file: File): Promise<{ blob: Blob; thumb: Blob | null; width: number | null; height: number | null; ext: string }> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const render = async (edge: number, q: number) => {
      const scale = Math.min(1, edge / Math.max(bmp.width, bmp.height));
      const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", q));
      if (!blob) throw new Error("toBlob");
      return { blob, w, h };
    };
    const big = await render(MAX_EDGE, 0.85);
    const small = await render(640, 0.8);
    bmp.close();
    return { blob: big.blob, thumb: small.blob, width: big.w, height: big.h, ext: "jpg" };
  } catch {
    return { blob: file, thumb: null, width: null, height: null, ext: (file.name.split(".").pop() || "bin").toLowerCase() };
  }
}
