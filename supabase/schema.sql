-- Wszystko nowe: schemat bazy dla Supabase
-- Uruchom raz w Supabase: SQL Editor → New query → wklej całość → Run.
-- Na końcu pliku wpisz swój adres e-mail w tabeli allowed_users.

-- 1. Kto ma dostęp do atlasu (tylko te adresy mogą czytać i zapisywać)
create table if not exists public.allowed_users (
  email text primary key
);

create or replace function public.is_allowed()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.allowed_users
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- 2. Miejsca (odpowiednik kolekcji "places" z obecnego atlasu)
create table if not exists public.places (
  id          text primary key,
  name        text not null,
  city        text,
  region      text check (region in ('waw', 'pl')) default 'pl',
  cat         text not null,
  status      text check (status in ('open', 'build', 'plan')) default 'plan',
  date        text,            -- opis daty po polsku, np. „otwarte 14.10.2026”
  sort        text,            -- "YYYY-MM", do sortowania i filtra roku
  lat         double precision not null,
  lng         double precision not null,
  approx      boolean default false,
  note        text,
  src         text,
  build       text check (build in ('new', 'adapted', 'unknown')),  -- tylko salony
  shot        boolean default false,
  updated     text,            -- "DD.MM.YYYY", jak w obecnym atlasie
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);

-- Pola dodane w kroku 0 budowy interfejsu (bezpieczne przy ponownym uruchomieniu pliku)
alter table public.places add column if not exists voivodeship text;
-- Warunek nazwany i odtwarzany przy każdym uruchomieniu, żeby poprawka listy zawsze dotarła do bazy
alter table public.places drop constraint if exists places_voivodeship_check;
alter table public.places add constraint places_voivodeship_check
  check (voivodeship in ('dolnośląskie', 'kujawsko-pomorskie', 'lubelskie', 'lubuskie', 'łódzkie',
    'małopolskie', 'mazowieckie', 'opolskie', 'podkarpackie', 'podlaskie', 'pomorskie', 'śląskie',
    'świętokrzyskie', 'warmińsko-mazurskie', 'wielkopolskie', 'zachodniopomorskie'));
-- true = lokalizację poprawiono ręcznie w aplikacji; cotygodniowy przegląd jej nie nadpisuje
alter table public.places add column if not exists location_manual boolean not null default false;
-- Usunięte miejsca (SPEC: Usuwanie miejsc): wiersz zostaje, atlas go ukrywa; przegląd nie przywraca.
alter table public.places add column if not exists deleted_at timestamptz;
-- Propozycje z przeglądu (SPEC: Propozycje): nowe miejsce z przeglądu czeka na decyzję w aplikacji.
alter table public.places add column if not exists pending boolean not null default false;
-- Pola poprawione ręcznie w aplikacji („Edytuj dane”); przegląd ich nie nadpisuje.
alter table public.places add column if not exists manual_fields text[] not null default '{}';

create index if not exists places_cat_idx on public.places (cat);
create index if not exists places_voivodeship_idx on public.places (voivodeship);
create index if not exists places_sort_idx on public.places (sort);

-- 3. Trasy (odpowiednik kolekcji "routes")
create table if not exists public.routes (
  id      text primary key,
  name    text not null,
  via     text,
  "order" integer default 0,
  points  text not null        -- "lat,lng;lat,lng;…"
);
-- Krok 10: punkty, z których wyznaczono przebieg (start, przez…, meta), do edycji trasy w aplikacji.
alter table public.routes add column if not exists waypoints jsonb;

-- 4. Archiwum: sesje zdjęciowe i zdjęcia
create table if not exists public.photo_sessions (
  id         uuid primary key default gen_random_uuid(),
  place_id   text not null references public.places (id) on delete cascade,
  shot_on    date not null,
  note       text,
  created_at timestamptz default now()
);

create table if not exists public.photos (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.photo_sessions (id) on delete cascade,
  path        text not null,   -- ścieżka w magazynie "photos"
  width       integer,
  height      integer,
  created_at  timestamptz default now()
);

-- Okładka sesji (krok 8); bez niej okładką jest pierwsze zdjęcie.
alter table public.photo_sessions
  add column if not exists cover_photo_id uuid references public.photos (id) on delete set null;

-- Własna kolejność sesji w Archiwum (pod fotoksiążkę); puste = jeszcze nieułożona.
alter table public.photo_sessions add column if not exists position integer;

create index if not exists photo_sessions_place_idx on public.photo_sessions (place_id);
create index if not exists photos_session_idx on public.photos (session_id);

-- 5. Pole updated_at uzupełnia się samo
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists places_touch on public.places;
create trigger places_touch before update on public.places
  for each row execute function public.touch_updated_at();

-- 5b. Ochrona ręcznych zmian przed cotygodniowym przeglądem.
--     Przegląd zapisuje kluczem service_role; dla niego trzy rzeczy są tylko do odczytu:
--     lokalizacja poprawiona ręcznie, pole „sfotografowane” i ukryte pole „nowy budynek / adaptacja”.
--     Zmiana współrzędnych z aplikacji (zalogowany użytkownik) sama oznacza korektę ręczną.
create or replace function public.protect_manual_fields()
returns trigger language plpgsql as $$
begin
  if current_user = 'service_role' then
    if old.location_manual then
      new.lat := old.lat;
      new.lng := old.lng;
      new.approx := old.approx;
      new.location_manual := true;
    end if;
    new.shot := old.shot;
    new.build := old.build;
    new.deleted_at := old.deleted_at;
    new.pending := old.pending;               -- tylko aplikacja przyjmuje propozycje
    new.manual_fields := old.manual_fields;
    if 'name'   = any(old.manual_fields) then new.name   := old.name;   end if;
    if 'city'   = any(old.manual_fields) then new.city   := old.city;   end if;
    if 'cat'    = any(old.manual_fields) then new.cat    := old.cat;    end if;
    if 'status' = any(old.manual_fields) then new.status := old.status; end if;
    if 'date'   = any(old.manual_fields) then new.date   := old.date;   end if;
    if 'sort'   = any(old.manual_fields) then new.sort   := old.sort;   end if;
    if 'note'   = any(old.manual_fields) then new.note   := old.note;   end if;
    if 'src'    = any(old.manual_fields) then new.src    := old.src;    end if;
  elsif current_user = 'authenticated'
        and (new.lat is distinct from old.lat or new.lng is distinct from old.lng) then
    new.location_manual := true;
    new.approx := false;
  end if;
  return new;
end $$;

drop trigger if exists places_protect on public.places;
create trigger places_protect before update on public.places
  for each row execute function public.protect_manual_fields();

-- 5b'. Nowe miejsca z przeglądu (klucz service_role) trafiają do atlasu jako propozycje.
create or replace function public.mark_review_proposal()
returns trigger language plpgsql as $$
begin
  if current_user = 'service_role' then
    new.pending := true;
  end if;
  return new;
end $$;

drop trigger if exists places_proposal on public.places;
create trigger places_proposal before insert on public.places
  for each row execute function public.mark_review_proposal();

-- 5c. Przystanki: wspólne dla laptopa i telefonu, kolejność = kolejność dodania
create table if not exists public.stops (
  place_id  text primary key references public.places (id) on delete cascade,
  added_at  timestamptz not null default now()
);

-- 5d. Ustawienia (jeden wiersz): aplikacja do nawigacji
create table if not exists public.settings (
  id          integer primary key default 1 check (id = 1),
  nav_app     text not null default 'google' check (nav_app in ('google', 'apple')),
  updated_at  timestamptz default now()
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- 5e. Typy miejsc (SPEC: Typy miejsc): nazwa i ikona każdego typu, zarządzane w aplikacji.
--     Cotygodniowy przegląd wybiera typ tylko z tej listy (pole places.cat = categories.id).
create table if not exists public.categories (
  id          text primary key,
  label       text not null,
  icon        text not null,
  created_at  timestamptz not null default now()
);
insert into public.categories (id, label, icon)
  select distinct cat,
         case cat when 'datacenter' then 'data center' when 'park' then 'park handlowy' else cat end,
         cat
  from public.places where deleted_at is null
on conflict (id) do nothing;

-- Połączenie typów: wszystkie miejsca typu src przechodzą do dst (zmiana chroniona przed przeglądem),
-- a typ src znika. Zwraca liczbę przeniesionych miejsc.
create or replace function public.merge_category(src text, dst text)
returns integer language plpgsql security invoker set search_path = public as $$
declare n integer;
begin
  if src = dst then raise exception 'To ten sam typ'; end if;
  if not exists (select 1 from public.categories where id = dst) then raise exception 'Nie ma typu %', dst; end if;
  update public.places
     set cat = dst,
         manual_fields = case when 'cat' = any(manual_fields) then manual_fields else manual_fields || array['cat'] end
   where cat = src;
  get diagnostics n = row_count;
  delete from public.categories where id = src;
  return n;
end $$;

-- 6. Tabela dla codziennego automatu podtrzymującego bazę
create table if not exists public.heartbeat (
  id      integer primary key default 1,
  last_at timestamptz default now()
);
insert into public.heartbeat (id) values (1) on conflict (id) do nothing;

-- 7. Zabezpieczenia: dostęp tylko dla adresów z allowed_users.
--    Cotygodniowy przegląd i automaty używają klucza service_role, który omija te reguły.
alter table public.allowed_users  enable row level security;
alter table public.places         enable row level security;
alter table public.routes         enable row level security;
alter table public.photo_sessions enable row level security;
alter table public.photos         enable row level security;
alter table public.heartbeat      enable row level security;
alter table public.stops          enable row level security;
alter table public.settings       enable row level security;
alter table public.categories     enable row level security;

drop policy if exists "allowed read places"  on public.places;
drop policy if exists "allowed write places" on public.places;
create policy "allowed read places"  on public.places for select using (public.is_allowed());
create policy "allowed write places" on public.places for all    using (public.is_allowed()) with check (public.is_allowed());

drop policy if exists "allowed read routes"  on public.routes;
drop policy if exists "allowed write routes" on public.routes;
create policy "allowed read routes"  on public.routes for select using (public.is_allowed());
create policy "allowed write routes" on public.routes for all    using (public.is_allowed()) with check (public.is_allowed());

drop policy if exists "allowed sessions" on public.photo_sessions;
create policy "allowed sessions" on public.photo_sessions for all using (public.is_allowed()) with check (public.is_allowed());

drop policy if exists "allowed photos" on public.photos;
create policy "allowed photos" on public.photos for all using (public.is_allowed()) with check (public.is_allowed());

drop policy if exists "allowed stops" on public.stops;
create policy "allowed stops" on public.stops for all using (public.is_allowed()) with check (public.is_allowed());

drop policy if exists "allowed settings" on public.settings;
create policy "allowed settings" on public.settings for all using (public.is_allowed()) with check (public.is_allowed());

drop policy if exists "allowed categories" on public.categories;
create policy "allowed categories" on public.categories for all using (public.is_allowed()) with check (public.is_allowed());

-- Ekran logowania pyta przed wysłaniem kodu, czy adres jest na liście (komunikat „Ten adres nie ma dostępu”).
-- Zwraca tylko tak/nie; dane i tak chronią reguły powyżej.
create or replace function public.email_allowed(e text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.allowed_users where lower(email) = lower(trim(coalesce(e, ''))));
$$;

-- 7b. Uprawnienia: nowe projekty Supabase nie dają ich domyślnie tabelom tworzonym skryptem
grant usage on schema public to authenticated, service_role;
grant usage on schema public to anon;
grant select, insert, update, delete on public.places, public.routes, public.photo_sessions, public.photos, public.stops to authenticated;
grant select, update on public.settings to authenticated;
grant select, insert, update, delete on public.categories to authenticated;
grant execute on function public.merge_category(text, text) to authenticated;
grant execute on function public.email_allowed(text) to anon, authenticated;
grant select on public.allowed_users to authenticated;
grant execute on function public.is_allowed() to authenticated;
grant all on all tables in schema public to service_role;

-- 8. Prywatny magazyn na zdjęcia
insert into storage.buckets (id, name, public)
values ('photos', 'photos', false)
on conflict (id) do nothing;

drop policy if exists "allowed photo files read"   on storage.objects;
drop policy if exists "allowed photo files write"  on storage.objects;
drop policy if exists "allowed photo files delete" on storage.objects;
create policy "allowed photo files read"   on storage.objects for select using (bucket_id = 'photos' and public.is_allowed());
create policy "allowed photo files write"  on storage.objects for insert with check (bucket_id = 'photos' and public.is_allowed());
create policy "allowed photo files delete" on storage.objects for delete using (bucket_id = 'photos' and public.is_allowed());

-- 9. Zmiany w miejscach i przystankach widoczne w aplikacji od razu (realtime)
do $$ begin
  alter publication supabase_realtime add table public.places;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.stops;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.categories;
exception when duplicate_object then null; end $$;

-- 10. WPISZ SWÓJ ADRES E-MAIL (ten sam, którym będziesz się logować)
-- insert into public.allowed_users (email) values ('twoj@adres.pl');
