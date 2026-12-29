# Løsningsskisse

## 1. Kort fortalt

Brukeren registrerer fag, klasser, lærere, undervisning, rom og kalender i en nettside.
Løsningen kontrollerer at grunnlaget kan gå opp, lager en ukeplan der ingen
klasse, lærer eller noe rom er dobbeltbooket, og forbedrer den så færre rom står i bruk
og færre plasser står tomme. Ukeplanen rulles ut på datoene i kalenderen.

Arkitekturen er den samme som i `skjema-swa`: Static Web App for frontend og
innlogging, en lenket Azure Function App for API-et, og Blob Storage for data.

## 2. Åpne spørsmål

**Avklart:** Lærere er med fra første versjon.

Skissen har et standardvalg for hvert av de andre spørsmålene, så arbeidet kan
starte. De tre første bør avklares før løseren bygges (fase 3).

| # | Spørsmål | Standardvalg i skissen | Hvorfor det betyr noe |
|---|---|---|---|
| 1 | Hvem bestemmer **hvilken lærer** som har hvilket fag i hvilken klasse? | Brukeren, før planen lages. Løseren velger bare tid og rom | Skal løseren også fordele lærerne, blir oppgaven mye større, og hver lærer må ha registrert kompetanse |
| 2 | Når flere klasser står i samme undervisning, har de timen **sammen** eller **hver for seg**? | Velges per fag, «hver for seg» er forvalgt | Sammen gir én time i ett stort rom. Hver for seg gir én time per klasse |
| 3 | Trenger noen fag **spesialrom** (gymsal, naturfagrom)? | Nei, bare kapasitet teller | Endrer hvordan rom fordeles, se 6.3 |
| 4 | Hva skjer i **uker med fridager**? | Ukeplanen ligger fast. Timer på fridager faller bort og vises i et årsregnskap | Alternativet er egne planer for korte uker |
| 5 | Hva er **god romutnyttelse**? | Først færrest mulig rom i bruk, deretter færrest tomme plasser | Se 6.4: antall romtimer er gitt av undervisningen og kan ikke optimaliseres |

## 3. Begreper og datamodell

| Ressurs | Innhold | Regler |
|---|---|---|
| **Fag** | navn | Eget register, så «Matte» og «Matematikk» ikke blir to fag |
| **Klasse** | navn, antall elever, fag klassen skal ha | Antall > 0 |
| **Lærer** | navn eller initialer, høyeste antall timer pr. uke, tidspunkter læreren ikke kan | Ingen årsak til fravær lagres, se 3.1 |
| **Undervisning** | navn, klasser, og per fag: timer pr. uke, sammen/hver for seg, og lærer(e) for hver gruppe | Hver klasse må ha faget. Samme klasse og fag kan bare stå i én undervisning |
| **Rom** | navn, kapasitet, aktiv | Kapasitet > 0 |
| **Timerutenett** | ukedager og timer per dag med klokkeslett | Ikke nevnt i oppgaven, men nødvendig for å vite hvor mange tidspunkter uka har |
| **Kalender** | skoleårets start og slutt, stengte datoer med årsak | Alle ukedager i rutenettet er åpne hvis de ikke er stengt |
| **Plan** | navn, status, resultat, måltall og kopi av grunnlaget | Uendret selv om ressursene endres senere |

Fag på klassen og fag i undervisningen kan se ut som dobbel registrering.
Forskjellen brukes som kontroll: «10A skal ha naturfag, men ingen undervisning
dekker det».

```json
{
  "skolear": "2027-2028",
  "timerutenett": {
    "dager": ["man", "tir", "ons", "tor", "fre"],
    "timer": [{ "nr": 1, "fra": "08:30", "til": "09:15" }]
  },
  "fag": [{ "id": "mat", "navn": "Matematikk" }, { "id": "kro", "navn": "Kroppsøving" }],
  "klasser": [
    { "id": "10a", "navn": "10A", "antallElever": 27, "fag": ["mat", "kro"], "versjon": 3 },
    { "id": "10b", "navn": "10B", "antallElever": 25, "fag": ["mat", "kro"], "versjon": 1 }
  ],
  "laerere": [
    { "id": "l1", "navn": "Lærer 1", "maksTimer": 20, "kanIkke": [], "versjon": 1 },
    { "id": "l2", "navn": "Lærer 2", "maksTimer": 16, "kanIkke": [{ "dag": "fre" }], "versjon": 1 }
  ],
  "undervisning": [{
    "id": "u10", "navn": "10. trinn", "klasser": ["10a", "10b"], "versjon": 1,
    "fag": [
      { "fag": "mat", "timerPerUke": 4, "grupper": [
        { "klasser": ["10a"], "laerere": ["l1"] },
        { "klasser": ["10b"], "laerere": ["l2"] }
      ] },
      { "fag": "kro", "timerPerUke": 2, "grupper": [
        { "klasser": ["10a", "10b"], "laerere": ["l1", "l2"] }
      ] }
    ]
  }],
  "rom": [{ "id": "r101", "navn": "101", "kapasitet": 30, "aktiv": true, "versjon": 1 }],
  "kalender": {
    "start": "2027-08-16", "slutt": "2028-06-16",
    "stengt": [{ "fra": "2027-10-04", "til": "2027-10-08", "arsak": "Høstferie" }]
  }
}
```

Eksempelet gir 4 + 4 mattetimer med 27 og 25 elever, og 2 kroppsøvingstimer med
52 elever og begge lærerne til stede. «Sammen» og «hver for seg» er valg i
skjermbildet. Lagret blir de til én eller flere **grupper**, så løseren bare
trenger å kjenne ett begrep: en gruppe med klasser, lærere og et timeantall.

### 3.1 Personopplysninger

Elever finnes bare som antall. Lærernes navn og timeplan er derimot
personopplysninger. Derfor:

- Navn kan erstattes med initialer. Bare det planen trenger, registreres.
- «Kan ikke» lagres som tidspunkt uten årsak, siden årsaken kan være privat.
- Lærere vises bare for innloggede. Testdata og repoet har bare oppdiktede lærere.
- Hvor lenge gamle planer beholdes, avtales med skolen før produksjon.

## 4. Arkitektur

```mermaid
flowchart LR
  B["Nettleser"] --> S["Static Web App<br/>frontend, Entra-innlogging, ruteregler"]
  S -->|"/api/*"| F["Lenket Function App<br/>HTTP-funksjoner"]
  F --> L["Blob Storage<br/>grunnlag, planer, kjøringer"]
  F -->|"ny kjøring"| Q["Kø i samme lagringskonto"]
  Q --> W["Køfunksjon: løseren"]
  W --> L
```

| Del | Valg |
|---|---|
| Frontend | HTML, CSS og JavaScript med ES-moduler i `frontend/`, uten byggsteg |
| API | Azure Functions v4, JavaScript, i `api/` |
| Innlogging | Entra ID i Static Web Apps. API-et leser `x-ms-client-principal` |
| Roller | `leser` ser planer, `planlegger` endrer og publiserer. Sjekkes i ruteregler og i API-et |
| Lagring | Blob Storage med managed identity. Azurite lokalt |
| Deploy | GitHub Actions, manuelt til `dev` og `prod`, med godkjenning for `prod` |

### Forskjeller fra skjema-swa

1. **Løseren kjører fra en kø.** Static Web Apps kutter API-kall etter
   [45 sekunder](https://learn.microsoft.com/en-us/azure/static-web-apps/apis-overview),
   og en Function App garanterer ikke at arbeid fortsetter etter at HTTP-svaret
   er sendt. API-et legger derfor en melding i køen og svarer med en gang, og
   nettsiden spør om status. `host.json` må ha `extensionBundle` for at
   køutløseren skal virke.
2. **Bare blob, ingen tabeller.** Datamengden er liten og leses samlet.
3. **Node 24 på Flex Consumption.** Node 22 har støtte til
   [30. april 2027](https://learn.microsoft.com/en-us/azure/azure-functions/supported-languages),
   og er siste versjon på Linux Consumption.

> **Må prøves i fase 0:** Microsofts side om
> [lenkede Function Apps](https://learn.microsoft.com/en-us/azure/static-web-apps/functions-bring-your-own)
> sier at alle plantyper kan brukes, men tabellen samme sted nevner ikke Flex
> Consumption. Virker det ikke, er reserven Linux Consumption med Node 22, som
> avvikles 30. september 2028.

Lenket Function App krever Static Web Apps **Standard**, som har fast månedspris
per app. Lenkede API-er virker heller ikke i de automatiske testmiljøene for pull
requests, så endringer prøves lokalt og i `dev`.

## 5. Lagring og API

```text
timeplan/                              (container)
  2027-2028/grunnlag.json              alle ressursene for skoleåret
  2027-2028/planer/{planId}.json       resultat, måltall og kopi av grunnlaget
  2027-2028/kjoringer/{id}.json        status, framdrift og eventuell feil
  2027-2028/publisert.json             hvilken plan som gjelder
```

**Ett dokument for alle ressursene** gjør at kryssjekker, for eksempel om et rom
er i bruk før det slettes, alltid ser hele bildet, og at lagringen er alt eller
ingenting. API-et endrer likevel ett element om gangen:

- Lagringen bruker blobens ETag. Har noen andre lagret imens, leser API-et på
  nytt og prøver igjen, så to som redigerer hver sin klasse ikke merker noe.
- Har noen endret **samme** element, stemmer ikke `versjon`. Da svarer API-et 409,
  og brukeren får se begge utgavene.

Blob-versjonering og myk sletting slås på, så feil kan rettes tilbake.

| Metode og rute | Gjør |
|---|---|
| `GET /api/ping` | Kjørende versjon (eneste åpne rute) |
| `GET /api/{skolear}/grunnlag` | Alle ressursene |
| `POST /api/{skolear}/{type}` | Nytt fag, ny klasse, lærer, undervisning eller nytt rom |
| `PUT` og `DELETE /api/{skolear}/{type}/{id}` | Endre eller slette ett element |
| `PUT /api/{skolear}/kalender` og `/timerutenett` | Lagre hele kalenderen eller rutenettet |
| `GET /api/{skolear}/kontroll` | Forhåndskontrollen (6.2) |
| `POST /api/{skolear}/kjoringer` | Start planlegging, svarer 202 med id |
| `GET` og `DELETE /api/{skolear}/kjoringer/{id}` | Framdrift, eller avbryt |
| `GET /api/{skolear}/planer` og `/planer/{id}` | Planer |
| `PUT /api/{skolear}/planer/{id}/timer/{timeId}` | Flytt eller lås én time |
| `POST /api/{skolear}/planer/{id}/publiser` | Gjør planen gjeldende |

## 6. Løseren

### 6.1 Regler

**Må holde.** Brytes én av dem, er planen ikke gyldig og kan ikke publiseres:

- En klasse har høyst én time om gangen.
- En lærer har høyst én time om gangen, og ingen på tidspunkter læreren ikke kan.
- Et rom har høyst én time om gangen.
- Rommet har plass til alle elevene i gruppa.
- Hvert fag får det antallet timer pr. uke som er bestilt.

**Bør holde.** Veies mot hverandre, med justerbare vekter: ingen hull midt i
klassens dag, få hull i lærernes dager, samme fag spres over uka, få rom i bruk, få tomme plasser, og helst
samme rom for samme klasse.

### 6.2 Forhåndskontroll

Kjøres mens brukeren registrerer, og gir svar som kan handles på:

- «10A har 32 timer pr. uke, men uka har bare 30.»
- «Lærer 2 er satt opp med 19 timer, men har høyst 16.»
- «10A har ingen lærer i matematikk.»
- «10A og 10B har kroppsøving sammen (52 elever). Største rom har 40 plasser.»
- «Grupper over 30 elever trenger 45 romtimer, men rommene som er store nok har 30.»

Finner kontrollen en feil, er planen umulig. Finner den ingen feil, er det ikke
et bevis på at en plan finnes. Klarer ikke løseren å lage en gyldig plan, sier
den derfor «fant ingen gyldig plan» og viser timene som ikke gikk opp, ikke «umulig».

### 6.3 Metode

1. **Tidspunkt.** Simulert avkjøling: start med en tilfeldig plan, flytt timer
   mange ganger, behold forbedringer og godta av og til en forverring for å komme
   ut av blindveier.
2. **Rom.** For hvert tidspunkt får den største gruppa det minste ledige rommet
   som er stort nok. Det gir færrest mulig tomme plasser når kapasitet er eneste
   krav. Med spesialrom (spørsmål 3) må dette byttes til en generell tilordning.
3. **Kontroll.** En egen modul regner alle reglene på nytt fra resultatet. Den
   deler ikke kode med løseren, og en plan som ikke består, lagres ikke som gyldig.

Løseren er ren JavaScript uten avhengigheter og tar tilfeldighetsfrøet som
parameter. Alternativet var Google OR-Tools, som kan bevise at en plan er umulig,
men det krever en egen Function App i Python. Det er reserven hvis ekte data
eller spesialrom gjør oppgaven for vanskelig for denne metoden.

### 6.4 Måltall for rom

| Måltall | Utregning |
|---|---|
| Rom i bruk | Antall ulike rom planen trenger, vist mot nedre grense: timer i alt delt på tidspunkter, rundet opp |
| Romsbruk | Bookede romtimer / (rom i bruk × tidspunkter) |
| Setefylling | Elever / plasser i de bookede rommene |

Antall romtimer er bestemt av undervisningen. Det planen kan påvirke, er hvor
**mange** rom timene spres på, og hvor godt gruppene **passer** i rommene. Å
komme ned på nedre grense betyr at antallet rom beviselig ikke kan bli lavere.

### 6.5 Forprøve

Kjørt med `spike/loser-spike.js` på syntetiske skoler: 30 tidspunkter i uka, 28
timer per klasse, to fag med klassene parvis sammen. Hver lærer har inntil 20
timer, og hver fjerde er deltid med inntil 16 timer og én fast fridag. Fire ulike
frø per størrelse, med lett vekt på hull i lærernes dager.

| Skole | Lærere | Kjøretid | Første gyldige plan | Rom i bruk (nedre grense) | Setefylling | Hull per lærer pr. uke |
|---|---|---|---|---|---|---|
| 9 klasser, 12 rom | 13 | 5 s | 0,5–0,7 s | 9 (8) | 70–78 % | 1,4–1,6 |
| 18 klasser, 21 rom | 26 | 5 s | 0,8–1,0 s | 17 (16) | 78–81 % | 1,5–2,0 |
| 40 klasser, 42 rom | 58 | 20 s | 5,9–8,2 s | 38–39 (36) | 81–83 % | 1,7 |

Alle tolv planene var uten regelbrudd og uten hull i klassenes dager.

- **Lærerne koster lite tid, men litt rom.** Uten lærere kom løseren helt ned på
  nedre grense (8, 16 og 36 rom). Nedre grense tar ikke hensyn til lærere, så det
  er ikke kjent om de siste rommene lar seg spare.
- **Hull for lærerne må telle med.** Uten vekt på dem ble det 5,0–5,8 per lærer i
  uka. Med lett vekt falt det til tallene over, og antall rom økte i to av tolv
  planer, med ett rom.
- **Noe dobbelt er uunngåelig.** En lærer med fast fridag og et fag på fem timer
  må ha faget to ganger én dag. Forhåndskontrollen bør si fra om dette.

Metoden holder altså, og den største skolen viser hvorfor løseren ikke bør kjøre
inne i et API-kall. **Forbehold:** Tallene er fra en utviklingsmaskin, ikke Azure,
og ekte data er vanskeligere enn syntetiske. Timer med to lærere og spesialrom er
ikke prøvd.

## 7. Fra ukeplan til kalender

Ukeplanen legges på hver åpne dato. Årsregnskapet viser per klasse og fag hvor
mange timer som faktisk blir holdt, mot timer pr. uke × antall skoleuker, slik at
et fag som alltid ligger på mandager og mister mange timer, blir synlig.

Senere kan korte uker få egne planer: uker med samme åpne dager er samme
**uketype**, og hver uketype løses én gang.

## 8. Skjermbilder

**Ressurser.** Én fane per ressurs, med tabell og redigering i raden:

```text
┌ Timeplan 2027–2028 ▾ ─────────────── Ressurser │ Kalender │ Planer ┐
│ [Fag] [Klasser] [Lærere] [Undervisning] [Rom] [Timerutenett]       │
│                                                                    │
│ Klasse   Elever   Fag                        Timer/uke   + Ny      │
│ 10A        27     Matematikk, Norsk, …        28 av 30    ✎ 🗑      │
│ 10B        25     Matematikk, Norsk, …        32 av 30 ⚠  ✎ 🗑      │
│                                                                    │
│ ⚠ 1 må rettes: 10B har 32 timer pr. uke, men uka har bare 30       │
└────────────────────────────────────────────────────────────────────┘
```

**Kalender.** Årsoversikt der man klikker eller drar for å stenge dager, med
antall skoledager per ukedag.

**Plan.** Vises per klasse, per lærer, per rom eller for hele skolen:

```text
┌ Plan «Forslag 2» (utkast) ──── Vis: [Klasse ▾] [10A ▾]   [Publiser] ┐
│ Rom i bruk 16 (nedre grense 16) │ Romsbruk 99 % │ Setefylling 76 % │
│        Man             Tir             Ons            …            │
│ 1   Matematikk 101  Norsk 101       Engelsk 204                    │
│ 2   Norsk 101 🔒    Kroppsøving S1  Matematikk 101                 │
│ Dra en time for å flytte den. Grønne ruter er gyldige.             │
└────────────────────────────────────────────────────────────────────┘
```

Låste timer blir stående når planen kjøres på nytt.

## 9. Utenfor første versjon

Automatisk fordeling av lærere på fag, elevnavn og individuelle elevvalg, fraværsføring, vikarer, og integrasjon mot
andre skolesystemer.
