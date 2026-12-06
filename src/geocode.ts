// Grupa „Adresy i miejscowości” w wyszukiwarce (SPEC: Wyszukiwarka, KA-S3, KA-S6).
// Wyszukiwanie MapTiler, tylko Polska, po polsku; wybór wyniku przesuwa mapę i nie filtruje listy.

import { useEffect, useState } from "react";
import type { LatLng } from "./logic/geo";

const KEY = (import.meta.env as Record<string, string | undefined>).VITE_MAPTILER_KEY;

export type Address = {
  id: string;
  /** Pierwsza linia: ulica z numerem, miejscowość albo nazwa obiektu. */
  label: string;
  /** Druga linia: gmina, powiat, województwo. */
  sub: string;
  lat: number;
  lng: number;
  /** Zasięg miejscowości lub gminy: mapa dopasowuje się do niego zamiast do punktu. */
  bbox: [number, number, number, number] | null;
};

type Feature = {
  id: string; text: string; place_name: string; center: [number, number];
  bbox?: [number, number, number, number]; place_type?: string[];
  address?: string;
};

export const MIN_QUERY = 3;

export async function geocode(query: string, near: LatLng | null, signal?: AbortSignal): Promise<Address[]> {
  if (!KEY) return [];
  const params = new URLSearchParams({ key: KEY, country: "pl", language: "pl", limit: "5", autocomplete: "true" });
  if (near) params.set("proximity", `${near.lng},${near.lat}`);
  const res = await fetch(`https://api.maptiler.com/geocoding/${encodeURIComponent(query)}.json?${params}`, { signal });
  if (!res.ok) throw new Error(`MapTiler ${res.status}`);
  const json = (await res.json()) as { features?: Feature[] };
  const seen = new Set<string>();
  return (json.features ?? []).map((f) => {
    const parts = f.place_name.split(", ");
    const head = f.address ? `${f.text} ${f.address}` : f.text;
    const rest = parts.filter((p) => p !== f.text && p !== head && p !== "Polska");
    const point = (f.place_type ?? []).some((t) => t === "address" || t === "poi");
    return { id: f.id, label: head, sub: rest.join(", "), lng: f.center[0], lat: f.center[1], bbox: point ? null : f.bbox ?? null };
  }).filter((a) => { const k = `${a.label}|${a.sub}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** Wyniki dla wpisanego tekstu z opóźnieniem 300 ms; `loading` mówi, czy odpowiedź jeszcze nie przyszła. */
export function useAddresses(query: string, near: LatLng | null): { addresses: Address[]; loading: boolean; failed: boolean } {
  const [state, setState] = useState<{ q: string; addresses: Address[]; failed: boolean }>({ q: "", addresses: [], failed: false });
  const q = query.trim();
  useEffect(() => {
    if (q.length < MIN_QUERY || !KEY) return;
    const ctl = new AbortController();
    const t = window.setTimeout(() => {
      geocode(q, near, ctl.signal)
        .then((addresses) => setState({ q, addresses, failed: false }))
        .catch((e) => { if ((e as Error).name !== "AbortError") setState({ q, addresses: [], failed: true }); });
    }, 300);
    return () => { window.clearTimeout(t); ctl.abort(); };
    // Lokalizacja tylko porządkuje wyniki; zmiana pozycji nie ponawia zapytania.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  if (q.length < MIN_QUERY || !KEY) return { addresses: [], loading: false, failed: false };
  const fresh = state.q === q;
  return { addresses: fresh ? state.addresses : [], loading: !fresh, failed: fresh && state.failed };
}

/** Miejscowość dla punktu (formularz nowego miejsca): „Warszawa, Śródmieście” albo sama miejscowość. */
export async function reverseCity(at: LatLng, signal?: AbortSignal): Promise<string | null> {
  if (!KEY) return null;
  const params = new URLSearchParams({ key: KEY, language: "pl", limit: "1" });
  const res = await fetch(`https://api.maptiler.com/geocoding/${at.lng.toFixed(6)},${at.lat.toFixed(6)}.json?${params}`, { signal });
  if (!res.ok) return null;
  const json = (await res.json()) as { features?: (Feature & { context?: { id: string; text: string }[] })[] };
  const f = json.features?.[0];
  if (!f) return null;
  const ctx = [f, ...(f.context ?? [])] as { id: string; text: string }[];
  const find = (kind: string) => ctx.find((c) => c.id.startsWith(kind))?.text;
  const town = find("municipality") ?? find("place") ?? find("locality");
  const part = find("neighbourhood") ?? find("municipal_district");
  return town ? (part && part !== town ? `${town}, ${part}` : town) : null;
}
