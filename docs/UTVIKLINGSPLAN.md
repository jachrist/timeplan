# Utviklings- og testplan

Bygger på [løsningsskissen](LOSNINGSSKISSE.md). Hver fase ender med noe som kan
prøves, og er ferdig når akseptansekravene er oppfylt i `dev`.

## 1. Faser

| Fase | Leverer | Ferdig når |
|---|---|---|
| **0. Grunnmur** | Repostruktur, CI, ressurser i Azure, deploy, innlogging, `/api/ping` | `/api/ping` viser riktig commit gjennom Static Web App-en. Et direkte kall til Function App-en avvises. API-et leser og skriver en blob med managed identity. En kømelding blir behandlet. **Flex Consumption som lenket backend er bekreftet, eller reserven valgt** |
| **1. Ressurser** | Registrere og redigere fag, klasser, lærere, undervisning, romtyper, rom og timerutenett | Alt kan opprettes, endres og slettes. Ugyldige verdier avvises med forklaring. To samtidige brukere mister ikke hverandres endringer |
| **2. Kalender og kontroll** | Årskalender, forhåndskontroll, import fra regneark (CSV) | Skoledager stemmer med en håndtelt kalender. Hver regel i forhåndskontrollen har et eksempel som utløser den |
| **3. Løser** | Løser, uavhengig kontrollmodul, kjøring via kø, framdrift og avbryt | Kravene i 3.3 er oppfylt, **målt i Azure** |
| **4. Planvisning** | Visning per klasse, lærer, rom og skole, måltall, sammenligning av planer, publisering | En leser finner planen til en klasse og en lærer. En plan med regelbrudd kan ikke publiseres |
| **5. Manuell justering** | Flytte og låse timer, kjøre på nytt rundt låste timer | Flytting som bryter en regel avvises med grunn. Låste timer står urørt |
| **6. Utrulling på år** | Plan per dato, årsregnskap, utskrift og eksport (CSV, iCal) | Ingen timer på stengte dager. Årsregnskapet stemmer med en håndregnet uke |
| **7. Produksjon** | `prod`, gjenoppretting, brukerveiledning, prøve med ekte data | En slettet blob er gjenopprettet i en øvelse. En ekte skole har fått en plan den kan bruke |

Fase 0 kommer først fordi den avklarer plattformrisikoen. Fase 3 trenger bare
datamodellen fra fase 1, og kan derfor utvikles parallelt med fase 2.

**Første brukbare versjon er fase 0–4**, med lærere og
spesialrom. Senere, etter behov: egne planer for korte uker.

## 2. Repostruktur

```text
frontend/            sider, js/ med ES-moduler, test/
api/src/functions/   én fil per ressurs, tynne: les, kall lib, svar
api/src/lib/         grunnlag, validering, kontroll, kalender, blob, auth
api/src/lib/loser/   oppgave, los, rom, maaltall, plankontroll, traad
api/test/            enhets- og API-tester
api/src/lib/testskole.js   oppdiktede skoler: liten, middels, stor
e2e/                 nettlesertester
.github/workflows/   ci.yml, deploy.yml
```

Løseren leser ikke lagring eller miljøvariabler. Den tar et grunnlag inn og gir
en plan ut, og kan derfor testes og måles uten Azure.

## 3. Test

### 3.1 Nivåer

| Nivå | Hva | Når |
|---|---|---|
| Enhet | Validering, kalender, forhåndskontroll, romfordeling, måltall | Hver endring, uten nettverk eller Azure |
| Løser | Se 3.2 | Korte på hver endring, ytelse manuelt og før utrulling |
| API | Handlerne mot Azurite: lagring, ETag-konflikt, 409, roller | Hver pull request |
| Ende til ende | Playwright: registrer, planlegg, flytt, publiser | Hver pull request |
| Røyktest | `/api/ping` med riktig commit, innlogging, én liten kjøring | Etter hver utrulling |

### 3.2 Løseren

Resultatet er tilfeldig styrt, så testene sjekker egenskaper, ikke en bestemt plan:

- **Kontrollmodulen testes først**, med håndlagde planer som bryter nøyaktig én
  regel hver, også dobbeltbooket lærer, time på lærerens
  fridag og time i feil romtype. Alle de andre løsertestene hviler på den.
- **Egenskaper:** Mange tilfeldige små skoler løses, og hver plan må bestå
  kontrollmodulen og ha riktig antall timer.
- **Fasit:** For svært små skoler prøves alle mulige planer. Finnes det en
  gyldig, skal løseren finne den. Forhåndskontrollen skal aldri avvise en skole
  som har en løsning.
- **Romfordeling:** Sammenlignes med alle mulige fordelinger for få rom, med
  og uten romtyper som er åpne for vanlige timer.
- **Gjentakbarhet:** Samme frø og samme antall trekk gir samme plan. Testene
  stopper derfor på antall trekk, ikke på tid.
- **Umulige skoler** gir riktig forklaring, ikke en evig kjøring.

### 3.3 Akseptansekrav for løseren

Målt i Azure på testskolene med lærere og spesialrom, fem frø hver. Alle fem må bestå:

| Skole | Gyldig plan innen | Rom i bruk etter full kjøring |
|---|---|---|
| Liten (9 klasser) | 10 s | Høyst 1 over nedre grense |
| Middels (18 klasser) | 30 s | Høyst 1 over nedre grense |
| Stor (40 klasser) | 2 min | Høyst 2 over nedre grense |

Kravene er romslige sammenlignet med forprøven, fordi Azure er tregere enn
utviklingsmaskinen. De justeres etter første måling.

**Slik måles det i Azure:** Opprett et skoleår i `dev` for hver størrelse, og velg
den oppdiktede skolen under «Fyll med». Lag fem planer med «Vanlig» regnetid.
Hver kjøring får sitt eget frø. Siden Planer viser rom i bruk, nedre grense og
hvor lang tid det tok før planen var gyldig.

**Målt i Azure** (`dev`, 29. desember 2026), fem kjøringer med «Vanlig» regnetid:

| Skole | Gyldig plan etter | Rom i bruk (nedre grense) | Krav |
|---|---|---|---|
| Stor | 8,2–9,5 s | 40 (39) i alle fem | Oppfylt |
| Middels og liten | Ikke målt ennå | | |

**Målt lokalt** med `node scripts/maal-loser.js`, fem frø og «Kort» regnetid. Dette er
en utviklingsmaskin:

| Skole | Regnetid | Gyldig plan etter | Rom i bruk (nedre grense) |
|---|---|---|---|
| Liten | 5 s | 0,2–0,5 s | 10 (10) i alle fem |
| Middels | 11 s | 1,3–1,6 s | 19 (19) i alle fem |
| Stor | 22 s | 3,4–4,1 s | 40 (39) i fire, 41 i én |

Skoler uten en eneste ledig time, der klasser, rom og lærere er opptatt i hvert
tidspunkt de kan, ble også løst: 15 til 30 klasser på under 7 sekunder.

### 3.4 Tilgang og feil

- Uten innlogging: 401 på alt unntatt `/api/ping`. `leser` får 403 på alle
  ruter som endrer noe. En test går gjennom alle registrerte ruter, så en ny rute
  uten rollesjekk stopper bygget.
- Lærernavn er aldri med i logger eller feilmeldinger til uinnloggede.
- Stopper en kjøring midt i, blir den merket som feilet med årsak, og nettsiden
  slutter å vente. Samme kømelding levert to ganger gir ikke to planer.
- Hver ny regel prøves ved å ødelegge den med vilje og se at testen blir rød.

## 4. Risiko

| Risiko | Tiltak |
|---|---|
| Mange lærere med få ledige tidspunkter gjør planen umulig | Forhåndskontrollen regner per lærer, og løseren viser hvilke timer som ikke gikk opp |
| Flex Consumption virker ikke lenket | Avklart: virker i `dev` |
| Ekte data er vanskeligere enn testdata | Få inn data fra en ekte skole til fase 3, ikke fase 7, med lærernavnene byttet ut |
| Løseren er for treg i Azure | Kjører fra kø og kan få mer tid. Neste steg er OR-Tools i egen Function App |
| Brukerne stoler ikke på planen | Vis måltall og begrunnelser, og la dem flytte og låse timer |

## 5. Trengs for å starte fase 0

1. Ingen flere faglige svar. De åpne spørsmålene i skissen har standardvalg.
2. Azure-abonnement og ressursgruppe, og hvem som skal kunne logge inn.
3. Rettigheter til å opprette Static Web App (Standard), Function App,
   lagringskonto, managed identity og rolletildelinger.
