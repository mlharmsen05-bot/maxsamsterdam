-- 008: bewaart de tekst van de toestemming met de nieuwe schrijfwijze max’, gelijk aan de site.
-- Eerder bewaarde toestemmingen veranderen niet: die tekst is waar mensen toen ja op zeiden.
-- Dit bestand mag je veilig opnieuw uitvoeren. Onderaan verschijnt "gelukt".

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
    when 'nl' then 'Ja, max’ mag mijn e-mailadres gebruiken om me op de hoogte te houden van nieuwe pop-ups en ontwikkelingen.'
    else 'Yes, max’ may use my email address to keep me posted on new pop-ups and developments.'
  end)
  on conflict do nothing;
  return 'ok';
end;
$$;

select 'gelukt' as uitkomst;
