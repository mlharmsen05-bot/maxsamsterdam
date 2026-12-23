-- Eenmalig: maakt de inzichten leeg in de nacht van 23 op 24 december 2026, vlak na 00:00 (Nederlandse tijd).
-- Wist alleen de tellingen van bezoeken en kliks tot en met 23 december.
-- Events, aanmeldingen en de mailinglijst blijven staan.
-- De opdracht kijkt elke vijf minuten of het zover is en verwijdert zichzelf na het wissen.
-- Annuleren kan tot 00:00 met: select cron.unschedule('inzichten-leegmaken');

select cron.schedule('inzichten-leegmaken', '*/5 * * * *', $job$
do $$
begin
  if now() >= timestamptz '2026-12-24 00:00 Europe/Amsterdam' then
    delete from public.stats where day < date '2026-12-24';
    perform cron.unschedule('inzichten-leegmaken');
  end if;
end;
$$;
$job$);

select 'gepland voor vannacht' as uitkomst
from cron.job where jobname = 'inzichten-leegmaken' and active;
