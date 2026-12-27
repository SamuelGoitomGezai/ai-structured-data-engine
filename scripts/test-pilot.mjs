import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import app from "../dist/pilot/index.js";
const db=new DatabaseSync(":memory:");
db.exec(await readFile("dist/pilot/drizzle/0000_feedback.sql","utf8"));
const env={DB:{prepare:sql=>({bind:(...args)=>({run:()=>({meta:db.prepare(sql).run(...args)})})})}};
const base="https://test.invalid";
const send=(data,origin=base)=>app.fetch(new Request(base+"/feedback",{
  method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify(data)}),env);
const vote={tool:"match",value:"yes",priority:"accuracy"};
assert.equal((await send(vote,"https://other.invalid")).status,403);
assert.equal((await send({...vote,text:"private"})).status,422);
assert.equal((await send({...vote,priority:"fake"})).status,422);
assert.equal((await send({...vote,value:"z".repeat(260)})).status,413);
assert.equal((await send(vote)).status,201);
assert.equal((await send(vote)).status,201);
assert.equal(db.prepare("SELECT votes FROM feedback").get().votes,2);
assert.equal((await app.fetch(new Request(base+"/feedback"),env)).status,405);
for(const path of ["/challenge","/match","/"]) {
  const page=await app.fetch(new Request(base+path),env);
  assert.equal(page.status,200);
  const html=await page.text();
  assert.match(html,/Send feedback/);
  const preview=path==="/"?"/forma-review.png":path+".png";
  assert.ok(html.includes('property="og:image" content="https://forma-review-sgg.samuel-goito-0401.chatgpt.site'+preview+'"'));
  assert.equal((await app.fetch(new Request(base+preview),env)).status,200);
}
console.log("Routes, origin, payload shape, vote aggregation and read isolation passed.");
