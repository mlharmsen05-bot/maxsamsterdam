-- Eenmalig, nadat de nieuwe site live staat: haalt de vaste regel "Heemskerk" uit het blok RUN CLUB in de voettekst.
-- De twee andere regels blijven staan. Events veranderen niet: daar komt de plaats uit het event zelf.
-- Onderaan verschijnen de regels die overblijven.

update public.settings set
  runclub_nl = array_replace(runclub_nl, 'Heemskerk', ''),
  runclub_en = array_replace(runclub_en, 'Heemskerk', '')
where id;

alter table public.settings
  alter column runclub_nl set default array['', 'In het weekend', 'Eerste run volgt'],
  alter column runclub_en set default array['', 'On weekends', 'First run coming soon'];

select runclub_nl, runclub_en from public.settings;
