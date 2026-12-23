-- 002: wat bezoekers kunnen. Twee functies: de openbare gegevens lezen en aanmelden.

begin;

-- Hulpfuncties staan in een apart schema dat niet via de API bereikbaar is.
create schema private;
revoke all on schema private from public, anon, authenticated;

-- Nummer op het "Soon"-scherm. Standaard: het nummer van de laatst afgelopen pop-up plus één.
-- Een zelf ingevuld nummer geldt tot er daarna weer een pop-up is afgelopen.
create function private.popup_number()
returns integer
language sql stable
set search_path = ''
as $$
  select case
    when s.popup_number is not null and (e.ends_at is null or e.ends_at <= s.popup_number_set_at)
      then s.popup_number
    else coalesce(e.number + 1, 1)
  end
  from public.settings s
  left join lateral (
    select number, ends_at
    from public.events
    where published and ends_at <= now()
    order by ends_at desc
    limit 1
  ) e on true;
$$;

create function private.persons(p_event uuid)
returns integer
language sql stable
set search_path = ''
as $$
  select coalesce(sum(guests), 0)::integer from public.signups where event_id = p_event;
$$;

-- Alles wat een bezoeker mag zien. Geen aantallen en geen maximum, alleen of het event vol is.
create function public.get_site()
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

-- Aanmelden. Geeft alleen terug of het gelukt is, of waarom niet:
-- ok, full, too_few, duplicate, invalid of closed.
create function public.sign_up(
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

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.get_site() from public, anon, authenticated;
revoke all on function public.sign_up(uuid, text, text, integer, text, text) from public, anon, authenticated;
grant execute on function public.get_site() to anon, authenticated;
grant execute on function public.sign_up(uuid, text, text, integer, text, text) to anon, authenticated;

commit;
