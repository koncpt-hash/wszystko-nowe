// Przełącznik Mapa / Satelita w rogu mapy przy poprawianiu lokalizacji i w formularzu miejsca.
// Satelita pomaga postawić pinezkę na dachu nowego budynku, którego wektorowa mapa jeszcze nie zna.

import { useState, type RefObject } from "react";
import type { Map as MlMap } from "maplibre-gl";
import { HAS_SATELLITE, setSatellite } from "./mapStyle";

export default function SatelliteToggle({ map }: { map: RefObject<MlMap | null> }) {
  const [on, setOn] = useState(false);
  if (!HAS_SATELLITE) return null;
  const pick = (v: boolean) => { if (!map.current || v === on) return; setSatellite(map.current, v); setOn(v); };
  return (
    <div className="wn-seg wn-maplayer" role="group" aria-label="Warstwa mapy">
      <button type="button" aria-pressed={!on} onClick={() => pick(false)}>Mapa</button>
      <button type="button" aria-pressed={on} onClick={() => pick(true)}>Satelita</button>
    </div>
  );
}
