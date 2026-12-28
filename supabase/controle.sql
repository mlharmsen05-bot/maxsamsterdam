-- Controleert de beveiliging. Leest alleen en verandert niets. Elke regel moet "goed" geven.

with tabellen as (
  select c.oid, c.relname, c.relrowsecurity from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
), functies as (
  select p.oid, p.proname, p.proconfig from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.prorettype <> 'event_trigger'::regtype -- niet via de API aan te roepen
), controles (nr, controle, goed) as (
  values
    (1, 'De zes tabellen bestaan', (select count(*) from tabellen
      where relname in ('events', 'signups', 'settings', 'admins', 'contacts', 'stats')) = 6),
    (2, 'Row Level Security staat aan op elke tabel', (select bool_and(relrowsecurity) from tabellen)),
    (3, 'Niemand kan via de API rechtstreeks bij een tabel', not exists (
      select 1 from tabellen, unnest(array['anon', 'authenticated']) rol,
        unnest(array['select', 'insert', 'update', 'delete', 'truncate']) recht
      where has_table_privilege(rol, oid, recht))),
    (4, 'Bezoekers kunnen alleen de zeven openbare functies gebruiken', (
      select array_agg(proname::text order by proname::text) from functies
      where has_function_privilege('anon', oid, 'execute')) = array['count_action', 'count_visit', 'get_site', 'join_event', 'join_event_with_address', 'sign_up', 'stay_informed']),
    (5, 'Het schema private is afgesloten', not has_schema_privilege('anon', 'private', 'usage')
      and not has_schema_privilege('authenticated', 'private', 'usage')),
    (6, 'Er is precies één beheerder', (select count(*) from public.admins) = 1),
    (7, 'Er is precies één account', (select count(*) from auth.users) = 1),
    (8, 'Het automatisch opschonen is ingepland', exists (
      select 1 from cron.job where jobname = 'aanmeldingen-opschonen' and active)),
    (9, 'Bestanden 003, 005 en 006 zijn uitgevoerd: de beheerfuncties bestaan', (select count(*) from functies
      where proname like 'admin\_%') = 12 and to_regprocedure('private.delete_expired_signups()') is not null),
    (10, 'Het wissen van allergieën na 7 dagen is ingepland', exists (
      select 1 from cron.job where jobname = 'allergieen-opschonen' and active)),
    (11, 'Het wissen van adressen na 7 dagen is ingepland', exists (
      select 1 from cron.job where jobname = 'adressen-opschonen' and active)),
    (12, 'Elke openbare functie en beheerfunctie heeft een vast zoekpad', not exists (
      select 1 from functies where proconfig is null or not ('search_path=""' = any (proconfig))))
)
select nr, controle, case when goed then 'goed' else 'FOUT' end as uitkomst,
  case nr
    when 6 then (select count(*) from public.admins)
    when 7 then (select count(*) from auth.users)
  end as aantal
from controles order by nr;
