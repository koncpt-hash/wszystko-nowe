// Okno sesji zdjęciowej (SPEC: Sesja zdjęciowa): data sesji, zdjęcia z wyborem okładki, notatka.
// Bez `session` tworzy nową sesję („Oznacz jako sfotografowane”); z `session` ją edytuje,
// pozwala usuwać zdjęcia i całą sesję.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Place } from "./supabase";
import type { PhotoSession, SessionInput } from "./data";
import Icon from "./Icon";

function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const fileKey = (f: File) => `n:${f.name}|${f.size}`;

type Tile = { key: string; src: string; label: string; photoId?: string; fileIndex?: number };

type Draft = { date: string; note: string; files: File[]; removed: string[]; coverKey: string | null };
type SaveFn = (input: Omit<SessionInput, "placeId" | "session">, onProgress: (done: number) => void) => Promise<string | null>;

/** Nowa sesja: bez `sessions`. Edycja: wszystkie sesje miejsca w jednym oknie, przełączane datą
 *  (od 6.12.2026 jedno wejście „Edytuj” w panelu miejsca). Zmiany w kilku sesjach zapisuje jedno „Zapisz”. */
export default function SessionDialog(props: {
  place: Place;
  sessions?: PhotoSession[];
  initialId?: string;
  onSave: (session: PhotoSession | undefined, input: Omit<SessionInput, "placeId" | "session">, onProgress: (done: number) => void) => Promise<string | null>;
  onDelete?: (session: PhotoSession) => Promise<string | null>;
  onClose: () => void;
}) {
  const list = useMemo(() => [...(props.sessions ?? [])].sort((a, b) => b.shot_on.localeCompare(a.shot_on)), [props.sessions]);
  const editMode = props.sessions !== undefined;
  const today = useMemo(() => isoDay(new Date()), []);
  const [activeId, setActiveId] = useState<string | null>(props.initialId ?? list[0]?.id ?? null);
  const session = editMode ? list.find((x) => x.id === activeId) ?? list[0] : undefined;
  const key = session?.id ?? "new";
  const blank = (x?: PhotoSession): Draft => ({ date: x?.shot_on ?? today, note: x?.note ?? "", files: [], removed: [], coverKey: null });
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const d = drafts[key] ?? blank(session);
  const patch = (fn: (cur: Draft) => Partial<Draft>) => setDrafts((all) => {
    const cur = all[key] ?? blank(session);
    return { ...all, [key]: { ...cur, ...fn(cur) } };
  });
  const [done, setDone] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const busy = done !== null;

  // Po usunięciu sesji w tym oknie znika ona z listy; okno zamyka się po ostatniej.
  useEffect(() => { if (editMode && !list.length) props.onClose(); }, [editMode, list.length, props]);
  useEffect(() => { setConfirmDelete(false); setErr(""); }, [key]);

  const urls = useMemo(() => d.files.map((f) => URL.createObjectURL(f)), [d.files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const tiles: Tile[] = [
    ...(session?.photos ?? []).filter((p) => !d.removed.includes(p.id)).map((p, i) => ({ key: `e:${p.id}`, src: p.thumb, label: `Zdjęcie ${i + 1}`, photoId: p.id })),
    ...d.files.map((f, i) => ({ key: fileKey(f), src: urls[i], label: f.name, fileIndex: i })),
  ];
  const coverShown = (d.coverKey && tiles.some((t) => t.key === d.coverKey) ? d.coverKey : tiles[0]?.key) ?? null;

  const add = (fl: FileList | null) => {
    if (!fl) return;
    const imgs = [...fl].filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
    patch((cur) => ({ files: [...cur.files, ...imgs.filter((f) => !cur.files.some((c) => fileKey(c) === fileKey(f)))] }));
  };
  const remove = (t: Tile) => patch((cur) => ({
    removed: t.photoId ? [...cur.removed, t.photoId] : cur.removed,
    files: t.photoId ? cur.files : cur.files.filter((f) => fileKey(f) !== t.key),
    coverKey: cur.coverKey === t.key ? null : cur.coverKey,
  }));

  const isDirty = (x: PhotoSession | undefined, dr: Draft) =>
    !x || dr.date !== x.shot_on || dr.note !== (x.note ?? "") || dr.files.length > 0 || dr.removed.length > 0 || dr.coverKey !== null;
  // Do zapisu: nowa sesja albo każda zmieniona sesja z listy (aktywna zawsze, żeby „Zapisz” coś robiło).
  const pending = editMode
    ? list.filter((x) => drafts[x.id] && isDirty(x, drafts[x.id]))
    : [];
  const changedOthers = pending.filter((x) => x.id !== session?.id).length;
  const totalFiles = editMode ? pending.reduce((n, x) => n + drafts[x.id].files.length, 0) : d.files.length;

  const save = async () => {
    const jobs: { s?: PhotoSession; dr: Draft }[] = editMode ? pending.map((x) => ({ s: x, dr: drafts[x.id] })) : [{ dr: d }];
    if (!jobs.length) { props.onClose(); return; }
    const bad = jobs.find((j) => !j.dr.date || j.dr.date > today);
    if (bad) { if (bad.s) setActiveId(bad.s.id); setErr("Wybierz datę sesji, nie późniejszą niż dziś"); return; }
    setErr(""); setDone(0);
    let offset = 0;
    for (const j of jobs) {
      const own: Tile[] = [
        ...(j.s?.photos ?? []).filter((p) => !j.dr.removed.includes(p.id)).map((p) => ({ key: `e:${p.id}`, src: "", label: "", photoId: p.id })),
        ...j.dr.files.map((f, i) => ({ key: fileKey(f), src: "", label: "", fileIndex: i })),
      ];
      const chosen = j.dr.coverKey ? own.find((t) => t.key === j.dr.coverKey) : undefined;
      const cover = chosen ? (chosen.photoId ? { photoId: chosen.photoId } : { fileIndex: chosen.fileIndex! }) : undefined;
      const base = offset;
      const msg = await props.onSave(j.s, { shotOn: j.dr.date, note: j.dr.note, files: j.dr.files, removeIds: j.dr.removed, cover }, (n) => setDone(base + n));
      if (msg) { if (j.s) setActiveId(j.s.id); setErr(msg); setDone(null); return; }
      offset += j.dr.files.length;
      if (j.s) setDrafts((all) => { const { [j.s!.id]: _, ...rest } = all; return rest; });
    }
    props.onClose();
  };

  const destroy = async () => {
    if (!props.onDelete || !session) return;
    setDone(0);
    const msg = await props.onDelete(session);
    setDone(null); setConfirmDelete(false);
    if (msg) { setErr(msg); return; }
    setDrafts((all) => { const { [session.id]: _, ...rest } = all; return rest; });
    const next = list.find((x) => x.id !== session.id);
    if (next) setActiveId(next.id);
  };

  const title = editMode ? (list.length > 1 ? "Edytuj sesje" : "Edytuj sesję") : props.place.shot ? "Nowa sesja zdjęciowa" : "Oznacz jako sfotografowane";
  const count = session?.photos.length ?? 0;
  if (editMode && !session) return null;

  return (
    <div className="modal shot-modal" role="dialog" aria-label={title} onClick={() => !busy && props.onClose()}>
      <div className="modal-card shot-dialog" onClick={(e) => e.stopPropagation()}>
        <button className="wn-btn-icon modal-x" aria-label="Zamknij" disabled={busy} onClick={props.onClose}><Icon name="zamknij" l /></button>
        <h2>{title}</h2>
        <p className="muted">{props.place.name}</p>

        {list.length > 1 && (
          <div className="sessions-pick">
            <div className="wn-seg" role="group" aria-label="Sesja">
              {list.map((x) => {
                const dr = drafts[x.id];
                const changed = !!dr && isDirty(x, dr);
                return (
                  <button key={x.id} aria-pressed={x.id === session?.id} disabled={busy} onClick={() => setActiveId(x.id)}>
                    <span className="wn-num">{dayLabel(dr?.date || x.shot_on)}</span>{changed && <i className="dot" aria-label="zmieniona" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <label className="field">
          <span>Data sesji</span>
          <input type="date" value={d.date} max={today} disabled={busy} onChange={(e) => { const v = e.target.value; patch(() => ({ date: v })); }} />
        </label>

        <div className="field">
          <span>Zdjęcia{tiles.length > 0 && <span className="wn-num"> ({tiles.length})</span>}</span>
          <div
            className="drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); if (!busy) add(e.dataTransfer.files); }}
          >
            {tiles.map((t) => {
              const isCover = t.key === coverShown;
              return (
                <figure key={t.key} className={isCover ? "cover" : undefined}>
                  <button className="pick" disabled={busy} aria-pressed={isCover} aria-label={isCover ? `${t.label}, okładka` : `Ustaw jako okładkę: ${t.label}`}
                    onClick={() => patch(() => ({ coverKey: t.key }))}>
                    <img src={t.src} alt="" />
                  </button>
                  {isCover && tiles.length > 1 && <span className="badge">okładka</span>}
                  {!busy && <button className="x" aria-label={`Usuń ${t.label}`} onClick={() => remove(t)}><Icon name="zamknij" /></button>}
                </figure>
              );
            })}
            <button className="add" disabled={busy} onClick={() => input.current?.click()}>
              <Icon name="zdjecia" l /><span>{tiles.length ? "Dodaj więcej" : "Wybierz zdjęcia albo przeciągnij je tutaj"}</span>
            </button>
          </div>
          <input ref={input} type="file" accept="image/*,.heic,.heif" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
          <span className="hint">
            {tiles.length > 1 ? "Stuknij zdjęcie, żeby ustawić je jako okładkę. " : ""}
            {d.removed.length > 0 ? `Usunięte zdjęcia (${d.removed.length}) znikną po zapisaniu. ` : ""}
            {d.files.length > 0 || !session ? "Do archiwum trafia kopia o dłuższym boku 2560 px." : ""}
            {!session && " Zdjęcia możesz też dodać później."}
          </span>
        </div>

        <label className="field">
          <span>Notatka</span>
          <textarea value={d.note} rows={3} disabled={busy} placeholder="Światło, pora dnia, co warto powtórzyć" onChange={(e) => { const v = e.target.value; patch(() => ({ note: v })); }} />
        </label>

        {err && <p className="err" role="alert">{err}</p>}

        {confirmDelete && session ? (
          <div className="confirm" role="alertdialog" aria-label="Usunąć sesję?">
            <strong>Usunąć sesję z {dayLabel(session.shot_on)}?</strong>
            <p>{count ? `Razem z nią znikną zdjęcia (${count}). ` : ""}Tego nie da się cofnąć. Miejsce zostaje sfotografowane.</p>
            <div className="actions">
              <span className="spacer" />
              <button className="wn-btn secondary" disabled={busy} onClick={() => setConfirmDelete(false)}>Anuluj</button>
              <button className="wn-btn danger" disabled={busy} onClick={destroy}>{busy ? "Usuwam…" : "Usuń sesję"}</button>
            </div>
          </div>
        ) : (
          <div className="actions">
            {session && props.onDelete && <button className="wn-link danger" disabled={busy} onClick={() => setConfirmDelete(true)}>{list.length > 1 ? `Usuń sesję z ${dayLabel(session.shot_on)}` : "Usuń sesję"}</button>}
            <span className="spacer" />
            <button className="wn-btn secondary" disabled={busy} onClick={props.onClose}>Anuluj</button>
            <button className="wn-btn primary" disabled={busy} onClick={save}>
              {busy && totalFiles ? `Wysyłam ${done} z ${totalFiles}` : busy ? "Zapisuję…" : changedOthers > 0 ? `Zapisz (${pending.length})` : "Zapisz"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function dayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d}.${m}.${y}`;
}
