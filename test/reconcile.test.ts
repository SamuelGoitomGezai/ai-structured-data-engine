import {it,expect} from "vitest";
import {reconcile, sampleOrders,sampleBills} from "../src/reconcile.js";

it("counts cumulative billing across invoices without double-counting discrepancies",()=>{
  const result=reconcile(sampleOrders,sampleBills);
  expect(result.totals).toEqual({EUR:36000});
  expect(result.results[0]?.flags).toEqual(["Billed above receipts"]);
  expect(result.results[2]?.flags).toEqual([]);
});
it("keeps missing orders and incomparable currencies out of totals",()=>{
  const r=reconcile("A,x,1,1,3,EUR","a,A,x,1,4,USD\nb,B,x,1,1,EUR");
  expect(r.totals).toEqual({});
  expect(r.results.map(x=>x.excess)).toEqual([null,null]);
  expect(r.results[1]?.flags).toContain("Order line missing");
});
it("uses minor units and separates duplicates from cross-item credits",()=>{
  const r=reconcile("A,x,2,2,0.10,EUR\nA,y,2,2,200,EUR","1,A,x,1,0.12,EUR\n1,A,x,1,0.11,EUR\n1,A,y,2,180,EUR");
  expect(r.totals).toEqual({EUR:3});
  expect(r.results[0]?.flags).toContain("Repeated invoice and item");
});
it("accepts pasted tabs and zero receipts",()=>{
  const r=reconcile("A\tx\t2\t0\t4.05\tUSD","a,A,x,1,4.05,USD");
  expect(r.totals).toEqual({USD:405});
});
it("rejects ambiguous inputs",()=>{
  for (const data of ["A,x,1,1,-4,EUR","A,x,1,1,4.123,EUR","A,x,1,0,1,EUR\nA,x,1,1,1,EUR","A,x,1,1,2,00,EUR"])
    expect(()=>reconcile(data,sampleBills)).toThrow();
});
