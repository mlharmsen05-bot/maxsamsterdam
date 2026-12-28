-- 010: optioneel adres voor de welkomstkaart, en onthouden welke bevestiging en kaart al zijn verstuurd.
-- Voegt alleen toe: er wordt niets verwijderd of hernoemd, en de huidige site blijft hiermee werken.
-- Terugdraaien kan met supabase/terugdraaien-010.sql.
-- Dit bestand mag je veilig opnieuw uitvoeren. Onderaan verschijnt "gelukt met welkomstkaart".

begin;

-- Alles of niets: ontbreekt het laatste stuk door half plakken, dan vervalt alles vanzelf na 10 seconden.
set local idle_in_transaction_session_timeout = '10s';

alter table public.signups
  add column if not exists street text check (char_length(street) <= 100),
  add column if not exists postal_code text check (char_length(postal_code) <= 12),
  add column if not exists city text check (char_length(city) <= 80),
  add column if not exists confirmed_at timestamptz, -- bevestiging gemaild
  add column if not exists card_sent_at timestamptz; -- welkomstkaart verstuurd, per post of per mail

-- Aanmelden met een adres. Doet alles wat join_event doet en bewaart daarna het adres bij die aanmelding.
-- Het adres komt nooit in een antwoord, foutmelding of logboek. Lukt het bewaren niet, dan vervalt de hele aanmelding.
create or replace function public.join_event_with_address(
  p_event uuid,
  p_name text,
  p_email text,
  p_guests integer,
  p_language text,
  p_check text,
  p_allergies text,
  p_allergies_consent boolean,
  p_street text,
  p_postal_code text,
  p_city text
)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_street text := btrim(p_street);
  v_postal_code text := upper(btrim(p_postal_code));
  v_city text := btrim(p_city);
  v_result text;
begin
  if coalesce(p_check, '') = '' and (
    coalesce(char_length(v_street), 0) not between 1 and 100 or v_street ~ '[[:cntrl:]]'
    or coalesce(char_length(v_postal_code), 0) not between 1 and 12 or v_postal_code ~ '[[:cntrl:]]'
    or coalesce(char_length(v_city), 0) not between 1 and 80 or v_city ~ '[[:cntrl:]]')
  then
    return 'invalid_address';
  end if;

  begin
    v_result := public.join_event(p_event, p_name, p_email, p_guests, p_language, p_check, p_allergies, p_allergies_consent);
    if v_result = 'ok' and coalesce(p_check, '') = '' then
      update public.signups set street = v_street, postal_code = v_postal_code, city = v_city
      where event_id = p_event and lower(email) = lower(btrim(p_email));
    end if;
  exception when others then
    return 'busy';
  end;
  return v_result;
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
      'street', street, 'postal_code', postal_code, 'city', city,
      'confirmed', to_char(confirmed_at at time zone 'Europe/Amsterdam', 'YYYY-MM-DD HH24:MI'),
      'card_sent', to_char(card_sent_at at time zone 'Europe/Amsterdam', 'YYYY-MM-DD HH24:MI'),
      'created', to_char(created_at at time zone 'Europe/Amsterdam', 'YYYY-MM-DD HH24:MI')
    ) order by created_at)
    from public.signups where event_id = p_event
  ), '[]'::jsonb);
end;
$$;

-- Zet de bevestiging of de welkomstkaart van een gast op verstuurd, of maakt dat ongedaan. Geeft het moment terug.
create or replace function public.admin_mark_sent(p_id uuid, p_kind text, p_sent boolean)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_time timestamptz := case when p_sent then now() end;
begin
  perform private.require_admin();
  if p_kind = 'confirmation' then
    update public.signups set confirmed_at = v_time where id = p_id;
  elsif p_kind = 'card' then
    update public.signups set card_sent_at = v_time where id = p_id;
  else
    raise exception 'invalid_kind';
  end if;
  if not found then
    raise exception 'not_found';
  end if;
  return to_char(v_time at time zone 'Europe/Amsterdam', 'YYYY-MM-DD HH24:MI');
end;
$$;

-- Wist het adres 7 dagen na het einde van het event. De aanmelding zelf blijft de gewone 30 dagen staan.
create or replace function private.delete_expired_addresses()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.signups s set street = null, postal_code = null, city = null
  from public.events e
  where e.id = s.event_id and e.ends_at < now() - interval '7 days'
    and (s.street is not null or s.postal_code is not null or s.city is not null);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function private.delete_expired_addresses() from public, anon, authenticated;
revoke all on function public.join_event_with_address(uuid, text, text, integer, text, text, text, boolean, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_mark_sent(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_mark_sent(uuid, text, boolean) to authenticated;
grant execute on function public.join_event_with_address(uuid, text, text, integer, text, text, text, boolean, text, text, text) to anon, authenticated;

select cron.schedule('adressen-opschonen', '9 * * * *', 'select private.delete_expired_addresses()');

commit;

select 'gelukt met welkomstkaart' as uitkomst;
