// Formularz miejsca (SPEC: Dodawanie i edycja miejsc, Propozycje): jedno okno do ręcznego dodania,
// „Edytuj dane” istniejącego miejsca i „Popraw i dodaj” propozycji z przeglądu.
// Mapa z pinezką do przeciągnięcia (jak korekta lokalizacji), obok pola danych.

import { useEffect, useRef, useState } from "react";
import maplibregl, { type Map as MlMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Place, PlaceDraft } from "./supabase";
import type { LatLng } from "./logic/geo";
import { COORDS_ERROR, formatCoords, parseCoords, round6 } from "./logic/coords";
import { STATUS_LABEL, STATUSES, type Category } from "./logic/labels";
import { geocode, MIN_QUERY, reverseCity, type Address } from "./geocode";
import { buildStyle } from "./mapStyle";
import SatelliteToggle from "./SatelliteToggle";

const EMPTY = { type: "FeatureCollection" as const, features: [] };
const POLAND = { lat: 52.07, lng: 19.48 };

export type PlaceFormMode = "add" | "edit" | "review";

const TITLE: Record<PlaceFormMode, string> = { add: "Nowe miejsce", edit: "Edytuj dane", review: "Popraw i dodaj" };
const SAVE: Record<PlaceFormMode, string> = { add: "Dodaj do atlasu", edit: "Zapisz", review: "Dodaj do atlasu" };

export default function PlaceForm(props: {
  mode: PlaceFormMode;
  place?: Place;
  /** Punkt startowy nowego miejsca (prawy klik na mapie) albo null. */
  at?: LatLng | null;
  here: LatLng | null;
  categories: Category[];
  onSave: (d: PlaceDraft) => Promise<string | null>;
  onClose: () => void;
}) {
  const p = props.place;
  const start: LatLng | null = p ? { lat: p.lat, lng: p.lng } : props.at ?? null;
  const [pos, setPos] = useState<LatLng | null>(start);
  const [name, setName] = useState(p?.name ?? "");
  // Typ spoza Twojej listy (np. wpisany przez przegląd) trzeba wybrać od nowa.
  const offList = !!p && !props.categories.some((c) => c.id === p.cat);
  const [cat, setCat] = useState(p && !offList ? p.cat : "");
  const [status, setStatus] = useState<Place["status"]>(p?.status ?? "plan");
  const [date, setDate] = useState(p?.date ?? "");
  const [sort, setSort] = useState(p?.sort ?? "");
  const [city, setCity] = useState(p?.city ?? "");
  const [note, setNote] = useState(p?.note ?? "");
  const [src, setSrc] = useState(p?.src ?? "");
  const cityTouched = useRef(!!p?.city);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Address[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const pin = useRef<maplibregl.Marker | null>(null);
  const kind = p?.shot ? "shot" : status;

  // Mapa z pinezką; bez punktu startowego pinezka pojawia się po stuknięciu w mapę albo wyborze adresu.
  useEffect(() => {
    if (!box.current) return;
    const c = start ?? props.here ?? POLAND;
    const m = new maplibregl.Map({
      container: box.current, style: buildStyle(EMPTY), center: [c.lng, c.lat], zoom: start ? 16 : props.here ? 12 : 5.6,
      attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    map.current = m;
    m.on("click", (e) => place({ lat: e.lngLat.lat, lng: e.lngLat.lng }, false));
    if (start) place(start, false);
    return () => { m.remove(); map.current = null; pin.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { pin.current?.getElement().setAttribute("class", `fix-pin ${kind}`); }, [kind]);

  const place = (at: LatLng, fly: boolean) => {
    const m = map.current;
    if (!m) return;
    setPos(at); setErr("");
    if (!pin.current) {
      const el = document.createElement("div");
      el.className = `fix-pin ${kind}`;
      el.setAttribute("aria-label", "Lokalizacja miejsca, przeciągnij");
      const mk = new maplibregl.Marker({ element: el, draggable: true }).setLngLat([at.lng, at.lat]).addTo(m);
      mk.on("dragstart", () => el.classList.add("dragging"));
      mk.on("dragend", () => { el.classList.remove("dragging"); const q = mk.getLngLat(); setPos({ lat: q.lat, lng: q.lng }); });
      pin.current = mk;
    } else pin.current.setLngLat([at.lng, at.lat]);
    if (fly) m.flyTo({ center: [at.lng, at.lat], zoom: Math.max(m.getZoom(), 16), duration: 700 });
  };

  // Miejscowość podpowiada się z punktu, dopóki nie wpiszesz własnej.
  useEffect(() => {
    if (!pos || cityTouched.current) return;
    const ac = new AbortController();
    const t = setTimeout(() => { reverseCity(pos, ac.signal).then((c) => { if (c && !cityTouched.current) setCity(c); }).catch(() => {}); }, 400);
    return () => { clearTimeout(t); ac.abort(); };
  }, [pos]);

  // Pole lokalizacji: współrzędne i linki ustawiają pinezkę od razu, reszta szuka adresu.
  useEffect(() => {
    const q = query.trim();
    if (q.length < MIN_QUERY || parseCoords(q).ok) { setHits([]); return; }
    const ac = new AbortController();
    const t = setTimeout(() => { geocode(q, props.here, ac.signal).then(setHits).catch(() => {}); }, 300);
    return () => { clearTimeout(t); ac.abort(); };
  }, [query, props.here]);

  const applyQuery = (v: string) => {
    const r = parseCoords(v);
    if (r.ok) { place({ lat: r.lat, lng: r.lng }, true); setQuery(""); return; }
    if (r.reason === "short-link" || r.reason === "outside") setErr(COORDS_ERROR[r.reason]);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) props.onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, props]);

  const save = async () => {
    if (!name.trim()) { setErr("Wpisz nazwę miejsca"); return; }
    if (!cat) { setErr("Wybierz typ"); return; }
    if (!pos) { setErr("Ustaw lokalizację: stuknij w mapę, wyszukaj adres albo wklej współrzędne"); return; }
    setBusy(true); setErr("");
    const at = round6(pos);
    const t = (v: string) => v.trim() || null;
    const msg = await props.onSave({
      name: name.trim(), cat, status, city: t(city), date: t(date), sort: sort || null, note: t(note), src: t(src), lat: at.lat, lng: at.lng,
    });
    if (msg) { setErr(msg); setBusy(false); return; }
    props.onClose();
  };

  return (
    <div className="fix-layer pf-layer" role="dialog" aria-label={TITLE[props.mode]}>
      <header className="fix-head">
        <div className="t">
          <strong>{TITLE[props.mode]}</strong>
          <span>{props.mode === "add" ? "Ręcznie, od razu w atlasie" : p?.name}</span>
        </div>
        <button className="wn-btn secondary" disabled={busy} onClick={props.onClose}>Anuluj</button>
        <button className="wn-btn primary" disabled={busy} onClick={save}>{busy ? "Zapisuję…" : SAVE[props.mode]}</button>
      </header>
      <div className="pf-body">
        <div className="pf-map" ref={box} aria-label="Mapa: stuknij w miejsce budynku albo przeciągnij pinezkę"><SatelliteToggle map={map} /></div>
        <div className="pf-panel">
          <div className="field loc">
            <span>Lokalizacja</span>
            <div className="pf-search">
              <input value={query} placeholder="Adres, współrzędne albo link z Google Maps" autoComplete="off" spellCheck={false}
                onChange={(e) => { setQuery(e.target.value); if (err) setErr(""); }}
                onPaste={(e) => { const v = e.clipboardData.getData("text"); if (v && parseCoords(v).ok) { e.preventDefault(); applyQuery(v); } }}
                onKeyDown={(e) => { if (e.key === "Enter") { if (hits[0]) { place(hits[0], true); setQuery(""); setHits([]); } else applyQuery(query); } }} />
              {hits.length > 0 && (
                <ul className="pf-hits" role="listbox">
                  {hits.map((h) => (
                    <li key={h.id}><button onClick={() => { place(h, true); setQuery(""); setHits([]); }}><b>{h.label}</b><span>{h.sub}</span></button></li>
                  ))}
                </ul>
              )}
            </div>
            <span className="hint">{pos ? <><span className="wn-num">{formatCoords(pos)}</span> · przeciągnij pinezkę, żeby poprawić</> : "Albo stuknij w mapę w miejscu budynku"}</span>
          </div>

          <label className="field">
            <span>Nazwa</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Np. Galeria Młociny" />
          </label>

          <label className="field">
            <span>Typ</span>
            <select value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="" disabled>Wybierz typ</option>
              {props.categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            {offList && !cat && <span className="hint">Przegląd zaproponował typ „{p!.cat}”, którego nie ma na Twojej liście</span>}
          </label>

          <div className="field">
            <span>Status</span>
            <div className="wn-seg" role="group" aria-label="Status">
              {STATUSES.map((s) => (
                <button key={s} aria-pressed={status === s} onClick={() => setStatus(s)}><i className={`legend ${s}`} aria-hidden="true" />{STATUS_LABEL[s]}</button>
              ))}
            </div>
          </div>

          <div className="pf-row">
            <label className="field grow">
              <span>Termin</span>
              <input value={date} onChange={(e) => setDate(e.target.value)} placeholder="Np. otwarcie: wiosna 2027" />
            </label>
            <label className="field">
              <span>Miesiąc i rok</span>
              <input type="month" value={sort} onChange={(e) => setSort(e.target.value)} />
            </label>
          </div>

          <label className="field">
            <span>Miejscowość</span>
            <input value={city} onChange={(e) => { cityTouched.current = true; setCity(e.target.value); }} placeholder="Uzupełni się z mapy" />
          </label>

          <label className="field">
            <span>Notatka</span>
            <textarea value={note} rows={3} onChange={(e) => setNote(e.target.value)} placeholder="Co tam powstaje, co warto sfotografować" />
          </label>

          <label className="field">
            <span>Źródło</span>
            <input value={src} type="url" inputMode="url" onChange={(e) => setSrc(e.target.value)} placeholder="https://…" />
          </label>

          {err && <p className="err" role="alert">{err}</p>}
          {props.mode !== "add" && <p className="hint">Zmienione pola zostaną Twoje: cotygodniowy przegląd ich nie nadpisze.</p>}
        </div>
      </div>
    </div>
  );
}
