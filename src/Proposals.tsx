// Skrzynka propozycji (SPEC: Propozycje): nowe miejsca z cotygodniowego przeglądu czekają tu na decyzję.
// „Dodaj do atlasu” przyjmuje bez zmian, „Popraw i dodaj” otwiera formularz, „Odrzuć” ukrywa na stałe
// (deleted_at, przegląd jej nie przywróci).

import type { Place } from "./supabase";
import type { LatLng } from "./logic/geo";
import { distanceKm, formatDistance } from "./logic/geo";
import { Status, TypeLabel } from "./parts";
import { isKnownCategory } from "./logic/labels";
import Icon from "./Icon";

const plural = (n: number) => (n === 1 ? "1 propozycja" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? `${n} propozycje` : `${n} propozycji`);

export default function Proposals(props: {
  places: Place[];
  here: LatLng | null;
  onAccept: (p: Place) => void;
  onFix: (p: Place) => void;
  onReject: (p: Place) => void;
  onClose: () => void;
}) {
  // Najnowsze z przeglądu na górze.
  const list = [...props.places].sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  return (
    <div className="wn-archive wn-proposals" role="dialog" aria-label="Propozycje z przeglądu">
      <header className="head">
        <h2>Propozycje z przeglądu</h2>
        <span className="wn-num count">{list.length ? plural(list.length) : "brak"}</span>
        <span className="spacer" />
        <button className="wn-btn-icon" aria-label="Zamknij propozycje" onClick={props.onClose}><Icon name="zamknij" l /></button>
      </header>
      <p className="hint">Cotygodniowy przegląd nie dodaje miejsc sam. Zdecyduj, które trafią do atlasu; odrzucone nie wrócą.</p>
      <div className="body">
        {list.length === 0 ? (
          <p className="empty">Nie ma nowych propozycji. Następne pojawią się po cotygodniowym przeglądzie.</p>
        ) : (
          <div className="pr-list">
            {list.map((p) => (
              <article key={p.id} className="pr-card">
                <div className="meta"><Status place={p} /><TypeLabel cat={p.cat} /></div>
                <h3>{p.name}</h3>
                <dl className="wn-facts">
                  <div><dt>{p.city ?? "Miejscowość nieznana"}</dt>{props.here && <dd className="dist">{formatDistance(distanceKm(props.here, p))}</dd>}</div>
                  {p.date && <div><dt>Termin</dt><dd>{p.date}</dd></div>}
                  {p.voivodeship && <div><dt>Województwo</dt><dd>{p.voivodeship}</dd></div>}
                </dl>
                {!isKnownCategory(p.cat) && <p className="approx">Typ „{p.cat}” spoza Twojej listy: wybierz typ w „Popraw i dodaj”.</p>}
                {p.approx && <p className="approx">Lokalizacja przybliżona: sprawdź ją w „Popraw i dodaj”.</p>}
                {p.note && <p className="note">{p.note}</p>}
                {p.src && <a className="wn-link" href={p.src} target="_blank" rel="noreferrer">Pokaż źródło<Icon name="zrodlo" /></a>}
                <div className="actions">
                  <button className="wn-btn secondary" onClick={() => props.onReject(p)}>Odrzuć</button>
                  <button className="wn-btn secondary" onClick={() => props.onFix(p)}>Popraw i dodaj</button>
                  <button className="wn-btn primary" disabled={!isKnownCategory(p.cat)} onClick={() => props.onAccept(p)}>Dodaj</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
