# Forma

Review AI-extracted business data before it reaches a CRM. Forma compares a proposed budget and currency with the source, flags conflicting evidence and preserves the original output when a reviewer makes a correction.

[![Checks](https://github.com/SamuelGoitomGezai/ai-structured-data-engine/actions/workflows/check.yml/badge.svg)](https://github.com/SamuelGoitomGezai/ai-structured-data-engine/actions/workflows/check.yml)

[Try the public review queue](https://forma-review-sgg.samuel-goito-0401.chatgpt.site/) · No login or model download required.

**Local prototype · TypeScript · Node.js · Zod · Vitest**

## Test the record or reconcile your invoices

[Five-case review](https://forma-review-sgg.samuel-goito-0401.chatgpt.site/challenge) lets visitors decide whether a recorded Qwen 2.5 7B output represents a committed total. The five notes are synthetic. Scores stay on-device.

[Invoice check](https://forma-review-sgg.samuel-goito-0401.chatgpt.site/match) compares purchase orders, cumulative receipts and multiple invoice rows per item in a single supplier batch. Paste unquoted rows separated by tabs, semicolons or commas. The price uses two decimal places. Totals use integer hundredths and remain separate by currency. The report flags repeated invoice/item pairs and unmatched items. Check flags manually. An apparent excess is not an entitlement to a credit. Partial payments, credits, discounts and taxes are outside the calculation.

Online feedback is optional. A same-origin POST to /feedback accepts only three fixed categories. The database counts responses by UTC day, tool, usefulness and requested improvement. Exclude tool=probe from user counts. The browser sends no score or source data in that request. Counts are submissions, not unique people. No read endpoint is exposed. Build with npm run build and run npm run test:pilot to validate the Worker with an in-memory SQLite database. The standalone offline file keeps feedback hidden.

## Test your own budget

**Try a budget** checks a note and two proposed fields as you type. Compare an exact total with an estimate, a previous budget or a conflicting figure. The CRM field represents a current committed total. Recurring budgets and uncertain wording need separate review. The rules cover limited English and Swedish phrasing and can still miss context across sentences.

**Run 640 checks** generates 32 variations of each of 20 patterns. Download the seed, expected labels, actual decisions and elapsed time. At seed 721 the previous rules admitted 192 of 448 invalid claims. The revised rules admitted zero and kept all 192 valid claims on those same patterns. This is regression coverage on synthetic templates used for development, not an independent accuracy estimate. Run `npm test -- test/budgetLab.test.ts` to reproduce the current check.

## Try the review queue

Select **Model test** to compare the same eight saved Qwen outputs at three stages. Three match the expected outcomes after schema validation alone. Checking the budget evidence catches four unsupported claims. Mapping `bakery` to `Bakery` resolves the remaining label difference. Expand a case to see its source, recorded output and expected result. Four cases expect rejection. The demo replays saved model output locally and keeps imported data in the browser.

To reproduce the final two stages on the command line, run `npm run evaluate -- --cases examples/review-challenge.json --responses examples/review-challenge-responses.json --verify-budget --normalize-industry --summary`. The response strings come from the eight-case Qwen 2.5 1.5B run on commit `7e512f3`.

Build a self-contained HTML file with Node.js 24:

```bash
npm ci
npm run build:review
```

Open `dist/review/index.html` directly in a browser. Choose **Nordhavn Studio**. The source says 48,000 EUR and the sample output says USD. Select **Use EUR**, open **Check details** and download **Export audit** to compare the original and corrected results. Try **Lilac Books** to see a guessed zero blocked when the source leaves the budget undecided.

The queue runs the same TypeScript validation engine on supplied outputs. The six samples are synthetic. To check your own output, use **New record** or import up to 100 records (2 MB total) in this format:

```json
[
  {
    "id": "Bookshop",
    "text": "I am opening a bookstore in France. Budget: 500 EUR.",
    "output": { "industry": "Bookstore", "country": "France", "budget": 500, "currency": "USD" }
  }
]
```

The audit includes source text and both versions of each record. Its `passed` list contains only rows with valid fields, a supported budget, a matching adjacent currency code and a recognized industry label. Unknown labels and missing currency codes require review. Verify the business facts separately. Edits live in memory until you reload the page or replace the queue.

## Extract with a local model

Use Node.js 24 and npm:

```bash
git clone https://github.com/SamuelGoitomGezai/ai-structured-data-engine.git
cd ai-structured-data-engine
npm ci
npm run app
```

Open **http://127.0.0.1:3210** and choose **Demo**. The five prepared examples work without API keys or a model installation. Stop the app with Ctrl+C.

Demo mode replays recorded responses. To analyse your own text, choose **Lokal AI** after separately installing Ollama and `qwen2.5:1.5b`. The app does not download a model or enable a paid service for you. The interface is in Swedish.

[Full setup and command-line guide, in Swedish](docs/guide-sv.md)

## App preview

![Forma in demo mode, showing the input text and a checked result for a Swedish clothing business with a budget of 50,000 SEK.](docs/images/forma-demo.png)

Captured from the running app with a prepared demo example. The local-model connection indicator reflects the computer used for the screenshot; demo mode itself does not need a model.

## What it checks

The engine extracts `industry`, `country`, `budget` and `currency`. It parses the model response, validates its shape with Zod and checks the budget against the source. If the amount carries a recognized three-letter currency code, the model must match it.

```mermaid
flowchart LR
  A[Input text] --> B[Extractor]
  B --> C[JSON parsing]
  C --> D[Zod validation]
  D --> E[Budget evidence check]
  E --> F[Result or error report]
```

Budget evidence is mandatory for local-model extraction and for the browser app. Command-line mock and replay modes can enable it with `--verify-budget`.

### A missing budget is not a zero budget

In one test, the local model returned `budget: 0` when the input said the budget had not been decided. The JSON was valid and the types were correct, but the amount had no support in the text.

The engine rejects that response while still accepting an explicitly stated zero. It checks the response rather than claiming the model has learned to stop making the mistake.

| Source text | Intended outcome |
| --- | --- |
| “Budget på 80 000 DKK” | Accept a matching budget of `80000`. |
| “Budgeten är inte bestämd” | Reject the unsupported amount. |
| “Budgeten är 0 DKK” | Accept a matching budget of `0`. |
| “100 to 500 EUR in budget” | Reject the model's choice of `500` as an exact amount. |
| “Budget: 500 EUR” | Reject `500 USD` and flag the currency field. |

The original observation, subsequent experiments and the limits of the check are documented in the [project guide](docs/guide-sv.md#första-kunskapsövningen).

## Check the project

```bash
npm run check
```

This runs TypeScript checks, the automated tests and the build. Tests use simulated model responses and local test servers; they do not require Ollama or paid API calls. Use the local checks on each PR. The equivalent hosted workflow is manual because private Actions runs are billing-blocked.

With `CHROME_BIN` set to a Chrome executable, run `npm run test:browser` after building to check the offline workflow including audit download, undo, import and mobile layout. Include this step when reporting local verification.

### Evaluation with local Qwen

Run the four checked-in sets with `qwen2.5:1.5b` installed locally and Ollama running:

```bash
for set in local-model-cases local-model-holdout-cases budget-evidence-cases review-challenge
do
  npm run evaluate -- --provider ollama --model qwen2.5:1.5b --cases "examples/$set.json" --normalize-industry --summary
done
```

| Set | Before industry mapping | After mapping |
| --- | ---: | ---: |
| Core | 5/5 | 5/5 |
| Holdout | 3/5 | 5/5 |
| Missing and zero budgets | 2/2 | 2/2 |
| Additional review cases | 7/8 | 8/8 |

This run compared 11 accepted records and 9 expected rejections, including a blank input stopped before inference. Both columns include schema and budget checks. The three differences were two lowercase `bakery` labels and one `Clothing` label mapped to `Fashion`. These small synthetic sets measure specific behaviors. They cannot estimate accuracy on real CRM data.

## Where to start reading

| File | Responsibility |
| --- | --- |
| [src/schema.ts](src/schema.ts) | The runtime data contract. |
| [src/engine.ts](src/engine.ts) | Extraction, validation and error results. |
| [src/budgetEvidence.ts](src/budgetEvidence.ts) | Checking a claimed amount against the source text. |
| [src/extractor.ts](src/extractor.ts) | The interface between the engine and a provider. |
| [test/budgetEvidence.test.ts](test/budgetEvidence.test.ts) | Budget formats and regression cases. |
| [test/workbench.test.ts](test/workbench.test.ts) | The local browser app’s endpoints and result contracts. |

## Scope

This is a personal learning project in progress towards more reliable applications that use language models. It is not a general fact-checker or a production service.

The budget check recognises a limited set of numeric expressions. It can reject valid wording. It checks currency codes immediately after a budget amount. It cannot infer a currency from “kr”, validate a code against a registry, or establish that the country, industry or full meaning of the text is correct. The small evaluation datasets cover specific regressions.

The extraction app binds to the computer’s loopback address. The standalone queue checks supplied output entirely in the browser.

## When a discount hides a price increase

Open /match and select **Try hidden overcharges**. Three units cost 140, 40 and 20 EUR. The order allows 100 per unit and only two were delivered. Net excess is zero. If unused discounts cannot offset another charge, between 60 and 140 EUR needs review depending on the two receipts.

The export retains net excess and includes ranges in hundredths by item and currency. Match the smaller of billed, ordered and received quantities. Each matched unit covers the lower of invoice and contract price. Matching the highest capped prices first maximizes support, matching the lowest first minimizes it. Swapping two such units changes support by exactly their capped price difference. Sorting takes O(n log n) time without expanding quantities. Missing orders and mismatched currencies need manual review and never contribute to either total. This flags questions to resolve, it does not authorize payment.
