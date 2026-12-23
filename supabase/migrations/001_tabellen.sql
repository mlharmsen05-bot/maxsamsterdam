-- 001: tabellen
-- Niemand krijgt rechtstreeks toegang tot deze tabellen. Alles loopt via de functies in 002 en 003.

begin;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  number integer not null unique check (number between 1 and 999),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  venue text not null check (char_length(btrim(venue)) between 1 and 100),
  street text not null check (char_length(btrim(street)) between 1 and 100),
  city text not null check (char_length(btrim(city)) between 1 and 100),
  map_url text not null check (map_url ~ '^https://[^[:space:]]+$' and char_length(map_url) <= 1000),
  theme text not null default 'blauw' check (theme in ('blauw', 'donkerblauw', 'helderblauw', 'lichtblauw')),
  capacity integer not null check (capacity between 1 and 10000),
  price text check (char_length(price) <= 80),
  menu_nl text check (char_length(menu_nl) <= 5000),
  menu_en text check (char_length(menu_en) <= 5000),
  published boolean not null default false,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table public.signups (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  email text not null check (char_length(email) between 3 and 254),
  guests integer not null check (guests between 1 and 6),
  language text not null check (language in ('nl', 'en')),
  created_at timestamptz not null default now()
);

-- Per event kan een e-mailadres maar één keer voorkomen, ongeacht hoofdletters.
create unique index signups_event_email on public.signups (event_id, lower(email));

-- Precies één rij: de regels van het blok RUN CLUB en een eventueel zelf ingevuld pop-upnummer.
create table public.settings (
  id boolean primary key default true check (id),
  runclub_nl text[] not null default array['Heemskerk', 'In het weekend', 'Eerste run volgt'],
  runclub_en text[] not null default array['Heemskerk', 'On weekends', 'First run coming soon'],
  popup_number integer check (popup_number between 1 and 999),
  popup_number_set_at timestamptz,
  check (cardinality(runclub_nl) = 3 and cardinality(runclub_en) = 3)
);
insert into public.settings default values;

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

-- Beveiliging: Row Level Security aan, zonder regels die iets toestaan, en alle rechten ingetrokken.
alter table public.events enable row level security;
alter table public.signups enable row level security;
alter table public.settings enable row level security;
alter table public.admins enable row level security;

revoke all on public.events, public.signups, public.settings, public.admins from public, anon, authenticated;

commit;
