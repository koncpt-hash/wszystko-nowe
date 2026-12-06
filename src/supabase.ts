import { createClient } from "@supabase/supabase-js";

const env = import.meta.env as Record<string, string | undefined>;
// Działa zarówno z ręcznie dodanymi zmiennymi VITE_, jak i z integracją Vercel ↔ Supabase (NEXT_PUBLIC_).
const url = env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
const key =
  env.VITE_SUPABASE_ANON_KEY ||
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const configured = Boolean(url && key);

export const supabase = createClient(url || "http://localhost", key || "missing", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

export type Place = {
  id: string;
  name: string;
  city: string | null;
  region: "waw" | "pl";
  cat: string;
  status: "open" | "build" | "plan";
  date: string | null;
  sort: string | null;
  lat: number;
  lng: number;
  approx: boolean;
  note: string | null;
  src: string | null;
  build: "new" | "adapted" | "unknown" | null;
  shot: boolean;
  updated: string | null;
  voivodeship: Voivodeship | null;
  location_manual: boolean;
  /** Usunięte z atlasu (miękko); null albo brak kolumny = widoczne. */
  deleted_at?: string | null;
  /** Propozycja z cotygodniowego przeglądu, czeka na decyzję (SPEC: Propozycje). */
  pending?: boolean;
  /** Pola poprawione ręcznie („Edytuj dane”); przegląd ich nie nadpisuje. */
  manual_fields?: string[];
  created_at: string;
};

/** Pola, które formularz miejsca może zmienić (SPEC: Dodawanie i edycja miejsc). */
export const EDITABLE_FIELDS = ["name", "city", "cat", "status", "date", "sort", "note", "src"] as const;
export type PlaceDraft = Pick<Place, (typeof EDITABLE_FIELDS)[number] | "lat" | "lng">;

export const VOIVODESHIPS = [
  "dolnośląskie", "kujawsko-pomorskie", "lubelskie", "lubuskie", "łódzkie",
  "małopolskie", "mazowieckie", "opolskie", "podkarpackie", "podlaskie", "pomorskie", "śląskie",
  "świętokrzyskie", "warmińsko-mazurskie", "wielkopolskie", "zachodniopomorskie",
] as const;
export type Voivodeship = (typeof VOIVODESHIPS)[number];

export type Stop = { place_id: string; added_at: string };

export type Settings = { id: 1; nav_app: "google" | "apple" };

export type Route = {
  id: string;
  name: string;
  via: string | null;
  order: number;
  points: string;
  /** Start, punkty pośrednie i meta, z których wyznaczono przebieg; null przy trasach sprzed kroku 10. */
  waypoints?: Waypoint[] | null;
};

export type Waypoint = { label: string; lat: number; lng: number };
