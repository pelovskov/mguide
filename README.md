# mguide – generisk guide til en bydel eller et område

En statisk webguide med forside, interaktivt kort, fakta og links til galleri/lydfortællinger.
Ingen PHP, ingen database, ingen API-nøgler: alt indhold ligger i én fil pr. guide, `guide.json`.

**Vejledning til dem, der skal lave og rette guides:** åbn `vejledning/index.html` – en illustreret gennemgang af guiden og redigeringssiden.

## Mappestruktur

```
app/                  Fælles kode for alle guides (rettes ét sted)
  guide.css, guide.js   Forsiden
  kort.css,  kort.js    Kortet
  editor.html/.js/.css  Redigeringssiden
  markdown.js           Markdown → HTML (bruges af alle sider)
guides/
  _skabelon/          Kopiér denne mappe for at lave en ny guide (inkl. gem.php)
  musicon/            Eksempel: Musicon i Roskilde
    index.html          Ens i alle guides – rør den ikke
    kort.html           Ens i alle guides – rør den ikke
    guide.json          Alt indhold: tekster, farver, fakta, links og steder
vejledning/           Illustreret vejledning (index.html + billeder/)
```

## Ny guide

1. Kopiér `guides/_skabelon/` til fx `guides/himmelev/`.
2. Ret `guide.json` – nemmest via redigeringssiden (se nedenfor).
3. Upload `app/` og `guides/` til webhotellet med samme struktur.
4. Guiden ligger nu på `https://ditdomæne.dk/.../guides/himmelev/`.

Siderne skal åbnes via en webserver (ikke ved at dobbeltklikke på filen), fordi de henter JSON-filerne.

Direkte links til et vindue (godt til QR-koder): `.../guides/himmelev/#kort`, `#fakta`, `#medier`, `#om`, `#kontakt`.

Direkte link til et sted på kortet: `.../guides/himmelev/#sted=<id>`. Linket åbner guiden, kortet og stedets opslag
(på mobil i kortvisning). Hvert opslag har et dele-ikon øverst: et klik kopierer linket til stedet
(“✓ Link kopieret”). Kan browseren ikke kopiere, vises linket markeret i opslaget. Redigeringssiden viser linket for hvert sted med en kopiér-knap – brug det til QR-koder.
Stedets `id` indgår i linket, så ret det ikke, når der først er lavet QR-koder.

## Redigeringssiden

Åbn `app/editor.html` (fx `https://ditdomæne.dk/.../app/editor.html?guide=musicon`).

- **Hent fra server**: indlæser `guide.json` fra `guides/<mappe>/`.
- **Åbn filer fra computer**: rediger en `guide.json` du har liggende lokalt.
- **Ny fra skabelon**: starter en ny guide ud fra `_skabelon`.
- Faner for Generelt, Forside, Menu & sider, Kort, Fakta, Lyd & Galleri og Steder.
- Steder placeres ved at klikke på kortet, trække i markøren eller slå adressen op (OpenStreetMap/Nominatim).
- **Forhåndsvis** viser guiden med dine ændringer, før de er uploadet.
- **Gem på serveren** gemmer direkte i guidens mappe med guidens kodeord – vises kun, når guiden har en opsat `gem.php` (se nedenfor).
- **Gem guide.json** henter filen ned – upload den derefter til guide-mappen. (Ctrl/Cmd+S gemmer – på serveren, hvis det er sat op.)

Redigeringssiden selv skriver intet på serveren; det gør kun `gem.php`, og kun med kodeord. Ugemte ændringer gemmes som
kladde i browseren og tilbydes igen næste gang.

## Gem på serveren (gem.php)

Så hjælpere kan gemme en guide uden FTP-adgang. Ét kodeord pr. guide. Kræver PHP 8 og https.

**Opsætning – én gang pr. guide:**
1. Kopiér `guides/_skabelon/gem.php` ind i guidens mappe (fx `guides/himmelev/gem.php`).
2. Åbn `https://…/guides/himmelev/gem.php` i browseren, vælg et kodeord (mindst 10 tegn) og tryk *Lav kode-fil*.
3. Opret filen `gem-kode.php` i samme mappe (via FTP eller webhotellets filhåndtering) med den tekst, siden viser.
4. Genindlæs `gem.php` – der står nu, at gem er sat op. Giv kodeordet til guidens hjælpere.

Skift kodeord: slet `gem-kode.php` og gentag trin 2–3. Webserveren skal kunne skrive i guidens mappe.

**Knappen "Gem på serveren" mangler?** Genindlæs redigeringssiden uden cache (Ctrl+Shift+R / ⌘+Shift+R) og hent guiden igen –
statuslinjen fortæller, hvis gem.php ikke kan bruges. Åbn `https://…/guides/<guide>/gem.php?status` i browseren:
`{"opsat":true,…}` betyder, at gem.php virker. Ser du PHP-kode, kører PHP ikke i mappen.

**Det gør gem.php – og ikke andet:**
- Skriver kun `guide.json` og sikkerhedskopier i `kopier/` i *sin egen* mappe. Den tager ikke imod filnavne eller stier.
- Kræver kodeordet (gemt som hash i `gem-kode.php`, som ikke kan hentes via browseren). `gem.php` kan ikke selv oprette eller ændre kodeordet.
- Spærrer en IP-adresse i 15 minutter efter 5 forkerte kodeord og lukker helt i 15 minutter efter 30 forkerte i alt. Hvert forkert forsøg tager mindst 1 sekund.
- Afviser andet end en gyldig guide: JSON, max 1 MB, rigtig opbygning, ingen HTML i tekstfelterne.
- Afviser at overskrive, hvis guiden er ændret på serveren, siden den blev hentet (redigeringssiden spørger, om du vil overskrive alligevel).
- Gemmer de seneste 10 udgaver i `kopier/` – læg en af dem tilbage som `guide.json` for at fortryde.
- Virker kun over https og kun fra samme domæne.

Filer, som `gem.php` laver i mappen: `gem-spaerring.php` (spærringer), `gem.lock` (lås) og `kopier/`. De må gerne slettes.

## Formatering af tekst (Markdown)

Fakta-svar, fakta-intro, tekstsider (Om, Kontakt …) og stedernes beskrivelser skrives i Markdown.
Redigeringssiden har knapper til det hele og viser løbende, hvordan teksten ser ud.

| Skriv | Bliver til |
|---|---|
| `**fed**` | **fed** |
| `*kursiv*` | *kursiv* |
| `## Overskrift` | Overskrift |
| `- punkt` | punktliste |
| `1. punkt` | nummereret liste |
| `> tekst` | fremhævet boks |
| `[linktekst](https://...)` | link |
| `![billedtekst](https://...jpg)` | billede |
| `---` | vandret streg |

Tom linje giver et nyt afsnit. Et enkelt linjeskift bliver til et linjeskift.

## guide.json

| Felt | Indhold |
|---|---|
| `navn`, `sideTitel` | Områdets navn og fanens titel |
| `logo` | `bogstav` i firkanten, `tekst` + `fremhaevet` (farvet ord) |
| `farver` | `primaer`, `moerk`, `info` (vinduer/kort), `fakta`, `medier` |
| `menu` | Menupunkter: `{ "tekst": "...", "aabn": "om" }` – `aabn` kan være `kort`, `fakta`, `medier` eller id på en side |
| `hero` | `billede` (URL), `overskrift`, `fremhaevet`, `tekst` |
| `kort` | Kortets tekster. Kortet zoomer selv, så alle steder ses |
| `fakta` | Kortets tekster + `punkter: [{ "spoergsmaal", "svar" }]`. Svar skrives i Markdown. Fire tilfældige vises under "Hvad vil du vide?" |
| `medier.links` | `type` (`galleri`, `lyd`, `video`, `link`), `titel`, `tekst`, `url`, valgfrit `knap`, `farve`, `nyFane` |
| `sider` | Tekstsider: `{ "id", "titel", "indhold" }` – indhold skrives i Markdown |
| `footer` | `linje1`, `linje2` |

Medie-links med `"nyFane": false` åbnes i et vindue inde i guiden – velegnet til singlefile.html-filer på samme webhotel.

## Steder

Feltet `steder` i `guide.json` er en liste af steder:

```json
{ "id": "unik_id", "navn": "...", "type": "Kategori", "beskrivelse": "...",
  "adresse": "...", "lat": 55.62, "lng": 12.08,
  "aabningstider": "...", "hjemmeside": "https://...", "billed_url": "https://..." }
```

`type` bruges som filter på kortet. Kun `navn`, `lat` og `lng` er nødvendige.

Ældre guides med stederne i en separat `steder.json` virker stadig. Åbner du sådan en guide i redigeringssiden,
flettes stederne ind, og når du gemmer, ligger alt i `guide.json` – så kan `steder.json` slettes fra webhotellet.

## Sikkerhed

- Tekst fra stederne vises som ren tekst; links accepteres kun som `http(s)`.
- Markdown-felter må ikke indeholde HTML: tags vises som tekst, og links tillades kun som `http(s)`, `mailto` og `tel`.
- Ældre guides skrevet i HTML vises stadig. Redigeringssiden omsætter HTML til Markdown, når guiden åbnes, og gemmer altid Markdown.
- Læg aldrig nøgler eller kodeord i repoet. `.gitignore` udelukker `config.php`, `.env`, `gem-kode.php`, spærrefilen og `kopier/`.
