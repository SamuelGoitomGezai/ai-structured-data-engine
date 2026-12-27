// The build embeds the offline application and social image as constants.
const html = "__FORMA_HTML__";
const images = "__FORMA_PREVIEW__";
const variants = {
  "/challenge": ["Would you approve it? · Forma", "Five AI budget extractions. Which ones would you allow into your CRM?"],
  "/match": ["Check invoices against deliveries · Forma", "Spot repeated charges, price changes and items you were billed for but never received."],
};
export async function feedback(request, db) {
  const reply = status => new Response(null, {status,headers:{"cache-control":"no-store"}});
  if (request.method !== "POST") return reply(405);
  if (request.headers.get("origin") !== new URL(request.url).origin) return reply(403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return reply(415);
  if (!request.body) return reply(400);
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes=0, body="";
  while (true) {
    const next=await reader.read();
    if (next.done) break;
    bytes+=next.value.byteLength;
    if (bytes>256) {
      await reader.cancel();
      return reply(413);
    }
    body+=decoder.decode(next.value,{stream:true});
  }
  let data;
  try { data=JSON.parse(body+decoder.decode()); } catch { return reply(400); }
  if (!data || Object.keys(data).length!==3 ||
    !["review","challenge","match","probe"].includes(data.tool) ||
    !["yes","maybe","no"].includes(data.value) ||
    !["accuracy","clarity","import","export","language","other"].includes(data.priority)) return reply(422);
  try {
    const write=await db.prepare(`INSERT INTO feedback(day,tool,value,priority) VALUES(date('now'),?,?,?)
      ON CONFLICT(day,tool,value,priority) DO UPDATE SET votes = votes + 1 WHERE votes < 500`)
      .bind(data.tool,data.value,data.priority).run();
    if (write.meta.changes!==1) return reply(429);
    return reply(201);
  } catch { return reply(503); }
}
export default {
  async fetch(request,env) {
    const path=new URL(request.url).pathname.replace(/\/$/,"") || "/";
    if (path==="/feedback") return feedback(request,env.DB);
    if (!["GET","HEAD"].includes(request.method)) return new Response(null,{status:405});
    const headers={"x-content-type-options":"nosniff","referrer-policy":"no-referrer","x-frame-options":"DENY"};
    if(Object.hasOwn(images,path)) return new Response(request.method==="HEAD"?null:Uint8Array.from(atob(images[path]),c=>c.charCodeAt(0)),
      {headers:{...headers,"content-type":"image/png","cache-control":"public, max-age=3600"}});
    if (path!=="/" && !Object.hasOwn(variants,path)) return new Response("Not found",{status:404});
    const page=variants[path]?html.replace(/<title>[^<]*<\/title>/,"<title>"+variants[path][0]+"</title>")
      .replace(/(<meta property="og:title" content=")[^"]+/, "$1"+variants[path][0])
      .replace(/(<meta property="og:description" content=")[^"]+/, "$1"+variants[path][1])
      .replace("chatgpt.site/forma-review.png","chatgpt.site"+path+".png")
      .replace(/(<meta property="og:image:alt" content=")[^"]+/, "$1"+variants[path][0])
      .replaceAll("chatgpt.site/\"","chatgpt.site"+path+"\""):html;
    return new Response(request.method==="HEAD"?null:page,
      {headers:{...headers,"content-type":"text/html; charset=utf-8","cache-control":"no-cache"}});
  }
};
