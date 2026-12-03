import { execute, runEvaluation } from "./cli.js";

await execute(() => runEvaluation(process.argv.slice(2)));
