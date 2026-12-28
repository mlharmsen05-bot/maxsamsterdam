-- Controleert of de pop-up van 6 februari 2027 goed is ingevuld. Leest alleen en verandert niets.
-- Elke regel moet "goed" geven. Voer dit uit direct na het invulbestand, vóór je zelf iets wijzigt.

with e as (
  select * from public.events where (starts_at at time zone 'Europe/Amsterdam')::date = date '2027-02-06'
), controles (nr, controle, goed) as (
  values
    (1, 'Er is precies één event op 6 februari 2027', (select count(*) from e) = 1),
    (2, 'De zes gangen NL kloppen, in deze volgorde', (
      select string_agg(c ->> 'name_nl', ', ' order by n) from e, jsonb_array_elements(e.courses) with ordinality x (c, n))
      = 'Zuurdesem, Fried chicken, Spitskool, Tuna crudo, Miso short rib skewer, Chocolademousse'),
    (3, 'De zes gangen EN kloppen, in deze volgorde', (
      select string_agg(c ->> 'name_en', ', ' order by n) from e, jsonb_array_elements(e.courses) with ordinality x (c, n))
      = 'Sourdough, Fried chicken, Pointed cabbage, Tuna crudo, Miso short rib skewer, Chocolate mousse'),
    (4, 'Opmerking en allergieregel NL en EN zijn ingevuld', (select bool_and(note_nl like 'We proeven en %'
      and note_en like 'We keep tasting %' and allergy_nl like 'Heb je een allergie?%' and allergy_en like 'Any allergies?%') from e)),
    (5, 'De prijstekst NL en EN is ingevuld', (select bool_and(price_nl = 'Je betaalt alleen de kosten. Het bedrag volgt.'
      and price_en = 'You only pay what it costs. Price to follow.') from e)),
    (6, 'Maximaal 4 personen per aanmelding', (select bool_and(max_guests = 4) from e)),
    (7, 'Het menu staat op niet zichtbaar', (select bool_and(not menu_visible) from e)),
    (8, 'Het event staat nog op Concept', (select bool_and(not published) from e))
)
select nr, controle, case when goed then 'goed' else 'FOUT' end as uitkomst from controles
union all
select 9, 'EINDOORDEEL', case when bool_and(coalesce(goed, false)) then '6 februari is goed ingevuld' else '6 februari is NIET goed ingevuld' end from controles
order by nr;
