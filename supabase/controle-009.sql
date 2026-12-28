-- Controleert of bestand 009 volledig is gelukt. Leest alleen en verandert niets. Elke regel moet "goed" geven.
-- Alleen vóór bestand 010 te gebruiken: 010 vernieuwt admin_signups, waardoor regel 4 daarna FOUT geeft.

with verwacht (naam, code) as (
  values
    ('private.clean_courses', 'fac858abc1369e8d5cfb2bd11fcd0cbf'),
    ('private.delete_expired_allergies', 'eec4cd0ec10a315d123f0ca93ed0bdb8'),
    ('public.admin_save_event', '1de5109bf9195d4cf9f7a4959b58e22a'),
    ('public.admin_save_settings', '0ad171c05c42e3045ba8a67321901e02'),
    ('public.admin_signups', '4a1691044c86a4f8553d4464a08b20f3'),
    ('public.get_site', 'd62c26a7d096ba9b9281e63c7dc6572a'),
    ('public.join_event', '46809286f2cf93d63cc35bc4b8314cb5'),
    ('public.sign_up', 'c6621ca8ce978dc307c374b75864925c')
), functies as (
  select n.nspname || '.' || p.proname as naam, p.oid, md5(regexp_replace(p.prosrc, '\s', '', 'g')) as code
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private')
), kolommen as (
  select table_name || '.' || column_name as naam, column_default as standaard
  from information_schema.columns where table_schema = 'public'
), controles (nr, controle, goed) as (
  values
    (1, 'De 9 nieuwe velden bij events bestaan', (select count(*) from kolommen where naam in (
      'events.courses', 'events.note_nl', 'events.note_en', 'events.allergy_nl', 'events.allergy_en',
      'events.menu_visible', 'events.price_nl', 'events.price_en', 'events.max_guests')) = 9),
    (2, 'De 2 nieuwe velden bij aanmeldingen bestaan', (select count(*) from kolommen where naam in (
      'signups.allergies', 'signups.allergies_consent')) = 2),
    (3, 'Menu zichtbaar staat standaard uit', exists (
      select 1 from kolommen where naam = 'events.menu_visible' and standaard = 'false')),
    (4, 'De 8 functies zijn compleet en exact goed geplakt', (
      select count(*) from verwacht v join functies f using (naam, code)) = 8),
    (5, 'Bezoekers kunnen aanmelden met de nieuwe functie', coalesce((
      select bool_and(has_function_privilege('anon', oid, 'execute')) from functies where naam = 'public.join_event'), false)),
    (6, 'Bezoekers kunnen niet bij de aanmeldingen en allergieën', not has_table_privilege('anon', 'public.signups', 'select')
      and not has_table_privilege('authenticated', 'public.signups', 'select')
      and not exists (select 1 from functies where naam = 'public.admin_signups' and has_function_privilege('anon', oid, 'execute'))),
    (7, 'Het wissen van allergieën na 7 dagen is ingepland', exists (
      select 1 from cron.job where jobname = 'allergieen-opschonen' and active))
)
select nr, controle, case when goed then 'goed' else 'FOUT' end as uitkomst from controles
union all
select 8, 'EINDOORDEEL', case when bool_and(goed) then '009 is volledig gelukt' else '009 is NIET volledig gelukt' end from controles
order by nr;
