type OrderLine = { order: string; item: string; ordered: number; received: number; price: number; currency: string };
type InvoiceLine = { invoice: string; order: string; item: string; quantity: number; price: number; currency: string };
export const sampleOrders = "PO-42,CHAIR,10,8,150.00,EUR\nPO-42,DESK,2,2,450,EUR\nPO-43,LAMP,4,4,60,EUR";
export const sampleBills = "INV-01,PO-42,CHAIR,6,150,EUR\nINV-02,PO-42,CHAIR,4,150,EUR\nINV-02,PO-42,DESK,2,480,EUR\nINV-03,PO-43,LAMP,4,60,EUR";

function rows<T>(text:string, name:string, read:(fields:string[])=>T) {
  const lines = text.trim().split(/\r?\n/);
  if (!text.trim() || lines.length>500 || text.length>80000)
    throw new Error(name + " needs 1 to 500 rows, up to 80,000 characters.");
  return lines.map((line,i) => {
    try {
      const fields = line.split(/[,\t;]/).map(f=>f.trim());
      if (fields.length!==6 || fields.some(v=>!v || v.length>70 || v.includes('"')))
        throw new Error("Use six unquoted fields, up to 70 characters each.");
      if (!/^[A-Z]{3}$/.test(fields[5]!)) throw new Error("Use a three-letter uppercase currency code.");
      return read(fields);
    } catch (err) {
      throw new Error(name+" row "+(i+1)+" · "+(err as Error).message);
    }
  });
}

function count(v:string, allowZero=false) {
  if (!/^\d{1,5}$/.test(v) || (!allowZero && +v===0))
    throw new Error("Use whole quantities up to 99,999. Only deliveries may be zero.");
  return Number(v);
}

function cents(v:string) {
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(v)) throw new Error("Use a non-negative unit price below one million with a decimal point.");
  const [whole, fraction=""]=v.split(".");
  return Number(whole)*100 + Number(fraction.padEnd(2,"0"));
}

const key = (row:{order:string;item:string})=>JSON.stringify([row.order,row.item]);

// Receipts identify an item but not a specific bill. A supported unit can
// cover at most its actual charge or the negotiated price, whichever is less.
// Exchange argument: taking a unit with a higher cap first never decreases
// support. Reverse that order for the opposite endpoint. Never expand units.
function exposure(lines: InvoiceLine[], order: OrderLine, billed: number) {
  const sorted = [...lines].sort((a,b)=>a.price-b.price);
  function uncovered(items: InvoiceLine[]) {
    let remaining = Math.min(order.received,order.ordered);
    let amount = billed;
    for (const line of items) {
      const matched = Math.min(remaining,line.quantity);
      amount -= matched * Math.min(line.price,order.price);
      remaining -= matched;
    }
    return amount;
  }
  const max = uncovered(sorted);
  return {min: uncovered(sorted.reverse()),max};
}

export function reconcile(ordersText:string, billsText:string) {
  const orders = rows<OrderLine>(ordersText,"Order",v=>({
    order:v[0]!, item:v[1]!, ordered:count(v[2]!), received:count(v[3]!,true), price:cents(v[4]!), currency:v[5]!
  }));
  const invoices = rows<InvoiceLine>(billsText,"Invoice",v=>({
    invoice:v[0]!, order:v[1]!, item:v[2]!, quantity:count(v[3]!), price:cents(v[4]!), currency:v[5]!
  }));
  const byKey = new Map(orders.map(o=>[key(o),o]));
  if (byKey.size!==orders.length) throw new Error("Combine repeated order and item pairs before checking.");
  const grouped = new Map<string,InvoiceLine[]>();
  for (const bill of invoices) {
    const id=key(bill);
    const list=grouped.get(id) ?? [];
    list.push(bill);
    grouped.set(id,list);
  }
  const ids = new Set([...byKey.keys(),...grouped.keys()]);
  const totals = new Map<string,number>();
  const ranges = new Map<string,{min:number;max:number}>();
  const results = [...ids].map(id=>{
    const order=byKey.get(id);
    const lines=grouped.get(id) ?? [];
    const pair=order ?? lines[0]!;
    const flags:string[]=[];
    const quantity=lines.reduce((n,b)=>n+b.quantity,0);
    if (!order) flags.push("Order line missing");
    if (!lines.length) flags.push("No invoice supplied");
    if (new Set(lines.map(l=>l.invoice)).size!==lines.length) flags.push("Repeated invoice and item");
    if (order) {
      if (order.received>order.ordered) flags.push("Receipts exceed order");
      if (quantity>order.ordered) flags.push("Billed above order");
      if (quantity>order.received) flags.push("Billed above receipts");
      if (lines.some(l=>l.currency!==order.currency)) flags.push("Currency mismatch");
      if (lines.some(l=>l.currency===order.currency && l.price!==order.price)) flags.push("Unit price changed");
    }
    // Compare against the contracted price for the smaller of billed, ordered and delivered quantities.
    // Do not offset one item's excess with a credit on another item.
    let range:ReturnType<typeof exposure>|null=null;
    let excess:number|null=null;
    if (order && lines.length && lines.every(l=>l.currency===order.currency)) {
      const billed = lines.reduce((n,l)=>n+l.quantity*l.price,0);
      const supported = Math.min(quantity,order.received,order.ordered)*order.price;
      excess=Math.max(0,billed-supported);
      range=exposure(lines,order,billed);
      const current=ranges.get(order.currency)??{min:0,max:0};
      ranges.set(order.currency,{min:current.min+range.min,max:current.max+range.max});
      if (excess<range.min) flags.push("Discount masks a higher charge");
      if (range.min!==range.max) flags.push("Confirm receipt allocation");
      totals.set(order.currency,(totals.get(order.currency)??0)+excess);
    }
    return {order:pair.order,item:pair.item,contract:order??null,lines,quantity,flags,excess,range};
  });
  return {unit:"hundredths",ranges:Object.fromEntries(ranges),totals:Object.fromEntries(totals),results};
}
