// Komponenty interfejsu na klasach design systemu (src/styles/components.css).

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Place, Route } from "./supabase";
import Icon from "./Icon";
import Logo from "./Logo";
import { useSheetDrag, type SheetState } from "./sheetDrag";
import { openingKey } from "./logic/dates";
import { distanceKm, formatDistance, type LatLng } from "./logic/geo";
import { categoryIcon, categoryLabel, STATUS_LABEL } from "./logic/labels";
import { ROUTE_RADII, TAB_LABEL, TABS, type Chip, type RouteRadius, type Tab } from "./logic/filters";
import { formatRouteKm, type Direction, type RoutePosition } from "./logic/route";
import type { Address } from "./geocode";
import { OTHER_TAB_HINT, NOTHING_FOUND, type Suggestion } from "./logic/search";

const MONTHS = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];

/** Status kropką i słowem; sfotografowane ma własny kolor niezależny od statusu. */
export function Status({ place }: { place: Place }) {
  if (place.shot) return <span className="wn-status shot">sfotografowane</span>;
  return <span className={`wn-status ${place.status}`}>{STATUS_LABEL[place.status]}</span>;
}

export function TypeLabel({ cat }: { cat: string }) {
  return <span className="type"><Icon name={categoryIcon(cat)} />{categoryLabel(cat)}</span>;
}

export function distanceText(place: Place, here: LatLng | null): string | null {
  return here ? formatDistance(distanceKm(here, place)) : null;
}

// ---------- nagłówek ----------

/** Liczba „dojeżdża” do wartości tym samym ruchem co pasek postępu (ease-out expo ≈ cubic-bezier(.16,1,.3,1), 1,4 s po 2 s od startu). */
function useCountUp(target: number, duration = 1400, delay = 2000): number {
  const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [value, setValue] = useState(reduce ? target : 0);
  const from = useRef(reduce ? target : 0);
  // Start liczony od pojawienia się nagłówka, jak opóźnienie animacji paska w CSS: gdy dane dojdą w trakcie czekania, oba ruszają razem.
  const mounted = useRef(performance.now());
  useEffect(() => {
    if (reduce) { setValue(target); return; }
    const start0 = from.current;
    let raf = 0;
    const t0 = Math.max(performance.now(), mounted.current + delay);
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - t0) / duration));
      const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
      const v = start0 + (target - start0) * eased;
      from.current = v;
      setValue(v);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, delay, reduce]);
  return Math.round(value);
}

export function Header(props: { progress: { total: number; shot: number; pct: number }; celebrate?: number; onMenu: () => void; onSearch?: () => void; compact: boolean }) {
  const { total, shot, pct } = props.progress;
  const label = `Sfotografowane: ${shot} z ${total} (${pct}%)`;
  const shownPct = useCountUp(pct);
  return (
    <header className={`wn-header${props.celebrate ? " celebrate" : ""}`} data-celebrate={props.celebrate} style={{ "--progress": `${pct}%` } as CSSProperties}>
      <Logo height={props.compact ? 29 : 26} />
      <span className="spacer" />
      {/* od 9.12.2026: odsetek na zielono, obok sfotografowane/wszystkie; dolna krawędź nagłówka to pasek postępu */}
      <span className="wn-stat" title="odsetek sfotografowanych, sfotografowane/wszystkie" aria-label={label}>
        <b className="pct" key={props.celebrate ?? 0}>{shownPct}%</b> {shot}/{total}
      </span>
      <span className="wn-progress" role="progressbar" aria-label="Postęp projektu" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} />
      {props.compact && props.onSearch && (
        <button className="wn-btn-icon" aria-label="Szukaj" onClick={props.onSearch}><Icon name="szukaj" l /></button>
      )}
      <button className="wn-btn-icon" aria-label="Menu" onClick={props.onMenu}><Icon name={props.compact ? "menu" : "wiecej"} l /></button>
    </header>
  );
}

// ---------- Nadchodzące ----------

export function UpcomingStrip({ places, reviewed, onPick, proposals = 0, onProposals }: {
  places: Place[]; reviewed: string | null; onPick: (p: Place) => void; proposals?: number; onProposals?: () => void;
}) {
  if (!places.length) return null;
  return (
    <section className="wn-band">
      <div className="wn-band-head">
        <h2>Nadchodzące</h2>
        {proposals > 0 && onProposals && <button className="props" onClick={onProposals} aria-label={`Propozycje z przeglądu: ${proposals}`}><b className="wn-num">{proposals}</b>{proposals === 1 ? "nowa" : proposals % 10 >= 2 && proposals % 10 <= 4 && (proposals % 100 < 12 || proposals % 100 > 14) ? "nowe" : "nowych"}</button>}
        {reviewed && <span className="upd">przegląd {reviewed}</span>}
      </div>
      <div className="wn-upcoming">
        {places.map((p) => {
          const k = openingKey(p)!;
          const y = Math.floor(k / 10000), m = Math.floor(k / 100) % 100, d = k % 100;
          const known = d <= 31;
          return (
            <button key={p.id} className="wn-up" onClick={() => onPick(p)}>
              <span className="d">{known ? `${d}.${m}.${y}` : `${MONTHS[m - 1]} ${y}`}</span>
              <span className="t">{p.name}</span>
              <span className="c">{(p.city ?? "").split(/[,(]/)[0].trim()}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// ---------- wyszukiwarka ----------

export function Search(props: {
  value: string; onChange: (v: string) => void; onSubmit: () => void; onClear: () => void;
  suggestions: Suggestion[]; onPick: (p: Place) => void; open: boolean; autoFocus?: boolean;
  addresses: Address[]; addressesLoading: boolean; onPickAddress: (a: Address) => void;
}) {
  const nothing = !props.suggestions.length && !props.addresses.length;
  return (
    <div className="search">
      <form className="wn-search" onSubmit={(e) => { e.preventDefault(); props.onSubmit(); }} role="search">
        <Icon name="szukaj" l />
        <input id="szukaj" value={props.value} onChange={(e) => props.onChange(e.target.value)} placeholder="Szukaj miejsc" aria-label="Szukaj miejsc" autoComplete="off" autoFocus={props.autoFocus} />
        {props.value && <button type="button" className="wn-btn-icon" style={{ width: 32, height: 32 }} aria-label="Wyczyść pole" onClick={props.onClear}><Icon name="zamknij" /></button>}
      </form>
      {props.open && props.value.trim() && (
        <div className="wn-suggest" role="listbox">
          {props.suggestions.length > 0 && (
            <>
              <h4>Miejsca</h4>
              {props.suggestions.map(({ place, otherTab }) => (
                <button key={place.id} role="option" aria-selected="false" onMouseDown={(e) => e.preventDefault()} onClick={() => props.onPick(place)}>
                  <span className="t">{place.name}</span>
                  <span className="s">{place.city} · {categoryLabel(place.cat)}</span>
                  {otherTab && <span className="hint">{OTHER_TAB_HINT[otherTab]}</span>}
                </button>
              ))}
            </>
          )}
          {props.addresses.length > 0 && (
            <>
              <h4>Adresy i miejscowości</h4>
              {props.addresses.map((a) => (
                <button key={a.id} role="option" aria-selected="false" className="addr" onMouseDown={(e) => e.preventDefault()} onClick={() => props.onPickAddress(a)}>
                  <span className="t">{a.label}</span>
                  {a.sub && <span className="s">{a.sub}</span>}
                  <span className="hint">przesuń mapę</span>
                </button>
              ))}
            </>
          )}
          {nothing && <h4>{props.addressesLoading ? "Szukam adresów…" : NOTHING_FOUND}</h4>}
        </div>
      )}
    </div>
  );
}

// ---------- przełącznik Planowane / Zrobione / Wszystkie i etykiety ----------

export function Tabs({ tab, counts, onTab }: { tab: Tab; counts: Record<Tab, number>; onTab: (t: Tab) => void }) {
  return (
    <div className="wn-seg fill wn-tabs" role="group" aria-label="Które miejsca">
      {TABS.map((t) => (
        <button key={t} aria-pressed={tab === t} onClick={() => onTab(t)}>
          {TAB_LABEL[t]}<span className="n">{counts[t]}</span>
        </button>
      ))}
    </div>
  );
}

export function Chips({ chips, shown, total, onRemove, onClear, onMap }: { chips: Chip[]; shown: number; total: number; onRemove: (c: Chip) => void; onClear: () => void; onMap?: boolean }) {
  return (
    <div className={`wn-chips${onMap ? " on-map" : ""}`}>
      {chips.map((c, i) => (
        <span key={c.kind + i} className="wn-chip">
          {c.kind === "search" && <Icon name="szukaj" />}{c.label}
          <button aria-label={`Usuń filtr ${c.label}`} onClick={() => onRemove(c)}><Icon name="zamknij" /></button>
        </span>
      ))}
      <span className="wn-count">{shown} z {total}</span>
      {chips.length > 0 && <button className="wn-link" onClick={onClear} aria-label="Wyczyść filtry">Wyczyść</button>}
    </div>
  );
}

// ---------- grupa filtrów ----------

export type Option = { key: string; label: string; n: number; checked: boolean; icon?: string };

export function FilterGroup({ title, options, onToggle, footer, chips }: { title: string; options: Option[]; onToggle: (key: string) => void; footer?: ReactNode; chips?: boolean }) {
  if (!options.length && !footer) return null;
  // Wariant chipsów (od 7.12.2026, Data otwarcia): krótkie etykiety obok siebie, zaznaczenie przez aria-pressed.
  if (chips) return (
    <div className="wn-fgroup">
      <h3>{title}</h3>
      <div className="wn-fchips" role="group" aria-label={title}>
        {options.map((o) => (
          <button key={o.key} type="button" className={`wn-fchip${o.n === 0 && !o.checked ? " zero" : ""}`} aria-pressed={o.checked} onClick={() => onToggle(o.key)}>
            {o.label}<span className="n">{o.n}</span>
          </button>
        ))}
      </div>
      {footer}
    </div>
  );
  return (
    <div className="wn-fgroup">
      <h3>{title}</h3>
      {options.map((o) => (
        <label key={o.key} className={`wn-opt${o.n === 0 && !o.checked ? " zero" : ""}`}>
          <input type="checkbox" checked={o.checked} onChange={() => onToggle(o.key)} />
          <span className="box"><Icon name="check" /></span>
          {o.icon ? <span className="ic"><Icon name={o.icon} /></span> : <span />}
          <span>{o.label}</span>
          <span className="n">{o.n}</span>
        </label>
      ))}
      {footer}
    </div>
  );
}

// ---------- karta miejsca w liście ----------

export function PlaceCard(props: {
  place: Place; here: LatLng | null; selected: boolean; isStop: boolean; lastSession?: string; noPhotos?: boolean;
  /** Tryb trasy: tabliczka „km 118” i odległość od trasy zamiast odległości ode mnie. */
  routePos?: RoutePosition;
  onOpen: () => void; onStop: () => void; onHover?: (on: boolean) => void;
}) {
  const { place } = props;
  const dist = distanceText(place, props.here);
  return (
    <article className={`wn-card${props.selected ? " selected" : ""}`} onClick={props.onOpen} tabIndex={0}
      onMouseEnter={() => props.onHover?.(true)} onMouseLeave={() => props.onHover?.(false)}
      onKeyDown={(e) => { if (e.key === "Enter") props.onOpen(); }}>
      <div className="meta"><Status place={place} /><TypeLabel cat={place.cat} /></div>
      <button className="stop" aria-pressed={props.isStop} aria-label={props.isStop ? "Usuń z przystanków" : "Dodaj przystanek"}
        onClick={(e) => { e.stopPropagation(); props.onStop(); }}>
        <Icon name={props.isStop ? "check" : "przystanek-dodaj"} l />
      </button>
      <h3 className="name">{place.name}</h3>
      {place.city && <span className="city">{place.city}</span>}
      {props.routePos ? (
        <div className="foot route">
          <span className="onroute"><KmSign km={props.routePos.km} /><span>{offRouteText(props.routePos.offKm)}</span></span>
        </div>
      ) : (
        <div className="foot">
          <span>{place.shot && props.lastSession ? `sesja ${props.lastSession}` : place.date}{props.noPhotos && <span className="nophotos">brak zdjęć</span>}</span>
          {dist && <span className="dist">{dist}</span>}
        </div>
      )}
    </article>
  );
}

// ---------- tryb trasy (SPEC: Trasy, RouteMarker) ----------

/** Tabliczka kilometrowa jak słupek przy drodze: „km 118”. */
export function KmSign({ km }: { km: number }) {
  return <span className="wn-km" aria-label={`kilometr ${Math.round(km)} trasy`}><small>km</small>{Math.round(km)}</span>;
}

/** „na trasie” do 300 m, dalej „3,2 km od trasy”. */
export function offRouteText(km: number): string {
  return km < 0.3 ? "na trasie" : `${formatDistance(km)} od trasy`;
}

export function RouteBar(props: {
  name: string; from: string; to: string; via: string | null; km: number; dir: Direction; radius: RouteRadius; count: number;
  onDir: (d: Direction) => void; onRadius: (r: RouteRadius) => void; onEdit: () => void;
}) {
  const [a, b] = props.dir === "there" ? [props.from, props.to] : [props.to, props.from];
  return (
    <div className="wn-routebar">
      <div className="head">
        <div className="t">
          <strong>{props.name}</strong>
          <span><span className="wn-num">{formatRouteKm(props.km)}</span>{props.via ? ` · przez ${props.via}` : ""}</span>
        </div>
        <button className="wn-link" onClick={props.onEdit}>Edytuj</button>
      </div>
      <div className="ctl">
        <div className="wn-seg" role="group" aria-label="Kierunek jazdy">
          <button aria-pressed={props.dir === "there"} onClick={() => props.onDir("there")}>Tam</button>
          <button aria-pressed={props.dir === "back"} onClick={() => props.onDir("back")}>Z powrotem</button>
        </div>
        <div className="wn-seg" role="group" aria-label="Promień od trasy">
          {ROUTE_RADII.map((r) => <button key={r} aria-pressed={props.radius === r} onClick={() => props.onRadius(r)}>{r}<span className="u"> km</span></button>)}
        </div>
      </div>
      <p className="note">Kolejność jazdy: {a} → {b} · {props.count} {props.count === 1 ? "miejsce" : props.count % 10 >= 2 && props.count % 10 <= 4 && (props.count % 100 < 10 || props.count % 100 >= 20) ? "miejsca" : "miejsc"} w pasie {props.radius} km</p>
    </div>
  );
}

// ---------- panel miejsca ----------

export type { SheetState };

export function PlaceSheet(props: {
  place: Place; here: LatLng | null; isStop: boolean; bottom: boolean; voivodeship: string | null;
  navigateHref: string; onClose: () => void; onStop: () => void; onShot: () => void; onUnmark: () => void;
  onShowOnMap: () => void; onFix: () => void; onEditData: () => void; onDelete: () => void; sessionCount?: number; sessions?: ReactNode;
  /** Telefon: stan 1 (połowa ekranu) albo stan 2 (pełna wysokość), SPEC KA-T5–T8. */
  state?: SheetState; onState?: (s: SheetState) => void;
}) {
  const { place } = props;
  const dist = distanceText(place, props.here);
  // KA-M2/M4: który przycisk jest główny, liczymy raz przy otwarciu miejsca; układ nie skacze pod palcem.
  const nearRef = useRef<{ id: string; near: boolean } | null>(null);
  if (nearRef.current?.id !== place.id) {
    nearRef.current = { id: place.id, near: props.here !== null && distanceKm(props.here, place) <= 0.5 };
  }
  const near = nearRef.current.near;
  const [menu, setMenu] = useState<"closed" | "open" | "unmark" | "delete">("closed");
  useEffect(() => setMenu("closed"), [place.id]);

  // Gesty karty na telefonie: idzie za palcem, dociąga do stanu albo zamyka (sheetDrag.ts).
  const sheetRef = useRef<HTMLElement>(null);
  const gripMouse = useSheetDrag(sheetRef, {
    enabled: props.bottom, state: props.state ?? "half",
    onState: (st) => props.onState?.(st), onClose: props.onClose,
  });

  // Krzyżyk na telefonie: karta zjeżdża w dół, potem się zamyka (lustro wjazdu od dołu).
  const close = () => {
    const node = sheetRef.current;
    if (!props.bottom || !node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { props.onClose(); return; }
    node.style.animation = "none";
    node.style.transition = "transform 220ms cubic-bezier(.4, 0, 1, 1)";
    node.style.transform = "translateY(100%)";
    window.setTimeout(props.onClose, 220);
  };

  return (
    <aside ref={sheetRef} className={`wn-sheet${props.bottom ? ` bottom ${props.state ?? "half"}` : ""}`} aria-label={place.name}>
      {props.bottom && (
        <div className="wn-sheet-grip" {...gripMouse}
          role="button" aria-label={props.state === "full" ? "Zwiń kartę" : "Rozwiń kartę"}>
          <div className="wn-sheet-handle" />
        </div>
      )}
      <div className="wn-sheet-body">
        <div className="wn-sheet-top">
          <div className="meta"><Status place={place} /><TypeLabel cat={place.cat} /></div>
          <div className="tools">
            <button className="wn-btn-icon" aria-label="Więcej" aria-expanded={menu !== "closed"} onClick={() => setMenu((m) => (m === "closed" ? "open" : "closed"))}><Icon name="wiecej" l /></button>
            <button className="wn-btn-icon" aria-label="Zamknij" onClick={close}><Icon name="zamknij" l /></button>
            {menu !== "closed" && (
              <div className="wn-sheet-menu" role="menu">
                {menu === "open" ? (
                  <>
                    <button role="menuitem" onClick={() => { setMenu("closed"); props.onEditData(); }}><Icon name="edytuj" />Edytuj dane</button>
                    <button role="menuitem" onClick={() => { setMenu("closed"); props.onFix(); }}><Icon name="lokalizacja" />Popraw lokalizację</button>
                    {place.shot && <button role="menuitem" className="danger" onClick={() => setMenu("unmark")}><Icon name="przywroc" />Cofnij oznaczenie</button>}
                    <button role="menuitem" className="danger" onClick={() => setMenu("delete")}><Icon name="usun" />Usuń miejsce</button>
                  </>
                ) : menu === "delete" ? (
                  <div className="confirm">
                    <strong>Usunąć miejsce?</strong>
                    <p>{props.sessionCount
                      ? `Zniknie z mapy i listy, cotygodniowy przegląd go nie przywróci. ${props.sessionCount === 1 ? "Sesja zostanie" : "Sesje zostaną"} w Archiwum.`
                      : "Zniknie z mapy i listy, cotygodniowy przegląd go nie przywróci."}</p>
                    <div className="row">
                      <button className="wn-btn secondary" onClick={() => setMenu("closed")}>Anuluj</button>
                      <button className="wn-btn danger" onClick={() => { setMenu("closed"); props.onDelete(); }}>Usuń</button>
                    </div>
                  </div>
                ) : (
                  <div className="confirm">
                    <strong>Cofnąć oznaczenie?</strong>
                    <p>Miejsce wróci do zakładki Planowane. Sesje i zdjęcia zostaną w Archiwum.</p>
                    <div className="row">
                      <button className="wn-btn secondary" onClick={() => setMenu("closed")}>Anuluj</button>
                      <button className="wn-btn danger" onClick={() => { setMenu("closed"); props.onUnmark(); }}>Cofnij</button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          <h2>{place.name}</h2>
        </div>
        {place.approx && <div className="wn-approx-note"><span>Lokalizacja przybliżona</span><button className="wn-link" onClick={props.onFix}>Popraw</button></div>}
        <dl className="wn-facts">
          {/* każdy wiersz osobno: długi adres nie poszerza kolumny etykiet, a długi termin zajmuje całą resztę wiersza */}
          {(place.city || dist) && <div className="addr"><dt>{place.city}</dt><dd className="dist">{dist}</dd></div>}
          {place.date && <div><dt>Termin</dt><dd>{place.date}</dd></div>}
          {props.voivodeship && <div><dt>Województwo</dt><dd style={{ fontFamily: "var(--font-text)" }}>{props.voivodeship}</dd></div>}
          {/* data przeglądu (place.updated) zostaje w danych; w panelu tylko „przegląd” w pasie Nadchodzące */}
        </dl>
        {props.sessions /* zdjęcia z sesji zaraz pod faktami */}
        {place.note && <p className="wn-note">{place.note}</p>}
        <div className="wn-links">
          <button className="wn-link" onClick={props.onShowOnMap}>Pokaż na mapie<Icon name="mapa" /></button>
          {place.src && <a className="wn-link" href={place.src} target="_blank" rel="noreferrer">Pokaż źródło<Icon name="zrodlo" /></a>}
        </div>
      </div>
      {/* Jeden rząd (od 6.12.2026): Nawiguj szeroki, przystanek i aparat jako kwadraty 48 px.
          Układ się nie zmienia; przy miejscu (500 m, KA-M4) aparat staje się główny, a Nawiguj drugorzędny. */}
      <div className="wn-sheet-actions">
        <a className={`wn-btn ${near ? "secondary" : "primary"} nav`} href={props.navigateHref} target="_blank" rel="noreferrer">Nawiguj</a>
        <button className="wn-btn secondary square stop" aria-pressed={props.isStop} onClick={props.onStop}
          aria-label={props.isStop ? "Usuń z przystanków" : "Dodaj przystanek"} title={props.isStop ? "Usuń z przystanków" : "Dodaj przystanek"}>
          <Icon name={props.isStop ? "check" : "przystanek-dodaj"} l />
        </button>
        <button className={`wn-btn ${near ? "primary" : "secondary"} square`} onClick={props.onShot}
          aria-label={place.shot ? "Dodaj sesję zdjęciową" : "Oznacz jako sfotografowane"} title={place.shot ? "Dodaj sesję zdjęciową" : "Oznacz jako sfotografowane"}>
          <Icon name="upload" l />
        </button>
      </div>
    </aside>
  );
}

// ---------- przystanki ----------

export function StopsBar({ count, href, onGo, onClear }: { count: number; href: string; onGo?: () => void; onClear: () => void }) {
  const label = count === 1 ? "1 przystanek" : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14) ? `${count} przystanki` : `${count} przystanków`;
  return (
    <div className="wn-stops">
      <span className="count wn-num" role="img" aria-label={label} title={label}>{count}</span>
      <button className="clear" onClick={onClear}>Wyczyść</button>
      <span className="spacer" />
      {onGo
        ? <button className="go" onClick={onGo}>Nawiguj</button>
        : <a className="go" href={href} target="_blank" rel="noreferrer">Nawiguj</a>}
    </div>
  );
}

// ---------- Apple Mapy i kilka przystanków (KA-C4) ----------

export function AppleRouteChoice(props: { googleHref: string; appleFirstHref: string; onClose: () => void }) {
  return (
    <div className="modal" role="dialog" aria-label="Trasa z przystankami" onClick={props.onClose}>
      <div className="modal-card route-choice" onClick={(e) => e.stopPropagation()}>
        <button className="wn-btn-icon modal-x" aria-label="Zamknij" onClick={props.onClose}><Icon name="zamknij" l /></button>
        <h2>Trasa z przystankami otworzy się w Google Maps</h2>
        <p className="muted">Apple Mapy prowadzą tylko do jednego miejsca.</p>
        <div className="stack">
          <a className="wn-btn primary block" href={props.googleHref} target="_blank" rel="noreferrer" onClick={props.onClose}><Icon name="nawiguj" l />Otwórz w Google Maps</a>
          <a className="wn-btn secondary block" href={props.appleFirstHref} target="_blank" rel="noreferrer" onClick={props.onClose}>Tylko pierwszy przystanek w Apple Mapach</a>
        </div>
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export type { Route };
