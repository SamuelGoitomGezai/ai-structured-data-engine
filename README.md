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
```

Förväntat resultat från testerna: **15 tester passerar**.

`npm start` kör den här förberedda exempeltexten:

> Jag vill starta ett klädföretag i Sverige med en budget på 50 000 kr.

Mocken har ett fast svar för exakt den texten (inledande och avslutande blanksteg ignoreras). Den är ingen AI-modell och tolkar inte godtycklig text. En annan text ger `extraction_failed`, tom text ger `empty_input`, och ogiltig leverantörsoutput ger `invalid_output`. Misslyckade körningar avslutas med statuskod 1.

Prova ett fel utan API-kostnad:

```bash
npm start -- "En annan affärsidé"
```

Motorn tar emot en valfri `Extractor`. Tester kan därför simulera både bra svar, trasig JSON, felaktiga fält och leverantörsfel. Ett svar släpps bara igenom när Zod har godkänt det. Valideringen kontrollerar struktur och regler, inte om uppgifterna är sanna eller om valutakoden finns i ett valutaregister.

## Första kunskapsövningen

Öppna `src/schema.ts` och ändra en regel i taget. Kör sedan testerna och förklara:

1. Varför är `budget` ett nummer och inte en text?
2. Varför använder vi `.strict()`?
3. Vad är skillnaden mellan trasig JSON och giltig JSON med fel fält?
4. Varför returnerar funktionen ett resultat med `ok: true` eller `ok: false` i stället för att kasta ett fel?

När vi återupptar teorin följer vi anropet från `src/index.ts` till `src/engine.ts`, `src/mockExtractor.ts` och slutligen Zod-valideringen. Nästa praktiska steg kan vara fler lokala exempel. En riktig AI-leverantör kräver separat godkännande innan API-anrop aktiveras.
