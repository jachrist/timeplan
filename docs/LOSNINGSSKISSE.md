# Løsningsskisse

## 1. Kort fortalt

Brukeren registrerer fag, klasser, lærere, undervisning, rom og kalender i en nettside.
Løsningen kontrollerer at grunnlaget kan gå opp, lager en ukeplan der ingen
klasse, lærer eller noe rom er dobbeltbooket, og forbedrer den så færre rom står i bruk
og færre plasser står tomme. Ukeplanen rulles ut på datoene i kalenderen.

Arkitekturen er den samme som i `skjema-swa`: Static Web App for frontend og
innlogging, en lenket Azure Function App for API-et, og Blob Storage for data.

## 2. Avklaringer og åpne spørsmål

**Avklart med oppdragsgiver:**

- Lærere er med fra første versjon.
- Skolen fordeler selv lærere på fag og klasser før planen lages. Løseren finner
  bare tid og rom.
- Klassene har undervisning hver for seg. At flere klasser har en time sammen,
  kan registreres som unntak.
- Noen fag trenger spesialrom, og det håndteres med romtyper.

**Åpent.** Ingen av disse stopper arbeidet:

| # | Spørsmål | Standardvalg i skissen | Hvorfor det betyr noe |
|---|---|---|---|
| 1 | Hvilke **romtyper** finnes, og kan noen av dem også brukes til vanlige timer? | Gymsal, naturfagrom, kunst og håndverk og musikkrom, alle bare til egne fag | Romtyper registreres av skolen, så dette trengs bare for testdata |
| 2 | Hva skjer i **uker med fridager**? | Ukeplanen ligger fast. Timer på fridager faller bort og vises i et årsregnskap | Alternativet er egne planer for korte uker |
| 3 | Hva er **god romutnyttelse**? | Først færrest mulig rom i bruk, deretter færrest tomme plasser | Se 6.4: antall romtimer er gitt av undervisningen og kan ikke optimaliseres |

## 3. Begreper og datamodell

| Ressurs | Innhold | Regler |
|---|---|---|
| **Fag** | navn, romtype faget krever | Eget register, så «Matte» og «Matematikk» ikke blir to fag |
| **Klasse** | navn, antall elever, fag klassen skal ha | Antall > 0 |
| **Lærer** | navn eller initialer, høyeste antall timer pr. uke, tidspunkter læreren ikke kan | Ingen årsak til fravær lagres, se 3.1 |
| **Undervisning** | navn, klasser, og per fag: timer pr. uke, lærer(e) for hver klasse, eventuelt timer i en annen romtype enn fagets | Hver klasse må ha faget. Samme klasse og fag kan bare stå i én undervisning |
| **Romtype** | navn, og om typen også kan brukes til vanlige timer | «Vanlig» finnes alltid |
| **Rom** | navn, kapasitet, romtype, aktiv | Kapasitet > 0. Hvert rom har én type |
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
  "romtyper": [
    { "id": "vanlig", "navn": "Vanlig klasserom" },
    { "id": "gymsal", "navn": "Gymsal", "apenForVanlige": false }
  ],
  "fag": [
    { "id": "mat", "navn": "Matematikk", "romtype": "vanlig" },
    { "id": "kro", "navn": "Kroppsøving", "romtype": "gymsal" }
  ],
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
        { "klasser": ["10a"], "laerere": ["l1"] },
        { "klasser": ["10b"], "laerere": ["l2"] }
      ] }
    ]
  }],
  "rom": [
    { "id": "r101", "navn": "101", "kapasitet": 30, "romtype": "vanlig", "aktiv": true, "versjon": 1 },
    { "id": "s1", "navn": "Sal 1", "kapasitet": 60, "romtype": "gymsal", "aktiv": true, "versjon": 1 }
  ],
  "kalender": {
    "start": "2027-08-16", "slutt": "2028-06-16",
    "stengt": [{ "fra": "2027-10-04", "til": "2027-10-08", "arsak": "Høstferie" }]
  }
}
```

Eksempelet gir 4 mattetimer og 2 kroppsøvingstimer for hver av de to klassene.
Hver **gruppe** er klassene, lærerne og timeantallet som hører sammen i en time.
Normalt er det én klasse per gruppe. Skal klassene i en undervisning unntaksvis
ha et fag sammen, står alle i samme gruppe. Skal bare noen av dem være sammen,
står faget på to linjer, med hver sine klasser. Det samme gjelder når klassene har
ulikt antall timer.

Et fag kan deles på romtyper, for eksempel naturfag med 2 timer i vanlig klasserom
og 1 time i naturfagrom. Trenger et fag ett bestemt rom, får rommet sin egen type.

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
| Roller | `leser` ser planer, men ikke ressursene, fordi de viser når hver lærer ikke kan. `planlegger` ser og endrer alt. Sjekkes i ruteregler og i API-et |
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

> **Avklart:** Microsofts side om
> [lenkede Function Apps](https://learn.microsoft.com/en-us/azure/static-web-apps/functions-bring-your-own)
> nevner ikke Flex Consumption i tabellen sin, men det virker: API-et, køen og
> løseren har kjørt slik i `dev`.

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
| `GET` og `POST /api/skolear` | Skoleårene som finnes, eller et nytt |
| `GET /api/skolear/{skolear}/grunnlag` | Alle ressursene |
| `POST /api/skolear/{skolear}/{type}` | Nytt fag, ny klasse, lærer, undervisning, romtype eller nytt rom |
| `PUT` og `DELETE /api/skolear/{skolear}/{type}/{id}` | Endre eller slette ett element |
| `PUT /api/skolear/{skolear}/kalender` og `/timerutenett` | Lagre hele kalenderen eller rutenettet |
| `GET /api/skolear/{skolear}/kalender` | Hver dato, og antall skoledager |
| `GET /api/skolear/{skolear}/kontroll` | Forhåndskontrollen (6.2) |
| `POST /api/skolear/{skolear}/import/{type}` | Importer fra regneark, eller prøv uten å lagre |
| `POST /api/skolear/{skolear}/kjoringer` | Start planlegging, svarer 202 med id |
| `GET /api/skolear/{skolear}/kjoringer` | Alle kjøringer med måltall, nyeste først |
| `GET` og `DELETE /api/skolear/{skolear}/kjoringer/{id}` | Framdrift, eller slett kjøringen og planen |
| `POST /api/skolear/{skolear}/kjoringer/{id}/avbryt` | Stopp en kjøring |
| `GET /api/skolear/{skolear}/planer/{id}` | Planen. Har samme id som kjøringen |
| `PUT /api/skolear/{skolear}/planer/{id}/timer/{timeId}` | Flytt eller lås én time |
| `POST /api/skolear/{skolear}/planer/{id}/publiser` | Gjør planen gjeldende |
| `GET` og `DELETE /api/skolear/{skolear}/publisert` | Planen lesere får se, eller trekk den tilbake |

## 6. Løseren

### 6.1 Regler

**Må holde.** Brytes én av dem, er planen ikke gyldig og kan ikke publiseres:

- En klasse har høyst én time om gangen.
- En lærer har høyst én time om gangen, og ingen på tidspunkter læreren ikke kan.
- Et rom har høyst én time om gangen.
- Rommet har plass til alle elevene i gruppa, og er av typen timen krever.
- Hvert fag får det antallet timer pr. uke som er bestilt.

**Bør holde.** Veies mot hverandre, med justerbare vekter: ingen hull midt i
klassens dag, få hull i lærernes dager, samme fag spres over uka, få rom i bruk, få tomme plasser, og helst
samme rom for samme klasse.

### 6.2 Forhåndskontroll

Kjøres mens brukeren registrerer, og gir svar som kan handles på:

- «10A har 32 timer pr. uke, men uka har bare 30.»
- «Lærer 2 er satt opp med 19 timer, men har høyst 16.»
- «10A har ingen lærer i matematikk.»
- «10A har 34 elever. Største gymsal har 30 plasser.»
- «Fagene krever 36 timer i gymsal, men den ene gymsalen har bare 30.»
- «Grupper over 30 elever trenger 45 romtimer, men rommene som er store nok har 30.»

Finner kontrollen en feil, er planen umulig. Finner den ingen feil, er det ikke
et bevis på at en plan finnes. Klarer ikke løseren å lage en gyldig plan, sier
den derfor «fant ingen gyldig plan» og viser timene som ikke gikk opp, ikke «umulig».

### 6.3 Metode

1. **Tidspunkt.** Simulert avkjøling: start med en tilfeldig plan, flytt timer
   mange ganger, behold forbedringer og godta av og til en forverring for å komme
   ut av blindveier. Går planen ikke opp, prøves det på nytt fra en annen start,
   inntil tre ganger.
2. **Rom.** For hvert tidspunkt får timene som krever spesialrom plass først,
   deretter de vanlige. Innenfor hver del får den største gruppa det minste
   ledige rommet av riktig type som er stort nok. Sammenlignet med alle mulige
   fordelinger i 100 000 små, tilfeldige tilfeller (`spike/romfordeling-fasit.js`) ga dette alltid færrest mulig
   tomme plasser, og fant alltid plass når det fantes. **Det forutsetter at
   «åpen for vanlige timer» settes per romtype.** Settes det per enkeltrom,
   svikter metoden i noen tilfeller. Derfor ligger valget på romtypen. Til slutt
   stenges rom til færrest mulig er igjen, og klassene samles i så få vanlige rom
   som mulig. Åpne spesialrom avlaster bare når de vanlige er fulle.
3. **Kontroll.** En egen modul regner alle reglene på nytt fra resultatet. Den
   deler ikke kode med løseren, og en plan som ikke består, lagres ikke som gyldig.

Løseren regner i en egen tråd, så API-et svarer imens. Den er ren JavaScript uten avhengigheter og tar tilfeldighetsfrøet som
parameter. Alternativet var Google OR-Tools, som kan bevise at en plan er umulig,
men det krever en egen Function App i Python. Det er reserven hvis ekte data gjør oppgaven for vanskelig for denne metoden.

### 6.4 Måltall for rom

| Måltall | Utregning |
|---|---|
| Rom i bruk | Antall ulike rom planen trenger, vist mot nedre grense: for hver romtype, timer delt på tidspunkter, rundet opp. Er en type åpen for vanlige timer, regnes den sammen med dem |
| Romsbruk | Bookede romtimer / (rom i bruk × tidspunkter) |
| Setefylling | Elever / plasser i de bookede rommene |

Antall romtimer er bestemt av undervisningen. Det planen kan påvirke, er hvor
**mange** rom timene spres på, og hvor godt gruppene **passer** i rommene. Å
komme ned på nedre grense betyr at antallet rom beviselig ikke kan bli lavere.

### 6.5 Forprøve

Kjørt med `spike/loser-spike.js` på syntetiske skoler: 30 tidspunkter i uka, 28
timer per klasse, alle klasser hver for seg. Seks av timene krever gymsal,
kunstrom, musikkrom eller naturfagrom. Hver lærer har inntil 20 timer, og hver
fjerde er deltid med inntil 16 timer og én fast fridag. Fire ulike frø per
størrelse, med lett vekt på hull i lærernes dager.

| Skole | Lærere | Kjøretid | Første gyldige plan | Rom i bruk (nedre grense) | Setefylling | Hull per lærer pr. uke |
|---|---|---|---|---|---|---|
| 9 klasser, 13 rom | 14 | 5 s | 0,5–0,6 s | 11 (11) | 76–84 % | 0,6–0,9 |
| 18 klasser, 23 rom | 27 | 5 s | 0,8–1,1 s | 20 (20) | 79–83 % | 1,2–1,5 |
| 40 klasser, 45 rom | 61 | 20 s | 4,8–6,1 s | 41 (40) | 80–83 % | 1,7–2,0 |

Alle tolv planene var uten regelbrudd og uten hull i klassenes dager. Det gjelder
også den største skolen, der de tre gymsalene er i bruk 80 av 90 mulige timer.

- **Hull for lærerne må telle med.** I en tidligere kjøring, før romtypene kom
  inn, falt antall hull til omtrent en tredel da de fikk lett vekt.
- **Noe dobbelt er uunngåelig.** En lærer med fast fridag og et fag på fem timer
  må ha faget to ganger én dag. Forhåndskontrollen bør si fra om dette.

Metoden holder altså, og den største skolen viser hvorfor løseren ikke bør kjøre
inne i et API-kall. **Forbehold:** Tallene er fra en utviklingsmaskin, ikke Azure,
og ekte data er vanskeligere enn syntetiske. Tallene for den ferdige løseren, som også
har timer med to lærere og en åpen romtype, står i utviklingsplanen, 3.3.

## 7. Fra ukeplan til kalender

Ukeplanen legges på hver åpne dato. Årsregnskapet viser per klasse og fag hvor
mange timer som faktisk blir holdt, mot timer pr. uke × antall skoleuker, slik at
et fag som alltid ligger på mandager og mister mange timer, blir synlig.

Senere kan korte uker få egne planer: uker med samme åpne dager er samme
**uketype**, og hver uketype løses én gang.

## 8. Skjermbilder

**Ressurser.** Én fane per ressurs, med tabell. Redigering skjer i en dialog,
fordi undervisning og lærere har for mange felt til en tabellrad:

```text
┌ Timeplan 2027–2028 ▾ ─────────────── Ressurser │ Kalender │ Planer ┐
│ [Fag] [Klasser] [Lærere] [Undervisning] [Rom og romtyper]          │
│ [Timerutenett]                                                     │
│                                                                    │
│ Klasse   Elever   Fag                        Timer/uke   + Ny      │
│ 10A        27     Matematikk, Norsk, …        28 av 30    ✎ 🗑      │
│ 10B        25     Matematikk, Norsk, …        32 av 30 ⚠  ✎ 🗑      │
│                                                                    │
│ ⚠ 1 må rettes: 10B har 32 timer pr. uke, men uka har bare 30       │
└────────────────────────────────────────────────────────────────────┘
```

**Kalender.** Årsoversikt der man klikker på en dag for å stenge den, og en dialog
for perioder. Viser antall skoledager per ukedag. Nye skoleår får helligdagene
stengt; ferier og planleggingsdager legger skolen inn selv.

**Import.** Celler limt inn fra Excel, eller en CSV-fil. Rader kobles på navn, og
ingenting slettes. Er det feil i én rad, importeres ingen.

**Plan.** Vises per klasse, per lærer, per rom eller for hele skolen. Lesere ser bare den
publiserte planen, og API-et sender dem verken når lærere ikke kan, timegrenser eller
elevtall. Er ressursene endret etter at planen ble laget, ser planleggeren hva som ikke
lenger stemmer. Låsing og flytting kommer i fase 5:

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
