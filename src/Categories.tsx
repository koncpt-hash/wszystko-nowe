// Typy miejsc (SPEC: Typy miejsc): lista typów z liczbą miejsc; nowy typ, nazwa i ikona, połączenie
// dwóch typów (miejsca przechodzą do drugiego) i usunięcie typu bez miejsc.
// Cotygodniowy przegląd wybiera typ tylko z tej listy.

import { useEffect, useState } from "react";
import type { Place } from "./supabase";
import { CATEGORY_ICONS, type Category } from "./logic/labels";
import Icon from "./Icon";

const places = (n: number) =>
  n === 0 ? "bez miejsc" : n === 1 ? "1 miejsce" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? `${n} miejsca` : `${n} miejsc`;

type Open = { id: string; kind: "edit" | "merge" } | { id: null; kind: "add" } | null;

export default function Categories(props: {
  list: Category[];
  places: Place[];
  /** false = w bazie nie ma jeszcze tabeli typów: lista tylko do podglądu. */
  managed: boolean;
  onAdd: (label: string, icon: string) => Promise<string | null>;
  onUpdate: (id: string, label: string, icon: string) => Promise<string | null>;
  onMerge: (src: string, dst: string) => Promise<string | null>;
  onDelete: (id: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [open, setOpen] = useState<Open>(null);
  const [err, setErr] = useState("");
  const count = new Map<string, number>();
  for (const p of props.places) if (!p.deleted_at) count.set(p.cat, (count.get(p.cat) ?? 0) + 1);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { if (open) setOpen(null); else props.onClose(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, props]);

  const toggle = (o: Open) => { setErr(""); setOpen((cur) => (cur && o && cur.kind === o.kind && cur.id === o.id ? null : o)); };

  return (
    <div className="wn-archive wn-cats" role="dialog" aria-label="Typy miejsc">
      <header className="head">
        <h2>Typy miejsc</h2>
        <span className="wn-num count">{props.list.length}</span>
        <span className="spacer" />
        {props.managed && <button className="wn-btn secondary" onClick={() => toggle({ id: null, kind: "add" })}><Icon name="plus" />Nowy typ</button>}
        <button className="wn-btn-icon" aria-label="Zamknij typy" onClick={props.onClose}><Icon name="zamknij" l /></button>
      </header>
      <p className="hint">
        {props.managed
          ? "Cotygodniowy przegląd wybiera typ tylko z tej listy. Połączenie przenosi wszystkie miejsca do drugiego typu."
          : "Żeby zarządzać typami, uruchom w Supabase zaktualizowany plik schema.sql (tabela typów)."}
      </p>
      <div className="body">
        <ul className="ct-list">
          {open?.kind === "add" && (
            <li className="ct-row open">
              <Editor title="Nowy typ" save="Dodaj typ" onCancel={() => setOpen(null)}
                onSave={async (label, icon) => { const m = await props.onAdd(label, icon); if (!m) setOpen(null); return m; }} />
            </li>
          )}
          {props.list.map((c) => {
            const n = count.get(c.id) ?? 0;
            const isOpen = open?.id === c.id;
            return (
              <li key={c.id} className={`ct-row${isOpen ? " open" : ""}`}>
                <div className="line">
                  <span className="tile" aria-hidden="true"><Icon name={c.icon} l /></span>
                  <span className="t"><b>{c.label}</b><span className="wn-num">{places(n)}</span></span>
                  {props.managed && (
                    <span className="acts">
                      <button className="wn-link" aria-expanded={isOpen && open?.kind === "edit"} onClick={() => toggle({ id: c.id, kind: "edit" })}>Edytuj</button>
                      {props.list.length > 1 && <button className="wn-link" aria-expanded={isOpen && open?.kind === "merge"} onClick={() => toggle({ id: c.id, kind: "merge" })}>Połącz</button>}
                      {n === 0 && <button className="wn-link danger" onClick={async () => { const m = await props.onDelete(c.id); setErr(m ?? ""); }}>Usuń</button>}
                    </span>
                  )}
                </div>
                {isOpen && open?.kind === "edit" && (
                  <Editor key={c.id} initial={c} save="Zapisz" onCancel={() => setOpen(null)}
                    onSave={async (label, icon) => { const m = await props.onUpdate(c.id, label, icon); if (!m) setOpen(null); return m; }} />
                )}
                {isOpen && open?.kind === "merge" && (
                  <Merge from={c} n={n} others={props.list.filter((o) => o.id !== c.id)} onCancel={() => setOpen(null)}
                    onMerge={async (dst) => { const m = await props.onMerge(c.id, dst); if (!m) setOpen(null); return m; }} />
                )}
              </li>
            );
          })}
        </ul>
        {err && <p className="err ct-err" role="alert">{err}</p>}
      </div>
    </div>
  );
}

/** Nazwa i ikona typu (nowy albo istniejący). */
function Editor(props: { title?: string; initial?: Category; save: string; onSave: (label: string, icon: string) => Promise<string | null>; onCancel: () => void }) {
  const [label, setLabel] = useState(props.initial?.label ?? "");
  const [icon, setIcon] = useState(props.initial?.icon ?? CATEGORY_ICONS[0]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // Ikona spoza zestawu (np. ze starych danych) też jest do wybrania, żeby jej nie zgubić.
  const icons = CATEGORY_ICONS.includes(icon) ? CATEGORY_ICONS : [icon, ...CATEGORY_ICONS];
  const submit = async () => {
    if (!label.trim()) { setErr("Wpisz nazwę typu"); return; }
    setBusy(true);
    const m = await props.onSave(label, icon);
    setBusy(false);
    if (m) setErr(m);
  };
  return (
    <div className="ct-edit">
      {props.title && <strong className="ct-title">{props.title}</strong>}
      <label className="field">
        <span>Nazwa</span>
        <input value={label} autoFocus placeholder="Np. centrum handlowe" onChange={(e) => { setLabel(e.target.value); setErr(""); }}
          onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
      </label>
      <div className="field">
        <span>Ikona</span>
        <div className="ct-icons" role="radiogroup" aria-label="Ikona">
          {icons.map((i) => (
            <button key={i} role="radio" aria-checked={icon === i} aria-label={i} title={i} onClick={() => setIcon(i)}><Icon name={i} l /></button>
          ))}
        </div>
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="ct-btns">
        <button className="wn-btn secondary" disabled={busy} onClick={props.onCancel}>Anuluj</button>
        <button className="wn-btn primary" disabled={busy} onClick={submit}>{busy ? "Zapisuję…" : props.save}</button>
      </div>
    </div>
  );
}

/** Połączenie: wybór typu docelowego i potwierdzenie. */
function Merge(props: { from: Category; n: number; others: Category[]; onMerge: (dst: string) => Promise<string | null>; onCancel: () => void }) {
  const [dst, setDst] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const target = props.others.find((o) => o.id === dst);
  return (
    <div className="ct-edit">
      <label className="field">
        <span>Przenieś {props.n === 0 ? "typ" : places(props.n)} do typu</span>
        <select value={dst} onChange={(e) => { setDst(e.target.value); setErr(""); }}>
          <option value="" disabled>Wybierz typ</option>
          {props.others.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </label>
      <p className="hint">
        {target
          ? <>Typ „{props.from.label}” zniknie, a jego miejsca będą miały typ „{target.label}”. Przegląd nie zmieni im typu z powrotem.</>
          : "Typ, który łączysz, zniknie z listy."}
      </p>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="ct-btns">
        <button className="wn-btn secondary" disabled={busy} onClick={props.onCancel}>Anuluj</button>
        <button className="wn-btn primary" disabled={busy || !dst} onClick={async () => {
          setBusy(true);
          const m = await props.onMerge(dst);
          setBusy(false);
          if (m) setErr(m);
        }}>{busy ? "Łączę…" : "Połącz"}</button>
      </div>
    </div>
  );
}
