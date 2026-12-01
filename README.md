# AI Structured Data Engine

Första praktiska övningen i AI Engineering-planen: bygg en tydlig gräns mellan ostrukturerad eller opålitlig modell-output och resten av applikationen.

## Vad som finns i denna första version

- TypeScript med strikt typkontroll.
- Zod-schema för `industry`, `country`, `budget` och `currency`.
- JSON-parsning och validering med `safeParse`.
- Tester för giltig data, fel datatyp, extra fält, trasig JSON och ogiltig valuta.
- En offline-demo som använder en sträng som liknar modell-output.

Det finns ingen AI-leverantör och ingen betald API-användning i detta steg. Det är medvetet: vi lär oss först kontraktet och testningen. Senare kan vi lägga till en adapter bakom samma validering, till exempel en mockad adapter först och en riktig leverantör först efter uttryckligt godkännande.

## Kom igång

```bash
npm install
npm test
npm run typecheck
npm start
```

Förväntat resultat från testerna: **5 tester passerar**.

## Första kunskapsövningen

Öppna `src/schema.ts` och ändra en regel i taget. Kör sedan testerna och förklara:

1. Varför är `budget` ett nummer och inte en text?
2. Varför använder vi `.strict()`?
3. Vad är skillnaden mellan trasig JSON och giltig JSON med fel fält?
4. Varför returnerar funktionen ett resultat med `ok: true` eller `ok: false` i stället för att kasta ett fel?

Nästa steg blir att skriva en liten `Extractor`-interface och en helt lokal mock som simulerar AI-output utan API-kostnad.
