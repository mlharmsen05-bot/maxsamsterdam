-- 009: menu per gang, prijstekst in twee talen, maximum per aanmelding en allergieën.
-- Voegt alleen toe: er wordt niets verwijderd of hernoemd, en de vorige versie van de site blijft hiermee werken.
-- Terugdraaien kan met supabase/terugdraaien-009.sql.
-- Dit bestand mag je veilig opnieuw uitvoeren. Onderaan verschijnt "gelukt met allergieën".

begin;

-- Alles of niets: ontbreekt het laatste stuk door half plakken, dan vervalt alles vanzelf na 10 seconden.
set local idle_in_transaction_session_timeout = '10s';

-- Nieuwe velden

alter table public.events
  add column if not exists courses jsonb not null default '[]' check (jsonb_typeof(courses) = 'array'),
  add column if not exists note_nl text check (char_length(note_nl) <= 300),
  add column if not exists note_en text check (char_length(note_en) <= 300),
  add column if not exists allergy_nl text check (char_length(allergy_nl) <= 300),
  add column if not exists allergy_en text check (char_length(allergy_en) <= 300),
  add column if not exists menu_visible boolean not null default false,
  add column if not exists price_nl text check (char_length(price_nl) <= 150),
  add column if not exists price_en text check (char_length(price_en) <= 150),
  add column if not exists max_guests integer not null default 6 check (max_guests between 1 and 6);

alter table public.signups
  add column if not exists allergies text check (char_length(allergies) <= 300),
  add column if not exists allergies_consent text; -- de tekst waarmee iemand akkoord ging

-- Maakt de gangen netjes: alleen de vier bekende velden, zonder lege gangen.
create or replace function private.clean_courses(p_courses jsonb)
returns jsonb
language plpgsql immutable
set search_path = ''
as $$
declare
  v_course jsonb;
  v_result jsonb := '[]';
begin
  if jsonb_typeof(p_courses) is distinct from 'array' or jsonb_array_length(p_courses) > 20 then
    raise exception 'invalid_courses';
  end if;
  for v_course in select value from jsonb_array_elements(p_courses) loop
    if char_length(btrim(coalesce(v_course ->> 'name_nl', ''))) not between 1 and 80
      or char_length(btrim(coalesce(v_course ->> 'name_en', ''))) > 80
      or char_length(btrim(coalesce(v_course ->> 'description_nl', ''))) > 200
      or char_length(btrim(coalesce(v_course ->> 'description_en', ''))) > 200
    then
      raise exception 'invalid_courses';
    end if;
    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'name_nl', btrim(v_course ->> 'name_nl'),
      'name_en', btrim(coalesce(v_course ->> 'name_en', '')),
      'description_nl', btrim(coalesce(v_course ->> 'description_nl', '')),
      'description_en', btrim(coalesce(v_course ->> 'description_en', ''))
    ));
  end loop;
  return v_result;
end;
$$;

-- Wat een bezoeker mag zien. Nieuw: prijstekst, maximum per aanmelding en menu.
-- Staat "Menu zichtbaar" uit, dan verlaat het menu de database niet.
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
        'price_nl', e.price_nl,
        'price_en', e.price_en,
        'max_guests', e.max_guests,
        -- Het oude tekstmenu, alleen voor de vorige versie van de site en zolang er geen gangen zijn.
        'menu_nl', case when e.courses = '[]' then e.menu_nl end,
        'menu_en', case when e.courses = '[]' then e.menu_en end,
        'menu', case when e.menu_visible and e.courses <> '[]' then jsonb_build_object(
          'courses', e.courses,
          'note_nl', e.note_nl,
          'note_en', e.note_en,
          'allergy_nl', e.allergy_nl,
          'allergy_en', e.allergy_en
        ) end,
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

-- Aanmelden, met een optioneel allergieveld. Geeft alleen terug of het gelukt is, of waarom niet:
-- ok, full, too_few, duplicate, invalid, no_consent, closed of busy.
-- Wat iemand invult, komt nooit in een antwoord, foutmelding of logboek: alles is gecontroleerd vóór het
-- opslaan, en een onverwachte fout wordt afgevangen zonder de inhoud te noemen.
create or replace function public.join_event(
  p_event uuid,
  p_name text,
  p_email text,
  p_guests integer,
  p_language text,
  p_check text default '',
  p_allergies text default '',
  p_allergies_consent boolean default false
)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_event public.events;
  v_name text := btrim(p_name);
  v_email text := lower(btrim(p_email));
  v_allergies text := nullif(btrim(p_allergies), '');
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
    or char_length(v_allergies) > 300 or v_allergies ~ '[[:cntrl:]]'
  then
    return 'invalid';
  end if;

  if v_allergies is not null and p_allergies_consent is distinct from true then
    return 'no_consent';
  end if;

  -- "for update" zet dit event op slot: een tweede aanmelding wacht tot deze klaar is.
  select * into v_event from public.events where id = p_event for update;

  if not found or not v_event.published or v_event.ends_at <= clock_timestamp() then
    return 'closed';
  end if;

  if p_guests > v_event.max_guests then
    return 'invalid';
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

  begin
    insert into public.signups (event_id, name, email, guests, language, allergies, allergies_consent)
    values (p_event, v_name, v_email, p_guests, p_language, v_allergies,
      case when v_allergies is null then null
        when p_language = 'nl' then 'Ja, max’ mag deze allergieën gebruiken voor deze avond.'
        else 'Yes, max’ may use these allergies for this event.'
      end);
  exception when others then
    return 'busy';
  end;
  return 'ok';
end;
$$;

-- De vorige versie van de site gebruikt sign_up. Die blijft werken, met dezelfde controles.
create or replace function public.sign_up(
  p_event uuid,
  p_name text,
  p_email text,
  p_guests integer,
  p_language text,
  p_check text default ''
)
returns text
language sql security definer
set search_path = ''
as $$
  select public.join_event(p_event, p_name, p_email, p_guests, p_language, p_check);
$$;

-- Beheer

-- De nieuwe velden wijzigen alleen als ze zijn meegestuurd. Het vorige beheer kan ze dus niet per ongeluk wissen.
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
    insert into public.events (number, starts_at, ends_at, venue, street, city, map_url, theme, capacity)
    values (
      (p_event ->> 'number')::integer,
      (p_event ->> 'starts')::timestamp at time zone 'Europe/Amsterdam',
      (p_event ->> 'ends')::timestamp at time zone 'Europe/Amsterdam',
      btrim(p_event ->> 'venue'), btrim(p_event ->> 'street'), btrim(p_event ->> 'city'),
      btrim(p_event ->> 'map_url'), p_event ->> 'theme', v_capacity
    )
    returning id into v_id;
  else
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
      capacity = v_capacity
    where id = v_id;
  end if;

  update public.events set
    price = case when p_event ? 'price' then nullif(btrim(p_event ->> 'price'), '') else price end,
    menu_nl = case when p_event ? 'menu_nl' then nullif(btrim(p_event ->> 'menu_nl'), '') else menu_nl end,
    menu_en = case when p_event ? 'menu_en' then nullif(btrim(p_event ->> 'menu_en'), '') else menu_en end,
    price_nl = case when p_event ? 'price_nl' then nullif(btrim(p_event ->> 'price_nl'), '') else price_nl end,
    price_en = case when p_event ? 'price_en' then nullif(btrim(p_event ->> 'price_en'), '') else price_en end,
    note_nl = case when p_event ? 'note_nl' then nullif(btrim(p_event ->> 'note_nl'), '') else note_nl end,
    note_en = case when p_event ? 'note_en' then nullif(btrim(p_event ->> 'note_en'), '') else note_en end,
    allergy_nl = case when p_event ? 'allergy_nl' then nullif(btrim(p_event ->> 'allergy_nl'), '') else allergy_nl end,
    allergy_en = case when p_event ? 'allergy_en' then nullif(btrim(p_event ->> 'allergy_en'), '') else allergy_en end,
    courses = case when p_event ? 'courses' then private.clean_courses(p_event -> 'courses') else courses end,
    menu_visible = coalesce((p_event ->> 'menu_visible')::boolean, menu_visible),
    max_guests = coalesce((p_event ->> 'max_guests')::integer, max_guests)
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
      'id', id, 'name', name, 'email', email, 'guests', guests, 'language', language, 'allergies', allergies,
      'created', to_char(created_at at time zone 'Europe/Amsterdam', 'YYYY-MM-DD HH24:MI')
    ) order by created_at)
    from public.signups where event_id = p_event
  ), '[]'::jsonb);
end;
$$;

-- Een regel van het blok RUN CLUB mag voortaan leeg zijn. Een lege regel verschijnt niet op de site.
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
      where line is null or char_length(btrim(line)) > 60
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

-- Wist de allergieën 7 dagen na het einde van het event. De aanmelding zelf blijft de gewone 30 dagen staan.
create or replace function private.delete_expired_allergies()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.signups s set allergies = null, allergies_consent = null
  from public.events e
  where e.id = s.event_id and e.ends_at < now() - interval '7 days'
    and (s.allergies is not null or s.allergies_consent is not null);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.join_event(uuid, text, text, integer, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.join_event(uuid, text, text, integer, text, text, text, boolean) to anon, authenticated;

-- Elk uur, zodat de allergieën hooguit een uur te lang blijven staan.
select cron.schedule('allergieen-opschonen', '7 * * * *', 'select private.delete_expired_allergies()');

commit;

select 'gelukt met allergieën' as uitkomst;
