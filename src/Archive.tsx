// Archiwum sesji zdjęciowych (SPEC: Wersja desktopowa, Archiwum), miniatury sesji w panelu miejsca
// i duży podgląd zdjęć.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Place } from "./supabase";
import type { PhotoSession } from "./data";
import Icon from "./Icon";
import { categoryLabel } from "./logic/labels";

export function dmy(iso?: string): string | undefined {
  if (!iso) return undefined;
  const [y, m, d] = iso.split("-").map(Number);
  return `${d}.${m}.${y}`;
}

/** Polska odmiana: 1 sesja, 2 sesje, 5 sesji. */
function plural(n: number, one: string, few: string, many: string): string {
  const last = n % 10, tens = n % 100;
  return `${n} ${n === 1 ? one : last >= 2 && last <= 4 && (tens < 12 || tens > 14) ? few : many}`;
}

function photosLabel(n: number): string {
  return n === 0 ? "brak zdjęć" : plural(n, "zdjęcie", "zdjęcia", "zdjęć");
}

const newestFirst = (a: PhotoSession, b: PhotoSession) => b.shot_on.localeCompare(a.shot_on);
/** Własna kolejność: ułożone według `position`, nieułożone na końcu od najnowszej. */
const customOrder = (a: PhotoSession, b: PhotoSession) =>
  a.position !== null && b.position !== null ? a.position - b.position
    : a.position !== null ? -1 : b.position !== null ? 1 : newestFirst(a, b);

type Sort = "shot_on" | "created_at" | "custom";
const SORT_KEY = "wn-archive-sort";

/** Przenosi `id` w pełnej liście tak, żeby stanął między sąsiadami z widocznej (przefiltrowanej) kolejności. */
function moveInFull(full: string[], shown: string[], id: string): string[] {
  const rest = full.filter((x) => x !== id);
  const i = shown.indexOf(id);
  const next = shown[i + 1], prev = shown[i - 1];
  const at = next !== undefined ? rest.indexOf(next) : prev !== undefined ? rest.indexOf(prev) + 1 : rest.length;
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

export type ViewerState = { session: PhotoSession; index: number };

// ---------- sesje w panelu miejsca ----------

const STRIP_MAX = 8;

export function SessionStrip(props: { sessions: PhotoSession[]; onOpen: (v: ViewerState) => void; onEdit: () => void }) {
  if (!props.sessions.length) return null;
  const many = props.sessions.length > 1;
  return (
    <section className="wn-sessions" aria-label="Sesje zdjęciowe">
      <div className="top">
        <h3>Sesje zdjęciowe</h3>
        {/* Jedno wejście do edycji wszystkich sesji miejsca (od 6.12.2026). */}
        <button className="wn-link edit" onClick={props.onEdit} aria-label={many ? "Edytuj sesje zdjęciowe" : "Edytuj sesję zdjęciową"}>Edytuj</button>
      </div>
      {[...props.sessions].sort(newestFirst).map((s) => {
        const extra = s.photos.length - STRIP_MAX;
        return (
          <div key={s.id} className="wn-session">
            {s.photos.length > 0 && (
              <div className="thumbs">
                {s.photos.slice(0, STRIP_MAX).map((ph, i) => (
                  <button key={ph.id} aria-label={`Zdjęcie ${i + 1}`} onClick={() => props.onOpen({ session: s, index: i })}>
                    <img src={ph.thumb} alt="" loading="lazy" />
                    {i === STRIP_MAX - 1 && extra > 0 && <span className="more">+{extra}</span>}
                  </button>
                ))}
              </div>
            )}
            <div className="head">
              <span className="wn-num">{dmy(s.shot_on)}</span><span>{s.photos.length ? photosLabel(s.photos.length) : "brak zdjęć"}</span>
            </div>
            {s.note && <p className="note">{s.note}</p>}
          </div>
        );
      })}
    </section>
  );
}

// ---------- duży podgląd ----------

export function Viewer(props: { state: ViewerState; place?: Place; onClose: () => void }) {
  const { session } = props.state;
  const [i, setI] = useState(props.state.index);
  const n = session.photos.length;
  const go = (d: number) => setI((cur) => (cur + d + n) % n);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.onClose();
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const ph = session.photos[i];
  if (!ph) return null;
  return (
    <div className="wn-viewer" role="dialog" aria-label="Podgląd zdjęcia" onClick={props.onClose}>
      <header onClick={(e) => e.stopPropagation()}>
        <div className="t">
          <strong>{props.place?.name ?? "Sesja"}</strong>
          <span><span className="wn-num">{dmy(session.shot_on)}</span>{props.place?.city ? ` · ${props.place.city}` : ""}</span>
        </div>
        <span className="wn-num n">{i + 1} / {n}</span>
        <button className="wn-btn-icon" aria-label="Zamknij" onClick={props.onClose}><Icon name="zamknij" l /></button>
      </header>
      <figure onClick={(e) => e.stopPropagation()}>
        <img key={ph.id} src={ph.full} alt={`${props.place?.name ?? ""}, zdjęcie ${i + 1}`} />
      </figure>
      {n > 1 && (
        <>
          <button className="nav prev" aria-label="Poprzednie" onClick={(e) => { e.stopPropagation(); go(-1); }}><Icon name="rozwin" l /></button>
          <button className="nav next" aria-label="Następne" onClick={(e) => { e.stopPropagation(); go(1); }}><Icon name="rozwin" l /></button>
        </>
      )}
    </div>
  );
}

// ---------- Archiwum ----------

export function Archive(props: {
  sessions: PhotoSession[]; places: Place[];
  onOpen: (v: ViewerState) => void; onEdit: (s: PhotoSession) => void; onPlace: (p: Place) => void; onClose: () => void;
  onReorder: (ids: string[]) => Promise<string | null>;
}) {
  const byId = useMemo(() => new Map(props.places.map((p) => [p.id, p])), [props.places]);
  const [year, setYear] = useState("");
  const [cat, setCat] = useState("");
  const [voiv, setVoiv] = useState("");
  const [sort, setSortState] = useState<Sort>(() => (localStorage.getItem(SORT_KEY) as Sort | null) ?? "shot_on");
  const setSort = (v: Sort) => { setSortState(v); localStorage.setItem(SORT_KEY, v); };
  const [drag, setDrag] = useState<{ id: string; order: string[] } | null>(null);
  const [orderErr, setOrderErr] = useState("");
  const bodyRef = useRef<HTMLDivElement>(null);

  const all = props.sessions.filter((s) => byId.has(s.place_id))
    .sort(sort === "created_at" ? (a, b) => b.created_at.localeCompare(a.created_at) : sort === "custom" ? customOrder : newestFirst);
  const years = [...new Set(all.map((s) => s.shot_on.slice(0, 4)))].sort().reverse();
  const cats = [...new Set(all.map((s) => byId.get(s.place_id)!.cat))].sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b), "pl"));
  const voivs = [...new Set(all.map((s) => byId.get(s.place_id)!.voivodeship).filter((v): v is NonNullable<typeof v> => !!v))].sort((a, b) => a.localeCompare(b, "pl"));
  const shown = all.filter((s) => {
    const p = byId.get(s.place_id)!;
    return (!year || s.shot_on.startsWith(year)) && (!cat || p.cat === cat) && (!voiv || p.voivodeship === voiv);
  });
  const photoCount = shown.reduce((n, s) => n + s.photos.length, 0);
  const custom = sort === "custom";
  const byIdS = new Map(shown.map((x) => [x.id, x]));
  const tiles = drag ? drag.order.map((id) => byIdS.get(id)!).filter(Boolean) : shown;

  const commit = async (order: string[], id: string) => {
    const before = shown.map((x) => x.id);
    if (order.join() === before.join()) return;
    const msg = await props.onReorder(moveInFull(all.map((x) => x.id), order, id));
    setOrderErr(msg ?? "");
  };
  // Przeciąganie za uchwyt: palec albo mysz; kafel pod wskaźnikiem wyznacza nowe miejsce.
  const grip = (id: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* bez przechwycenia też działa */ }
      setDrag({ id, order: shown.map((x) => x.id) });
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!drag) return;
      const body = bodyRef.current;
      if (body) {
        const r = body.getBoundingClientRect();
        if (e.clientY < r.top + 56) body.scrollBy(0, -14);
        else if (e.clientY > r.bottom - 56) body.scrollBy(0, 14);
      }
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(".tile[data-id]")?.dataset.id;
      if (!over || over === drag.id) return;
      const order = drag.order.filter((x) => x !== drag.id);
      const at = order.indexOf(over) + (drag.order.indexOf(over) > drag.order.indexOf(drag.id) ? 1 : 0);
      order.splice(at, 0, drag.id);
      setDrag({ ...drag, order });
    },
    onPointerUp: () => { if (drag) { commit(drag.order, drag.id); setDrag(null); } },
    onPointerCancel: () => setDrag(null),
    onKeyDown: (e: React.KeyboardEvent) => {
      const d = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0;
      if (!d) return;
      e.preventDefault();
      const order = shown.map((x) => x.id);
      const i = order.indexOf(id), j = i + d;
      if (j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]];
      commit(order, id);
    },
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".wn-viewer, .shot-modal")) props.onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="wn-archive" role="dialog" aria-label="Archiwum">
      <header className="head">
        <h2>Archiwum</h2>
        <span className="wn-num count">{plural(shown.length, "sesja", "sesje", "sesji")} · {photosLabel(photoCount)}</span>
        <span className="spacer" />
        <button className="wn-btn-icon" aria-label="Zamknij Archiwum" onClick={props.onClose}><Icon name="zamknij" l /></button>
      </header>
      {all.length > 0 && <div className="filters">
        <select aria-label="Rok sesji" value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">Każdy rok</option>{years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select aria-label="Typ" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Każdy typ</option>{cats.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}
        </select>
        <select aria-label="Województwo" value={voiv} onChange={(e) => setVoiv(e.target.value)}>
          <option value="">Każde województwo</option>{voivs.map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
        <span className="sort">
          <label htmlFor="archive-sort">Sortuj:</label>
          <select id="archive-sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="shot_on">Data sesji (najnowsze)</option>
            <option value="created_at">Data oznaczenia (najnowsze)</option>
            <option value="custom">Własna kolejność</option>
          </select>
        </span>
        {(year || cat || voiv) && <button className="wn-link" onClick={() => { setYear(""); setCat(""); setVoiv(""); }}>Wyczyść filtry</button>}
      </div>}
      {custom && shown.length > 1 && (
        <p className="order-hint">{orderErr || "Przeciągnij kafel za uchwyt, żeby ułożyć sesje w swojej kolejności, na przykład pod fotoksiążkę."}</p>
      )}
      <div className="body" ref={bodyRef}>
        {shown.length ? (
          <div className={`grid${drag ? " dragging" : ""}`}>
            {tiles.map((s, idx) => {
              const p = byId.get(s.place_id)!;
              const cover = s.photos[0];
              return (
                <article key={s.id} className={`tile${drag?.id === s.id ? " lifted" : ""}`} data-id={s.id}>
                  {custom && shown.length > 1 && (
                    <button className="grip" aria-label={`Zmień kolejność: ${p.name}, miejsce ${idx + 1} z ${shown.length}`} title="Przeciągnij, żeby zmienić kolejność" {...grip(s.id)}>
                      <span className="wn-num">{idx + 1}</span><span className="dots" aria-hidden="true" />
                    </button>
                  )}
                  {cover ? (
                    <button className="cover" onClick={() => props.onOpen({ session: s, index: 0 })} aria-label={`Otwórz sesję: ${p.name}`}>
                      <img src={cover.thumb} alt="" loading="lazy" />
                    </button>
                  ) : (
                    <div className="cover empty">
                      <span>brak zdjęć</span>
                      <button className="wn-btn secondary" onClick={() => props.onEdit(s)}><Icon name="zdjecia" l />Dodaj zdjęcia</button>
                    </div>
                  )}
                  <button className="info" onClick={() => props.onPlace(p)}>
                    <span className="name">{p.name}</span>
                    <span className="sub"><span className="wn-num">{dmy(s.shot_on)}</span> · {photosLabel(s.photos.length)}</span>
                    {p.city && <span className="sub">{p.city.split(/[,(]/)[0].trim()}</span>}
                    {s.note && <span className="note">{s.note}</span>}
                  </button>
                  <button className="wn-btn-icon edit" aria-label={`Edytuj sesję: ${p.name}`} title="Edytuj sesję" onClick={() => props.onEdit(s)}><Icon name="wiecej" /></button>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="empty"><p>{all.length ? "Brak sesji dla tych filtrów" : "Nie ma jeszcze żadnej sesji. Oznacz miejsce jako sfotografowane, a pojawi się tutaj."}</p></div>
        )}
      </div>
    </div>
  );
}
