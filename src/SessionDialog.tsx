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

export default function SessionDialog(props: {
  place: Place;
  session?: PhotoSession;
  onSave: (input: Omit<SessionInput, "placeId" | "session">, onProgress: (done: number) => void) => Promise<string | null>;
  onDelete?: () => Promise<string | null>;
  onClose: () => void;
}) {
  const { session } = props;
  const today = useMemo(() => isoDay(new Date()), []);
  const [date, setDate] = useState(session?.shot_on ?? today);
  const [note, setNote] = useState(session?.note ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [coverKey, setCoverKey] = useState<string | null>(null); // null: bez zmiany okładki
  const [done, setDone] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const busy = done !== null;

  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const tiles: Tile[] = [
    ...(session?.photos ?? []).filter((p) => !removed.includes(p.id)).map((p, i) => ({ key: `e:${p.id}`, src: p.thumb, label: `Zdjęcie ${i + 1}`, photoId: p.id })),
    ...files.map((f, i) => ({ key: fileKey(f), src: urls[i], label: f.name, fileIndex: i })),
  ];
  // Okładka na ekranie: wybrana, a bez wyboru pierwsze zdjęcie (zdjęcia sesji są już ułożone okładką do przodu).
  const coverShown = (coverKey && tiles.some((t) => t.key === coverKey) ? coverKey : tiles[0]?.key) ?? null;

  const add = (list: FileList | null) => {
    if (!list) return;
    const imgs = [...list].filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
    setFiles((cur) => [...cur, ...imgs.filter((f) => !cur.some((c) => fileKey(c) === fileKey(f)))]);
  };
  const remove = (t: Tile) => {
    if (t.photoId) setRemoved((cur) => [...cur, t.photoId!]);
    else setFiles((cur) => cur.filter((f) => fileKey(f) !== t.key));
    if (coverKey === t.key) setCoverKey(null);
  };

  const save = async () => {
    if (!date || date > today) { setErr("Wybierz datę sesji, nie późniejszą niż dziś"); return; }
    setErr(""); setDone(0);
    const chosen = coverKey ? tiles.find((t) => t.key === coverKey) : undefined;
    const cover = chosen ? (chosen.photoId ? { photoId: chosen.photoId } : { fileIndex: chosen.fileIndex! }) : undefined;
    const msg = await props.onSave({ shotOn: date, note, files, removeIds: removed, cover }, setDone);
    if (msg) { setErr(msg); setDone(null); return; }
    props.onClose();
  };

  const destroy = async () => {
    if (!props.onDelete) return;
    setDone(0);
    const msg = await props.onDelete();
    if (msg) { setErr(msg); setDone(null); setConfirmDelete(false); return; }
    props.onClose();
  };

  const title = session ? "Edytuj sesję" : props.place.shot ? "Nowa sesja zdjęciowa" : "Oznacz jako sfotografowane";
  const count = session?.photos.length ?? 0;

  return (
    <div className="modal shot-modal" role="dialog" aria-label={title} onClick={() => !busy && props.onClose()}>
      <div className="modal-card shot-dialog" onClick={(e) => e.stopPropagation()}>
        <button className="wn-btn-icon modal-x" aria-label="Zamknij" disabled={busy} onClick={props.onClose}><Icon name="zamknij" l /></button>
        <h2>{title}</h2>
        <p className="muted">{props.place.name}</p>

        <label className="field">
          <span>Data sesji</span>
          <input type="date" value={date} max={today} disabled={busy} onChange={(e) => setDate(e.target.value)} />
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
                    onClick={() => setCoverKey(t.key)}>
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
            {removed.length > 0 ? `Usunięte zdjęcia (${removed.length}) znikną po zapisaniu. ` : ""}
            {files.length > 0 || !session ? "Do archiwum trafia kopia o dłuższym boku 2560 px." : ""}
            {!session && " Zdjęcia możesz też dodać później."}
          </span>
        </div>

        <label className="field">
          <span>Notatka</span>
          <textarea value={note} rows={3} disabled={busy} placeholder="Światło, pora dnia, co warto powtórzyć" onChange={(e) => setNote(e.target.value)} />
        </label>

        {err && <p className="err" role="alert">{err}</p>}

        {confirmDelete ? (
          <div className="confirm" role="alertdialog" aria-label="Usunąć sesję?">
            <strong>Usunąć sesję z {dayLabel(session!.shot_on)}?</strong>
            <p>{count ? `Razem z nią znikną zdjęcia (${count}). ` : ""}Tego nie da się cofnąć. Miejsce zostaje sfotografowane.</p>
            <div className="actions">
              <span className="spacer" />
              <button className="wn-btn secondary" disabled={busy} onClick={() => setConfirmDelete(false)}>Anuluj</button>
              <button className="wn-btn danger" disabled={busy} onClick={destroy}>{busy ? "Usuwam…" : "Usuń sesję"}</button>
            </div>
          </div>
        ) : (
          <div className="actions">
            {session && props.onDelete && <button className="wn-link danger" disabled={busy} onClick={() => setConfirmDelete(true)}>Usuń sesję</button>}
            <span className="spacer" />
            <button className="wn-btn secondary" disabled={busy} onClick={props.onClose}>Anuluj</button>
            <button className="wn-btn primary" disabled={busy} onClick={save}>
              {busy && files.length ? `Wysyłam ${done} z ${files.length}` : busy ? "Zapisuję…" : "Zapisz"}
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
