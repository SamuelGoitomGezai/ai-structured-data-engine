import { evaluate } from "./evaluation.js";
import { evaluationCases } from "./evaluationCases.js";
import { MockExtractor } from "./mockExtractor.js";

const report = await evaluate(evaluationCases, new MockExtractor());
console.log(JSON.stringify(report, null, 2));
if (report.failed > 0) {
  process.exitCode = 1;
}
