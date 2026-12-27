-- Draait 009 terug: zet de vorige functies terug en verwijdert de nieuwe velden.
-- LET OP: hiermee verdwijnen de ingevulde gangen, opmerkingen, prijsteksten NL/EN en allergieën definitief.
-- Events, aanmeldingen, het oude tekstmenu en de oude prijs blijven staan.
-- Staat de nieuwe site al live? Zet dan eerst de vorige versie van de site terug, en voer dit bestand daarna uit.
-- Onderaan verschijnt "teruggedraaid".

begin;

select cron.unschedule(jobid) from cron.job where jobname = 'allergieen-opschonen';

create or replace function public.get_site()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'popup_number', private.popup_number(),
    'runclub_nl', to_jsonb(s.runclub_nl),
    'runclub_en', to_jsonb(s.runclub_en),
    'event', (
      select jsonb_build_object(
        'id', e.id,
        'number', e.number,
        'date', to_char(e.starts_at at time zone 'Europe/Amsterdam', 'YYYY-MM-DD'),
        'venue', e.venue,
        'street', e.street,
        'city', e.city,
        'map_url', e.map_url,
        'theme', e.theme,
        'price', e.price,
        'menu_nl', e.menu_nl,
        'menu_en', e.menu_en,
        'full', private.persons(e.id) >= e.capacity
      )
      from public.events e
      where e.published and e.ends_at > now()
      order by e.starts_at, e.number
      limit 1
    )
  )
  from public.settings s;
$$;

create or replace function public.sign_up(
  p_event uuid,
  p_name text,
  p_email text,
  p_guests integer,
  p_language text,
  p_check text default ''
)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_event public.events;
  v_name text := btrim(p_name);
  v_email text := lower(btrim(p_email));
  v_left integer;
begin
  -- Onzichtbaar veld ingevuld: waarschijnlijk een robot. Doe alsof het gelukt is en bewaar niets.
  if coalesce(p_check, '') <> '' then
    return 'ok';
  end if;

  if p_event is null
    or v_name is null or char_length(v_name) not between 1 and 100 or v_name ~ '[[:cntrl:]]'
    or v_email is null or char_length(v_email) > 254
    or v_email !~ '^[^[:space:]@<>"]+@[^[:space:]@<>"]+\.[^[:space:]@<>"]+$'
    or p_guests is null or p_guests not between 1 and 6
    or p_language is null or p_language not in ('nl', 'en')
  then
    return 'invalid';
  end if;

  -- "for update" zet dit event op slot: een tweede aanmelding wacht tot deze klaar is.
  select * into v_event from public.events where id = p_event for update;

  if not found or not v_event.published or v_event.ends_at <= clock_timestamp() then
    return 'closed';
  end if;

  if exists (select 1 from public.signups where event_id = p_event and lower(email) = v_email) then
    return 'duplicate';
  end if;

  v_left := v_event.capacity - private.persons(p_event);
  if v_left <= 0 then
    return 'full';
  elsif p_guests > v_left then
    return 'too_few';
  end if;

  insert into public.signups (event_id, name, email, guests, language)
  values (p_event, v_name, v_email, p_guests, p_language);
  return 'ok';
end;
$$;

create or replace function public.admin_save_event(p_event jsonb)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid := nullif(p_event ->> 'id', '')::uuid;
  v_capacity integer := (p_event ->> 'capacity')::integer;
begin
  perform private.require_admin();

  if v_id is null then
    insert into public.events (number, starts_at, ends_at, venue, street, city, map_url, theme, capacity, price, menu_nl, menu_en)
    values (
      (p_event ->> 'number')::integer,
      (p_event ->> 'starts')::timestamp at time zone 'Europe/Amsterdam',
      (p_event ->> 'ends')::timestamp at time zone 'Europe/Amsterdam',
      btrim(p_event ->> 'venue'), btrim(p_event ->> 'street'), btrim(p_event ->> 'city'),
      btrim(p_event ->> 'map_url'), p_event ->> 'theme', v_capacity,
      nullif(btrim(p_event ->> 'price'), ''),
      nullif(btrim(p_event ->> 'menu_nl'), ''), nullif(btrim(p_event ->> 'menu_en'), '')
    )
    returning id into v_id;
    return v_id;
  end if;

  perform 1 from public.events where id = v_id for update;
  if not found then
    raise exception 'not_found';
  end if;
  if v_capacity < private.persons(v_id) then
    raise exception 'capacity_too_low';
  end if;

  update public.events set
    number = (p_event ->> 'number')::integer,
    starts_at = (p_event ->> 'starts')::timestamp at time zone 'Europe/Amsterdam',
    ends_at = (p_event ->> 'ends')::timestamp at time zone 'Europe/Amsterdam',
    venue = btrim(p_event ->> 'venue'),
    street = btrim(p_event ->> 'street'),
    city = btrim(p_event ->> 'city'),
    map_url = btrim(p_event ->> 'map_url'),
    theme = p_event ->> 'theme',
    capacity = v_capacity,
    price = nullif(btrim(p_event ->> 'price'), ''),
    menu_nl = nullif(btrim(p_event ->> 'menu_nl'), ''),
    menu_en = nullif(btrim(p_event ->> 'menu_en'), '')
  where id = v_id;
  return v_id;
end;
$$;

create or replace function public.admin_signups(p_event uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'email', email, 'guests', guests, 'language', language,
      'created', to_char(created_at at time zone 'Europe/Amsterdam', 'YYYY-MM-DD HH24:MI')
    ) order by created_at)
    from public.signups where event_id = p_event
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_save_settings(p_runclub_nl text[], p_runclub_en text[], p_popup_number integer)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  if cardinality(p_runclub_nl) is distinct from 3 or cardinality(p_runclub_en) is distinct from 3
    or exists (
      select 1 from unnest(p_runclub_nl || p_runclub_en) line
      where line is null or char_length(btrim(line)) not between 1 and 60
    )
  then
    raise exception 'invalid_settings';
  end if;

  update public.settings set runclub_nl = p_runclub_nl, runclub_en = p_runclub_en where id;

  -- Alleen een echt gewijzigd nummer telt als "zelf ingevuld".
  if p_popup_number is distinct from private.popup_number() then
    update public.settings set popup_number = p_popup_number, popup_number_set_at = now() where id;
  end if;
end;
$$;

drop function if exists public.join_event(uuid, text, text, integer, text, text, text, boolean);
drop function if exists private.delete_expired_allergies();
drop function if exists private.clean_courses(jsonb);

alter table public.signups
  drop column if exists allergies,
  drop column if exists allergies_consent;

alter table public.events
  drop column if exists courses,
  drop column if exists note_nl,
  drop column if exists note_en,
  drop column if exists allergy_nl,
  drop column if exists allergy_en,
  drop column if exists menu_visible,
  drop column if exists price_nl,
  drop column if exists price_en,
  drop column if exists max_guests;

commit;

select 'teruggedraaid' as uitkomst;
