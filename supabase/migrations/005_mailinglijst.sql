-- 005: mailinglijst. Bewaart e-mailadressen van mensen die toestemming geven voor nieuws over Max’.
-- Dit bestand mag je veilig opnieuw uitvoeren. Onderaan verschijnt het aantal beheerfuncties: dat moet 10 zijn (11 na bestand 006).

begin;

create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  email text not null check (char_length(email) between 3 and 254),
  language text not null check (language in ('nl', 'en')),
  consent text not null, -- de tekst waarmee iemand akkoord ging, als bewijs van toestemming
  created_at timestamptz not null default now()
);
create unique index if not exists contacts_email on public.contacts (lower(email));

alter table public.contacts enable row level security;
revoke all on public.contacts from public, anon, authenticated;

create or replace function public.stay_informed(
  p_email text,
  p_language text,
  p_consent boolean,
  p_check text default ''
)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
begin
  -- Onzichtbaar veld ingevuld: waarschijnlijk een robot. Doe alsof het gelukt is en bewaar niets.
  if coalesce(p_check, '') <> '' then
    return 'ok';
  end if;

  if v_email is null or char_length(v_email) > 254
    or v_email !~ '^[^[:space:]@<>"]+@[^[:space:]@<>"]+\.[^[:space:]@<>"]+$'
    or p_language is null or p_language not in ('nl', 'en')
    or p_consent is distinct from true
  then
    return 'invalid';
  end if;

  -- Rem tegen misbruik: hooguit 200 nieuwe adressen per uur.
  if (select count(*) from public.contacts where created_at > now() - interval '1 hour') >= 200 then
    return 'busy';
  end if;

  -- Staat het adres er al, dan verandert er niets. Dat zeggen we niet, zodat niemand adressen kan uitproberen.
  insert into public.contacts (email, language, consent)
  values (v_email, p_language, case p_language
    when 'nl' then 'Ja, Max’ mag mijn e-mailadres gebruiken om me op de hoogte te houden van nieuwe pop-ups en ontwikkelingen.'
    else 'Yes, Max’ may use my email address to keep me posted on new pop-ups and developments.'
  end)
  on conflict do nothing;
  return 'ok';
end;
$$;

create or replace function public.admin_contacts()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', id, 'email', email, 'language', language,
      'created', to_char(created_at at time zone 'Europe/Amsterdam', 'YYYY-MM-DD HH24:MI')
    ) order by created_at)
    from public.contacts
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_delete_contact(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  delete from public.contacts where id = p_id;
end;
$$;

revoke all on function public.stay_informed(text, text, boolean, text) from public, anon, authenticated;
revoke all on function public.admin_contacts() from public, anon, authenticated;
revoke all on function public.admin_delete_contact(uuid) from public, anon, authenticated;
grant execute on function public.stay_informed(text, text, boolean, text) to anon, authenticated;
grant execute on function public.admin_contacts() to authenticated;
grant execute on function public.admin_delete_contact(uuid) to authenticated;

commit;

select count(*) as beheerfuncties from pg_proc
where pronamespace = 'public'::regnamespace and proname like 'admin\_%';
