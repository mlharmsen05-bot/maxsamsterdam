-- 003: beheer. Elke functie controleert eerst of je beheerder bent.
-- Dit bestand mag je veilig opnieuw uitvoeren. Onderaan verschijnt het aantal beheerfuncties: dat moet 8 zijn (10 na bestand 005, 11 na 006).

begin;

create or replace function private.require_admin()
returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (select 1 from public.admins where user_id = auth.uid()) then
    raise exception 'not_admin' using errcode = '42501';
  end if;
end;
$$;

-- Bewaart het huidige pop-upnummer als een afgelopen event verdwijnt, zodat het niet terugspringt.
create or replace function private.keep_popup_number(p_before integer)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if private.popup_number() <> p_before then
    update public.settings set popup_number = p_before, popup_number_set_at = now() where id;
  end if;
end;
$$;

create or replace function private.delete_expired_signups()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from public.signups s
  using public.events e
  where e.id = s.event_id and e.ends_at < now() - interval '30 days';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.admin_overview()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return (
    select jsonb_build_object(
      'popup_number', private.popup_number(),
      'runclub_nl', to_jsonb(s.runclub_nl),
      'runclub_en', to_jsonb(s.runclub_en),
      'expired_signups', (
        select count(*) from public.signups x join public.events e on e.id = x.event_id
        where e.ends_at < now() - interval '30 days'
      ),
      'events', coalesce((
        select jsonb_agg(
          to_jsonb(e) - 'created_at' - 'starts_at' - 'ends_at' || jsonb_build_object(
            'starts', to_char(e.starts_at at time zone 'Europe/Amsterdam', 'YYYY-MM-DD"T"HH24:MI'),
            'ends', to_char(e.ends_at at time zone 'Europe/Amsterdam', 'YYYY-MM-DD"T"HH24:MI'),
            'ended', e.ends_at <= now(),
            'persons', private.persons(e.id)
          ) order by e.starts_at desc
        ) from public.events e
      ), '[]'::jsonb)
    )
    from public.settings s
  );
end;
$$;

-- Nieuw event (zonder id) of bestaand event bijwerken. Publiceren gaat apart.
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

create or replace function public.admin_set_published(p_id uuid, p_published boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_number integer := private.popup_number();
begin
  perform private.require_admin();
  update public.events set published = p_published where id = p_id;
  if not found then
    raise exception 'not_found';
  end if;
  if not p_published then
    perform private.keep_popup_number(v_number);
  end if;
end;
$$;

-- Verwijdert het event met alle aanmeldingen.
create or replace function public.admin_delete_event(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_number integer := private.popup_number();
begin
  perform private.require_admin();
  delete from public.events where id = p_id;
  perform private.keep_popup_number(v_number);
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

create or replace function public.admin_delete_signup(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  delete from public.signups where id = p_id;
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

create or replace function public.admin_delete_expired()
returns integer
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return private.delete_expired_signups();
end;
$$;

revoke all on all functions in schema private from public, anon, authenticated;

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;

commit;

select count(*) as beheerfuncties from pg_proc
where pronamespace = 'public'::regnamespace and proname like 'admin\_%';
