// Mapa atlasu na MapLibre (SPEC: Mapa, Ikony i pinezki, KA-W1, KA-W2, KA-W4, KA-T5, KA-T6).

import { useEffect, useRef } from "react";
import maplibregl, { type GeoJSONSource, type LngLatBoundsLike, type Map as MlMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Place } from "./supabase";
import type { LatLng } from "./logic/geo";
import { buildStyle, pinImages, placesGeoJSON } from "./mapStyle";
import Icon from "./Icon";

/** Trasa w trybie trasy: przebieg i promień pasa w km; zmiana `id` dopasowuje mapę do trasy. */
export type MapRoute = { id: string; line: LatLng[]; radiusKm: number };

/** GeoJSON trasy: linia oraz start i meta (w kolejności zapisu przebiegu, kierunek nie zmienia rysunku). */
export function routeGeoJSON(line: LatLng[]): GeoJSON.FeatureCollection {
  if (line.length < 2) return { type: "FeatureCollection", features: [] };
  const pt = (p: LatLng, end: string): GeoJSON.Feature => ({ type: "Feature", properties: { end }, geometry: { type: "Point", coordinates: [p.lng, p.lat] } });
  return { type: "FeatureCollection", features: [
    { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line.map((p) => [p.lng, p.lat]) } },
    pt(line[0], "start"), pt(line[line.length - 1], "end"),
  ] };
}

/** Szerokość pasa w pikselach dla promienia w km: rośnie dwukrotnie z każdym poziomem przybliżenia. */
export function bandWidth(line: LatLng[], radiusKm: number): maplibregl.ExpressionSpecification {
  const lat = line.length ? line.reduce((s, p) => s + p.lat, 0) / line.length : 52;
  const w0 = (2 * radiusKm * 1000 * 512) / (40075016.686 * Math.cos((lat * Math.PI) / 180));
  return ["interpolate", ["exponential", 2], ["zoom"], 0, w0, 24, w0 * 2 ** 24];
}

export type AddressTarget = { lng: number; lat: number; bbox: [number, number, number, number] | null; label: string; n: number };

const POLAND: LngLatBoundsLike = [[14.07, 49.0], [24.15, 54.9]];

/** Pochylenie mapy zależne od przybliżenia (od 9.12.2026): płasko do zoomu 14, potem łagodnie do 50° przy zoomie 16,
 *  żeby budynki w 3D było widać jako bryły. Przy oddaleniu mapa sama wraca do widoku z góry. */
export function pitchForZoom(z: number, max = typeof window !== "undefined" && window.innerWidth < 600 ? 40 : 50): number {
  // Telefon: najwyżej 40°, bo mniejsze pochylenie to mniej kafli i brył przy horyzoncie (lżej dla telefonu).
  if (z <= 14) return 0;
  if (z >= 16) return max;
  return Math.round(((z - 14) / 2) * max);
}

type Props = {
  /** Mapa na pełnym ekranie (od 7.12.2026): stan i przełączanie należą do Atlasu. */
  full?: boolean;
  onFull?: () => void;
  places: Place[];
  stopOrder: Map<string, number>;
  selectedId: string | null;
  hoveredId: string | null;
  here: LatLng | null;
  /** Zmiana `focus.n` przesuwa mapę na miejsce (np. z paska Nadchodzące). */
  focus: { id: string; n: number; close?: boolean } | null;
  /** Zmiana `pulse.n` puszcza pierścień wokół pinezki (miejsce właśnie oznaczone jako sfotografowane). */
  pulse?: { id: string; n: number } | null;
  /** Adres z wyszukiwarki: zmiana `target.n` przesuwa mapę i stawia znacznik (KA-S3). */
  target: AddressTarget | null;
  onSelect: (id: string) => void;
  /** Prawy klik na mapie: nowe miejsce w tym punkcie (SPEC: Dodawanie i edycja miejsc). */
  onAddAt?: (at: LatLng) => void;
  /** Tryb trasy (SPEC: Trasy): linia z pasem promienia; null poza trybem trasy. */
  route?: MapRoute | null;
  /** Zmiana `fit.n` dopasowuje mapę do `fit.places` (zmiana karty albo filtrów, KA-W5). */
  fit?: { n: number; places: LatLng[] };
  /** Część mapy zasłonięta przez panel miejsca (px): z prawej na desktopie, od dołu na telefonie. */
  inset: { right: number; bottom: number };
};

function boundsOf(places: LatLng[]): LngLatBoundsLike | null {
  if (!places.length) return null;
  let w = 180, s = 90, e = -180, n = -90;
  for (const p of places) { w = Math.min(w, p.lng); e = Math.max(e, p.lng); s = Math.min(s, p.lat); n = Math.max(n, p.lat); }
  return [[w, s], [e, n]];
}

export default function MapView(props: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const fitted = useRef(false);

  const data = () => placesGeoJSON(latest.current.places, latest.current.stopOrder);

  const applyRoute = (m: MlMap) => {
    const src = m.getSource("route") as GeoJSONSource | undefined;
    if (!src) return;
    const r = latest.current.route;
    src.setData(routeGeoJSON(r?.line ?? []));
    if (r) m.setPaintProperty("route-band", "line-width", bandWidth(r.line, r.radiusKm));
  };

  const applyFilters = (m: MlMap) => {
    const { selectedId, hoveredId } = latest.current;
    if (!m.getLayer("selected")) return;
    m.setFilter("selected", ["==", ["get", "id"], selectedId ?? ""]);
    m.setFilter("selected-halo", ["==", ["get", "id"], selectedId ?? ""]);
    m.setFilter("hover", ["==", ["get", "id"], hoveredId && hoveredId !== selectedId ? hoveredId : ""]);
  };

  // Utworzenie mapy, kliknięcia, motyw.
  useEffect(() => {
    if (!box.current) return;
    const m = new maplibregl.Map({
      container: box.current,
      style: buildStyle(data()),
      bounds: POLAND,
      fitBoundsOptions: { padding: 24 },
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    map.current = m;

    // Telefon: dopóki mapa nie wypełnia ekranu pod paskiem filtrów, przeciąganie po mapie przewija stronę
    // (chowa nagłówek i Nadchodzące), a nie przesuwa mapy. Gdy mapa dojedzie do paska, przeciąganie przesuwa mapę.
    // Szczypanie (zoom) działa cały czas.
    const syncPan = () => {
      const app = box.current?.closest(".wn-app.phone");
      if (!app || app.classList.contains("mapfull")) { if (!m.dragPan.isEnabled()) m.dragPan.enable(); return; }
      // Mapa leży tuż pod paskiem, więc „dojechała” = pasek jest już przyklejony do górnej krawędzi.
      const bar = app.querySelector<HTMLElement>(".control");
      const docked = !bar || bar.getBoundingClientRect().top <= (parseFloat(getComputedStyle(bar).top) || 0) + 1;
      if (docked && !m.dragPan.isEnabled()) m.dragPan.enable();
      if (!docked && m.dragPan.isEnabled()) m.dragPan.disable();
    };
    window.addEventListener("scroll", syncPan, { passive: true });
    window.addEventListener("resize", syncPan);
    requestAnimationFrame(syncPan);

    const addImages = () => {
      const { ring, badge } = pinImages(window.devicePixelRatio || 1);
      const opt = { pixelRatio: window.devicePixelRatio || 1, sdf: true };
      if (!m.hasImage("approx-ring")) m.addImage("approx-ring", ring, opt);
      if (!m.hasImage("stop-badge")) m.addImage("stop-badge", badge, opt);
    };
    m.on("styleimagemissing", addImages);
    m.on("load", () => { addImages(); applyFilters(m); applyRoute(m); });
    m.on("style.load", () => { addImages(); applyFilters(m); applyRoute(m); });

    // Po ruchu (zoom kółkiem, szczypanie, przelot) mapa dochyla się do kąta pasującego do przybliżenia.
    // Tylko gdy nikt nie dotyka mapy i nic się nie rusza: dochylanie w trakcie gestu walczyło z palcami
    // i na telefonie potrafiło zablokować mapę (poprawka 9.12.2026). Własne dochylenie nie uruchamia kolejnego.
    let touching = 0, pitchTimer = 0;
    const cv = m.getCanvasContainer();
    const onTouch = (e: TouchEvent) => { touching = e.touches.length; if (touching) window.clearTimeout(pitchTimer); };
    cv.addEventListener("touchstart", onTouch, { passive: true });
    cv.addEventListener("touchend", onTouch, { passive: true });
    cv.addEventListener("touchcancel", onTouch, { passive: true });
    m.on("moveend", (e: { autoPitch?: boolean }) => {
      if (e.autoPitch) return;
      window.clearTimeout(pitchTimer);
      pitchTimer = window.setTimeout(() => {
        if (touching || m.isMoving() || m.isZooming() || m.isRotating()) return;
        const want = pitchForZoom(m.getZoom());
        if (Math.abs(m.getPitch() - want) > 1) m.easeTo({ pitch: want, duration: 500 }, { autoPitch: true });
      }, 250);
    });

    m.on("contextmenu", (e) => { latest.current.onAddAt?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }); });
    // Pierwsze kliknięcie w pinezkę otwiera kartę miejsca, drugie (w już wybraną) robi przelot z bliska w 3D,
    // jak „Pokaż na mapie” (od 9.12.2026). Szybkie podwójne kliknięcie daje to samo, bez zwykłego przybliżenia mapy.
    m.on("click", "pin", (e) => {
      const id = e.features?.[0]?.properties?.id as string | undefined;
      if (!id) return;
      if (id === latest.current.selectedId) { const p = latest.current.places.find((x) => x.id === id); if (p) diveTo(m, p); return; }
      latest.current.onSelect(id);
    });
    m.on("dblclick", "pin", (e) => { e.preventDefault(); });
    m.on("click", "cluster", async (e) => {
      const f = e.features?.[0];
      if (!f) return;
      const src = m.getSource("places") as GeoJSONSource;
      const zoom = await src.getClusterExpansionZoom(f.properties!.cluster_id as number);
      m.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom });
    });
    for (const layer of ["pin", "cluster"]) {
      m.on("mouseenter", layer, () => { m.getCanvas().style.cursor = "pointer"; });
      m.on("mouseleave", layer, () => { m.getCanvas().style.cursor = ""; });
    }

    // Motyw jasny / ciemny: styl budowany od nowa z tokenów.
    const obs = new MutationObserver(() => m.setStyle(buildStyle(data()), { diff: false }));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    // Kontener zmienia wysokość bez zmiany okna (telefon: mapa do dołu ekranu pod paskiem filtrów).
    const ro = new ResizeObserver(() => { m.resize(); syncPan(); }); // też po przejściu telefon ↔ desktop
    ro.observe(box.current!);

    const fullObs = new MutationObserver(syncPan);
    const app = box.current!.closest(".wn-app");
    if (app) fullObs.observe(app, { attributes: true, attributeFilter: ["class"] });

    return () => { obs.disconnect(); ro.disconnect(); fullObs.disconnect(); window.removeEventListener("scroll", syncPan); window.removeEventListener("resize", syncPan); m.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Trasa: dane i szerokość pasa; przy nowej trasie mapa obejmuje cały przebieg.
  const routeKey = props.route ? `${props.route.id}|${props.route.radiusKm}|${props.route.line.length}` : "";
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (m.isStyleLoaded()) applyRoute(m); else m.once("idle", () => applyRoute(m));
  }, [routeKey]);
  const fittedRoute = useRef<string | null>(null);
  useEffect(() => {
    const m = map.current, r = props.route;
    if (!m || !r || fittedRoute.current === r.id) { if (!r) fittedRoute.current = null; return; }
    fittedRoute.current = r.id;
    const b = boundsOf(r.line);
    const { right, bottom } = latest.current.inset;
    // Panel jako stały margines mapy (jak w flyTo), a w fitBounds już tylko 48 px oddechu: inaczej margines liczy się dwa razy.
    m.setPadding({ top: 0, left: 0, right, bottom });
    if (b) m.fitBounds(b, { padding: 48, duration: 700 });
  }, [props.route?.id]);

  // Dane: widoczne miejsca i numery przystanków.
  useEffect(() => {
    const m = map.current;
    const set = () => (m?.getSource("places") as GeoJSONSource | undefined)?.setData(data());
    if (!m) return;
    if (m.isStyleLoaded()) set(); else m.once("idle", set);
  }, [props.places, props.stopOrder]);

  // Widok startowy: lokalizacja albo obszar widocznych miejsc (KA-W1, KA-W2).
  useEffect(() => {
    const m = map.current;
    if (!m || fitted.current) return;
    // Mapa zamontowana po zmianie filtrów (telefon: z widoku Lista) startuje od kadru widocznych miejsc.
    if (props.fit?.n && props.fit.places.length && !props.route) {
      fitted.current = true;
      const b = boundsOf(props.fit.places)!;
      const { right, bottom } = props.inset;
      m.setPadding({ top: 0, left: 0, right, bottom });
      try { m.fitBounds(b, { padding: visiblePad(m), maxZoom: 13, duration: 0 }); } catch { /* za mały kadr */ }
      return;
    }
    if (props.here) {
      fitted.current = true;
      m.jumpTo({ center: [props.here.lng, props.here.lat], zoom: 9 });
      return;
    }
    const b = boundsOf(props.places);
    if (b && props.places.length < 200) { fitted.current = true; m.fitBounds(b, { padding: 48, maxZoom: 11, duration: 0 }); }
  }, [props.here, props.places]);

  useEffect(() => { const m = map.current; if (m) applyFilters(m); }, [props.selectedId, props.hoveredId]);

  // Automatyczny zoom po zmianie karty albo filtrów (KA-W5): wszystkie widoczne miejsca w kadrze.
  // W trybie trasy kadr trzyma trasa. Ukryta mapa (telefon, widok Lista) dopasuje się przy pokazaniu.
  // Widoczna część mapy: na telefonie mapa sięga pod dolną krawędź ekranu (wypełnia go dopiero po przewinięciu),
  // a od góry może ją zasłaniać przyklejony pasek .control. Kadr liczymy tylko dla tego, co widać.
  const visiblePad = (m: maplibregl.Map) => {
    const r = m.getCanvas().getBoundingClientRect();
    const bar = document.querySelector(".phone .control");
    const topEdge = bar ? Math.max(0, bar.getBoundingClientRect().bottom) : 0;
    const top = Math.max(0, Math.min(topEdge - r.top, r.height / 2));
    const bottom = Math.max(0, Math.min(r.bottom - window.innerHeight, r.height / 2));
    return { top: 48 + top, bottom: 48 + bottom, left: 48, right: 48 };
  };
  const pendingFit = useRef(false);
  const fitPlaces = () => {
    const m = map.current, pts = latest.current.fit?.places ?? [];
    if (!m || latest.current.route) { pendingFit.current = false; return; }
    if (!m.getCanvas().clientWidth || !m.getCanvas().clientHeight) { pendingFit.current = true; return; }
    pendingFit.current = false;
    const b = boundsOf(pts);
    if (!b) return;
    const { right, bottom } = latest.current.inset;
    m.setPadding({ top: 0, left: 0, right, bottom });
    try { m.fitBounds(b, { padding: visiblePad(m), maxZoom: 13, duration: 700 }); } catch { /* za mały kadr */ }
  };
  useEffect(() => { if (props.fit?.n) fitPlaces(); }, [props.fit?.n]);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const onResize = () => { if (pendingFit.current) fitPlaces(); };
    m.on("resize", onResize);
    return () => { m.off("resize", onResize); };
  }, []);

  /** Przelot łukiem z bliska (zoom 16, pochylenie 3D) z uwzględnieniem panelu miejsca. */
  function diveTo(m: MlMap, p: Place) {
    const { right, bottom } = latest.current.inset;
    const zoom = Math.max(m.getZoom(), 16);
    m.flyTo({ center: [p.lng, p.lat], zoom, pitch: pitchForZoom(zoom), curve: 1.6, speed: 1.1, maxDuration: 2600, essential: false, padding: { top: 0, left: 0, right, bottom } });
  }

  // Celebracja oznaczenia: dwa rozchodzące się pierścienie wokół pinezki (2 × 900 ms), bez animacji przy ograniczeniu ruchu.
  useEffect(() => {
    const m = map.current;
    const pulse = props.pulse;
    if (!m || !pulse || !m.getLayer("pulse")) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    m.setFilter("pulse", ["==", ["get", "id"], pulse.id]);
    const t0 = performance.now(), dur = 900, rounds = 2;
    let raf = 0;
    const tick = (now: number) => {
      const e = (now - t0) / dur;
      if (e >= rounds) { m.setPaintProperty("pulse", "circle-stroke-opacity", 0); m.setFilter("pulse", ["==", ["get", "id"], ""]); return; }
      const t = e % 1, eased = 1 - Math.pow(1 - t, 3);
      m.setPaintProperty("pulse", "circle-radius", 8 + 30 * eased);
      m.setPaintProperty("pulse", "circle-stroke-opacity", 0.9 * (1 - t));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [props.pulse?.n]);

  // Przesunięcie na wybrane miejsce, gdy jest poza widokiem (KA-W4).
  useEffect(() => {
    const m = map.current;
    if (!m || !props.focus) return;
    const p = latest.current.places.find((x) => x.id === props.focus!.id);
    if (!p) return;
    const { right, bottom } = latest.current.inset;
    const pt = m.project([p.lng, p.lat]);
    const cv = m.getCanvas();
    const w = cv.clientWidth - right, h = cv.clientHeight - bottom;
    const visible = pt.x > 24 && pt.y > 24 && pt.x < w - 24 && pt.y < h - 24;
    // Przelot łukiem (od 9.12.2026): „Pokaż na mapie” (close) leci z bliska w 3D; zwykłe otwarcie z listy tylko wtedy, gdy miejsca nie widać.
    if (props.focus.close) diveTo(m, p);
    else if (!visible || m.getZoom() < 8) {
      const zoom = Math.max(m.getZoom(), 11);
      m.flyTo({ center: [p.lng, p.lat], zoom, pitch: pitchForZoom(zoom), curve: 1.6, speed: 1.1, maxDuration: 2600, essential: false, padding: { top: 0, left: 0, right, bottom } });
    }
  }, [props.focus?.n]);

  // Adres z wyszukiwarki: przelot do punktu albo do zasięgu miejscowości, znacznik w środku.
  const marker = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    const m = map.current, t = props.target;
    marker.current?.remove(); marker.current = null;
    if (!m || !t) return;
    const { right, bottom } = latest.current.inset;
    m.setPadding({ top: 0, left: 0, right, bottom });
    if (t.bbox) m.fitBounds([[t.bbox[0], t.bbox[1]], [t.bbox[2], t.bbox[3]]], { padding: 48, maxZoom: 12, duration: 800 });
    else m.flyTo({ center: [t.lng, t.lat], zoom: Math.max(m.getZoom(), 15), duration: 800, padding: { top: 0, left: 0, right, bottom } });
    const el = document.createElement("div");
    el.className = "addr-pin";
    el.setAttribute("aria-label", t.label);
    el.title = t.label;
    marker.current = new maplibregl.Marker({ element: el }).setLngLat([t.lng, t.lat]).addTo(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.target?.n]);

  const locate = () => {
    const m = map.current, h = latest.current.here;
    if (m && h) m.flyTo({ center: [h.lng, h.lat], zoom: Math.max(m.getZoom(), 11), duration: 700 });
  };

  return (
    <div className="mapview">
      <div ref={box} className="mapview-canvas" aria-label="Mapa miejsc" />
      <div className="map-btns">
        {props.onFull && (
          <button className="map-btn" aria-pressed={!!props.full} aria-label={props.full ? "Zamknij pełny ekran" : "Mapa na pełnym ekranie"} title={props.full ? "Zamknij pełny ekran" : "Mapa na pełnym ekranie"} onClick={props.onFull}>
            <Icon name={props.full ? "pelny-ekran-zamknij" : "pelny-ekran"} l />
          </button>
        )}
        {props.here && (
          <button className="map-btn" aria-label="Moja lokalizacja" title="Moja lokalizacja" onClick={locate}><Icon name="lokalizacja" l /></button>
        )}
      </div>
    </div>
  );
}
