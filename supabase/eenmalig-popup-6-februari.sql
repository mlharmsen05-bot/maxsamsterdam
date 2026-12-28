-- Eenmalig: vult het menu, de prijstekst en het maximum per aanmelding in bij de pop-up van zaterdag 6 februari 2027.
-- Nodig: bestand 009 is uitgevoerd en het event staat (als concept) in het beheer.
-- Het menu komt op "niet zichtbaar" te staan. Of het event is gepubliceerd, verandert niet.
-- Voer dit één keer uit: een tweede keer zet het je latere wijzigingen aan dit menu terug.
-- Onderaan verschijnt het event. Bestaat het niet, dan volgt een foutmelding en verandert er niets.

begin;

-- Alles of niets: ontbreekt het laatste stuk door half plakken, dan vervalt alles vanzelf na 10 seconden.
set local idle_in_transaction_session_timeout = '10s';

do $$
declare
  v_ids uuid[] := array(
    select id from public.events where (starts_at at time zone 'Europe/Amsterdam')::date = date '2027-02-06'
  );
begin
  if cardinality(v_ids) = 0 then
    raise exception 'Er staat nog geen event op 6 februari 2027 in het beheer. Maak het eerst aan.';
  elsif cardinality(v_ids) > 1 then
    raise exception 'Er staan meerdere events op 6 februari 2027 in het beheer. Er is niets gewijzigd.';
  end if;

  update public.events set
    courses = private.clean_courses('[
      {"name_nl": "Zuurdesem", "name_en": "Sourdough"},
      {"name_nl": "Fried chicken", "name_en": "Fried chicken"},
      {"name_nl": "Spitskool", "name_en": "Pointed cabbage"},
      {"name_nl": "Tuna crudo", "name_en": "Tuna crudo"},
      {"name_nl": "Miso short rib skewer", "name_en": "Miso short rib skewer"},
      {"name_nl": "Chocolademousse", "name_en": "Chocolate mousse"}
    ]'),
    note_nl = 'We proeven en schaven nog tot de avond zelf, dus details kunnen veranderen.',
    note_en = 'We keep tasting and refining until the night itself, so details may change.',
    allergy_nl = 'Heb je een allergie? Laat het ons vooraf weten.',
    allergy_en = 'Any allergies? Let us know in advance.',
    menu_visible = false,
    price_nl = 'Je betaalt alleen de kosten. Het bedrag volgt.',
    price_en = 'You only pay what it costs. Price to follow.',
    max_guests = 4
  where id = v_ids[1];
end;
$$;

commit;

select number as popup, venue as locatie, jsonb_array_length(courses) as gangen,
  case when menu_visible then 'aan' else 'uit' end as menu_zichtbaar, max_guests as max_per_aanmelding, price_nl as prijstekst
from public.events where (starts_at at time zone 'Europe/Amsterdam')::date = date '2027-02-06';
