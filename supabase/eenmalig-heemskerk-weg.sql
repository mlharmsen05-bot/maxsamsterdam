-- Eenmalig: haalt de vaste regel "Heemskerk" uit het blok RUN CLUB in de voettekst.
-- De andere regels blijven staan. Events veranderen niet: daar komt de plaats uit het event zelf.
-- Onderaan verschijnt "Heemskerk is weg".

begin;

-- Alles of niets: ontbreekt het laatste stuk door half plakken, dan vervalt alles vanzelf na 10 seconden.
set local idle_in_transaction_session_timeout = '10s';

update public.settings set
  runclub_nl = array_replace(runclub_nl, 'Heemskerk', ''),
  runclub_en = array_replace(runclub_en, 'Heemskerk', '')
where id;

alter table public.settings
  alter column runclub_nl set default array['', 'In het weekend', 'Eerste run volgt'],
  alter column runclub_en set default array['', 'On weekends', 'First run coming soon'];

commit;

select 'Heemskerk is weg' as uitkomst;
