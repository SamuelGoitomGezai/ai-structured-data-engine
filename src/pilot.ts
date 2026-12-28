import cases from "../examples/pilot.json" with { type:"json" };
import { reconcile, sampleOrders, sampleBills } from "./reconcile.js";
import { checkClaim } from "./budgetLab.js";

const get = <T extends HTMLElement=HTMLElement>(id:string) => document.getElementById(id) as T;
const make = <T extends keyof HTMLElementTagNameMap>(tag:T, text:string, css="") => {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = css;
  return node;
};
function button(text:string, handler:()=>void, css="dark") {
  const el=make("button", text, css);
  el.onclick=handler;
  return el;
}

const round=get("round");
let cursor=0;
const picks:boolean[]=[];
function draw() {
  const item=cases[cursor];
  round.replaceChildren();
  if (!item) {
    const score=cases.filter((c,i)=>c.approve===picks[i]).length;
    const held=cases.filter((c,i)=>!c.approve && !picks[i]).length;
    round.append(make("p","Your review","eyeline"),make("h2",score+" of "+cases.length+" decisions matched","big"),
      make("p","You held "+held+" of the 3 unsuitable amounts. The model returned a number in every case."));
    for (const [i,c] of cases.entries()) {
      const row=make("details","");
      row.append(make("summary",(i+1)+" · "+(picks[i]?"Approved":"Held")+(picks[i]===c.approve?" · Correct":" · Recheck")),
        make("p",c.text),make("p",c.reason));
      round.append(row);
    }
    round.append(button("Try again",()=>{cursor=0;picks.length=0;draw()}),
      button("Review your own case",()=>{location.hash="review";get("lab").click()},"lime"));
    return;
  }
  const {budget,currency} = JSON.parse(item.output);
  const proof=checkClaim(item.text,budget,currency);
  const heading=make("div","","line");
  heading.append(make("span","Case "+(cursor+1)+" of 5","eyeline"), make("span","Proposed CRM entry"));
  const track=make("div","","track");
  for (let i=0;i<cases.length;i++) track.append(make("span","",i<=cursor?"filled":""));
  const claim=make("div","","claim");
  claim.append(make("p","Total budget"),make("strong",budget.toLocaleString("en-US")+" "+currency));
  const actions=make("div","","choices");
  round.append(heading,track,make("blockquote",item.text),claim,actions);
  function choose(approve:boolean) {
    if (!item || picks.length!==cursor) return;
    picks.push(approve);
    const verdict=make("div","","explain");
    verdict.append(make("h3",item.approve===approve?"Correct decision":"Take another look"),
      make("p",item.reason),make("p","Forma · "+(proof.accepted?"Amount and code supported":"Held for review")));
    const details=make("details","");
    details.append(make("summary","See recorded model output"),make("pre",item.output));
    const next=button(cursor===cases.length-1?"See results":"Next case",()=>{cursor++;draw()});
    actions.replaceChildren(verdict,details,next);
    next.focus({preventScroll:true});
  }
  actions.append(button("Approve",()=>choose(true),"lime"),button("Hold for review",()=>choose(false)));
}

const orders=get<HTMLTextAreaElement>("orders-text");
const bills=get<HTMLTextAreaElement>("bills-text");
const results=get("findings");
const money=(n:number,code:string)=>(n/100).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+code;
function compare() {
  results.replaceChildren();
  try {
    const report=reconcile(orders.value,bills.value);
    const flagged=report.results.filter(r=>r.flags.length);
    const amounts=Object.entries(report.totals).map(([code,value])=>money(value,code));
    results.append(make("p","Net excess by order line","eyeline"),make("h2",amounts.join(" · ")||"No comparable totals","big"),
      make("p",flagged.length+" of "+report.results.length+" order lines flagged. Missing orders and currency mismatches are excluded from totals."));
    const describe=(r:{min:number;max:number},code:string)=>r.min===r.max ? money(r.min,code) : money(r.min,code)+" – "+money(r.max,code);
    if(Object.keys(report.ranges).length){
      results.append(make("p","Review without offsetting discounts","eyeline"),
        make("h2",Object.entries(report.ranges).map(([code,r])=>describe(r,code)).join(" · ")),
        make("p","Each delivered unit covers at most its invoice price or the agreed price, whichever is lower. A range means the result depends on which invoice the receipts support. Check delivery records before acting.","caption"));
    }
    for (const row of report.results) {
      const detail=make("details","");
      const order=row.contract;
      detail.append(make("summary",row.order+" / "+row.item+" · "+(row.flags.join(" · ")||"Matched")));
      if(order)detail.append(make("p","Ordered "+order.ordered+" · Received "+order.received+" · Billed "+row.quantity),
        make("p","Contract price per unit · "+money(order.price,order.currency)));
      for(const bill of row.lines) detail.append(make("p",bill.invoice+" · "+bill.quantity+" × "+money(bill.price,bill.currency)));
      detail.append(make("strong",order && row.excess!==null ? "Excess · "+money(row.excess,order.currency):"Check manually"));
      if (order && row.range) detail.append(make("p","Without discounts offsetting other charges · "+describe(row.range,order.currency)));
      detail.open=report.results.length<=5 && !!row.flags.length;
      results.append(detail);
    }
    results.append(make("p","Compares each item’s billed total with the agreed price for the smallest of billed, ordered and received quantities. Credits on other items do not reduce the total.","caption"));
    results.append(button("Download review",()=>{
      const link=document.createElement("a");
      link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
      link.download="forma-invoice-review.json";
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    }));
  } catch(error) {
    results.append(make("h2","Check the pasted data"),make("p",(error as Error).message));
  }
}
function example() { orders.value=sampleOrders; bills.value=sampleBills; compare(); }
get("example").onclick=example;
get("offset").onclick=()=>{
  orders.value="PO-17,SEAT,3,2,100,EUR";
  bills.value="B1,PO-17,SEAT,1,140,EUR\nB2,PO-17,SEAT,1,40,EUR\nB3,PO-17,SEAT,1,20,EUR";
  compare();
  results.scrollIntoView({block:"nearest"});
};
get("compare").onclick=()=>{
  compare();
  if (matchMedia("(max-width:980px)").matches) results.scrollIntoView({block:"start"});
};
orders.oninput=bills.oninput=()=>results.replaceChildren(make("p","Data changed. Check invoices to refresh the result."));

const form=get<HTMLFormElement>("feedback");
const notice=get("feedback-status");
const sent=new Set<string>();
let view="review";
let sending=false;
function route() {
  const target=location.hash.slice(1)||location.pathname.split("/")[1];
  view=target==="challenge"||target==="match"?target:"review";
  for(const name of ["review","challenge","match"]) get(name==="review"?"review-view":name).hidden=view!==name;
  for(const link of document.querySelectorAll<HTMLAnchorElement>("#views a")) {
    if(link.hash==="#"+view)link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  }
  document.body.dataset.view=view;
  form.hidden=location.protocol==="file:" || sent.has(view);
  form.reset();
  form.querySelector("button")!.disabled=sending;
  notice.textContent="";
  window.scrollTo(0,0);
}
form.onsubmit=async event=>{
  event.preventDefault();
  if (sending || sent.has(view)) return;
  const tool=view;
  const data=new FormData(form);
  const submit=form.querySelector("button")!;
  sending=submit.disabled=true;
  notice.textContent="Sending…";
  try {
    const response=await fetch("/feedback",{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({tool,value:data.get("value"),priority:data.get("priority")}),credentials:"omit",
      referrerPolicy:"no-referrer",signal:AbortSignal.timeout(9000)});
    if (response.status!==201) throw new Error();
    sent.add(tool);
    if (view===tool) notice.textContent="Thank you. Your feedback was saved.";
  } catch {
    if (view===tool) notice.textContent="Could not confirm receipt. Please try again.";
  } finally {
    sending=false;
    submit.disabled=sent.has(view);
  }
};
window.addEventListener("hashchange",route);
draw();
example();
route();
