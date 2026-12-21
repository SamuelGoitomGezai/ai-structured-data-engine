# Forma

Turn a short business idea into checked data. Forma combines a local browser app with a TypeScript engine for parsing, validation and error reporting.

[![Checks](https://github.com/SamuelGoitomGezai/ai-structured-data-engine/actions/workflows/check.yml/badge.svg)](https://github.com/SamuelGoitomGezai/ai-structured-data-engine/actions/workflows/check.yml)

**Local prototype · TypeScript · Node.js · Zod · Vitest**

## Try it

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

This runs TypeScript checks, the automated tests and the build. Tests use simulated model responses and local test servers; they do not require Ollama or paid API calls. The same command runs in GitHub Actions on pushes to `main` and pull requests.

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

The local web app binds to the computer’s loopback address. There is no hosted demo in this repository.
