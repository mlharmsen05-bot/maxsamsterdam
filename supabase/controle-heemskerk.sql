-- Controleert of "Heemskerk" uit de voettekst is. Leest alleen en verandert niets.

select
  case when array_to_string(runclub_nl || runclub_en, ' ') ilike '%heemskerk%'
    then 'FOUT: Heemskerk staat er nog' else 'goed: Heemskerk is weg' end as uitkomst,
  array_to_string(array_remove(runclub_nl, ''), ' / ') as regels_nl,
  array_to_string(array_remove(runclub_en, ''), ' / ') as regels_en
from public.settings;
