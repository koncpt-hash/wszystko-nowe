// Komponenty interfejsu na klasach design systemu (src/styles/components.css).

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Place, Route } from "./supabase";
import Icon from "./Icon";
import Logo from "./Logo";
import { useSheetDrag, type SheetState } from "./sheetDrag";
import { openingKey } from "./logic/dates";
import { distanceKm, formatDistance, type LatLng } from "./logic/geo";
import { categoryLabel, STATUS_LABEL } from "./logic/labels";
import { TAB_LABEL, TABS, type Chip, type Tab } from "./logic/filters";
import { OTHER_TAB_HINT, NOTHING_FOUND, type Suggestion } from "./logic/search";

const MONTHS = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];

/** Status kropką i słowem; sfotografowane ma własny kolor niezależny od statusu. */
export function Status({ place }: { place: Place }) {
  if (place.shot) return <span className="wn-status shot">sfotografowane</span>;
  return <span className={`wn-status ${place.status}`}>{STATUS_LABEL[place.status]}</span>;
}

export function TypeLabel({ cat }: { cat: string }) {
  return <span className="type"><Icon name={cat} />{categoryLabel(cat)}</span>;
}

export function distanceText(place: Place, here: LatLng | null): string | null {
  return here ? formatDistance(distanceKm(here, place)) : null;
}

// ---------- nagłówek ----------

export function Header(props: { stats: string; onMenu: () => void; onSearch?: () => void; compact: boolean }) {
  return (
    <header className="wn-header">
      <Logo height={props.compact ? 24 : 22} />
      <span className="wn-stat" title="wszystkie / sfotografowane (odsetek)">{props.stats}</span>
      <span className="spacer" />
      {props.compact && props.onSearch && (
        <button className="wn-btn-icon" aria-label="Szukaj" onClick={props.onSearch}><Icon name="szukaj" l /></button>
      )}
      <button className="wn-btn-icon" aria-label="Menu" onClick={props.onMenu}><Icon name={props.compact ? "menu" : "wiecej"} l /></button>
    </header>
  );
}

// ---------- Nadchodzące ----------

export function UpcomingStrip({ places, reviewed, onPick }: { places: Place[]; reviewed: string | null; onPick: (p: Place) => void }) {
  if (!places.length) return null;
  return (
    <section className="wn-band">
      <div className="wn-band-head"><h2>Nadchodzące</h2>{reviewed && <span className="upd">przegląd {reviewed}</span>}</div>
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
}) {
  return (
    <div className="search">
      <form className="wn-search" onSubmit={(e) => { e.preventDefault(); props.onSubmit(); }} role="search">
        <Icon name="szukaj" l />
        <input id="szukaj" value={props.value} onChange={(e) => props.onChange(e.target.value)} placeholder="Szukaj miejsc" aria-label="Szukaj miejsc" autoComplete="off" autoFocus={props.autoFocus} />
        {props.value && <button type="button" className="wn-btn-icon" style={{ width: 32, height: 32 }} aria-label="Wyczyść pole" onClick={props.onClear}><Icon name="zamknij" /></button>}
      </form>
      {props.open && props.value.trim() && (
        <div className="wn-suggest" role="listbox">
          {props.suggestions.length ? (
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
          ) : (
            <h4>{NOTHING_FOUND}</h4>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- zakładki i etykiety ----------

export function Tabs({ tab, counts, onTab }: { tab: Tab; counts: Record<Tab, number>; onTab: (t: Tab) => void }) {
  return (
    <div className="wn-tabs" role="tablist">
      {TABS.map((t) => (
        <button key={t} className="wn-tab" role="tab" aria-selected={tab === t} onClick={() => onTab(t)}>
          {TAB_LABEL[t]} <span className="n">{counts[t]}</span>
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
      {chips.length > 0 && <button className="wn-link" onClick={onClear}>Wyczyść filtry</button>}
    </div>
  );
}

// ---------- grupa filtrów ----------

export type Option = { key: string; label: string; n: number; checked: boolean; icon?: string };

export function FilterGroup({ title, options, onToggle }: { title: string; options: Option[]; onToggle: (key: string) => void }) {
  if (!options.length) return null;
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
    </div>
  );
}

// ---------- karta miejsca w liście ----------

export function PlaceCard(props: {
  place: Place; here: LatLng | null; selected: boolean; isStop: boolean; lastSession?: string;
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
        <Icon name={props.isStop ? "check" : "plus"} />
      </button>
      <h3 className="name">{place.name}</h3>
      {place.city && <span className="city">{place.city}</span>}
      <div className="foot">
        <span>{place.shot && props.lastSession ? `sesja ${props.lastSession}` : place.date}</span>
        {dist && <span className="dist">{dist}</span>}
      </div>
    </article>
  );
}

// ---------- panel miejsca ----------

export type { SheetState };

export function PlaceSheet(props: {
  place: Place; here: LatLng | null; isStop: boolean; bottom: boolean; voivodeship: string | null;
  navigateHref: string; onClose: () => void; onStop: () => void; onShot: () => void; onUnmark: () => void;
  onShowOnMap: () => void; sessions?: ReactNode;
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
  const [menu, setMenu] = useState<"closed" | "open" | "confirm">("closed");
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
            {place.shot && (
              <button className="wn-btn-icon" aria-label="Więcej" aria-expanded={menu !== "closed"} onClick={() => setMenu((m) => (m === "closed" ? "open" : "closed"))}><Icon name="wiecej" l /></button>
            )}
            <button className="wn-btn-icon" aria-label="Zamknij" onClick={close}><Icon name="zamknij" l /></button>
            {menu !== "closed" && (
              <div className="wn-sheet-menu" role="menu">
                {menu === "open" ? (
                  <button role="menuitem" className="danger" onClick={() => setMenu("confirm")}><Icon name="przywroc" />Cofnij oznaczenie</button>
                ) : (
                  <div className="confirm">
                    <strong>Cofnąć oznaczenie?</strong>
                    <p>Miejsce wróci do zakładki Do zrobienia. Sesje i zdjęcia zostaną w Archiwum.</p>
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
          <div className="where"><span>{place.city}</span>{dist && <span className="wn-num">{dist}</span>}</div>
        </div>
        {place.approx && <div className="wn-approx-note"><span>Lokalizacja przybliżona</span></div>}
        <dl className="wn-facts">
          {place.date && <><dt>Termin</dt><dd>{place.date}</dd></>}
          {props.voivodeship && <><dt>Województwo</dt><dd style={{ fontFamily: "var(--font-text)" }}>{props.voivodeship}</dd></>}
          {place.updated && <><dt>Aktualizacja</dt><dd>{place.updated}</dd></>}
        </dl>
        {place.note && <p className="wn-note">{place.note}</p>}
        <div className="wn-links">
          <button className="wn-link" onClick={props.onShowOnMap}>Pokaż na mapie<Icon name="mapa" /></button>
          {place.src && <a className="wn-link" href={place.src} target="_blank" rel="noreferrer">Pokaż źródło<Icon name="zrodlo" /></a>}
        </div>
        {props.sessions}
      </div>
      <div className="wn-sheet-actions">
        <a className={`wn-btn ${near ? "secondary" : "primary"}`} href={props.navigateHref} target="_blank" rel="noreferrer"><Icon name="nawiguj" l />Nawiguj</a>
        <button className="wn-btn secondary" aria-pressed={props.isStop} onClick={props.onStop}>
          <Icon name={props.isStop ? "check" : "przystanek"} l />{props.isStop ? "Przystanek" : "Dodaj przystanek"}
        </button>
        <button className={`wn-btn ${near && !place.shot ? "primary" : "secondary"} wide`} onClick={props.onShot}>
          <Icon name="aparat" l />{place.shot ? "Dodaj sesję zdjęciową" : "Oznacz jako sfotografowane"}
        </button>
      </div>
    </aside>
  );
}

// ---------- przystanki ----------

export function StopsBar({ count, href, onGo, onClear }: { count: number; href: string; onGo?: () => void; onClear: () => void }) {
  return (
    <div className="wn-stops">
      <span className="lbl">Przystanki ({count})</span>
      <span className="seq">{Array.from({ length: count }, (_, i) => <b key={i}>{i + 1}</b>)}</span>
      <button className="clear" onClick={onClear}>Wyczyść</button>
      {onGo
        ? <button className="go" onClick={onGo}><Icon name="nawiguj" />Nawiguj</button>
        : <a className="go" href={href} target="_blank" rel="noreferrer"><Icon name="nawiguj" />Nawiguj</a>}
    </div>
  );
}

// ---------- karta startowa „Jedź” (telefon) ----------

/** Polska odmiana: 1 przystanek, 3 przystanki, 5 przystanków. */
export function stopsLabel(n: number): string {
  const last = n % 10, tens = n % 100;
  return `${n} ${n === 1 ? "przystanek" : last >= 2 && last <= 4 && (tens < 12 || tens > 14) ? "przystanki" : "przystanków"}`;
}

/**
 * Na górze ekranu, nad Nadchodzącymi (SPEC: Karta startowa na telefonie, KA-C1, KA-C2).
 * Z przystankami: „Jedź” z liczbą przystanków. Bez nich: najbliższe miejsce z Do zrobienia.
 */
export function StartCard(props:
  | { kind: "stops"; stops: Place[]; href: string; onGo?: () => void }
  | { kind: "nearest"; place: Place; distance: string; href: string; onOpen: () => void }) {
  if (props.kind === "stops") {
    return (
      <section className="wn-start" aria-label="Jedź">
        <div className="txt">
          <span className="lbl">Jedź</span>
          <strong>{stopsLabel(props.stops.length)}</strong>
          <span className="sub">{props.stops.map((p) => p.name).join(" → ")}</span>
        </div>
        {props.onGo
          ? <button className="go" onClick={props.onGo}><Icon name="nawiguj" l />Jedź</button>
          : <a className="go" href={props.href} target="_blank" rel="noreferrer"><Icon name="nawiguj" l />Jedź</a>}
      </section>
    );
  }
  const city = (props.place.city ?? "").split(/[,(]/)[0].trim();
  return (
    <section className="wn-start" aria-label="Najbliżej">
      <button className="txt" onClick={props.onOpen}>
        <span className="lbl">Najbliżej</span>
        <strong>{props.place.name}</strong>
        <span className="sub">{city}{city ? " · " : ""}<span className="wn-num">{props.distance}</span></span>
      </button>
      <a className="go" href={props.href} target="_blank" rel="noreferrer"><Icon name="nawiguj" l />Nawiguj</a>
    </section>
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
