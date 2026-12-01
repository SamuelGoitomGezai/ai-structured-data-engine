import { parseStructuredDataJson } from "./parseStructuredData.js";

// Offline demonstration: this represents model output without calling an AI API.
const modelLikeOutput = JSON.stringify({
  industry: "Fashion",
  country: "Sweden",
  budget: 50_000,
  currency: "SEK"
});

console.log(JSON.stringify(parseStructuredDataJson(modelLikeOutput), null, 2));
