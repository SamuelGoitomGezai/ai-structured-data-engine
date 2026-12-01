# AI Structured Data Engine

Första praktiska övningen i AI Engineering-planen: bygg en tydlig gräns mellan ostrukturerad eller opålitlig modell-output och resten av applikationen.

## Vad som finns i denna första version

- TypeScript med strikt typkontroll.
- Zod-schema för `industry`, `country`, `budget` och `currency`.
- JSON-parsning och validering med `safeParse`.
- Tester för giltig data, fel datatyp, extra fält, trasig JSON och ogiltig valuta.
- Ett `Extractor`-interface för att kunna byta leverantör utan att ändra valideringen.
- En lokal mock och en motor som hanterar tom text, leverantörsfel och felaktig output.
- En körbar offline-demo: text → mock → JSON-parsning → Zod → typad data.

Det finns ingen AI-leverantör och ingen betald API-användning i detta steg. Det är medvetet: vi lär oss först kontraktet och testningen. Senare kan vi lägga till en adapter bakom samma validering, till exempel en mockad adapter först och en riktig leverantör först efter uttryckligt godkännande.

## Kom igång

```bash
npm install
npm test
npm run typecheck
npm start
npm run evaluate
```

Förväntat resultat från testerna: **19 tester passerar**.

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

## Lokal utvärdering

`npm run evaluate` kör fem fall: tre affärsexempel, tom text och okänd text. Rapporten innehåller förväntat och faktiskt resultat för varje fall samt antal godkända och underkända fall. Statuskoden är 1 om något fall misslyckas.

Förväntningarna i `src/evaluationCases.ts` är skrivna separat från mockens svar. Utvärderingen jämför alla värden i lyckade svar, inklusive budget och valuta. För fel jämför den felkoden. Därför räcker det inte att svara med schema-giltig JSON som innehåller fel land eller budget.

Förväntad sammanfattning är `total: 5`, `passed: 5`, `failed: 0`. Detta visar att det lokala flödet fungerar med de förberedda fallen. Det är inte ett mått på en AI-modells förmåga; den behöver senare utvärderas mot ett separat dataset.

## Första kunskapsövningen

Öppna `src/schema.ts` och ändra en regel i taget. Kör sedan testerna och förklara:

1. Varför är `budget` ett nummer och inte en text?
2. Varför använder vi `.strict()`?
3. Vad är skillnaden mellan trasig JSON och giltig JSON med fel fält?
4. Varför returnerar funktionen ett resultat med `ok: true` eller `ok: false` i stället för att kasta ett fel?

När vi återupptar teorin följer vi anropet från `src/index.ts` till `src/engine.ts`, `src/mockExtractor.ts` och slutligen Zod-valideringen. Vi jämför också validering med utvärdering: korrekt form respektive förväntat innehåll. En riktig AI-leverantör kräver separat godkännande innan API-anrop aktiveras.
