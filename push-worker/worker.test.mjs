// Runs the real worker in Cloudflare's own runtime with a fake phone service. In a copy of this folder: npm i miniflare@4 http_ece && node --test worker.test.mjs
import test from "node:test"; import assert from "node:assert/strict"; import crypto from "node:crypto"; import fs from "node:fs";
import { Miniflare, Response } from "miniflare"; import * as ece from "http_ece";
const APP="https://rocco-garr.github.io", ua=crypto.createECDH("prime256v1"); ua.generateKeys(); const auth=crypto.randomBytes(16), sent=[];
const sub=(endpoint="https://web.push.apple.com/abc")=>({ endpoint, keys:{ p256dh:ua.getPublicKey("base64url"), auth:auth.toString("base64url") } });
const mf=new Miniflare({ modules:true, script:fs.readFileSync("worker.js","utf8"), compatibilityDate:"2026-07-01", durableObjects:{ TIMERS:{ className:"RestTimer", useSQLite:true } }, outboundService:async r=>{ sent.push({ url:r.url, h:Object.fromEntries(r.headers), body:Buffer.from(await r.arrayBuffer()), at:Date.now() }); return new Response(null,{status:201}); } });
let TOKEN; const call=(p,b,o=APP,m="POST")=>mf.dispatchFetch("https://w.test"+p,{ method:m, headers:{ ...(o?{origin:o}:{}), "content-type":"application/json" }, body:m==="POST"?JSON.stringify({token:TOKEN,...b}):undefined }), wait=ms=>new Promise(r=>setTimeout(r,ms));
test.after(()=>mf.dispose());
test("only the first phone can pair", async()=>{ assert.equal((await call("/timer",{sub:sub(),seconds:1})).status,401); TOKEN=(await (await call("/pair",{})).json()).token; assert.ok(TOKEN.length>40); assert.equal((await call("/pair",{})).status,409); assert.equal((await call("/timer",{sub:sub(),seconds:1,token:"guess"})).status,401); });
test("rings on time, readable only by the phone, signed correctly", async()=>{
  const { key }=await (await call("/key",null,APP,"GET")).json(), t0=Date.now(); assert.equal((await call("/timer",{sub:sub(),seconds:2,label:"Bench <b>Press</b>"})).status,200); await wait(3200);
  assert.equal(sent.length,1); const s=sent[0]; assert.ok(s.at-t0>1800&&s.at-t0<3000,`took ${s.at-t0} ms`); assert.equal(s.h.urgency,"high");
  const m=JSON.parse(ece.decrypt(s.body,{version:"aes128gcm",privateKey:ua,authSecret:auth.toString("base64url")}).toString()); assert.equal(m.web_push,8030); assert.equal(m.notification.title,"Rest's up"); assert.doesNotMatch(m.notification.body,/[<>]/);
  const [,jwt,k]=s.h.authorization.match(/^vapid t=(.+), k=(.+)$/); assert.equal(k,key); const [h,c,g]=jwt.split("."), raw=Buffer.from(k,"base64url"), pub=crypto.createPublicKey({format:"jwk",key:{kty:"EC",crv:"P-256",x:raw.subarray(1,33).toString("base64url"),y:raw.subarray(33).toString("base64url")}});
  assert.ok(crypto.verify("sha256",Buffer.from(h+"."+c),{key:pub,dsaEncoding:"ieee-p1363"},Buffer.from(g,"base64url"))); assert.equal(JSON.parse(Buffer.from(c,"base64url")).aud,"https://web.push.apple.com");
});
test("a new timer replaces the old one, and cancel stops it", async()=>{ sent.length=0; await call("/timer",{sub:sub(),seconds:1}); await call("/timer",{sub:sub(),seconds:3}); await wait(1800); assert.equal(sent.length,0); await call("/cancel",{sub:sub()}); await wait(2200); assert.equal(sent.length,0); });
test("turns away everyone else", async()=>{ sent.length=0;
  for (const o of ["https://evil.example",null]) assert.equal((await call("/timer",{sub:sub(),seconds:1},o)).status,403);
  for (const u of ["http://web.push.apple.com/a","https://evil.example/a","https://web.push.apple.com.evil.example/a","https://user@web.push.apple.com/a","https://web.push.apple.com:8443/a","https://169.254.169.254/","file:///etc/passwd","x"]) assert.equal((await call("/timer",{sub:sub(u),seconds:1})).status,400,u);
  for (const n of [0,-5,99999,"abc",null]) assert.equal((await call("/timer",{sub:sub(),seconds:n})).status,400,String(n));
  assert.ok([400,403].includes((await call("/timer",{sub:sub(),seconds:1,label:"x".repeat(9000)})).status)); assert.equal((await call("/nope",{})).status,404); await wait(1300); assert.equal(sent.length,0);
});
