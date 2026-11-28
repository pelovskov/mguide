# mguide – generisk guide til en bydel eller et område

En statisk webguide med forside, interaktivt kort, fakta og links til galleri/lydfortællinger.
Ingen PHP, ingen database, ingen API-nøgler: alt indhold ligger i to JSON-filer pr. guide.

## Mappestruktur

```
app/                  Fælles kode for alle guides (rettes ét sted)
  guide.css, guide.js   Forsiden
  kort.css,  kort.js    Kortet
  editor.html/.js/.css  Redigeringssiden
guides/
  _skabelon/          Kopiér denne mappe for at lave en ny guide
  musicon/            Eksempel: Musicon i Roskilde
    index.html          Ens i alle guides – rør den ikke
    kort.html           Ens i alle guides – rør den ikke
    guide.json          Tekster, farver, billeder, fakta, links
    steder.json         Stederne på kortet
```

## Ny guide

1. Kopiér `guides/_skabelon/` til fx `guides/himmelev/`.
2. Ret `guide.json` og `steder.json`.
3. Upload `app/` og `guides/` til webhotellet med samme struktur.
4. Guiden ligger nu på `https://ditdomæne.dk/.../guides/himmelev/`.

Siderne skal åbnes via en webserver (ikke ved at dobbeltklikke på filen), fordi de henter JSON-filerne.

Direkte links til et vindue (godt til QR-koder): `.../guides/himmelev/#kort`, `#fakta`, `#medier`, `#om`, `#kontakt`.

## Redigeringssiden

Åbn `app/editor.html` (fx `https://ditdomæne.dk/.../app/editor.html?guide=musicon`).

- **Hent fra server**: indlæser `guide.json` og `steder.json` fra `guides/<mappe>/`.
- **Åbn filer fra computer**: rediger filer du har liggende lokalt.
- **Ny fra skabelon**: starter en ny guide ud fra `_skabelon`.
- Faner for Generelt, Forside, Menu & sider, Kort, Fakta, Lyd & Galleri og Steder.
- Steder placeres ved at klikke på kortet, trække i markøren eller slå adressen op (OpenStreetMap/Nominatim).
- **Forhåndsvis** viser guiden med dine ændringer, før de er uploadet.
- **Gem guide.json / Gem steder.json** henter filerne ned – upload dem derefter til guide-mappen. (Ctrl/Cmd+S gemmer den aktuelle fil.)

Redigeringssiden skriver intet på serveren. Ugemte ændringer gemmes som kladde i browseren og tilbydes igen næste gang.
Den kræver derfor ikke login – men læg den evt. bag en beskyttet mappe, hvis du ikke vil have den synlig.

## guide.json

| Felt | Indhold |
|---|---|
| `navn`, `sideTitel` | Områdets navn og fanens titel |
| `logo` | `bogstav` i firkanten, `tekst` + `fremhaevet` (farvet ord) |
| `farver` | `primaer`, `moerk`, `info` (vinduer/kort), `fakta`, `medier` |
| `menu` | Menupunkter: `{ "tekst": "...", "aabn": "om" }` – `aabn` kan være `kort`, `fakta`, `medier` eller id på en side |
| `hero` | `billede` (URL), `overskrift`, `fremhaevet`, `tekst` |
| `kort` | Kortets tekster + `data` (stedfil). Valgfrit `center: [lat, lng]` og `zoom` – uden dem zoomer kortet så alle steder ses |
| `fakta` | Kortets tekster + `punkter: [{ "spoergsmaal", "svar" }]`. Svar må indeholde HTML. Fire tilfældige vises under "Hvad vil du vide?" |
| `medier.links` | `type` (`galleri`, `lyd`, `video`, `link`), `titel`, `tekst`, `url`, valgfrit `knap`, `farve`, `nyFane` |
| `sider` | Tekstsider: `{ "id", "titel", "indhold" }` – indhold er HTML |
| `footer` | `linje1`, `linje2` |

Medie-links med `"nyFane": false` åbnes i et vindue inde i guiden – velegnet til singlefile.html-filer på samme webhotel.

## steder.json

En liste af steder:

```json
{ "id": "unik_id", "navn": "...", "type": "Kategori", "beskrivelse": "...",
  "adresse": "...", "lat": 55.62, "lng": 12.08,
  "aabningstider": "...", "hjemmeside": "https://...", "billed_url": "https://..." }
```

`type` bruges som filter på kortet. Kun `navn`, `lat` og `lng` er nødvendige.

## Sikkerhed

- Tekst fra `steder.json` vises som ren tekst; links accepteres kun som `http(s)`.
- HTML i `guide.json` (fakta-svar og sider) vises som det står – læg kun eget indhold derind.
- Læg aldrig nøgler eller kodeord i repoet. `.gitignore` udelukker `config.php` og `.env`.
