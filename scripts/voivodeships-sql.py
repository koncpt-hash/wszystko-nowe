"""Generuje supabase/voivodeships.sql z granic województw (GeoJSON).

Źródło: https://github.com/ppatrzyk/polska-geojson, plik wojewodztwa/wojewodztwa-min.geojson
(uproszczone granice z państwowego rejestru granic PRG, GUGiK).

Użycie: python3 scripts/voivodeships-sql.py ścieżka/wojewodztwa-min.geojson > supabase/voivodeships.sql
"""
import json
import sys

HEADER = """-- Wszystko nowe: województwa wyliczane ze współrzędnych (SPEC: Dane i cotygodniowy przegląd).
-- Plik wygenerowany przez scripts/voivodeships-sql.py, nie edytuj ręcznie.
-- Uruchom raz w Supabase: SQL Editor → New query → wklej całość → Run (po schema.sql).
-- Można uruchamiać ponownie: nadpisze granice i przeliczy brakujące województwa.
--
-- Co robi:
--  1. włącza PostGIS i zapisuje granice 16 województw,
--  2. funkcja voivodeship_at(lat, lng): województwo dla punktu; poza granicami (np. plaża
--     za uproszczoną linią brzegu) najbliższe w promieniu 25 km, dalej null,
--  3. wyzwalacz uzupełnia places.voivodeship przy każdym nowym miejscu i zmianie współrzędnych,
--     więc cotygodniowy przegląd nie musi nic liczyć,
--  4. uzupełnia województwo istniejącym miejscom.

create extension if not exists postgis with schema extensions;

create table if not exists public.voivodeships (
  name  text primary key,
  geom  extensions.geometry(Geometry, 4326) not null
);
create index if not exists voivodeships_geom_idx on public.voivodeships using gist (geom);

-- Bez reguł dostępu: tabela jest niewidoczna przez API, czyta ją tylko funkcja poniżej.
alter table public.voivodeships enable row level security;
"""

FOOTER = """
create or replace function public.voivodeship_at(lat double precision, lng double precision)
returns text
language sql
stable
security definer
set search_path = public, extensions
as $$
  with p as (select st_setsrid(st_makepoint(lng, lat), 4326) as g)
  select coalesce(
    (select v.name from public.voivodeships v, p where st_contains(v.geom, p.g) limit 1),
    (select v.name from public.voivodeships v, p
       where st_dwithin(v.geom::geography, p.g::geography, 25000)
       order by v.geom::geography <-> p.g::geography
       limit 1)
  );
$$;

grant execute on function public.voivodeship_at(double precision, double precision) to authenticated;

create or replace function public.fill_voivodeship()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT'
     or new.voivodeship is null
     or new.lat is distinct from old.lat
     or new.lng is distinct from old.lng then
    new.voivodeship := public.voivodeship_at(new.lat, new.lng);
  end if;
  return new;
end $$;

-- Nazwa zaczyna się od „places_v”, więc wyzwalacz działa po places_protect:
-- liczy województwo z ostatecznych współrzędnych (po ochronie ręcznej korekty).
drop trigger if exists places_voivodeship on public.places;
create trigger places_voivodeship before insert or update on public.places
  for each row execute function public.fill_voivodeship();

-- Uzupełnienie istniejących miejsc (wyzwalacz wylicza wartość, gdy pole jest puste)
update public.places set voivodeship = null where voivodeship is null;

-- Kontrola: miejsca, którym nie udało się przypisać województwa (powinno być 0 wierszy)
select id, name, city, lat, lng from public.places where voivodeship is null;
"""


def main(path: str) -> None:
    data = json.load(open(path, encoding="utf-8"))
    rows = []
    for f in sorted(data["features"], key=lambda f: f["properties"]["nazwa"]):
        name = f["properties"]["nazwa"]
        geom = json.dumps(f["geometry"], separators=(",", ":"))
        rows.append(f"  ('{name}', extensions.st_makevalid(extensions.st_setsrid(extensions.st_geomfromgeojson('{geom}'), 4326)))")
    if len(rows) != 16:
        sys.exit(f"Oczekiwano 16 województw, jest {len(rows)}")
    out = [HEADER, "insert into public.voivodeships (name, geom) values"]
    out.append(",\n".join(rows))
    out.append("on conflict (name) do update set geom = excluded.geom;")
    out.append(FOOTER)
    sys.stdout.write("\n".join(out))


if __name__ == "__main__":
    main(sys.argv[1])
