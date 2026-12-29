# Oppsett

## Kjøre lokalt

Krever Node 24 og [Azure Functions Core Tools](https://learn.microsoft.com/en-us/azure/azure-functions/functions-run-local) versjon 4.

På Windows installeres Core Tools med kommandoen under. Åpne et **nytt**
terminalvindu etterpå, ellers finnes ikke `func`:

```powershell
winget install Microsoft.Azure.FunctionsCoreTools
```

Første gang, fra rotmappa:

```bash
npm install --prefix api && cp api/local.settings.example.json api/local.settings.json && node scripts/bygg.js lokal
```

Deretter i tre vinduer:

```bash
npm run azurite --prefix api
```

```bash
cd api && func start
```

```bash
npx @azure/static-web-apps-cli start frontend --api-devserver-url http://localhost:7071
```

Åpne `http://localhost:4280`. Innloggingen er falsk: skriv `leser` og `planlegger`
på hver sin linje under roller.

Start emulatoren fra rotmappa, ellers finner den ikke ruteregler. Da er sidene åpne
uten innlogging. Emulatoren sender også en innlogget bruker uten rolle til
innlogging, der Azure skal vise «Du har ikke tilgang». Det må derfor prøves i Azure.

Testene kjøres med `npm test --prefix api`. De starter sin egen Azurite.
Nettlesertestene krever `npm install --prefix e2e` og `npx playwright install chromium`
første gang, og kjøres med `npm test --prefix e2e`.

## Sette opp et miljø i Azure

Gjøres én gang for `dev` og senere én gang for `prod`. Kommandoene er skrevet for
**Azure Cloud Shell (Bash)**, der alt ligger klart. Kjør dem i samme vindu, for
variablene brukes videre.

**Rettigheter:** `Owner` på ressursgruppa, eller `Contributor` pluss `User Access
Administrator`, fordi oppsettet tildeler roller. I tillegg må du kunne opprette
appregistreringer i Entra ID. Static Web Apps Standard har fast månedspris.

### 1. Hent koden og velg navn

Legg til `-b <gren>` hvis koden ikke er i `main` ennå.

```bash
git clone https://github.com/jachrist/timeplan && cd timeplan
```

```bash
MILJO=dev; RG=rg-timeplan-$MILJO; REGION=norwayeast
```

Kontroller at regionen støtter Flex Consumption. Kommandoen skal gi ett treff:

```bash
az functionapp list-flexconsumption-locations --query "[?name=='$REGION'].name" -o tsv
```

### 2. Opprett ressursene

```bash
az group create --name $RG --location $REGION -o none
```

```bash
az deployment group create --name timeplan --resource-group $RG --template-file infra/main.bicep --parameters miljo=$MILJO --query properties.provisioningState -o tsv
```

```bash
ut() { az deployment group show --name timeplan --resource-group $RG --query "properties.outputs.$1.value" -o tsv; }; SWA=$(ut swaNavn); SWA_ADRESSE=$(ut swaAdresse); API=$(ut apiNavn); API_ADRESSE=$(ut apiAdresse); echo "$SWA $SWA_ADRESSE $API $API_ADRESSE"
```

**Her avklares om Flex Consumption kan lenkes.** Feiler opprettelsen på
`linkedBackends`, er svaret nei, og reserveløsningen i
[løsningsskissen](LOSNINGSSKISSE.md#4-arkitektur) må tas i bruk. Ta vare på
feilmeldingen.

### 3. Registrer innloggingen

```bash
APPID=$(az ad app create --display-name "Timeplan ($MILJO)" --sign-in-audience AzureADMyOrg --enable-id-token-issuance true --web-redirect-uris "$SWA_ADRESSE/.auth/login/aad/callback" --app-roles @infra/approller.json --query appId -o tsv); az ad sp create --id $APPID -o none; echo $APPID
```

Hemmeligheten går rett inn i Static Web App-en og vises ikke. Den varer i ett år:

```bash
az staticwebapp appsettings set --name $SWA --resource-group $RG --setting-names AAD_CLIENT_ID=$APPID AAD_CLIENT_SECRET=$(az ad app credential reset --id $APPID --display-name swa --years 1 --query password -o tsv) -o none
```

Gi brukere roller i Azure-portalen: **Entra ID → Enterprise applications →
Timeplan → Users and groups → Add user/group**. Velg `Leser` eller `Planlegger`.
Gi deg selv `Planlegger`. Rollen gjelder fra neste innlogging.

### 4. Gi GitHub lov til å rulle ut

GitHub logger inn uten lagret hemmelighet, og bare fra dette miljøet i dette repoet:
Tallene i `subject` er GitHubs faste id-er for eieren og repoet. Stopper
utrullingen med `AADSTS700213`, står den riktige verdien i feilmeldingen.

```bash
GHID=$(az ad app create --display-name "Timeplan utrulling ($MILJO)" --query appId -o tsv); az ad sp create --id $GHID -o none; az ad app federated-credential create --id $GHID -o none --parameters "{\"name\":\"github-$MILJO\",\"issuer\":\"https://token.actions.githubusercontent.com\",\"subject\":\"repo:jachrist@66685668/timeplan@1516833727:environment:$MILJO\",\"audiences\":[\"api://AzureADTokenExchange\"]}"
```

```bash
az role assignment create --assignee $GHID --role "Website Contributor" --scope $(az group show --name $RG --query id -o tsv) -o none
```

### 5. Fyll inn GitHub-miljøet

Opprett miljøet under **Settings → Environments** med navnet `dev` eller `prod`.
Krev godkjenning for `prod`. Denne kommandoen skriver ut variablene:

```bash
echo "AZURE_CLIENT_ID=$GHID"; echo "AZURE_TENANT_ID=$(az account show --query tenantId -o tsv)"; echo "AAD_TENANT_ID=$(az account show --query tenantId -o tsv)"; echo "AZURE_SUBSCRIPTION_ID=$(az account show --query id -o tsv)"; echo "API_NAVN=$API"; echo "SWA_ADRESSE=$SWA_ADRESSE"; echo "API_ADRESSE=$API_ADRESSE"
```

Legg dem inn som **variables**. Legg inn resultatet av neste kommando som
**secret** med navnet `SWA_TOKEN`:

```bash
az staticwebapp secrets list --name $SWA --resource-group $RG --query properties.apiKey -o tsv
```

### 6. Rull ut

Kjør **Actions → Deploy → Run workflow**. GitHub viser arbeidsflyten først når
den ligger i repoets standardgren. Utrullingen avsluttes med en kontroll av
at riktig versjon svarer, og at alt annet er stengt uten innlogging.

## Kontrolliste for fase 0

| Krav | Slik sjekkes det |
|---|---|
| Riktig commit gjennom Static Web App-en | Siste steg i Deploy er grønt |
| Direkte kall til Function App-en avvises | Samme steg |
| Innlogging og roller virker | Siden Status viser navnet ditt og rollen `planlegger` |
| Uten rolle er alt stengt | En bruker uten rolle får siden «Du har ikke tilgang» |
| Managed identity og kø virker | **Prøv lager og kø** på siden Status svarer «Lager og kø virker» |
| Flex Consumption kan lenkes | Trinn 2 gikk gjennom, og punktene over er grønne |

## Når noe er galt

- **500 på alle `/api/*`-kall, også `/api/ping`:** Koblingen mellom Static Web
  App og Function App kan ha falt ut. Kjør `az staticwebapp backends unlink` og
  deretter trinn 2 på nytt.
- **Innlogget, men ingen roller:** Kontroller rollen i Enterprise applications og
  logg ut og inn. Function App-en logger hvor mange claims hver innlogging ga.
- **Skal miljøet slettes,** kjør `unlink` før ressursene slettes.
