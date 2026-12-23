-- 004: verwijdert elke nacht de aanmeldingen van events die 30 dagen voorbij zijn.

create extension if not exists pg_cron;

select cron.schedule('aanmeldingen-opschonen', '17 2 * * *', 'select private.delete_expired_signups()');

-- Houdt ook het logboek van de planner klein.
select cron.schedule('logboek-opschonen', '47 2 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
