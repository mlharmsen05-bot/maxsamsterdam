# maxsamsterdam.nl

## Schrijfwijze van de merknaam

- Schrijf de merknaam altijd met kleine letters en een gekrulde apostrof: `max’`. Ook aan het begin van een zin, in titels, meta-teksten, aria-labels, alt-teksten en het beheer.
- Amsterdam, Heemskerk en Run Club houden hun hoofdletters: `max’ Amsterdam`, `max’ Run Club`.
- Korte teksten en knoppen die de site in hoofdletters toont, blijven zo: JOIN MAX’ RUN CLUB. Dat doet de CSS; schrijf in de code gewoon `Join max’ Run Club`.
- In webadressen en accountnamen valt de apostrof weg: `maxsamsterdam.nl`, `@maxs.amsterdam`.

## Versienummer van style.css en main.js

Browsers bewaren `style.css` en `main.js`. Zonder nieuw versienummer kan een bezoeker de nieuwe pagina met de oude opmaak zien.

- In elke HTML-pagina staat achter beide bestanden een versie: `style.css?v=JJJJ-MM-DD-N` en `main.js?v=JJJJ-MM-DD-N`.
- Verhoog die versie bij elke wijziging aan een van deze bestanden, in dezelfde commit. Gebruik de datum van vandaag; `N` begint per dag bij 1 en telt op.
- Gebruik op alle pagina's dezelfde versie.
- Voor nieuwe CSS- of JavaScript-bestanden geldt hetzelfde.

## Versienummer van de iconen

Browsers bewaren iconen lang. Zonder nieuw versienummer blijven ze het oude icoon tonen.

- Achter elke icoonlink in de HTML-pagina's en achter elk icoon in `site.webmanifest` staat een versie: `?v=JJJJ-MM-DD-N`.
- Verhoog die versie op al die plekken bij elke wijziging aan een icoon, in dezelfde commit. Deze versie staat los van die van `style.css` en `main.js`.
