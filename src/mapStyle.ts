// Styl mapy z tokenów design systemu (map-*, status-*, ink, surface). Wyciszony podkład,
// pinezki na pierwszym planie (SPEC: Mapa, Ikony i pinezki). Schemat danych OpenMapTiles:
// kafelki MapTiler (z kluczem) albo OpenFreeMap (bez klucza).

import type { StyleSpecification, ExpressionSpecification } from "maplibre-gl";
import type { FeatureCollection, Point } from "geojson";
import type { Place } from "./supabase";

const KEY = (import.meta.env as Record<string, string | undefined>).VITE_MAPTILER_KEY;

const TILES = KEY
  ? { url: `https://api.maptiler.com/tiles/v3/tiles.json?key=${KEY}`, glyphs: `https://api.maptiler.com/fonts/{fontstack}/{range}.pbf?key=${KEY}` }
  : { url: "https://tiles.openfreemap.org/planet", glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf" };

const FONT = ["Noto Sans Regular"];

/** Wartość tokenu koloru jako rgb(), z rozwiązaniem aliasów (np. on-ink = ground). */
export function tokenColor(name: string): string {
  const el = document.createElement("span");
  el.style.color = `var(--${name})`;
  el.style.display = "none";
  document.body.appendChild(el);
  const c = getComputedStyle(el).color;
  el.remove();
  return c;
}

export type PinProps = { id: string; kind: "open" | "build" | "plan" | "shot"; approx: boolean; stop: number };

/** Widoczne miejsca jako GeoJSON; `stop` = numer przystanku (0 = nie jest przystankiem). */
export function placesGeoJSON(places: Place[], stopOrder: Map<string, number>): FeatureCollection<Point, PinProps> {
  return {
    type: "FeatureCollection",
    features: places.map((p) => ({
      type: "Feature",
      id: p.id,
      geometry: { type: "Point", coordinates: [p.lng, p.lat] },
      properties: { id: p.id, kind: p.shot ? "shot" : p.status, approx: !!p.approx, stop: stopOrder.get(p.id) ?? 0 },
    })),
  };
}

export function buildStyle(data: FeatureCollection<Point, PinProps>): StyleSpecification {
  const t = (n: string) => tokenColor(n);
  const c = {
    land: t("map-land"), water: t("map-water"), park: t("map-park"), building: t("map-building"),
    road: t("map-road"), major: t("map-road-major"), label: t("map-label"), line: t("line-strong"),
    open: t("status-open"), build: t("status-build"), plan: t("status-plan"), shot: t("status-shot"),
    surface: t("surface"), ink: t("ink"), onInk: t("on-ink"),
  };
  const pinColor: ExpressionSpecification = ["match", ["get", "kind"], "open", c.open, "build", c.build, "shot", c.shot, c.plan];
  const isPlan: ExpressionSpecification = ["==", ["get", "kind"], "plan"];
  const lineW = (base: number, top: number): ExpressionSpecification => ["interpolate", ["exponential", 1.5], ["zoom"], 6, base, 16, top];

  return {
    version: 8,
    glyphs: TILES.glyphs,
    sources: {
      base: { type: "vector", url: TILES.url },
      places: { type: "geojson", data, cluster: true, clusterMaxZoom: 10, clusterRadius: 42 },
      // Tryb trasy: linia, pas promienia i start/meta; dane i szerokość pasa ustawia MapView.
      route: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
    },
    layers: [
      { id: "land", type: "background", paint: { "background-color": c.land } },
      { id: "park", type: "fill", source: "base", "source-layer": "landcover", filter: ["in", ["get", "class"], ["literal", ["wood", "grass", "farmland"]]], paint: { "fill-color": c.park, "fill-opacity": ["match", ["get", "class"], "wood", 0.9, 0.35] } },
      { id: "park-use", type: "fill", source: "base", "source-layer": "landuse", filter: ["in", ["get", "class"], ["literal", ["park", "cemetery"]]], paint: { "fill-color": c.park } },
      { id: "water", type: "fill", source: "base", "source-layer": "water", paint: { "fill-color": c.water } },
      { id: "river", type: "line", source: "base", "source-layer": "waterway", minzoom: 8, paint: { "line-color": c.water, "line-width": lineW(0.6, 4) } },
      { id: "building", type: "fill", source: "base", "source-layer": "building", minzoom: 14, paint: { "fill-color": c.building } },
      { id: "road-minor", type: "line", source: "base", "source-layer": "transportation", minzoom: 11,
        filter: ["in", ["get", "class"], ["literal", ["minor", "service", "tertiary", "secondary"]]],
        layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.road, "line-width": lineW(0.4, 9) } },
      { id: "road-major", type: "line", source: "base", "source-layer": "transportation", minzoom: 5,
        filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary"]]],
        layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.major, "line-width": lineW(0.8, 14) } },
      { id: "rail", type: "line", source: "base", "source-layer": "transportation", minzoom: 10, filter: ["==", ["get", "class"], "rail"],
        paint: { "line-color": c.line, "line-opacity": 0.35, "line-width": 1, "line-dasharray": [3, 3] } },
      { id: "border", type: "line", source: "base", "source-layer": "boundary", filter: ["<=", ["get", "admin_level"], 4],
        paint: { "line-color": c.line, "line-opacity": ["match", ["get", "admin_level"], 2, 0.6, 0.3], "line-width": 1, "line-dasharray": [4, 2] } },
      // Budynki w 3D (od 9.12.2026): od zoomu 15 wyrastają z płaskich obrysów do swojej wysokości (render_height z OpenMapTiles).
      { id: "building-3d", type: "fill-extrusion", source: "base", "source-layer": "building", minzoom: 15,
        paint: {
          "fill-extrusion-color": c.building,
          "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 15, 0, 16, ["coalesce", ["get", "render_height"], 8]],
          "fill-extrusion-base": ["interpolate", ["linear"], ["zoom"], 15, 0, 16, ["coalesce", ["get", "render_min_height"], 0]],
          "fill-extrusion-opacity": 0.85,
          "fill-extrusion-vertical-gradient": true,
        } },
      { id: "place-label", type: "symbol", source: "base", "source-layer": "place",
        filter: ["in", ["get", "class"], ["literal", ["city", "town", "village", "suburb"]]],
        layout: {
          "text-field": ["coalesce", ["get", "name:pl"], ["get", "name"]],
          "text-font": FONT, "text-transform": "none",
          "text-size": ["match", ["get", "class"], "city", 14, "town", 12, 12],
          "symbol-sort-key": ["match", ["get", "class"], "city", 0, "town", 1, 2],
        },
        minzoom: 5,
        paint: { "text-color": c.label, "text-halo-color": c.land, "text-halo-width": 1.4 } },

      // ---- trasa: pas promienia (status-plan 12%), linia w tuszu, start i meta ----
      { id: "route-band", type: "line", source: "route", filter: ["==", ["geometry-type"], "LineString"],
        layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.plan, "line-opacity": 0.12, "line-width": 0 } },
      { id: "route-casing", type: "line", source: "route", filter: ["==", ["geometry-type"], "LineString"],
        layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.surface, "line-width": lineW(4, 8) } },
      { id: "route-line", type: "line", source: "route", filter: ["==", ["geometry-type"], "LineString"],
        layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.ink, "line-width": lineW(2, 4) } },
      { id: "route-ends", type: "circle", source: "route", filter: ["==", ["geometry-type"], "Point"],
        paint: { "circle-radius": 6, "circle-color": ["case", ["==", ["get", "end"], "start"], c.ink, c.surface], "circle-stroke-color": ["case", ["==", ["get", "end"], "start"], c.surface, c.ink], "circle-stroke-width": ["case", ["==", ["get", "end"], "start"], 2, 3] } },

      // ---- pinezki ----
      { id: "cluster", type: "circle", source: "places", filter: ["has", "point_count"],
        paint: { "circle-color": c.ink, "circle-radius": ["step", ["get", "point_count"], 17, 100, 22], "circle-stroke-color": c.surface, "circle-stroke-width": 3 } },
      { id: "cluster-count", type: "symbol", source: "places", filter: ["has", "point_count"],
        layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": FONT, "text-size": 12, "text-allow-overlap": true },
        paint: { "text-color": c.onInk } },
      // Celebracja oznaczenia (od 9.12.2026): rozchodzący się pierścień w kolorze sfotografowanych; promień i krycie animuje MapView.
      { id: "pulse", type: "circle", source: "places", filter: ["==", ["get", "id"], ""],
        paint: { "circle-radius": 8, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": c.shot, "circle-stroke-width": 3, "circle-stroke-opacity": 0 } },
      { id: "hover", type: "circle", source: "places", filter: ["==", ["get", "id"], ""],
        paint: { "circle-radius": 14.4, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": c.ink, "circle-stroke-width": 1.5 } },
      { id: "approx", type: "symbol", source: "places", filter: ["all", ["!", ["has", "point_count"]], ["get", "approx"]],
        layout: { "icon-image": "approx-ring", "icon-size": 1.2, "icon-allow-overlap": true, "icon-ignore-placement": true },
        paint: { "icon-color": pinColor } },
      { id: "pin", type: "circle", source: "places", filter: ["!", ["has", "point_count"]],
        paint: {
          // Kropki miejsc +20% od 6.12.2026 (było 7 / 2 / 3).
          "circle-radius": 8.4,
          "circle-color": ["case", isPlan, c.surface, pinColor],
          "circle-stroke-color": ["case", isPlan, c.plan, c.surface],
          "circle-stroke-width": ["case", isPlan, 3.6, 2.4],
        } },
      { id: "selected-halo", type: "circle", source: "places", filter: ["==", ["get", "id"], ""],
        paint: { "circle-radius": 16, "circle-color": c.ink } },
      { id: "selected", type: "circle", source: "places", filter: ["==", ["get", "id"], ""],
        paint: {
          "circle-radius": 11,
          "circle-color": ["case", isPlan, c.surface, pinColor],
          "circle-stroke-color": ["case", isPlan, c.plan, c.surface],
          "circle-stroke-width": ["case", isPlan, 4, 3],
        } },
      { id: "stop-number", type: "symbol", source: "places", filter: ["all", ["!", ["has", "point_count"]], [">", ["get", "stop"], 0]],
        layout: {
          "icon-image": "stop-badge", "icon-offset": [16, -16], "icon-allow-overlap": true, "icon-ignore-placement": true,
          "text-field": ["to-string", ["get", "stop"]], "text-font": FONT, "text-size": 12, "text-offset": [1.33, -1.33],
          "text-allow-overlap": true, "text-ignore-placement": true,
        },
        paint: { "icon-color": c.ink, "text-color": c.onInk } },
    ],
  };
}

/** Obrazy SDF (kolorowane przez icon-color): przerywany pierścień i kółko pod numer przystanku. */
export function pinImages(ratio: number) {
  const ring = (() => {
    const s = 30 * ratio, cv = document.createElement("canvas");
    cv.width = cv.height = s;
    const g = cv.getContext("2d")!;
    g.strokeStyle = "#fff"; g.lineWidth = 1.6 * ratio; g.setLineDash([3 * ratio, 2.4 * ratio]);
    g.beginPath(); g.arc(s / 2, s / 2, 12.5 * ratio, 0, Math.PI * 2); g.stroke();
    return g.getImageData(0, 0, s, s);
  })();
  const badge = (() => {
    const s = 20 * ratio, cv = document.createElement("canvas");
    cv.width = cv.height = s;
    const g = cv.getContext("2d")!;
    g.fillStyle = "#fff"; g.beginPath(); g.arc(s / 2, s / 2, 9 * ratio, 0, Math.PI * 2); g.fill();
    return g.getImageData(0, 0, s, s);
  })();
  return { ring, badge };
}

// ---------- satelita (korekta lokalizacji i formularz miejsca, od 7.12.2026) ----------

/** Zdjęcia satelitarne są tylko z kluczem MapTiler; bez niego przełącznika nie ma. */
export const HAS_SATELLITE = !!KEY;

/** Włącza albo wyłącza warstwę zdjęć satelitarnych. Źródło dodaje się dopiero przy pierwszym włączeniu,
 *  żeby zwykła mapa nie pobierała kafelków satelity. Nazwy miejscowości zostają nad zdjęciem. */
export function setSatellite(m: import("maplibre-gl").Map, on: boolean) {
  if (!KEY) return;
  const apply = () => {
    if (!m.getSource("satellite")) {
      m.addSource("satellite", { type: "raster", url: `https://api.maptiler.com/tiles/satellite-v2/tiles.json?key=${KEY}`, tileSize: 256 });
      m.addLayer({ id: "satellite", type: "raster", source: "satellite", layout: { visibility: "none" } }, m.getLayer("place-label") ? "place-label" : undefined);
    }
    m.setLayoutProperty("satellite", "visibility", on ? "visible" : "none");
  };
  if (m.isStyleLoaded()) apply(); else m.once("load", apply);
}
