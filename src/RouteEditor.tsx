// Nowa trasa i edycja trasy (SPEC: Trasy, KA-R2, KA-R3): start i meta w dowolnym miejscu w Polsce,
// do 3 punktów pośrednich, podgląd przebiegu i długości na mapie przed zapisem.

import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl, { type GeoJSONSource, type Map as MlMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Place, Route, Waypoint } from "./supabase";
import type { LatLng } from "./logic/geo";
import { encodePoints, formatRouteKm, routeEnds, routeLengthKm, routeLine } from "./logic/route";
import { fold } from "./logic/text";
import { buildStyle } from "./mapStyle";
import { routeGeoJSON } from "./MapView";
import { MIN_QUERY, useAddresses } from "./geocode";
import { ROUTE_FAILED, routeThrough } from "./routing";
import Icon from "./Icon";

const EMPTY = { type: "FeatureCollection" as const, features: [] };
const MAX_VIA = 3;

type Slot = { key: number; point: Waypoint | null };

let seq = 0;
const slot = (point: Waypoint | null = null): Slot => ({ key: ++seq, point });

/** Krótka nazwa do podpowiedzi nazwy trasy: „Kraków” z „Kraków, małopolskie”. */
const short = (label: string) => label.split(",")[0].trim();

function initialSlots(route?: Route): Slot[] {
  if (route?.waypoints && route.waypoints.length >= 2) return route.waypoints.map((w) => slot(w));
  if (route) {
    // Trasa sprzed kroku 10: start i meta z przebiegu, nazwy z nazwy trasy.
    const line = routeLine(route);
    const [a, b] = routeEnds(route.name);
    if (line.length >= 2) return [slot({ label: a, ...line[0] }), slot({ label: b, ...line[line.length - 1] })];
  }
  return [slot(), slot()];
}

export default function RouteEditor(props: {
  route?: Route; places: Place[]; here: LatLng | null;
  onSave: (input: { id?: string; name: string; waypoints: Waypoint[]; points: string }) => Promise<{ id: string } | { error: string }>;
  onDelete?: () => Promise<string | null>;
  onSaved: (id: string) => void;
  onClose: () => void;
}) {
  const { route } = props;
  const [slots, setSlots] = useState<Slot[]>(() => initialSlots(route));
  const [name, setName] = useState(route?.name ?? "");
  const [nameTouched, setNameTouched] = useState(!!route);
  const [preview, setPreview] = useState<{ line: LatLng[]; km: number } | null>(() => {
    if (!route) return null;
    const line = routeLine(route);
    return line.length >= 2 ? { line, km: routeLengthKm(line) } : null;
  });
  const [routing, setRouting] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const changed = useRef(false); // przebieg liczymy dopiero po zmianie punktów (przy edycji jest zapisany)
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const loaded = useRef(false); // styl gotowy (isStyleLoaded bywa false, dopóki dociągają się kafelki)

  const points = slots.map((s) => s.point);
  const ready = points.every(Boolean) && points.length >= 2;
  const pointsKey = points.map((p) => (p ? `${p.lat.toFixed(5)},${p.lng.toFixed(5)}` : "-")).join(";");

  // Podpowiedź nazwy: „Start → Meta”, dopóki nazwa nie została zmieniona ręcznie.
  useEffect(() => {
    if (nameTouched) return;
    const a = points[0], b = points[points.length - 1];
    setName(a && b ? `${short(a.label)} → ${short(b.label)}` : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointsKey, nameTouched]);

  // Przebieg drogami po każdej zmianie punktów (z opóźnieniem, żeby nie pytać serwera przy każdym kliknięciu).
  useEffect(() => {
    if (!changed.current) return;
    if (!ready) { setPreview(null); setErr(""); return; }
    const ctl = new AbortController();
    setRouting(true); setErr("");
    const t = window.setTimeout(() => {
      routeThrough(points as Waypoint[], ctl.signal)
        .then((r) => { setPreview(r); setRouting(false); })
        .catch((e) => { if ((e as Error).name === "AbortError") return; setPreview(null); setRouting(false); setErr(ROUTE_FAILED); });
    }, 350);
    return () => { window.clearTimeout(t); ctl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointsKey]);

  // Mapa podglądu.
  useEffect(() => {
    if (!box.current) return;
    const m = new maplibregl.Map({
      container: box.current, style: buildStyle(EMPTY), bounds: [[14.07, 49.0], [24.15, 54.9]], fitBoundsOptions: { padding: 24 },
      attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    map.current = m;
    m.on("load", () => { loaded.current = true; drawRoute(); fit(); });
    return () => { m.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const panelRef = useRef<HTMLDivElement>(null);
  const padding = () => {
    const phone = window.matchMedia("(max-width: 899px)").matches;
    const h = panelRef.current?.offsetHeight ?? 0, w = panelRef.current?.offsetWidth ?? 0;
    const p = phone ? { top: 40, left: 40, right: 40, bottom: h + 40 } : { top: 48, left: w + 64, right: 48, bottom: 48 };
    // Panel nie może zająć całej mapy: wtedy dopasowanie widoku nie ma sensu (i MapLibre zwraca błąd).
    const cv = map.current?.getCanvas();
    const cw = cv?.clientWidth ?? 0, ch = cv?.clientHeight ?? 0;
    if (p.left + p.right > cw - 80) { p.left = Math.min(p.left, Math.max(0, cw / 2 - 40)); p.right = Math.min(p.right, Math.max(0, cw / 4)); }
    if (p.top + p.bottom > ch - 80) { p.bottom = Math.min(p.bottom, Math.max(0, ch / 2 - 40)); p.top = Math.min(p.top, Math.max(0, ch / 4)); }
    return p;
  };
  const fit = () => {
    const m = map.current;
    const pts: LatLng[] = preview?.line ?? (points.filter(Boolean) as LatLng[]);
    if (!m || !pts.length) return;
    try {
      // Margines na panel ustawiony w mapie na stałe; opcja `padding` w easeTo/fitBounds dodałaby się do niego drugi raz.
      m.setPadding(padding());
      if (pts.length === 1) { m.easeTo({ center: [pts[0].lng, pts[0].lat], zoom: 10, duration: 500 }); return; }
      let w = 180, s = 90, e = -180, n = -90;
      for (const p of pts) { w = Math.min(w, p.lng); e = Math.max(e, p.lng); s = Math.min(s, p.lat); n = Math.max(n, p.lat); }
      m.fitBounds([[w, s], [e, n]], { padding: 0, maxZoom: 12, duration: 600 });
    } catch (err) {
      console.warn("Dopasowanie mapy trasy:", err, padding(), m.getCanvas().clientWidth, m.getCanvas().clientHeight);
    }
  };
  const drawRoute = () => {
    const m = map.current;
    (m?.getSource("route") as GeoJSONSource | undefined)?.setData(preview ? routeGeoJSON(preview.line) : EMPTY);
  };
  useEffect(() => { if (loaded.current) { drawRoute(); fit(); } }, [preview]);

  // Znaczniki punktów: A, 1–3, B.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    markers.current.forEach((mk) => mk.remove());
    markers.current = slots.flatMap((s, i) => {
      if (!s.point) return [];
      const el = document.createElement("div");
      el.className = "rt-point";
      el.textContent = i === 0 ? "A" : i === slots.length - 1 ? "B" : String(i);
      el.title = s.point.label;
      return [new maplibregl.Marker({ element: el }).setLngLat([s.point.lng, s.point.lat]).addTo(m)];
    });
    if (!preview) fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointsKey, slots.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) props.onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, props]);

  const setPoint = (i: number, p: Waypoint | null) => { changed.current = true; setSlots((cur) => cur.map((s, k) => (k === i ? { ...s, point: p } : s))); };
  const addVia = () => { changed.current = true; setSlots((cur) => [...cur.slice(0, -1), slot(), cur[cur.length - 1]]); };
  const removeVia = (i: number) => { changed.current = true; setSlots((cur) => cur.filter((_, k) => k !== i)); };
  const swap = () => { changed.current = true; setSlots((cur) => [...cur].reverse()); };

  const canSave = ready && !!preview && !routing && !busy && name.trim().length > 0;
  const save = async () => {
    if (!preview || !ready) return;
    setBusy(true); setErr("");
    const r = await props.onSave({ id: route?.id, name: name.trim(), waypoints: points as Waypoint[], points: encodePoints(preview.line) });
    if ("error" in r) { setErr(r.error); setBusy(false); return; }
    props.onSaved(r.id);
  };
  const destroy = async () => {
    if (!props.onDelete) return;
    setBusy(true);
    const msg = await props.onDelete();
    if (msg) { setErr(msg); setBusy(false); setConfirmDelete(false); return; }
    props.onClose();
  };

  const title = route ? "Edytuj trasę" : "Nowa trasa";
  return (
    <div className="fix-layer route-editor" role="dialog" aria-label={title}>
      <header className="fix-head">
        <div className="t"><strong>{title}</strong><span>{route ? route.name : "Start i meta w dowolnym miejscu w Polsce"}</span></div>
        <button className="wn-btn secondary" disabled={busy} onClick={props.onClose}>Anuluj</button>
        <button className="wn-btn primary" disabled={!canSave} onClick={save}>{busy ? "Zapisuję…" : "Zapisz"}</button>
      </header>
      <div className="fix-map" ref={box} aria-label="Podgląd trasy" />
      <div className="fix-panel rt-panel" ref={panelRef}>
        <div className="rt-points">
          {slots.map((s, i) => {
            const isStart = i === 0, isEnd = i === slots.length - 1;
            const label = isStart ? "Start" : isEnd ? "Meta" : `Przez (${i})`;
            return (
              <div key={s.key} className="rt-row">
                <span className={`rt-dot${isStart ? " start" : isEnd ? " end" : ""}`} aria-hidden="true">{isStart ? "A" : isEnd ? "B" : i}</span>
                <PointField label={label} value={s.point} places={props.places} here={props.here} allowHere={isStart}
                  disabled={busy} onChange={(p) => setPoint(i, p)} />
                {!isStart && !isEnd
                  ? <button className="wn-btn-icon" aria-label={`Usuń punkt pośredni ${i}`} disabled={busy} onClick={() => removeVia(i)}><Icon name="zamknij" /></button>
                  : isStart ? <button className="wn-btn-icon" aria-label="Zamień start z metą" title="Zamień start z metą" disabled={busy} onClick={swap}><Icon name="przywroc" /></button>
                  : <span />}
              </div>
            );
          })}
          {slots.length - 2 < MAX_VIA && (
            <button className="wn-link rt-add" disabled={busy} onClick={addVia}><Icon name="plus" />Dodaj punkt pośredni</button>
          )}
        </div>
        <label className="field">
          <span>Nazwa trasy</span>
          <input value={name} disabled={busy} placeholder="Kraków → Zakopane" onChange={(e) => { setName(e.target.value); setNameTouched(true); }} />
        </label>
        <p className="rt-status" aria-live="polite">
          {routing ? "Wyznaczam trasę…"
            : preview ? <><span className="wn-num">{formatRouteKm(preview.km)}</span>{slots.length > 2 ? ` · przez ${slots.length - 2} ${slots.length - 2 === 1 ? "punkt" : "punkty"}` : ""}</>
            : ready ? "" : "Wybierz start i metę."}
        </p>
        {err && <p className="err" role="alert">{err}</p>}
        {route && props.onDelete && (confirmDelete ? (
          <div className="confirm" role="alertdialog" aria-label="Usunąć trasę?">
            <strong>Usunąć trasę „{route.name}”?</strong>
            <p>Miejsca zostają bez zmian.</p>
            <div className="row">
              <button className="wn-btn secondary" disabled={busy} onClick={() => setConfirmDelete(false)}>Anuluj</button>
              <button className="wn-btn danger" disabled={busy} onClick={destroy}>Usuń trasę</button>
            </div>
          </div>
        ) : (
          <button className="wn-link danger rt-delete" disabled={busy} onClick={() => setConfirmDelete(true)}>Usuń trasę</button>
        ))}
      </div>
    </div>
  );
}

/** Pole punktu: miejsce z atlasu, adres albo miejscowość, a dla startu także „Moja lokalizacja”. */
function PointField(props: {
  label: string; value: Waypoint | null; places: Place[]; here: LatLng | null; allowHere: boolean; disabled: boolean;
  onChange: (p: Waypoint | null) => void;
}) {
  const [text, setText] = useState(props.value?.label ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  useEffect(() => { setText(props.value?.label ?? ""); }, [props.value]);
  const q = text.trim();
  const typing = open && q !== (props.value?.label ?? "");
  // Bez podpowiadania okolicy: start i meta to zwykle miasta, a nie ulice obok mnie.
  const { addresses, loading } = useAddresses(typing ? q : "", null);
  const atlas = useMemo(() => {
    if (!typing || q.length < 2) return [];
    const f = fold(q);
    return props.places.filter((p) => fold(p.name).includes(f) || fold(p.city).includes(f)).slice(0, 3);
  }, [typing, q, props.places]);

  type Opt = { key: string; label: string; sub: string; point: Waypoint };
  const opts: Opt[] = [
    ...(props.allowHere && props.here && open && (!q || "moja lokalizacja".includes(fold(q))) ? [{ key: "here", label: "Moja lokalizacja", sub: "bieżąca pozycja", point: { label: "Moja lokalizacja", ...props.here } }] : []),
    // Najpierw adresy i miejscowości (start i meta to zwykle miasta), potem miejsca z atlasu.
    ...addresses.map((a) => ({ key: `a:${a.id}`, label: a.label, sub: a.sub, point: { label: a.sub ? `${a.label}, ${a.sub}` : a.label, lat: a.lat, lng: a.lng } })),
    ...atlas.map((p) => ({ key: `p:${p.id}`, label: p.name, sub: `miejsce z atlasu${p.city ? ` · ${p.city}` : ""}`, point: { label: p.city ? `${p.name}, ${p.city}` : p.name, lat: p.lat, lng: p.lng } })),
  ];
  const pick = (o: Opt) => { props.onChange(o.point); setText(o.point.label); setOpen(false); };

  return (
    <div className="rt-field">
      <input value={text} disabled={props.disabled} aria-label={props.label} placeholder={props.label === "Start" ? "Start: adres, miejscowość albo miejsce" : props.label === "Meta" ? "Meta: adres, miejscowość albo miejsce" : "Przez: np. Gdańsk"}
        role="combobox" aria-expanded={open && opts.length > 0} autoComplete="off" spellCheck={false}
        onFocus={() => { setOpen(true); setActive(0); }}
        onBlur={() => window.setTimeout(() => { setOpen(false); setText(props.value?.label ?? ""); }, 150)}
        onChange={(e) => { setText(e.target.value); setOpen(true); setActive(0); if (props.value) props.onChange(null); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, opts.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          else if (e.key === "Enter" && opts[active]) { e.preventDefault(); pick(opts[active]); }
        }} />
      {open && (opts.length > 0 || (typing && q.length >= MIN_QUERY)) && (
        <ul className="rt-suggest" role="listbox">
          {opts.map((o, i) => (
            <li key={o.key} role="option" aria-selected={i === active} onMouseDown={(e) => { e.preventDefault(); pick(o); }} onMouseEnter={() => setActive(i)}>
              <span className="l">{o.label}</span>{o.sub && <span className="s">{o.sub}</span>}
            </li>
          ))}
          {opts.length === 0 && <li className="empty">{loading ? "Szukam…" : "Nic nie znaleziono"}</li>}
        </ul>
      )}
    </div>
  );
}
