// Okno „Oznacz jako sfotografowane”: data sesji (zwykle kilka dni wcześniej) i zdjęcia do archiwum.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Place } from "./supabase";
import type { PhotoSession } from "./data";
import Icon from "./Icon";

function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function ShotDialog(props: {
  place: Place;
  /** Dokładanie zdjęć do istniejącej sesji: data jest stała. */
  session?: PhotoSession;
  onSave: (shotOn: string, files: File[], onProgress: (done: number) => void) => Promise<string | null>;
  onUnmark: () => void;
  onClose: () => void;
}) {
  const today = useMemo(() => isoDay(new Date()), []);
  const [date, setDate] = useState(props.session?.shot_on ?? today);
  const [files, setFiles] = useState<File[]>([]);
  const [done, setDone] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const busy = done !== null;

  const thumbs = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => thumbs.forEach((u) => URL.revokeObjectURL(u)), [thumbs]);

  const add = (list: FileList | null) => {
    if (!list) return;
    const imgs = [...list].filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
    setFiles((cur) => [...cur, ...imgs.filter((f) => !cur.some((c) => c.name === f.name && c.size === f.size))]);
  };

  const save = async () => {
    if (props.session && !files.length) { setErr("Wybierz co najmniej jedno zdjęcie"); return; }
    if (!date || date > today) { setErr("Wybierz datę sesji, nie późniejszą niż dziś"); return; }
    setErr(""); setDone(0);
    const msg = await props.onSave(date, files, setDone);
    if (msg) { setErr(msg); setDone(null); return; }
    props.onClose();
  };

  return (
    <div className="modal shot-modal" role="dialog" aria-label="Oznacz jako sfotografowane" onClick={() => !busy && props.onClose()}>
      <div className="modal-card shot-dialog" onClick={(e) => e.stopPropagation()}>
        <button className="wn-btn-icon modal-x" aria-label="Zamknij" disabled={busy} onClick={props.onClose}><Icon name="zamknij" l /></button>
        <h2>{props.session ? "Dodaj zdjęcia" : props.place.shot ? "Nowa sesja zdjęciowa" : "Oznacz jako sfotografowane"}</h2>
        <p className="muted">{props.place.name}</p>

        <label className="field">
          <span>Data sesji</span>
          <input type="date" value={date} max={today} disabled={busy || !!props.session} onChange={(e) => setDate(e.target.value)} />
        </label>

        <div className="field">
          <span>Zdjęcia{files.length > 0 && <span className="wn-num"> ({files.length})</span>}</span>
          <div
            className="drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); if (!busy) add(e.dataTransfer.files); }}
          >
            {files.map((f, i) => (
              <figure key={f.name + f.size}>
                <img src={thumbs[i]} alt={f.name} />
                {!busy && (
                  <button aria-label={`Usuń ${f.name}`} onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))}><Icon name="zamknij" /></button>
                )}
              </figure>
            ))}
            <button className="add" disabled={busy} onClick={() => input.current?.click()}>
              <Icon name="zdjecia" l /><span>{files.length ? "Dodaj więcej" : "Wybierz zdjęcia albo przeciągnij je tutaj"}</span>
            </button>
          </div>
          <input ref={input} type="file" accept="image/*,.heic,.heif" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
          <span className="hint">Do archiwum trafia kopia o dłuższym boku 2560 px. Zdjęcia możesz też dodać później.</span>
        </div>

        {err && <p className="err" role="alert">{err}</p>}

        <div className="actions">
          {props.place.shot && !props.session && !busy && (
            <button className="wn-link" onClick={() => { props.onUnmark(); props.onClose(); }}>Cofnij oznaczenie</button>
          )}
          <span className="spacer" />
          <button className="wn-btn secondary" disabled={busy} onClick={props.onClose}>Anuluj</button>
          <button className="wn-btn primary" disabled={busy} onClick={save}>
            {busy && files.length ? `Wysyłam ${done} z ${files.length}` : busy ? "Zapisuję…" : "Zapisz"}
          </button>
        </div>
      </div>
    </div>
  );
}
