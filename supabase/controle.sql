-- Controleert de beveiliging. Leest alleen en verandert niets. Elke regel moet "goed" geven.

with tabellen as (
  select c.oid, c.relname, c.relrowsecurity from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
), functies as (
  select p.oid, p.proname, p.proconfig from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.prorettype <> 'event_trigger'::regtype -- niet via de API aan te roepen
), controles (nr, controle, goed) as (
  values
    (1, 'De vier tabellen bestaan', (select count(*) from tabellen
      where relname in ('events', 'signups', 'settings', 'admins')) = 4),
    (2, 'Row Level Security staat aan op elke tabel', (select bool_and(relrowsecurity) from tabellen)),
    (3, 'Niemand kan via de API rechtstreeks bij een tabel', not exists (
      select 1 from tabellen, unnest(array['anon', 'authenticated']) rol,
        unnest(array['select', 'insert', 'update', 'delete', 'truncate']) recht
      where has_table_privilege(rol, oid, recht))),
    (4, 'Bezoekers kunnen alleen get_site en sign_up gebruiken', (
      select array_agg(proname::text order by proname::text) from functies
      where has_function_privilege('anon', oid, 'execute')) = array['get_site', 'sign_up']),
    (5, 'Het schema private is afgesloten', not has_schema_privilege('anon', 'private', 'usage')
      and not has_schema_privilege('authenticated', 'private', 'usage')),
    (6, 'Er is precies één beheerder', (select count(*) from public.admins) = 1),
    (7, 'Er is precies één account', (select count(*) from auth.users) = 1),
    (8, 'Het automatisch opschonen is ingepland', exists (
      select 1 from cron.job where jobname = 'aanmeldingen-opschonen' and active))
)
select nr, controle, case when goed then 'goed' else 'FOUT' end as uitkomst from controles order by nr;
