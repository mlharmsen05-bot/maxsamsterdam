-- Controleert of bestand 010 volledig is gelukt. Leest alleen en verandert niets. Elke regel moet "goed" geven.

with verwacht (naam, code) as (
  values
    ('private.delete_expired_addresses', '83ba7a12f53c82faf25d9b795659e955'),
    ('public.admin_mark_sent', '89165cbe45ae0fb1faa82ca8996d363e'),
    ('public.admin_signups', '2a84475573ba271b6fc65ce6f8fd4730'),
    ('public.join_event_with_address', 'e57f811b3438da528ff528684fb5d335')
), functies as (
  select n.nspname || '.' || p.proname as naam, p.oid, md5(regexp_replace(p.prosrc, '\s', '', 'g')) as code
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private')
), controles (nr, goed, controle) as (
  values
    (1, (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'signups'
      and column_name in ('street', 'postal_code', 'city', 'confirmed_at', 'card_sent_at')) = 5, 'De 5 nieuwe velden bestaan'),
    (2, (select count(*) from verwacht v join functies f using (naam, code)) = 4, 'De 4 functies zijn exact goed geplakt'),
    (3, coalesce((select bool_and(has_function_privilege('anon', oid, 'execute')) from functies
      where naam = 'public.join_event_with_address'), false), 'Bezoekers kunnen een adres insturen'),
    (4, not has_table_privilege('anon', 'public.signups', 'select')
      and not has_table_privilege('authenticated', 'public.signups', 'select')
      and not exists (select 1 from functies where naam in ('public.admin_signups', 'public.admin_mark_sent') and has_function_privilege('anon', oid, 'execute')),
      'Bezoekers kunnen geen adressen bekijken'),
    (5, exists (select 1 from cron.job where jobname = 'adressen-opschonen' and active), 'Wissen na 7 dagen is ingepland')
)
select nr, case when goed then 'goed' else 'FOUT' end as uitkomst, controle from controles
union all
select 6, case when bool_and(goed) then '010 is volledig gelukt' else '010 is NIET volledig gelukt' end, 'EINDOORDEEL' from controles
order by nr;
