// Główny widok atlasu (SPEC: Układ ekranu, Wersja desktopowa, Wersja na telefon).
// Desktop: filtry | lista | mapa z panelem miejsca. Telefon: nagłówek, Nadchodzące,
// przyklejony blok sterowania, lista albo mapa, karta miejsca od dołu.

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { supabase, VOIVODESHIPS, type Place, type Route } from "./supabase";
import { NAV_APP_LABEL, navigateUrl, routeUrl, useAtlasData, useLocation, type NavApp } from "./data";
import {
  activeCount, chips as chipsOf, facetCounts, headerProgress, openingYears, resultCount, tabCounts,
  upcomingBar, visiblePlaces, ROUTE_RADII, type Context, type Filters, type RouteRadius,
} from "./logic/filters";
import { routeEnds, routeLengthKm, routeLine, routePositions, sortByRoute, type Direction } from "./logic/route";
import RouteEditor from "./RouteEditor";
import { categories, categoryIcon, categoryLabel, STATUS_LABEL, STATUSES } from "./logic/labels";
import Categories from "./Categories";
import { effectiveSort, sortMenu, sortPlaces } from "./logic/sort";
import { searchSuggestions } from "./logic/search";
import { initialState, reducer, type Action } from "./logic/state";
import Icon from "./Icon";
import Import from "./Import";
import SessionDialog from "./SessionDialog";
import LocationFix from "./LocationFix";
import type { LatLng } from "./logic/geo";
import PlaceForm, { type PlaceFormMode } from "./PlaceForm";
import Proposals from "./Proposals";
import { Archive, dmy, SessionStrip, Viewer, type ViewerState } from "./Archive";
import type { PhotoSession } from "./data";
import MapView, { type AddressTarget } from "./MapView";
import { useAddresses, type Address } from "./geocode";
import {
  AppleRouteChoice, Chips, Empty, FilterGroup, Header, PlaceCard, PlaceSheet, RouteBar, Search, StopsBar, Tabs, UpcomingStrip, type Option, type SheetState,
} from "./parts";

function useIsPhone() {
  const q = "(max-width: 899px)";
  const [phone, setPhone] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setPhone(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return phone;
}

/** Opcje pięciu grup filtrów, w kolejności ze specyfikacji. */
function filterGroups(places: Place[], f: Filters, facets: ReturnType<typeof facetCounts>, routes: { id: string; name: string }[]) {
  const years: Option[] = [
    { key: "upcoming", label: "Nadchodzące", n: facets.upcoming, checked: f.upcoming },
    ...openingYears(places).map((y) => ({ key: String(y), label: String(y), n: facets.years.get(y) ?? 0, checked: f.years.includes(y) })),
  ];
  const statuses: Option[] = STATUSES.map((s) => ({ key: s, label: STATUS_LABEL[s], n: facets.statuses.get(s) ?? 0, checked: f.statuses.includes(s) }));
  const cats: Option[] = categories(places).map((c) => ({ key: c, label: categoryLabel(c), n: facets.cats.get(c) ?? 0, checked: f.cats.includes(c), icon: categoryIcon(c) }));
  const voivs: Option[] = VOIVODESHIPS.map((v) => ({ key: v, label: v, n: facets.voivodeships.get(v) ?? 0, checked: f.voivodeships.includes(v) }));
  const rts: Option[] = routes.map((r) => ({ key: r.id, label: r.name, n: facets.routes.get(r.id) ?? 0, checked: f.routes.includes(r.id) }));
  return { years, statuses, cats, voivs, rts };
}

function toggleAction(group: string, key: string): Action {
  switch (group) {
    case "years": return key === "upcoming" ? { type: "toggleUpcoming" } : { type: "toggleYear", value: Number(key) };
    case "statuses": return { type: "toggleStatus", value: key as Place["status"] };
    case "cats": return { type: "toggleCat", value: key };
    case "voivs": return { type: "toggleVoivodeship", value: key as (typeof VOIVODESHIPS)[number] };
    default: return { type: "toggleRoute", value: key };
  }
}

function FilterPanel({ groups, onToggle, onNewRoute }: { groups: ReturnType<typeof filterGroups>; onToggle: (group: string, key: string) => void; onNewRoute: () => void }) {
  return (
    <>
      <FilterGroup chips title="Data otwarcia" options={groups.years} onToggle={(k) => onToggle("years", k)} />
      <FilterGroup chips title="Status" options={groups.statuses} onToggle={(k) => onToggle("statuses", k)} />
      <FilterGroup title="Typ" options={groups.cats} onToggle={(k) => onToggle("cats", k)} />
      <FilterGroup title="Lokalizacja" options={groups.voivs} onToggle={(k) => onToggle("voivs", k)} />
      <FilterGroup title="Trasy" options={groups.rts} onToggle={(k) => onToggle("rts", k)}
        footer={<button className="wn-link wn-fgroup-add" onClick={onNewRoute}><Icon name="plus" />Nowa trasa</button>} />
    </>
  );
}

export default function Atlas() {
  const { categoryList, categoriesManaged, addCategory, updateCategory, mergeCategory, deleteCategory, places, allPlaces, proposals, addPlace, updatePlace, acceptPlace, deletePlace, restorePlace, routes, stops, error, toggleStop, clearStops, saveSession, deleteSession, reorderSessions, unmarkShot, setPlaceLocation, saveRoute, deleteRoute, lastSession, sessions, navApp, setNavApp } = useAtlasData();
  const located = useLocation();
  const phone = useIsPhone();
  const [state, dispatch] = useReducer(reducer, null, () => initialState(null));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [undo, setUndo] = useState<{ id: string; name: string; verb: string; back: string } | null>(null);
  const [form, setForm] = useState<{ mode: PlaceFormMode; place?: Place; at?: LatLng | null } | null>(null);
  const [proposalsOpen, setProposalsOpen] = useState(false);
  const [catsOpen, setCatsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [shotOpen, setShotOpen] = useState(false);
  const [editing, setEditing] = useState<{ placeId: string; id?: string } | null>(null); // edycja wszystkich sesji miejsca w jednym oknie
  const editSession = (s: PhotoSession) => setEditing({ placeId: s.place_id, id: s.id });
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [fixOpen, setFixOpen] = useState(false); // korekta lokalizacji wybranego miejsca
  // Tryb trasy: promień i kierunek jazdy każdej trasy zostają zapamiętane na urządzeniu (SPEC: Trasy).
  const [radius, setRadiusState] = useState<RouteRadius>(() => {
    const v = Number(localStorage.getItem("wn-route-radius"));
    return (ROUTE_RADII as readonly number[]).includes(v) ? (v as RouteRadius) : 10;
  });
  const [dirs, setDirs] = useState<Record<string, Direction>>(() => {
    try { return JSON.parse(localStorage.getItem("wn-route-dir") ?? "{}") as Record<string, Direction>; } catch { return {}; }
  });
  const [routeEdit, setRouteEdit] = useState<Route | "new" | null>(null);
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [sheetState, setSheetState] = useState<SheetState>("half");
  const [routeChoice, setRouteChoice] = useState(false); // KA-C4
  const [phoneView, setPhoneView] = useState<"list" | "map">("map"); // SPEC: domyślnie Mapa
  // Mapa na pełnym ekranie (od 7.12.2026): chowa filtry, listę i pasek trasy; zostają pinezki, trasa i przystanki.
  const [mapFull, setMapFull] = useState(false);
  useEffect(() => {
    if (!mapFull) return;
    // Esc zamyka pełny ekran, gdy nie ma otwartej karty miejsca (wtedy Esc zamyka kartę).
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".wn-sheet, [role=dialog]")) setMapFull(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mapFull]);
  // Wysokość przyklejonego paska (zakres, filtry, trasa): mapa na telefonie kończy się na dole ekranu pod nim.
  // Pasek pojawia się dopiero po wczytaniu danych, więc pomiar startuje z callback ref, nie z efektu przy montowaniu.
  const [controlH, setControlH] = useState(0);
  const controlObs = useRef<ResizeObserver | null>(null);
  const controlRef = useCallback((el: HTMLDivElement | null) => {
    controlObs.current?.disconnect();
    controlObs.current = null;
    if (!el) return;
    const ro = new ResizeObserver(() => setControlH(Math.round(el.getBoundingClientRect().height)));
    ro.observe(el);
    controlObs.current = ro;
  }, []);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ id: string; n: number; close?: boolean } | null>(null);
  const [phoneSearch, setPhoneSearch] = useState(false);
  const [target, setTarget] = useState<AddressTarget | null>(null); // adres z wyszukiwarki (KA-S3)
  const [draft, setDraft] = useState<Filters | null>(null); // warstwa filtrów na telefonie
  const touched = useRef(false);
  const now = useMemo(() => new Date(), []);

  // Widok startowy: województwo z geolokalizacji, dopóki użytkownik nie zmienił filtrów (KA-W1).
  useEffect(() => {
    if (located.status === "ok" && located.voivodeship && !touched.current) {
      dispatch({ type: "replaceFilters", filters: initialState(located.voivodeship).filters });
    }
  }, [located.status, located.voivodeship]);

  const acted = useRef(false); // użytkownik zmienił kartę albo filtry (nie start z lokalizacji)
  const act = (a: Action) => { if (a.type !== "setTab" && a.type !== "setSort") touched.current = true; if (a.type !== "setSort") acted.current = true; dispatch(a); };
  // Automatyczny zoom (SPEC: Mapa, KA-W5): po zmianie karty albo filtrów mapa obejmuje wszystkie widoczne miejsca.
  const viewKey = JSON.stringify([state.tab, state.filters]);
  const lastViewKey = useRef(viewKey);
  const [fitN, setFitN] = useState(0);
  useEffect(() => {
    if (lastViewKey.current === viewKey) return;
    lastViewKey.current = viewKey;
    if (acted.current) setFitN((n) => n + 1);
  }, [viewKey]);

  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(""), 4000); return () => clearTimeout(t); }, [notice]);

  // Celebracja oznaczenia (od 9.12.2026): gdy przybywa sfotografowanych, pinezka pulsuje, licznik w nagłówku podskakuje,
  // pasek postępu miga, a przy przekroczeniu kolejnej dziesiątki procent pojawia się komunikat „20% projektu za tobą”.
  const [celebrate, setCelebrate] = useState<{ id: string; n: number } | null>(null);
  const [celebrateOn, setCelebrateOn] = useState(0);
  const shotRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!places?.length) return;
    const now = new Set(places.filter((p) => p.shot).map((p) => p.id));
    const before = shotRef.current;
    shotRef.current = now;
    if (!before) return;
    const added = [...now].find((id) => !before.has(id));
    if (!added) return;
    setCelebrate((c) => ({ id: added, n: (c?.n ?? 0) + 1 }));
    setCelebrateOn((n) => n + 1);
    const pctBefore = Math.floor((before.size / places.length) * 10);
    const pctNow = Math.floor((now.size / places.length) * 10);
    if (pctNow > pctBefore) setNotice(`${pctNow * 10}% projektu za tobą`);
  }, [places]);
  useEffect(() => { if (!celebrateOn) return; const t = setTimeout(() => setCelebrateOn(0), 1600); return () => clearTimeout(t); }, [celebrateOn]);
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 8000); return () => clearTimeout(t); }, [undo]);

  const here = located.position;
  const ctx: Context = { now, routes, routeRadiusKm: radius };
  const setRadius = (r: RouteRadius) => { setRadiusState(r); localStorage.setItem("wn-route-radius", String(r)); };
  const setDir = (id: string, d: Direction) => setDirs((cur) => { const next = { ...cur, [id]: d }; localStorage.setItem("wn-route-dir", JSON.stringify(next)); return next; });
  const { addresses, loading: addressesLoading } = useAddresses(suggestOpen ? query : "", here);

  if (error) return <main className="wn-app center"><p className="err">Nie udało się wczytać bazy: {error}</p></main>;
  if (!places) return <main className="wn-app center"><p className="wn-muted">Ładuję atlas…</p></main>;

  const f = state.filters;
  const sortKey = effectiveSort(state.tab, state.sortByTab[state.tab], here !== null, f.upcoming);
  const menu = sortMenu(state.tab, here !== null, f.upcoming);
  const visible = visiblePlaces(places, state.tab, f, ctx);
  // Tryb trasy: dokładnie jedna wybrana trasa; lista w kolejności jazdy, sortowanie wyłączone (RouteMarker).
  const activeRoute = f.routes.length === 1 ? routes.find((r) => r.id === f.routes[0]) ?? null : null;
  const activeLine = activeRoute ? routeLine(activeRoute) : [];
  const activeDir: Direction = activeRoute ? dirs[activeRoute.id] ?? "there" : "there";
  const routePos = activeRoute ? routePositions(visible, activeLine, activeDir) : null;
  const list = routePos ? sortByRoute(visible, routePos) : f.upcoming ? visible : sortPlaces(visible, sortKey, { now, location: here, lastSession });
  const counts = tabCounts(places, f, ctx);
  const count = resultCount(places, state.tab, f, ctx);
  const chips = chipsOf(f, routes);
  const groups = filterGroups(places, draft ?? f, facetCounts(places, state.tab, draft ?? f, ctx), routes);
  const stopIds = new Set(stops.map((s) => s.place_id));
  const withPhotos = new Set(sessions.filter((s) => s.photos.length).map((s) => s.place_id)); // reszta sfotografowanych: „brak zdjęć”
  const stopPlaces = stops.map((s) => places.find((p) => p.id === s.place_id)).filter((p): p is Place => !!p);
  const selected = places.find((p) => p.id === selectedId) ?? null;
  const reviewed = places.reduce<string | null>((best, p) => {
    const k = (p.updated ?? "").split(".").reverse().join(".");
    return !best || k > best.split(".").reverse().join(".") ? (p.updated ?? best) : best;
  }, null);
  const suggestions = searchSuggestions(places, query, state.tab);

  const onStop = async (id: string) => { const msg = await toggleStop(id); if (msg) setNotice(msg); };
  const open = (p: Place) => {
    setSelectedId(p.id); setSuggestOpen(false); setFocus((f) => ({ id: p.id, n: (f?.n ?? 0) + 1 }));
    setSheetState(phone && phoneView === "list" ? "full" : "half"); // KA-T8: z listy od razu stan 2
  };
  const showOnMap = (p: Place) => {
    if (phone) { setPhoneView("map"); setSheetState("half"); }
    setFocus((f) => ({ id: p.id, n: (f?.n ?? 0) + 1, close: true })); // „Pokaż na mapie”: przelot z bliska, w 3D
  };
  const onUnmark = async (id: string) => { const msg = await unmarkShot(id); if (msg) setNotice(msg); };
  // Usunięcie: karta się zamyka, przez 8 s można cofnąć z komunikatu (SPEC: Usuwanie miejsc).
  const onDelete = async (p: Place) => {
    setSelectedId(null); setFixOpen(false); setNotice("");
    const msg = await deletePlace(p.id);
    if (msg) setNotice(msg); else setUndo({ id: p.id, name: p.name, verb: "Usunięto", back: "Miejsce przywrócone" });
  };
  // Propozycje z przeglądu (SPEC: Propozycje).
  const onReject = async (p: Place) => {
    const msg = await deletePlace(p.id);
    if (msg) setNotice(msg); else setUndo({ id: p.id, name: p.name, verb: "Odrzucono", back: "Propozycja wróciła" });
  };
  const onAccept = async (p: Place) => { const msg = await acceptPlace(p.id); setNotice(msg ?? `Dodano do atlasu: ${p.name}`); };
  const onRestore = async () => {
    if (!undo) return;
    const { id, back } = undo; setUndo(null);
    const msg = await restorePlace(id);
    setNotice(msg ?? back);
  };
  const chooseNav = async (app: NavApp) => { setMenuOpen(false); const msg = await setNavApp(app); setNotice(msg ?? `Nawigacja: ${NAV_APP_LABEL[app]}`); };
  const pickSuggestion = (p: Place) => { act({ type: "pickSuggestion", place: p }); open(p); };
  // Adres przesuwa mapę, nie zmienia filtrów ani listy (KA-S3).
  const pickAddress = (a: Address) => {
    setSuggestOpen(false); setPhoneSearch(false); setSelectedId(null);
    if (phone) setPhoneView("map");
    setTarget((t) => ({ lng: a.lng, lat: a.lat, bbox: a.bbox, label: a.label, n: (t?.n ?? 0) + 1 }));
  };
  const submitSearch = () => { act({ type: "setSearch", query }); setSuggestOpen(false); setPhoneSearch(false); };
  const clearSearch = () => { setQuery(""); setTarget(null); act({ type: "setSearch", query: null }); };

  const search = (
    <Search value={query} onChange={(v) => { setQuery(v); setSuggestOpen(true); }} onSubmit={submitSearch} onClear={clearSearch}
      suggestions={suggestions} onPick={pickSuggestion} open={suggestOpen}
      addresses={addresses} addressesLoading={addressesLoading} onPickAddress={pickAddress} autoFocus={phone && phoneSearch} />
  );

  const newRoute = () => { setDraft(null); setMenuOpen(false); setRouteEdit("new"); };
  const routeBar = activeRoute && (() => {
    const [from, to] = activeRoute.waypoints && activeRoute.waypoints.length >= 2
      ? [activeRoute.waypoints[0].label, activeRoute.waypoints[activeRoute.waypoints.length - 1].label].map((l) => l.split(",")[0])
      : routeEnds(activeRoute.name);
    return (
      <RouteBar name={activeRoute.name} from={from} to={to} via={activeRoute.via} km={routeLengthKm(activeLine)} dir={activeDir} radius={radius} count={list.length}
        onDir={(d) => setDir(activeRoute.id, d)} onRadius={setRadius} onEdit={() => setRouteEdit(activeRoute)} />
    );
  })();

  const sortRow = routeBar ? null : (
    <div className="sortrow">
      <label htmlFor="sort">Sortuj:</label>
      <select id="sort" value={sortKey} disabled={menu.disabled} onChange={(e) => act({ type: "setSort", sort: e.target.value as typeof sortKey })}>
        {menu.options.map((o) => <option key={o.key} value={o.key} disabled={o.disabled}>{o.label}{o.note ? ` (${o.note})` : ""}</option>)}
      </select>
      {menu.note && <span className="wn-muted">{menu.note}</span>}
      {state.tab === "shot" && <button className="wn-link archive-link" onClick={() => setArchiveOpen(true)}><Icon name="archiwum" />Archiwum</button>}
    </div>
  );

  const cards = list.length ? (
    <div className="cards">
      {list.map((p) => (
        <PlaceCard key={p.id} place={p} here={here} routePos={routePos?.get(p.id)} lastSession={dmy(lastSession.get(p.id))} noPhotos={p.shot && !withPhotos.has(p.id)} selected={p.id === selectedId} isStop={stopIds.has(p.id)}
          onOpen={() => open(p)} onStop={() => onStop(p.id)} onHover={(on) => setHoveredId(on ? p.id : null)} />
      ))}
    </div>
  ) : (
    <Empty>
      <p>Brak miejsc dla tych filtrów</p>
      <button className="wn-btn secondary" onClick={() => act({ type: "clearFilters" })}>Wyczyść filtry</button>
    </Empty>
  );

  const stopOrder = new Map(stopPlaces.map((p, i) => [p.id, i + 1]));
  // Miejsce z paska Nadchodzące może leżeć poza filtrami: pokazujemy je na mapie mimo to (KA-W4).
  const onMap = selected && !visible.some((p) => p.id === selected.id) ? [...visible, selected] : visible;
  const mapArea = (
    <div className="mapzone">
      <MapView full={mapFull} onFull={() => setMapFull((v) => !v)} places={onMap} onAddAt={(at) => setForm({ mode: "add", at })} fit={{ n: fitN, places: visible }} stopOrder={stopOrder} selectedId={selectedId} hoveredId={hoveredId} here={here}
        focus={focus} pulse={celebrate} target={target} route={activeRoute ? { id: activeRoute.id, line: activeLine, radiusKm: radius } : null} inset={{ right: !phone && selected ? 440 : 0, bottom: phone && selected ? Math.round(window.innerHeight * 0.55) : 0 }} onSelect={(id) => { const p = places.find((x) => x.id === id); if (p) { setSelectedId(id); setSheetState("half"); } }} />
    </div>
  );

  const sheet = selected && (
    <PlaceSheet place={selected} here={here} isStop={stopIds.has(selected.id)} bottom={phone}
      voivodeship={selected.voivodeship} navigateHref={navigateUrl(selected, navApp)}
      state={sheetState} onState={setSheetState} onShowOnMap={() => showOnMap(selected)} onUnmark={() => onUnmark(selected.id)} onFix={() => setFixOpen(true)} onEditData={() => setForm({ mode: "edit", place: selected })} onDelete={() => onDelete(selected)}
      sessionCount={sessions.filter((x) => x.place_id === selected.id).length}
      onClose={() => setSelectedId(null)} onStop={() => onStop(selected.id)} onShot={() => setShotOpen(true)}
      sessions={<SessionStrip sessions={sessions.filter((x) => x.place_id === selected.id)} onOpen={setViewer} onEdit={() => setEditing({ placeId: selected.id })} />} />
  );

  // Trasa przez przystanki zawsze w Google Maps; przy Apple Mapach i kilku przystankach pytamy (KA-C4).
  const routeHref = stopPlaces.length === 0 ? "" : stopPlaces.length === 1 ? navigateUrl(stopPlaces[0], navApp) : routeUrl(stopPlaces);
  const askRoute = navApp === "apple" && stopPlaces.length > 1 ? () => setRouteChoice(true) : undefined;
  const stopsBar = stopPlaces.length > 0 && (
    <div className="stopsdock">
      <StopsBar count={stopPlaces.length} href={routeHref} onGo={askRoute} onClear={clearStops} />
    </div>
  );
  const routeChoiceModal = routeChoice && stopPlaces.length > 0 && (
    <AppleRouteChoice googleHref={routeUrl(stopPlaces)} appleFirstHref={navigateUrl(stopPlaces[0], "apple")} onClose={() => setRouteChoice(false)} />
  );

  const menuPop = menuOpen && (
    <div className="menupop" role="menu" onMouseLeave={() => setMenuOpen(false)}>
      <button role="menuitem" onClick={() => { setForm({ mode: "add", at: null }); setMenuOpen(false); }}><Icon name="plus" />Dodaj miejsce</button>
      <button role="menuitem" onClick={() => { setProposalsOpen(true); setMenuOpen(false); }}><Icon name="lista" />Propozycje z przeglądu{proposals.length > 0 && <b className="count wn-num">{proposals.length}</b>}</button>
      <button role="menuitem" onClick={() => { setArchiveOpen(true); setMenuOpen(false); }}><Icon name="archiwum" />Archiwum</button>
      <button role="menuitem" onClick={() => { setCatsOpen(true); setMenuOpen(false); }}><Icon name="osiedle" />Typy miejsc</button>
      <button role="menuitem" onClick={newRoute}><Icon name="trasa" />Nowa trasa</button>
      <button role="menuitem" onClick={() => { setImportOpen(true); setMenuOpen(false); }}><Icon name="eksport" />Import danych</button>
      <div className="menu-sep" role="separator" />
      <span className="menu-label">Nawigacja</span>
      {(["google", "apple"] as NavApp[]).map((app) => (
        <button key={app} role="menuitemradio" aria-checked={navApp === app} onClick={() => chooseNav(app)}>
          <span className="radio" aria-hidden="true">{navApp === app && <Icon name="check" />}</span>{NAV_APP_LABEL[app]}
        </button>
      ))}
      <div className="menu-sep" role="separator" />
      <button role="menuitem" onClick={() => supabase.auth.signOut()}><Icon name="zamknij" />Wyloguj</button>
    </div>
  );

  const importModal = importOpen && (
    <div className="modal" role="dialog" aria-label="Import danych" onClick={() => setImportOpen(false)}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <button className="wn-btn-icon modal-x" aria-label="Zamknij" onClick={() => setImportOpen(false)}><Icon name="zamknij" l /></button>
        <Import />
      </div>
    </div>
  );

  const editPlace = editing && (allPlaces ?? places).find((p) => p.id === editing.placeId);
  const shotDialog = editing && editPlace ? (
    <SessionDialog key={editing.placeId} place={editPlace} sessions={sessions.filter((x) => x.place_id === editPlace.id)} initialId={editing.id}
      onClose={() => setEditing(null)}
      onSave={(session, input, progress) => saveSession({ ...input, placeId: editPlace.id, session }, progress)}
      onDelete={async (session) => { const msg = await deleteSession(session); if (!msg) setNotice("Sesja usunięta"); return msg; }} />
  ) : shotOpen && selected && (
    <SessionDialog place={selected} onClose={() => setShotOpen(false)}
      onSave={(_, input, progress) => saveSession({ ...input, placeId: selected.id }, progress)} />
  );

  const archive = archiveOpen && (
    <Archive sessions={sessions} places={allPlaces ?? places} onOpen={setViewer} onEdit={editSession} onReorder={reorderSessions} onClose={() => setArchiveOpen(false)}
      onPlace={(p) => { if (p.deleted_at) { setNotice("To miejsce jest usunięte z atlasu"); return; } setArchiveOpen(false); open(p); }} />
  );
  const viewerLayer = viewer && (
    <Viewer state={viewer} place={(allPlaces ?? places).find((p) => p.id === viewer.session.place_id)} onClose={() => setViewer(null)} />
  );

  const fixLayer = fixOpen && selected && (
    <LocationFix key={selected.id} place={selected} onClose={() => setFixOpen(false)}
      onSave={async (at) => {
        const msg = await setPlaceLocation(selected.id, at);
        if (!msg) { setNotice("Lokalizacja zapisana"); setFocus((f) => ({ id: selected.id, n: (f?.n ?? 0) + 1 })); }
        return msg;
      }} />
  );

  const editedRoute = routeEdit === "new" ? undefined : routeEdit ?? undefined;
  const routeEditor = routeEdit && (
    <RouteEditor key={editedRoute?.id ?? "new"} route={editedRoute} places={places} here={here}
      onSave={saveRoute} onClose={() => setRouteEdit(null)}
      onSaved={(id) => {
        setRouteEdit(null);
        setNotice(editedRoute ? "Trasa zapisana" : "Trasa dodana");
        // Nowa albo zmieniona trasa od razu w trybie trasy; województwo i wyszukiwanie zdjęte,
        // bo trasa zwykle przecina kilka województw (z domyślnym filtrem lista byłaby pusta).
        act({ type: "replaceFilters", filters: { ...f, routes: [id], voivodeships: [], search: null, upcoming: false } });
        if (phone) setPhoneView("map");
      }}
      onDelete={editedRoute ? async () => {
        const msg = await deleteRoute(editedRoute.id);
        if (!msg) { setNotice("Trasa usunięta"); act({ type: "replaceFilters", filters: { ...f, routes: f.routes.filter((r) => r !== editedRoute.id) } }); }
        return msg;
      } : undefined} />
  );

  const placeForm = form && (
    <PlaceForm key={form.place?.id ?? "new"} mode={form.mode} place={form.place} at={form.at} here={here}
      categories={categoryList} onClose={() => setForm(null)}
      onSave={async (d) => {
        if (form.mode === "add") {
          const r = await addPlace(d);
          if ("error" in r) return r.error;
          setNotice(`Dodano do atlasu: ${d.name}`);
          setSelectedId(r.id); setSheetState("half"); setFocus((f) => ({ id: r.id, n: (f?.n ?? 0) + 1 }));
          return null;
        }
        const msg = await updatePlace(form.place!.id, d, { accept: form.mode === "review" });
        if (!msg) setNotice(form.mode === "review" ? `Dodano do atlasu: ${d.name}` : "Dane zapisane");
        return msg;
      }} />
  );
  const proposalsLayer = proposalsOpen && (
    <Proposals places={proposals} here={here} onClose={() => setProposalsOpen(false)}
      onAccept={onAccept} onReject={onReject} onFix={(p) => setForm({ mode: "review", place: p })} />
  );

  const catsLayer = catsOpen && (
    <Categories list={categoryList} places={allPlaces ?? places} managed={categoriesManaged} onClose={() => setCatsOpen(false)}
      onAdd={addCategory} onUpdate={updateCategory} onDelete={deleteCategory}
      onMerge={async (src, dst) => {
        const msg = await mergeCategory(src, dst);
        // Filtr połączonego typu przechodzi na typ docelowy, żeby lista nie opustoszała.
        if (!msg && f.cats.includes(src)) act({ type: "replaceFilters", filters: { ...f, cats: [...new Set(f.cats.map((c) => (c === src ? dst : c)))] } });
        if (!msg) setNotice("Typy połączone");
        return msg;
      }} />
  );

  const toast = undo
    ? <div className="toast undo" role="status"><span>{undo.verb}: {undo.name}</span><button onClick={onRestore}>Cofnij</button></div>
    : notice && <div className="toast" role="status">{notice}</div>;

  // ---------------- telefon ----------------
  if (phone) {
    return (
      <div className={`wn-app phone${phoneView === "map" ? " mapview" : ""}${mapFull && phoneView === "map" ? " mapfull" : ""}`} style={{ "--control-h": `${controlH}px` } as React.CSSProperties}>
        <Header progress={headerProgress(places)} celebrate={celebrateOn || undefined} compact onMenu={() => setMenuOpen((o) => !o)} onSearch={() => setPhoneSearch((o) => !o)} />
        {menuPop}
        {phoneSearch && <div className="phone-search">{search}</div>}
        <UpcomingStrip places={upcomingBar(places, now)} reviewed={reviewed} onPick={open} proposals={proposals.length} onProposals={() => setProposalsOpen(true)} />
        <div className="control" ref={controlRef}>
          <Tabs tab={state.tab} counts={counts} onTab={(t) => act({ type: "setTab", tab: t })} />
          <div className="chiprow"><button className="wn-filters-btn" onClick={() => setDraft(f)}><Icon name="filtry" />Filtry ({activeCount(f)})</button><Chips chips={chips} shown={count.shown} total={count.total} onRemove={(c) => act({ type: "removeChip", chip: c })} onClear={() => act({ type: "clearFilters" })} /></div>
          {routeBar}
        </div>
        {phoneView === "list" ? <main className="phone-list">{sortRow}{cards}</main> : mapArea}
        {stopsBar}
        {/* Lista / Mapa: jeden pływający przycisk w prawym dolnym rogu z nazwą widoku, do którego przejdziesz; przy przystankach obok ich paska, schowany przy karcie miejsca. */}
        {!sheet && !(mapFull && phoneView === "map") && (
          <button className={`wn-viewswitch${stopsBar ? " with-stops" : ""}`} onClick={() => setPhoneView(phoneView === "list" ? "map" : "list")}>
            {phoneView === "list" ? <><Icon name="mapa" />Mapa</> : <><Icon name="lista" />Lista</>}
          </button>
        )}
        {sheet && <div className={`sheetdock ${sheetState}`}>{sheet}</div>}
        {draft && (
          <div className="filters-layer" role="dialog" aria-label="Filtry">
            <div className="filters-head">
              <button className="wn-btn-icon" aria-label="Zamknij" onClick={() => setDraft(null)}><Icon name="zamknij" l /></button>
              <span className="title-m">Filtry</span>
              <button className="wn-link" onClick={() => setDraft({ ...draft, upcoming: false, years: [], statuses: [], cats: [], voivodeships: [], routes: [] })}>Wyczyść</button>
            </div>
            <div className="filters-body">
              <FilterPanel groups={groups} onNewRoute={newRoute} onToggle={(g, k) => setDraft(reducer({ ...state, filters: draft }, toggleAction(g, k)).filters)} />
            </div>
            <div className="filters-foot">
              <button className="wn-btn primary block" onClick={() => { act({ type: "replaceFilters", filters: draft }); setDraft(null); }}>
                Pokaż {resultCount(places, state.tab, draft, ctx).shown} wyników
              </button>
            </div>
          </div>
        )}
        {importModal}
        {archive}
        {shotDialog}
        {routeChoiceModal}
        {viewerLayer}
        {fixLayer}
        {routeEditor}
        {proposalsLayer}
        {catsLayer}
        {placeForm}
        {toast}
      </div>
    );
  }

  // ---------------- desktop ----------------
  return (
    <div className={`wn-app desk${mapFull ? " mapfull" : ""}`}>
      <Header progress={headerProgress(places)} celebrate={celebrateOn || undefined} compact={false} onMenu={() => setMenuOpen((o) => !o)} />
      {menuPop}
      <div className="cols">
        <aside className="col-filters" aria-label="Filtry">
          <FilterPanel groups={groups} onNewRoute={newRoute} onToggle={(g, k) => act(toggleAction(g, k))} />
        </aside>
        <section className="col-list" aria-label="Lista miejsc">
          <div className="list-head">
            {search}
            <Tabs tab={state.tab} counts={counts} onTab={(t) => act({ type: "setTab", tab: t })} />
            <Chips chips={chips} shown={count.shown} total={count.total} onRemove={(c) => act({ type: "removeChip", chip: c })} onClear={() => act({ type: "clearFilters" })} />
            {routeBar ?? sortRow}
          </div>
          <div className="list-body">{cards}</div>
        </section>
        <section className="col-map">
          <UpcomingStrip places={upcomingBar(places, now)} reviewed={reviewed} onPick={open} proposals={proposals.length} onProposals={() => setProposalsOpen(true)} />
          {mapArea}
          {sheet && <div className="paneldock">{sheet}</div>}
          {stopsBar}
        </section>
      </div>
      {importModal}
      {archive}
      {shotDialog}
      {routeChoiceModal}
      {viewerLayer}
      {fixLayer}
      {routeEditor}
      {proposalsLayer}
      {catsLayer}
      {placeForm}
      {toast}
    </div>
  );
}

