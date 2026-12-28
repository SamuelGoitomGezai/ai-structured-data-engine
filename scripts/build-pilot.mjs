import {readFile,writeFile,mkdir,copyFile} from "node:fs/promises";
const page=await readFile("dist/review/index.html","utf8");
const image={};
for (const name of ["forma-review","challenge","match"]) {
  image["/"+name+".png"]=await readFile("review/"+name+".png","base64");
}
const source=(await readFile("pilot/worker.mjs","utf8"))
  .replace('"__FORMA_HTML__"',()=>JSON.stringify(page))
  .replace('"__FORMA_PREVIEW__"',()=>JSON.stringify(image));
await mkdir("dist/pilot/drizzle",{recursive:true});
await writeFile("dist/pilot/index.js",source);
await copyFile("pilot/0000_feedback.sql","dist/pilot/drizzle/0000_feedback.sql");
