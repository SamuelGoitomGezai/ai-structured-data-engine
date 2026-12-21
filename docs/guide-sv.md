# AI Structured Data Engine

Första praktiska övningen i AI Engineering-planen: bygg en tydlig gräns mellan ostrukturerad eller opålitlig modell-output och resten av applikationen.

## Använd den lokala appen Forma

På den här Mac-datorn kan du dubbelklicka på **Starta Forma.command** i projektmappen. Öppna sedan **http://127.0.0.1:3210** i webbläsaren. Du kan också starta appen med `npm run app`.

1. Välj **Demo** för fem förberedda exempel, eller **Lokal AI** för egen text.
2. Skriv en affärsidé med bransch, land, budget och valuta. Klicka på **Analysera texten**.
3. Läs resultatet. Ett ostött budgetbelopp stoppas; en omappad bransch markeras för granskning.
4. Använd **Kopiera JSON** eller **Ladda ner rapport** för att spara hela körningen. Webbläsaren kan be om tillstånd för nedladdningen.

Appen startar enbart på datorns loopback-adress. När den projektlokala Ollama-installationen redan finns försöker startkommandot även starta den. Det installerar eller hämtar ingenting. Lokal AI använder exakt `qwen2.5:1.5b`; knappen **Kontrollera anslutning** visar om modellen är tillgänglig. På en ny klon utan modell fungerar demot; lokal AI förutsätter separat installation enligt avsnittet längre ner.

Demot spelar uttryckligen upp fasta svar och kan därför bara analysera de fem exempeltexterna. Både demo och lokal AI använder samma motor med obligatorisk budgetkontroll. Branschmappningen är valbar, och en väntande granskning visas även när svarets struktur är giltig. Ändrar du text eller inställningar rensas det tidigare resultatet så att du inte råkar spara en rapport för fel inmatning. Appen lagrar ingen historik på servern och anropar inga externa API-tjänster.

Vid en ny installation: kör `npm ci` först. För att prova den byggda versionen kör du `npm run build` och därefter `npm run app:built`. Bygget kopierar också gränssnittets filer till `dist/web/`. Avsluta appen med Ctrl+C i startfönstret; en modelltjänst som appen själv startat avslutas samtidigt. En redan pågående modelltjänst lämnas igång.

## Vad som finns i denna första version

- TypeScript med strikt typkontroll.
- Zod-schema för `industry`, `country`, `budget` och `currency`.
- JSON-parsning och validering med `safeParse`.
- Tester för giltig data, fel datatyp, extra fält, trasig JSON och ogiltig valuta.
- Ett `Extractor`-interface för att kunna byta leverantör utan att ändra valideringen.
- En lokal mock och en motor som hanterar tom text, leverantörsfel och felaktig output.
- En körbar offline-demo: text → mock → JSON-parsning → Zod → typad data.
- Textfiler, standard input, validering av sparad JSON och batchkörning.
- Egna inspelade svar och utvärderingsfall via validerade JSON-filer.
- JSON-rapporter och export av kontraktet som JSON Schema.
- Tidsgräns, storleksgränser och tester av kommandoradsverktyget.
- Valbar Ollama-adapter för en redan installerad lokal modell, samt diagnoskommando.
- Valbar, spårbar branschnormalisering med separat redovisning av modellens råa resultat.
- Granskningssammanfattning för batchar/utvärdering och en valbar statuskod för väntande branschgranskning.
- Fältspecifika utvärderingsavvikelser och körningsmetadata med kontrollsummor för indata och konfiguration.
- Automatisk kontroll av budgetens numeriska stöd i texten vid Ollama-extraktion, med textutdrag och regelversion.
- Kort svensk resultatöversikt med `--summary` och valfri fullständig JSON-rapport med `--output`.
- En lokal webbarbetsyta med demo, egen text via lokal AI, granskningsbesked och nedladdningsbara rapporter.

Standardläget kör lokala inspelade svar och använder inget nätverk. En Ollama-adapter kan väljas uttryckligen för en redan installerad modell på samma dator. Inga betalda API-tjänster, API-nycklar, molnmodeller eller automatiska modellnedladdningar används.

## Kom igång

```bash
npm ci
npm run check
npm start
npm run evaluate
```

Verifierad med Node.js 24. Använd en aktuell Node.js-version som stöds av utvecklingsberoendena. `npm ci` använder de låsta versionerna i `package-lock.json`. `npm run check` kör typkontroll, tester och bygge. Förväntat resultat: **275 tester passerar**. Testerna använder simulerade modellsvar och kräver ingen modell eller modelltjänst. Webbtester startar en tillfällig server enbart på loopback.

`npm start` kör den här förberedda exempeltexten:

> Jag vill starta ett klädföretag i Sverige med en budget på 50 000 kr.

Mocken har fasta svar för tre exempel i `src/examples.ts`: klädföretag i Sverige, kafé i Norge och mjukvaruföretag i Tyskland med nollbudget. Inledande och avslutande blanksteg ignoreras. Den är ingen AI-modell och tolkar inte godtycklig text. Okänd text ger `extraction_failed`, tom text ger `empty_input`, och ogiltig leverantörsoutput ger `invalid_output`. Misslyckade körningar avslutas med statuskod 1.

Prova kaféexemplet:

```bash
npm start -- "Jag vill öppna ett kafé i Norge med en budget på 120 000 NOK."
```

Prova ett fel utan API-kostnad:

```bash
npm start -- "En annan affärsidé"
```

Motorn tar emot en valfri `Extractor`. Tester kan därför simulera både bra svar, trasig JSON, felaktiga fält och leverantörsfel. Ett svar släpps bara igenom när Zod har godkänt det. Valideringen kontrollerar struktur och regler, inte om uppgifterna är sanna eller om valutakoden finns i ett valutaregister.

Obligatoriska textfält avvisar även kända platshållare för saknade fakta, exempelvis textsträngarna `null`, `unknown` och `N/A`. Det förhindrar att en modell fyller ett saknat land med strängen `null` och ändå passerar valideringen. Regeln är ingen fullständig kontroll av länder eller branscher och representeras inte i det exporterade JSON-schemat; den körs i Zod efter genereringen.

## Filer och flera förfrågningar

```bash
npm start -- --help
npm start -- --list
npm start -- --file examples/input.txt
npm start -- --stdin < examples/input.txt
npm start -- --json-file examples/response.json
npm start -- --batch examples/batch.json
```

Välj ett inmatningssätt per kommando. Vanlig text som argument fungerar fortfarande. Om texten börjar med `-`, använd `npm start -- -- "-din text"` så att den inte tolkas som en flagga. `--json-file` kontrollerar ett befintligt JSON-svar utan att anropa någon extraktor.

En batchfil är en lista med objekt som har `id` och `text`, se `examples/batch.json`. Varje rad får ett eget resultat. Batchen fortsätter när en enskild text misslyckas och rapporterar `total`, `succeeded` och `failed`.

Ett fel i själva kommandot eller filformatet skrivs som JSON till standard error med statuskod 2. Ett korrekt körbart kommando vars data underkänns ger statuskod 1. Godkända körningar ger 0. Med den valbara flaggan `--fail-on-review` kan giltig data som kräver branschgranskning ge statuskod 3. Saknade filer, dubbla ID:n, okända flaggor och motstridiga inmatningssätt är kommandofel.

## Egna inspelade svar

```bash
npm start -- --responses examples/responses.json "Jag vill öppna en bokhandel i Danmark med 80000 DKK i budget."
npm run evaluate -- --cases examples/cases.json --responses examples/responses.json
```

En svarsfil innehåller objekt med `text` och `output`. `output` är en sträng som återspelas exakt, inklusive avsiktligt felaktig JSON när du vill testa valideringen. Tomma eller dubbla texter avvisas. Den egna svarsfilen ersätter de inbyggda exemplen. Den anropar ingen modell och gör ingen faktisk textextraktion.

`examples/cases.json` visar lyckad extraktion samt felaktig JSON, fel budgettyp, okänd och tom text. Med `examples/responses.json` ska alla fem fall godkännas. Utan den svarsfilen ska tre fall underkännas, eftersom mocken saknar svaren. Det visar att utvärderingen kan upptäcka avvikelser.

## Rapporter och JSON Schema

```bash
mkdir -p reports
npm run evaluate -- --cases examples/cases.json --responses examples/responses.json --output reports/evaluation.json
npm start -- --batch examples/batch.json --output reports/batch.json
npm start -- --schema --output reports/structured-data.schema.json
```

Rapporten skrivs även till standard output. `--output` kräver en ny fil i en befintlig katalog: befintliga filer skrivs aldrig över. Välj ett nytt namn för nästa körning. Det gäller även om resultatet underkänns; en felrapport kan sparas för felsökning. Katalogerna `reports/`, `outputs/` och `work/` är ignorerade av Git.

JSON Schema skapas direkt från Zod-kontraktet och kan senare användas vid integration med en leverantör som stöder strukturerad output. Exporten aktiverar inget API. Efter ett leverantörssvar ska Zod-valideringen fortfarande köras.

### Kort resultat i terminalen

Lägg till `--summary` för en svensk översikt av en extraktion, JSON-validering, batch eller utvärdering:

```bash
npm start -- --summary
npm run evaluate -- --cases examples/budget-evidence-cases.json --responses examples/budget-evidence-responses.json --verify-budget --summary
npm run evaluate -- --cases examples/review-cases.json --responses examples/review-responses.json --normalize-industry --fail-on-review --summary --output reports/review-summary.json
```

Översikten visar antal matchande fall, avvikelser och branschernas granskningsbehov. Utvärderingen räknar ett avvisat svar som matchande när det är det förväntade resultatet. Med normalisering visas även resultatet före branschmappningen, efter eventuella budgetkontroller. Det är ingen garanti för modellens faktakorrekthet.

`--output` sparar fortfarande hela JSON-rapporten med samtliga resultat, avvikelser och körningsmetadata. Utan `--summary` skrivs JSON även i terminalen som tidigare. Sammanfattningen begränsar långa värden och visar högst tio avvikande fall respektive gransknings-ID:n; använd `--output` för fullständiga detaljer. Statuskoderna 0, 1, 2 och 3 gäller även i sammanfattningsläget. Informationskommandona `--list`, `--schema`, `--taxonomy` och `--diagnose` använder sina vanliga JSON-format och kan inte kombineras med `--summary`.

### Förstå en avvikelse

Varje utvärderingsfall har `differences` för det valda jämförelseläget och `rawDifferences` för de råa, validerade värdena. En tom lista betyder att jämförelsen godkändes. En avvikelse visar sökväg, förväntat värde och faktiskt värde:

```json
{ "path": "data.country", "expected": "Sweden", "actual": "Norway" }
```

Fel status visas vid `ok`, fel felkod vid `code`. Förväntade fel jämförs på felkod, inte på felmeddelandets formulering. Med branschnormalisering kan `differences` vara tom medan `rawDifferences` visar exempelvis `Clothing` i stället för `Fashion`. Båda resultaten finns kvar i rapporten.

### Jämföra två körningar

Kommandona för extraktion, batch, JSON-validering och utvärdering lägger till objektet `run`, även vid underkända data och väntande granskning. Det innehåller rapportversion, operation, UTC-tider, uppmätt körtid och följande uppgifter:

- `provider`: mock, inspelade svar, Ollama eller enbart validering. Ollama anger det **begärda** modellnamnet, genereringsinställningarna samt SHA-256 för systemprompten och genereringens JSON-schema. Mock och inspelade svar anger i stället svarsuppsättningens kontrollsumma.
- `configuration`: tidsgräns, normaliseringsval, ordlisteversion när normalisering används och granskningsflaggan. `verifyBudgetEvidence` visar om budgetkontrollen är aktiverad och `budgetEvidenceVersion` anger då regelversionen. Enbart JSON-validering har ingen tidsgräns för modellgenerering och ingen källtextkontroll.
- `input`: indatatyp, algoritmnamn och SHA-256. Körningsmetadata upprepar inte inmatningstexten eller filnamnet; själva rapportens resultat kan fortfarande innehålla känsliga uppgifter.

`sha256-canonical-json-v1` sorterar objektnycklar och bevarar arrayordning. För batchar och utvärderingsfall beräknas kontrollsumman efter filvalideringen: mellanslag och nyckelordning i JSON-filen påverkar den inte. Ändrade referensvärden, ID:n eller ordningen på fall ger en annan kontrollsumma. Textindata och innehållet i `--json-file` behandlas däremot som exakta strängar, inklusive blanksteg, och JSON-kodas före kontrollsumman. Inspelade `output`-strängar bevaras också exakt.

Jämför både indata, leverantör och inställningar när två rapporter jämförs. Kontrollsummorna är hjälp för felsökning, ingen signatur eller garanti för identiska modellsvar. Modellnamnet bevisar inte att generering skedde: tom indata kan stoppas före modellanropet. Modellvikternas version, Ollama-version och källkodens commit registreras ännu inte. Körtiden avser arbetet från att körningsmetadata skapats tills resultatet är klart, inklusive kontroller och eventuell modellförberedelse; filinläsning före körningen och rapportsparning efteråt ingår inte.

Informationskommandona `--list`, `--schema`, `--taxonomy`, `--diagnose` och `--help` har ingen `run`. Biblioteksfunktionerna för motor, batch och utvärdering behåller sina egna resultatformat; körningsmetadata läggs till av kommandoradsverktyget.

Verifiering av rapporterna: återspelningen av `industry-normalization-responses.json` mot de fem utökade fallen ger 3/5 rått och 5/5 med normalisering. Båda körningarna har samma indatakontrollsumma; normaliseringens inställning skiljer dem åt, och de två råa branschavvikelserna finns kvar. En ny riktig Qwen-körning gav dessutom `Restaurant`, statuskod 3 och komplett körningsmetadata efter att den lokala tjänsten startats. Ett föregående försök med avstängd tjänst gav `extraction_failed`, statuskod 1 och samma begärda modellkonfiguration. Det visar varför metadata om begärda inställningar måste läsas tillsammans med själva resultatet.

## Branschnormalisering med bevarat original

Normalisering är ett separat, valbart steg efter Zod-valideringen. Standardläget behåller fortfarande modellens etikett. Aktivera normalisering med `--normalize-industry`:

```bash
npm start -- --taxonomy
npm start -- --json-file examples/response.json --normalize-industry
npm run local:extract -- --normalize-industry "Jag vill starta ett klädföretag i Sverige med en budget på 50 000 kr."
npm run local:evaluate -- --normalize-industry
npm run evaluate -- --provider ollama --model qwen2.5:1.5b --cases examples/local-model-holdout-cases.json --normalize-industry
```

Flaggan fungerar för text, filer, standard input, batchar, sparad JSON och utvärdering. Den ändrar endast branschen enligt projektets lilla, uttryckliga ordlista `learning-v1`. Detta är projektregler för övningen, inte en officiell branschklassificering.

| Kanoniskt värde | Exempel på tillåtna alias |
| --- | --- |
| Fashion | clothing, apparel, kläder, klädföretag |
| Cafe | café, kafé, coffee shop |
| Software | mjukvara, mjukvaruföretag |
| Bakery | bakery, bageri |
| Consulting | consultancy, konsultverksamhet |
| Bookstore | bookshop, bokhandel |

Uppslagningen ignorerar skiftläge, normaliserar Unicode med NFKC och slår ihop blanksteg. Bara hela alias matchas. Exempelvis blir `bakery` → `Bakery` och `Clothing` → `Fashion`, medan `Retail`, `restaurant` och `Cafeteria` lämnas oförändrade. Att automatiskt ändra `restaurant` till `Cafe` skulle dölja en för bred modellklassificering.

Ett lyckat normaliserat resultat innehåller:

- `data`: data efter den valda branschregeln.
- `rawData`: validerad data före branschnormalisering. Zods vanliga trimning har redan skett.
- `rawOutput`: den exakta JSON-texten från extraktorn, eller originalfilens text vid `--json-file`.
- `normalization`: ordlistans version, rå etikett, kanonisk etikett och status `canonical`, `normalized` eller `unmapped`.

`normalization.reviewRequired` är `true` när etiketten inte finns i ordlistan. Detta är en signal att granska branschmappningen. `false` betyder endast att en känd regel matchade; det är ingen garanti för att modellens bransch, land eller övriga fakta är rätt. Ett omappat men schema-giltigt svar har fortfarande `ok: true` och normalt statuskod 0. Använd `--fail-on-review` för statuskod 3 i detta fall. Normalisering räddar aldrig ogiltig JSON eller saknade fakta.

Utvärderingen anger `comparison: raw` eller `normalized-industry`. `passed`/`failed` avser det valda läget, medan `rawPassed`/`rawFailed` jämför motorns resultat före branschnormalisering med samma referens. Budgetkontrollen, när den är aktiverad, sker före båda jämförelserna. Därför mäter dessa räknare hela den kontrollerade kedjan, inte enbart modellens förmåga. Vid underkänd budgetkontroll finns modellens ursprungliga gissning kvar i `rawOutput`. Varje fall visar också sin råa träff. Land, budget och valuta jämförs fortfarande exakt och ändras aldrig av normaliseringen.

Vid den senaste riktiga körningen av de fem utökade fallen var råresultatet **4/5** och resultatet efter normalisering **5/5** för samma modellsvar. Modellens råa resultat har varierat mellan körningar. Det är en observerad förbättring genom deklarerade projektregler, inte bevis för bättre modellförmåga eller generell kvalitet. Referensvärdena och modellprompten ändrades inte i detta steg.

Utan en modell kan de tidigare observerade fältavvikelserna återspelas reproducerbart:

```bash
npm run evaluate -- --cases examples/local-model-holdout-cases.json --responses examples/industry-normalization-responses.json --normalize-industry
```

Den inspelade regressionsfilen återger observerade fältvärden i rekonstruerade JSON-svar. Den ger rått **3/5** och normaliserat **5/5**. Tester verifierar separat att fel land/budget/valuta och för breda branscher fortfarande underkänns.

## Granskning före nästa automatiska steg

Batchar och utvärderingsrapporter har en separat `review`-sammanfattning. Med normalisering anger den hur många lyckade datasvar som har en känd branschmappning och vilka ID:n som behöver granskas. Utan normalisering visas uttryckligen `checked: false`, `required: null` och `ready: null`: okontrollerade svar räknas inte som färdiggranskade.

```bash
# Tre giltiga datasvar: två kända mappningar och en okänd etikett.
npm start -- --batch examples/review-batch.json --responses examples/review-responses.json --normalize-industry

# Samma fullständiga rapport, men statuskod 3 för att stoppa nästa automatiska steg.
npm start -- --batch examples/review-batch.json --responses examples/review-responses.json --normalize-industry --fail-on-review

# Referensvärdena matchar 3/3, men en etikett kräver ändå granskning: statuskod 3.
npm run evaluate -- --cases examples/review-cases.json --responses examples/review-responses.json --normalize-industry --fail-on-review
```

Exemplets batchrapport visar:

```json
{
  "total": 3,
  "succeeded": 3,
  "failed": 0,
  "review": { "checked": true, "required": 1, "ready": 2, "ids": ["review"] }
}
```

`succeeded` räknar schema-giltiga datasvar. `review.ready` räknar bara lyckade svar med en känd branschmappning, inte bevisat korrekta fakta. `review.required` räknar omappade svar; oväntat saknad normaliseringsmetadata kräver också granskning när kontrollen är aktiverad. Valideringsfel räknas separat som fel, inte som godkända granskningsposter. I en utvärdering kan förväntade valideringsfel ge godkända testfall utan att vara data som går vidare. Därför summerar `ready` och `required` till antalet faktiska lyckade datasvar, inte alltid till antalet utvärderingsfall.

`--fail-on-review` kräver `--normalize-industry` och fungerar även för enstaka text, filer och `--json-file`. Den ändrar inte innehållet, godkänner inget åt användaren och avbryter inte en batch vid första granskningsposten. Alla poster behandlas och rapporten sparas först, sedan väljs statuskoden:

| Kod | Betydelse och prioritet |
| --- | --- |
| 2 | Kommandofel eller filfel, inklusive misslyckad rapportsparning. |
| 1 | Ogiltig data eller felaktiga utvärderingsresultat, även om granskning också behövs. |
| 3 | Inga data-/utvärderingsfel, men branschgranskning återstår och flaggan är aktiverad. |
| 0 | Körningen godkänd enligt valda kontroller. Utan flaggan kan granskning fortfarande återstå. |

Ett enstaka resultat kan alltså ha `ok: true` och ändå ge statuskod 3: strukturen är giltig men mappningen behöver granskas. Konsumenten måste respektera statuskoden för att ett efterföljande automatiskt steg ska stoppas. Rapporter sparas med `--output` även när statuskoden blir 1 eller 3. Arbetsflödet ersätter inte kontroll av modellens faktakorrekthet och gör ingen faktisk mänsklig granskning.

En riktig Qwen2.5 1.5B-körning med texten `Industry: Restaurant. Country: Norway. Budget: 120000 NOK.` gav ett schema-giltigt svar med `Restaurant` kvar, `reviewRequired: true` och statuskod 3 när stoppflaggan var aktiverad. Därmed verifierades även kontrollen genom den riktiga lokala adaptern, inte bara genom inspelade svar.

## Gränser och felkoder

| Kod | Betydelse |
| --- | --- |
| `empty_input` | Texten är tom efter trimning. |
| `input_too_large` | Rå indata överskrider 10 000 JavaScript-teckenenheter. |
| `extraction_failed` | Leverantören misslyckades eller inspelat svar saknas. |
| `extraction_timeout` | Leverantören svarade inte inom tidsgränsen. |
| `output_too_large` | Leverantörssvaret överskrider 100 000 teckenenheter. |
| `invalid_output` | Svaret är inte giltig JSON eller följer inte Zod-kontraktet. |
| `cli_error` | Fel argument, fil eller rapportdestination. |

Filer och standard input är begränsade till 2 000 000 byte. Batchar, svarslistor och utvärderingsdataset får innehålla 1–1 000 poster, med unika ID:n eller svarstexter. Använd vanliga filer som indata.

`runEngine(text, extractor, { timeoutMs: 5000 })` har fem sekunders standardgräns. Giltiga tidsgränser är heltal mellan 1 och 60 000 millisekunder. Motorn skickar en `AbortSignal` till extraktorn och returnerar timeout även om extraktorn ignorerar signalen. Ollama-adaptern vidarebefordrar signalen till HTTP-anropet. Batchar körs sekventiellt; tidsgränsen gäller per post. Kommandoraden stöder `--timeout-ms` och väljer 60 sekunder som standard för Ollama, fem för mock/inspelade svar.

Projektet har ingen egen HTTP-server, användarhantering, databas eller betald AI-leverantör. Riktig lokal modellkvalitet måste verifieras separat från testerna med simulerade svar.

## Lokal AI med Ollama

I den ursprungliga utvecklingsmiljön installerades Ollama **0.40.19** och **qwen2.5:1.5b** den 1 december 2026 efter godkännande. Programmet finns i `work/ollama-runtime/` och modellfilerna i `work/ollama-models/`. Dessa stora filer är ignorerade av Git och följer inte med en kloning av repot. Ollama skapade också sina lokala nyckelfiler i användarens `.ollama`-mapp. Ingen global applikationsinstallation eller automatisk uppstart vid inloggning lades till.

På den dator där den lokala installationen finns används:

```bash
# Låt tjänsten köras i ett terminalfönster. Avsluta med Ctrl+C.
npm run local:serve

# Kör i ett annat terminalfönster.
npm run local:extract -- --file examples/input.txt
npm run local:evaluate
npm run evaluate -- --provider ollama --model qwen2.5:1.5b --cases examples/local-model-holdout-cases.json
```

Startskriptet sätter `OLLAMA_NO_CLOUD=1`, binder till loopback, använder projektets modellmapp och väljer uttryckligen CPU för llama.cpp. CPU-läget behövdes i utvecklingsmiljön eftersom Metal inte kunde skapa en kommandokö; enbart noll GPU-lager räckte inte. Scriptet sätter `LLAMA_ARG_DEVICE=none`, `LLAMA_ARG_N_GPU_LAYERS=0` och `LLAMA_ARG_FIT=off` för den verifierade Ollama-versionen. Dessa inställningar gäller bara processen och ändrar inga systeminställningar. Modellen får ligga kvar i minnet två minuter efter sista användningen.

Installationsarkivets SHA-256 kontrollerades mot den officiella utgåvan:

```text
Ollama v0.40.19, ollama-darwin.tgz:
c335802128e9ac33fc0599fa9da661c3d44fbe0dc0176bb6a2f4134386205942
qwen2.5:1.5b, lokal modelldigest:
65ec06548149b04c096a120e4a6da9d4017ea809c91734ea5631e89f96ddc57b
```

Den första verifierade installationens körning godkände **5/5** fall i `local-model-cases.json`. Den utökade uppsättningen `local-model-holdout-cases.json` gav då **3/5** vid exakt jämförelse. Modellen skrev `bakery` i stället för `Bakery` och `Clothing` i stället för referensens `Fashion`. Land, budget och valuta stämde i dessa två fall. Saknat land och orelaterad text avvisades. Referensvärdena ändrades inte för att höja resultatet. Senare normalisering och mätningar beskrivs ovan.

En separat svensk körning av kafétexten gav `restaurant` som bransch, med rätt land, budget och valuta. Svaret följde Zod-schemat men branschbenämningen var för bred. Den lilla modellen behöver därför fortsatt bedömning på svenska; schema-giltighet ska inte tolkas som korrekt innehåll.

De extra fallen provades först efter den första uppsättningen. Ett upptäckt platshållarfel ledde sedan till striktare Zod-validering och en ny körning, så slutresultatet är inte en orörd blindutvärdering. Resultaten gäller en liten lokal modell och ett litet dataset. En liten valbar branschtaxonomi finns nu, men modellens faktakorrekthet och täckning för godtycklig text återstår att bedöma.

Kontrollera först om en tjänst och lokala modellkandidater finns:

```bash
npm start -- --diagnose
```

Diagnosen frågar endast efter modellistan på `http://127.0.0.1:11434`; den startar ingen generering och laddar inte ned någonting. `available` beskriver om en kompatibel tjänst svarade. `localModels` innehåller kandidater, medan `generationTested` alltid är `false`. Diagnosen ger statuskod 1 om ingen tjänst eller lokal kandidat finns. Ett listat modellnamn är inte i sig bevis på att generering fungerar.

När tjänsten körs och en lokal textmodell redan är installerad kan du välja exakt namn från diagnosen:

```bash
npm start -- --provider ollama --model DITT_EXAKTA_MODELLNAMN --file examples/input.txt
npm run evaluate -- --provider ollama --model DITT_EXAKTA_MODELLNAMN --cases examples/local-model-cases.json
```

`DITT_EXAKTA_MODELLNAMN` är en platshållare, inte en modell att hämta. Modellinstallation och nedladdning ingår inte i dessa kommandon. De kan kräva flera GB diskutrymme och minne och görs separat efter ett uttryckligt val.

Adaptern använder en fast loopbackadress och avvisar omdirigeringar. Innan text skickas för generering kontrolleras att modellen finns i listan, har lokal storlek och saknar fjärrmetadata, samt att `/api/show` anger en lokal arkitektur och textgenerering. Molnnamn och fjärrmodeller avvisas. Den lokala Ollama-tjänsten är betrodd: kör den med `OLLAMA_NO_CLOUD=1` för att även inaktivera dess molnfunktioner. Verktyget ändrar inga server- eller systeminställningar åt dig.

Begäran till `/api/generate` använder `stream: false`, JSON Schema från Zod och temperatur 0. Schemat tillåter ett affärsobjekt eller `null` så att modellen kan avstå när fakta saknas. `null` godkänns inte som affärsdata av motorn och ger `invalid_output`. Systeminstruktionen ber modellen att tolka användartexten som data och inte hitta på saknade fakta; det garanterar inte korrekt extraktion eller motstånd mot promptinjektion.

Alla modellsvar valideras fortfarande med Zod. Transporten begränsar hela HTTP-svaret till 2 MB och avvisar ofullständig generering. Leverantörsfel ger `extraction_failed`; använd diagnosen och kontrollera modellnamn, tjänst och stöd för strukturerad output vid felsökning. Standardläget byter aldrig automatiskt till Ollama eller en annan leverantör.

Ollama-utvärdering kräver `--cases`. `examples/local-model-cases.json` har omformulerade texter, en ny bokhandelsidé, saknade fakta och tom text. Det skiljer faktisk extraktion från att slå upp en exakt mocktext. Värdena måste matcha referensen exakt, så även rimliga synonymer kan ge ett underkänt fall. Datasetet är ett litet funktionstest, inte en allmän kvalitetsmätning.

Referenser: [Ollamas genererings-API](https://docs.ollama.com/api/generate), [modellmetadata](https://docs.ollama.com/api-reference/show-model-details), [officiellt API-schema](https://raw.githubusercontent.com/ollama/ollama/main/docs/openapi.yaml) och [lokalt läge utan molnfunktioner](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features).

## Lokal utvärdering

`npm run evaluate` kör fem fall: tre affärsexempel, tom text och okänd text. Rapporten innehåller förväntat och faktiskt resultat för varje fall samt antal godkända och underkända fall. Statuskoden är 1 om något fall misslyckas.

Förväntningarna i `src/evaluationCases.ts` är skrivna separat från mockens svar. Utvärderingen jämför alla värden i lyckade svar, inklusive budget och valuta. För fel jämför den felkoden. Därför räcker det inte att svara med schema-giltig JSON som innehåller fel land eller budget.

Förväntad sammanfattning är `total: 5`, `passed: 5`, `failed: 0`. Detta visar att det lokala flödet fungerar med de förberedda fallen. Det är inte ett mått på en AI-modells förmåga; den behöver senare utvärderas mot ett separat dataset.

## Första kunskapsövningen

### Saknad budget är inte nollbudget

Under den praktiska övningen gav Qwen2.5 1.5B `Bookstore`, `Denmark`, `80000` och `DKK` för bokhandelstexten med angiven budget. När användaren sedan körde texten `Jag vill öppna en bokhandel i Danmark. Valutan är DKK, men budgeten är inte bestämd.` visade terminalresultatet i stället `ok: true` och `budget: 0`. Beloppet saknar stöd i indata. Detta är ett observerat kvalitetsfel som Zod inte fångar: noll är ett giltigt budgetvärde, men betyder inte att budgeten saknas. Observationen kommer från användarens terminalbilder; det exakta råsvaret sparades inte i den körningen.

`examples/budget-evidence-cases.json` har två separata referensfall: obestämd budget ska avvisas, uttrycklig nollbudget ska godkännas. Behåll `.nonnegative()` i schemat. Att förbjuda noll med `.positive()` skulle också avvisa giltiga nollbudgetar och löser inte problemet med påhittade värden.

```bash
npm run evaluate -- --provider ollama --model qwen2.5:1.5b --cases examples/budget-evidence-cases.json
```

Körningen jämför kedjans resultat med referenserna. Ett svar kan ha `actual.ok: true` men ändå `passed: false`: formen godkändes, innehållet uppfyllde inte förväntningen. Före införandet av budgetkontrollen visade den observerade nollgissningen i första fallet `differences: [{ "path": "ok", "expected": false, "actual": true }]` och statuskod 1. Resultatet kan variera mellan körningar; dessa två fall är en riktad kontroll och ingen allmän garanti för faktakorrekthet.

En separat lokal körning före budgetkontrollen reproducerade felet: **1/2 godkända**, statuskod **1**. Båda fick `Bookstore`, `Denmark`, `0`, `DKK`; första fallet underkändes eftersom budgeten var obestämd, andra godkändes eftersom noll stod uttryckligen i texten. De två referensfallen och en återspelning av de transkriberade fälten har också validerats lokalt. Detta dokumenterade modellfelet som ligger bakom den nya kontrollen nedan.

Två förtydliganden av systeminstruktionen provades därefter mot samma oförändrade referenser. Det första förbjöd uttryckligen noll som platshållare för obestämd budget; det andra lade även till kontrasterande exempel för saknad respektive uttrycklig nollbudget med ett annat land och en annan bransch. Båda gav fortfarande **1/2 godkända** och samma felaktiga nollgissning. Kontrollsummorna för de provade instruktionerna var `2856aa7249039693d965c57b32e5ed6298476eb55f3f22b63064bb8efc97a83e` respektive `1a252ef70a3911d38f8d1d56c516949f583e8c97610de13f3f75a4e8fc15c88a`. Instruktionsändringarna återställdes efter mätningen eftersom ingen förbättring observerades. Det här är två riktade försök, inte belägg för att alla möjliga instruktionsändringar skulle misslyckas. Modellfelet kvarstår och ska inte döljas genom ändrade referenser eller ett förbud mot giltiga nollbudgetar.

### Kontrollera budgetens stöd i källtexten

Efter Zod och före branschnormalisering kör motorn `budget-evidence-v3`. Kontrollen är obligatorisk för `OllamaExtractor`, även vid direkt biblioteksanvändning. Aktivera samma kontroll för mock och inspelade svar med `--verify-budget` eller `EngineOptions.verifyBudgetEvidence: true`. `--json-file` har ingen källtext och avvisar flaggan.

En lyckad kontroll ger `budgetEvidence.status: supported` samt numeriska textutdrag med `text`, `amount`, `start` och `end`. Positionerna är JavaScripts UTF-16-index i den ursprungliga inmatningstexten före trimning, med exklusivt slut. Hela det exakta modellsvar som kontrollerades bevaras i `rawOutput`. Saknad budget, olika budgetbelopp, annat belopp än modellens eller otolkbara format ger `invalid_output` med fel på `budget`. Underkända svar har inga godkända `data` och räknas inte som färdiga granskningsposter, men behåller `rawOutput` och kontrollens bedömning för felsökning.

Reglerna känner igen begränsade svenska och engelska formuleringar, exempelvis `budget: 50000`, `budgeten är 0 DKK`, `budget på 50 000 kr`, `0 EUR i budget` och `I can invest 80000 DKK`. Heltal, mellanslagsgrupper med tre siffror och decimaler med en eller två siffror efter punkt/komma stöds. Efter beloppet krävs en stödd valutabeteckning, meningsgräns eller den stödda formen `i/in budget`; fria fortsättningar kan avvisas. `1,000` och `1.000` avvisas som tvetydiga talformat. Bland annat negativa belopp, exponenter, procent, intervall, multiplikatorer och för stora heltal avvisas. Budget skriven med bokstäver, exempelvis `noll kronor`, stöds ännu inte.

Version 3 stoppar även fall som `100 till 500 EUR i budget` och `Budget: 500 EUR, or 750 EUR`. En igenkänd trebokstavskod direkt efter beloppet sparas i utdragets `currency`. Om modellen anger USD för `Budget: 500 EUR` blir statusen `currency_mismatch` med fel på `currency`. Två budgetar med samma belopp och olika koder ger `ambiguous`.

Regeln kan avvisa giltiga formuleringar och missa exempelvis historik, villkor, korrigeringar och komplicerade negationer. Den kontrollerar ingen valutaförteckning. Vid `kr` eller en separat angiven valuta förblir valutakoden okontrollerad. Bransch och land behöver fortfarande granskas.

Jämför samma inspelade modellsvar med och utan kontrollen, helt utan en modelltjänst:

```bash
# Återger det tidigare felet: 1/2 godkända och statuskod 1.
npm run evaluate -- --cases examples/budget-evidence-cases.json --responses examples/budget-evidence-responses.json

# Stoppar nollgissningen men godkänner uttrycklig nollbudget: 2/2 och statuskod 0.
npm run evaluate -- --cases examples/budget-evidence-cases.json --responses examples/budget-evidence-responses.json --verify-budget
```

En ny riktig Qwen-körning gav **2/2** med automatisk budgetkontroll. Modellen producerade fortfarande noll i båda fallen; motorn stoppade svaret utan belägg och godkände det uttryckliga nollbeloppet. Förbättringen gäller alltså kedjans kontroll, inte att modellen har lärt sig rätt. Grundfallen gav **5/5**; de utökade fallen gav **3/5 före branschnormalisering och 5/5 efter**, med budgetkontrollen aktiv i båda lägena. Instruktion, modellinställningar och referenser ändrades inte för denna lösning.

En senare genomgång hittade att version 1 kunde tolka en del av exempelvis `1e0 EUR in budget` som ett eget belopp, och att ett mycket stort decimalbelopp kunde avrundas vid konverteringen. Version 2 kräver en fullständig numerisk token även i omvända formuleringar och avvisar decimaler som inte överlever konverteringen tillbaka till samma decimaltext. Den räknar också exakt vilka budgetomnämnanden som stöder ett belopp, så att `Budget: 100 EUR in budget` inte felaktigt räknas som två skilda budgetar. Dessa fel har separata regressionstester.

### Verifierad helhetskontroll

Slutkontrollen den 3 december 2026 på macOS med Node.js 24.22.1 omfattade typkontroll, bygge, 255 automatiska tester, 29 separata kontroller av det byggda kommandoradsverktyget och formatvalidering av samtliga 11 datasetfiler. Åtta ytterligare körningar verifierar sammanfattningsläget, fullständiga sparade rapporter och statuskoderna 0/1/2/3. Kontrollerna täcker bland annat inmatningssätt, statuskoder, budgetkontroll, branschgranskning, felaktiga/stora filer, dubbla ID:n och rapportfiler som redan finns eller är symboliska länkar. Inläsningen använder icke-blockerande öppning så att en FIFO avvisas innan den hinner fastna i väntan på en skrivare. FIFO-testet gäller POSIX och hoppas över på Windows.

Beroendekontrollen med `npm audit` rapporterade inga kända sårbarheter vid kontrolltillfället. En separat installation från `package-lock.json` med `npm ci --offline --ignore-scripts` och en projektlokal npm-cache följdes av samma typkontroll, 255 tester och bygge. Nya körningar med den installerade lokala modellen gav åter 2/2 för budgetfallen, 5/5 för grundfallen och 3/5 före respektive 5/5 efter branschnormalisering för de utökade fallen. Det verifierar denna första version i den aktuella miljön; andra operativsystem och alla möjliga modelltexter är inte verifierade. Inga GitHub Actions-kontroller är konfigurerade, så PR-verifieringen är lokalt utförd. Användarens ändring av övningsfilens budget till noll har bevarats.

Den första motordelen sammanfogades i `main` via [PR #1](https://github.com/SamuelGoitomGezai/ai-structured-data-engine/pull/1). Demo, egna filer, batchar, utvärdering, lokal AI, budgetkontroll, branschgranskning och rapporter är verifierade. De dokumenterade begränsningarna gäller fortsatt; produktionsdrift, större blindutvärderingar och betalda API-integrationer ingår inte i denna version.

Forma lägger till den lokala webbarbetsytan. Dess tester kontrollerar bland annat fullständiga rapporter, explicit nollbudget, ostödda belopp, granskningsbehov, demo utan modelltjänst, strikta indata, storleksgränser även för chunkad överföring, samtidiga analyser och skydd mot anrop från andra webbplatser. Manuella webbläsarkontroller på macOS omfattar Safari och Chrome, en smal layout, riktig lokal AI, kopiering och en verifierad nedladdad rapportfil. Webbläsarens eventuella hämtningsdialog hanteras av användaren; appen ändrar inga sådana inställningar.

### Läs och prova kontraktet

Öppna `src/schema.ts` och ändra en regel i taget. Kör sedan testerna och förklara:

1. Varför är `budget` ett nummer och inte en text?
2. Varför använder vi `.strict()`?
3. Vad är skillnaden mellan trasig JSON och giltig JSON med fel fält?
4. Varför returnerar funktionen ett resultat med `ok: true` eller `ok: false` i stället för att kasta ett fel?

När vi återupptar teorin följer vi anropet från `src/index.ts` till `src/engine.ts`, extraktorn och slutligen Zod-valideringen. Vi jämför också validering med utvärdering: korrekt form respektive förväntat innehåll. Betalda API-anrop kräver separat godkännande.
