// Korekta lokalizacji (SPEC: Korekta lokalizacji, KA-T9): mapa na cały ekran z pinezką do przeciągnięcia
// albo wklejone współrzędne / link z Google Maps. Stara pozycja zostaje jako przerywany okrąg.
// Zapis ustawia lokalizację jako dokładną i ręczną (przegląd jej nie nadpisze).

import { useEffect, useRef, useState } from "react";
import maplibregl, { type Map as MlMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Place } from "./supabase";
import type { LatLng } from "./logic/geo";
import { distanceKm, formatDistance } from "./logic/geo";
import { COORDS_ERROR, formatCoords, parseCoords, round6 } from "./logic/coords";
import { buildStyle } from "./mapStyle";
import SatelliteToggle from "./SatelliteToggle";

const EMPTY = { type: "FeatureCollection" as const, features: [] };

export default function LocationFix(props: { place: Place; onSave: (at: LatLng) => Promise<string | null>; onClose: () => void }) {
  const { place } = props;
  const start = { lat: place.lat, lng: place.lng };
  const [pos, setPos] = useState<LatLng>(start);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const pin = useRef<maplibregl.Marker | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const moved = distanceKm(start, pos) * 1000 >= 1; // poniżej metra to ten sam punkt
  const kind = place.shot ? "shot" : place.status;

  useEffect(() => {
    if (!box.current) return;
    const m = new maplibregl.Map({
      container: box.current, style: buildStyle(EMPTY), center: [start.lng, start.lat], zoom: place.approx ? 15 : 17,
      attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    map.current = m;
    // Telefon: panel zasłania dół mapy, więc punkt startowy stoi na środku widocznej części.
    if (window.matchMedia("(max-width: 899px)").matches && panel.current) {
      m.setPadding({ top: 0, left: 0, right: 0, bottom: panel.current.offsetHeight });
      m.jumpTo({ center: [start.lng, start.lat] });
    }

    const old = document.createElement("div");
    old.className = `fix-old ${kind}`;
    old.title = "Poprzednia lokalizacja";
    new maplibregl.Marker({ element: old }).setLngLat([start.lng, start.lat]).addTo(m);

    const el = document.createElement("div");
    el.className = `fix-pin ${kind}`;
    el.setAttribute("aria-label", "Nowa lokalizacja, przeciągnij");
    const mk = new maplibregl.Marker({ element: el, draggable: true }).setLngLat([start.lng, start.lat]).addTo(m);
    mk.on("dragstart", () => el.classList.add("dragging"));
    mk.on("drag", () => { const p = mk.getLngLat(); setPos({ lat: p.lat, lng: p.lng }); });
    mk.on("dragend", () => { el.classList.remove("dragging"); const p = mk.getLngLat(); setPos({ lat: p.lat, lng: p.lng }); });
    pin.current = mk;

    // Stuknięcie w mapę przenosi pinezkę w to miejsce.
    m.on("click", (e) => { mk.setLngLat(e.lngLat); setPos({ lat: e.lngLat.lat, lng: e.lngLat.lng }); setErr(""); });

    return () => { m.remove(); map.current = null; pin.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) props.onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, props]);

  const apply = (value: string) => {
    const r = parseCoords(value);
    if (!r.ok) { setErr(COORDS_ERROR[r.reason]); return; }
    setErr("");
    const p = { lat: r.lat, lng: r.lng };
    setPos(p);
    pin.current?.setLngLat([p.lng, p.lat]);
    map.current?.flyTo({ center: [p.lng, p.lat], zoom: Math.max(map.current.getZoom(), 17), duration: 700 });
  };

  const save = async () => {
    setBusy(true);
    const msg = await props.onSave(round6(pos));
    if (msg) { setErr(msg); setBusy(false); return; }
    props.onClose();
  };

  const reset = () => {
    setPos(start); setErr("");
    pin.current?.setLngLat([start.lng, start.lat]);
    map.current?.easeTo({ center: [start.lng, start.lat], duration: 500 });
  };

  return (
    <div className="fix-layer" role="dialog" aria-label={`Popraw lokalizację: ${place.name}`}>
      <header className="fix-head">
        <div className="t">
          <strong>Popraw lokalizację</strong>
          <span>{place.name}</span>
        </div>
        <button className="wn-btn secondary" disabled={busy} onClick={props.onClose}>Anuluj</button>
        <button className="wn-btn primary" disabled={!moved || busy} onClick={save}>{busy ? "Zapisuję…" : "Zapisz"}</button>
      </header>
      <div className="fix-map" ref={box} aria-label="Mapa: przeciągnij pinezkę albo stuknij w miejsce budynku"><SatelliteToggle map={map} /></div>
      <div className="fix-panel" ref={panel}>
        <p className="hint">Przeciągnij pinezkę albo stuknij w mapę w miejscu budynku.</p>
        <div className="readout">
          <span className="wn-num">{formatCoords(pos)}</span>
          {moved
            ? <span className="moved"><i className={`legend ${kind}`} aria-hidden="true" />{formatDistance(distanceKm(start, pos))} od poprzedniej <button className="wn-link" onClick={reset}>Przywróć</button></span>
            : <span className="moved">{place.approx ? "Lokalizacja przybliżona" : "Obecna lokalizacja"}</span>}
        </div>
        <label className="field">
          <span>Albo wklej współrzędne lub link z Google Maps</span>
          <div className="paste">
            <input value={text} inputMode="url" autoComplete="off" spellCheck={false} placeholder="52.2297, 21.0122"
              onChange={(e) => { setText(e.target.value); if (err) setErr(""); }}
              onPaste={(e) => { const v = e.clipboardData.getData("text"); if (v) { e.preventDefault(); setText(v); apply(v); } }}
              onKeyDown={(e) => { if (e.key === "Enter") apply(text); }} />
            <button className="wn-btn secondary" disabled={!text.trim()} onClick={() => apply(text)}>Ustaw</button>
          </div>
        </label>
        {err && <p className="err" role="alert">{err}</p>}
      </div>
    </div>
  );
}
