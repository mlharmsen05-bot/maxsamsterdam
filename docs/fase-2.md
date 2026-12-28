# Afspraken voor fase 2

Live sinds 23 december 2026. Deze punten gaan vóór op de eerste opdracht.

## Eventscherm

- ESTD 2026 staat onder het logo, net als op het "Soon"-scherm.
- Zelfde openingsanimatie als "Soon": eerst het logo, daarna datum, locatie, adres, prijs en knoppen. Alleen bij het eerste bezoek in een tabblad.
- Omschrijving NL: "Wij zijn max’. We brengen mensen samen met Frans-Aziatisch eten, live muziek en een runclub."
- Omschrijving EN: "We are max’. We bring people together with French-Asian food, live music and a run club."
- Onderaan staan dezelfde vier infoblokken als op het "Soon"-scherm. Alleen de laatste regel van POP-UPS wordt "Schuif aan" (EN: "Pull up a chair").
- De losse runclublink onderaan vervalt.

### Knop JOIN MAX’ RUN CLUB

- Rechthoekige knop, geen tekstlink. Even hoog als AANMELDEN: 52 px, met 16 px tekst.
- Desktop: rechts naast AANMELDEN, met 12 px ertussen. Mobiel: eronder, even breed.
- Vlak `#618FDC`, tekst `#002461`. Bij thema Lichtblauw valt dat vlak weg tegen de achtergrond; daar is het vlak `#F6F4F1`, met dezelfde tekstkleur.
- Linkt naar https://www.instagram.com/maxs.runclub.
- De knoppen AANMELDEN en VERSTUUR houden de kleuren van het gekozen thema.

## Geen event

Dan staat er precies het "Soon"-scherm uit fase 1.

## Beheer

De regels van het blok RUN CLUB zijn aanpasbaar in het beheer, in NL en EN.

## Keuzes

- Aanmelden kan tot het event vol is, en uiterlijk tot de eindtijd.
- Het menu bestaat uit gangen met een naam NL/EN en een optionele omschrijving, plus een opmerking en een allergieregel. Er is geen vertaaldienst. Is EN leeg, dan verschijnt de Nederlandse tekst.
- "Menu zichtbaar" staat standaard uit. Zolang het uit staat, stuurt de database het menu niet naar de site en staat er "Volgt binnenkort". Op de voorpagina staan nooit gerechten.
- Per event zijn een prijstekst NL/EN en een maximum per aanmelding (1 t/m 6) in te vullen.
- Allergieën zijn gezondheidsgegevens: optioneel, alleen met een apart vinkje, alleen zichtbaar in het beheer, niet in de CSV en nooit in een antwoord, foutmelding of logboek. Ze worden 7 dagen na het event gewist; de aanmelding zelf na 30 dagen. Verandert de toestemmingstekst, pas die dan aan in `index.html` en in `join_event`.
- Wie de welkomstkaart thuis wil ontvangen, vinkt dat aan en vult straat, postcode en plaats in. Het adres is alleen voor die kaart, staat in het beheer en de CSV en wordt 7 dagen na het event gewist.
- Bevestiging en digitale welkomstkaart verstuurt de beheerder zelf: het beheer opent de mailapp met een ingevulde mail en onthoudt wat is verstuurd. Automatisch versturen komt later.
- De site noemt geen vaste plaats. De plaats komt alleen uit het event.
- Het pop-upnummer op "Soon" springt na de eindtijd van een pop-up naar het volgende nummer. Een zelf ingevuld nummer geldt tot er weer een pop-up voorbij is.
- Heeft een event een menu, dan staat in het infoblok "Bekijk het menu" (EN: "See the menu") in plaats van "Volgt binnenkort".
- Is een event vol, dan staat onder "Vol" de knop "Houd me op de hoogte". Die knop, of een aanmelding die net te laat is, leidt naar een melding met Instagram, een e-mailveld en een leeg aankruisvakje voor toestemming.
- De mailinglijst staat los van de gastenlijst en wordt niet na 30 dagen gewist. De site verstuurt zelf geen mail. Verandert de toestemmingstekst, pas die dan aan in `index.html` en in `stay_informed`.
- Past alleen het gekozen aantal personen niet meer, dan blijft het formulier staan, zodat iemand een kleiner aantal kan kiezen.
- De site telt bezoeken en kliks als totalen per dag in de tabel `stats`, zonder cookies, IP-adressen of kenmerken van een bezoeker. Unieke bezoekers zijn daardoor bewust niet te meten. Links met `?via=instagram` of `?via=qr` maken de herkomst zichtbaar.
- Inzichten vergelijkt aanmeldingen met en zonder het menu te bekijken. Dat telt alleen als een event een menu heeft en er nog plek is, en binnen één bezoek.
- Het dashboard Inzichten in het beheer mag afwijken van de merkkleuren, zodat de cijfers duidelijk zijn. De rest van de site en het beheer niet.
- De openingsanimatie wacht tot de pagina echt zichtbaar is, omdat browsers een pagina soms vooraf laden.
- Contact op de privacypagina is voorlopig Instagram (@maxs.amsterdam). Later vervangen door een e-mailadres.

## Database

- Bezoekers en ingelogde accounts hebben geen rechten op de tabellen. Alles loopt via functies; elke `admin_`-functie controleert de tabel `admins`.
- Uitvoeren in de SQL Editor, op volgorde: `supabase/migrations/001` t/m `010`, dan `supabase/beheerder.sql` en `supabase/controle.sql`.
- Bestand 010 is terug te draaien met `supabase/terugdraaien-010.sql`, en daarna 009 met `supabase/terugdraaien-009.sql`.
- Pas als `controle.sql` overal "goed" geeft, komen de Project URL en de publishable key in `config.js`. Zolang dat bestand leeg is, toont de site "Soon".

## Volgorde

1. Samen controleren of er nog een gratis Supabase-project kan worden aangemaakt.
2. Kort plan: tabellen, beveiliging, beheerpagina en wat de eigenaar zelf moet doen. Pas bouwen na akkoord.
3. Bouwen en testen op een aparte branch. Pas live na akkoord.
