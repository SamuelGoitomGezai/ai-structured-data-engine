import { runEngine } from "./engine.js";
import { demoText, MockExtractor } from "./mockExtractor.js";

const text = process.argv.length > 2 ? process.argv.slice(2).join(" ") : demoText;
const result = await runEngine(text, new MockExtractor());

console.log(JSON.stringify(result, null, 2));
if (!result.ok) {
  process.exitCode = 1;
}
