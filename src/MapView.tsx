// Mapa atlasu na MapLibre (SPEC: Mapa, Ikony i pinezki, KA-W1, KA-W2, KA-W4, KA-T5, KA-T6).

import { useEffect, useRef } from "react";
import maplibregl, { type GeoJSONSource, type LngLatBoundsLike, type Map as MlMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Place } from "./supabase";
import type { LatLng } from "./logic/geo";
import { buildStyle, pinImages, placesGeoJSON } from "./mapStyle";
import Icon from "./Icon";

export type AddressTarget = { lng: number; lat: number; bbox: [number, number, number, number] | null; label: string; n: number };

const POLAND: LngLatBoundsLike = [[14.07, 49.0], [24.15, 54.9]];

type Props = {
  places: Place[];
  stopOrder: Map<string, number>;
  selectedId: string | null;
  hoveredId: string | null;
  here: LatLng | null;
  /** Zmiana `focus.n` przesuwa mapę na miejsce (np. z paska Nadchodzące). */
  focus: { id: string; n: number } | null;
  /** Adres z wyszukiwarki: zmiana `target.n` przesuwa mapę i stawia znacznik (KA-S3). */
  target: AddressTarget | null;
  onSelect: (id: string) => void;
  /** Część mapy zasłonięta przez panel miejsca (px): z prawej na desktopie, od dołu na telefonie. */
  inset: { right: number; bottom: number };
};

function boundsOf(places: Place[]): LngLatBoundsLike | null {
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

    const addImages = () => {
      const { ring, badge } = pinImages(window.devicePixelRatio || 1);
      const opt = { pixelRatio: window.devicePixelRatio || 1, sdf: true };
      if (!m.hasImage("approx-ring")) m.addImage("approx-ring", ring, opt);
      if (!m.hasImage("stop-badge")) m.addImage("stop-badge", badge, opt);
    };
    m.on("styleimagemissing", addImages);
    m.on("load", () => { addImages(); applyFilters(m); });
    m.on("style.load", () => { addImages(); applyFilters(m); });

    m.on("click", "pin", (e) => {
      const id = e.features?.[0]?.properties?.id as string | undefined;
      if (id) latest.current.onSelect(id);
    });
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

    return () => { obs.disconnect(); m.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    if (props.here) {
      fitted.current = true;
      m.jumpTo({ center: [props.here.lng, props.here.lat], zoom: 9 });
      return;
    }
    const b = boundsOf(props.places);
    if (b && props.places.length < 200) { fitted.current = true; m.fitBounds(b, { padding: 48, maxZoom: 11, duration: 0 }); }
  }, [props.here, props.places]);

  useEffect(() => { const m = map.current; if (m) applyFilters(m); }, [props.selectedId, props.hoveredId]);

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
    if (!visible || m.getZoom() < 8) {
      m.flyTo({ center: [p.lng, p.lat], zoom: Math.max(m.getZoom(), 11), duration: 700, padding: { top: 0, left: 0, right, bottom } });
    }
  }, [props.focus?.n]);

  // Adres z wyszukiwarki: przelot do punktu albo do zasięgu miejscowości, znacznik w środku.
  const marker = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    const m = map.current, t = props.target;
    marker.current?.remove(); marker.current = null;
    if (!m || !t) return;
    const { right, bottom } = latest.current.inset;
    const padding = { top: 48, left: 48, right: right + 48, bottom: bottom + 48 };
    if (t.bbox) m.fitBounds([[t.bbox[0], t.bbox[1]], [t.bbox[2], t.bbox[3]]], { padding, maxZoom: 12, duration: 800 });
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
      {props.here && (
        <button className="map-btn" aria-label="Moja lokalizacja" title="Moja lokalizacja" onClick={locate}><Icon name="lokalizacja" l /></button>
      )}
    </div>
  );
}
