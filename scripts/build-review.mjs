import { build } from "esbuild";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";

const page = await readFile("review/index.html", "utf8");
const style = await readFile("review/review.css", "utf8");
const logo = await readFile("web/favicon.svg", "base64");
const result = await build({
  entryPoints: ["src/reviewDesk.ts"],
  platform: "browser",
  target: "es2022",
  bundle: true,
  minify: true,
  write: false
});
const script = result.outputFiles[0].text;
if (/<\/script/i.test(script)) throw new Error("Unexpected script closing tag in browser bundle");
const html = page.replaceAll("{{logo}}", "data:image/svg+xml;base64," + logo)
  .replace("{{style}}", () => style)
  .replace("{{script}}", () => script);

await mkdir("dist/review", { recursive: true });
await copyFile("review/forma-review.png", "dist/review/forma-review.png");
await writeFile("dist/review/index.html", html);
