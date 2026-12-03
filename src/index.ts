import { execute, runMain } from "./cli.js";

await execute(() => runMain(process.argv.slice(2)));
