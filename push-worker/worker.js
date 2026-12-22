// Rest-timer alerts for Lift Log. Runs free on Cloudflare. The phone says "ring me in 120 seconds"; this waits, then sends one push notification.
// There is nothing secret in this file. The signing key is made inside Cloudflare the first time it runs and never leaves.
import { DurableObject } from "cloudflare:workers";

const APP = "https://rocco-garr.github.io", PAGE = APP + "/lift-log/";
const PUSH_HOSTS = [/(^|\.)push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/];   // only real phone push services
const MAX_SECONDS = 1800, enc = new TextEncoder();
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const join = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

export function checkSub(s) {
  if (!s || typeof s.endpoint !== "string" || s.endpoint.length > 1000 || typeof s.keys?.p256dh !== "string" || typeof s.keys?.auth !== "string") return null;
  let u; try { u = new URL(s.endpoint); } catch { return null; }
  if (u.protocol !== "https:" || u.port || u.username || !PUSH_HOSTS.some(r => r.test(u.hostname))) return null;
  try { if (un64(s.keys.p256dh).length !== 65 || un64(s.keys.auth).length !== 16) return null; } catch { return null; }
  return { endpoint: u.href, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
}
/* RFC 8291 message encryption: only the phone can read the notification. */
export async function encrypt(sub, text, testKeys, testSalt) {
  const ua = un64(sub.keys.p256dh), auth = un64(sub.keys.auth), salt = testSalt || crypto.getRandomValues(new Uint8Array(16));
  const me = testKeys || await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]), pub = new Uint8Array(await crypto.subtle.exportKey("raw", me.publicKey));
  const them = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []), shared = await crypto.subtle.deriveBits({ name: "ECDH", public: them }, me.privateKey, 256);
  const hkdf = async (ikm, s, info, n) => crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: s, info }, await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), n * 8);
  const ikm = await hkdf(shared, auth, join(enc.encode("WebPush: info\0"), ua, pub), 32), cek = await hkdf(ikm, salt, enc.encode("Content-Encoding: aes128gcm\0"), 16), nonce = await hkdf(ikm, salt, enc.encode("Content-Encoding: nonce\0"), 12);
  const body = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]), join(enc.encode(text), Uint8Array.of(2)));
  return join(salt, Uint8Array.of(0, 0, 16, 0, 65), pub, new Uint8Array(body));
}
export async function vapid(endpoint, jwk, pub) {
  const k = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]), j = o => b64u(enc.encode(JSON.stringify(o)));
  const head = j({ typ: "JWT", alg: "ES256" }) + "." + j({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: PAGE });
  return `vapid t=${head}.${b64u(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, enc.encode(head)))}, k=${pub}`;
}

/* One object holds the signing key; one object per phone holds that phone's single timer. */
export class RestTimer extends DurableObject {
  async keys() {
    let k = await this.ctx.storage.get("keys");
    if (!k) { const p = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]); k = { jwk: await crypto.subtle.exportKey("jwk", p.privateKey), pub: b64u(await crypto.subtle.exportKey("raw", p.publicKey)) }; await this.ctx.storage.put("keys", k); }
    return k;
  }
  async publicKey() { return (await this.keys()).pub; }
  /* The first phone to pair owns the worker. Change PAIRING in wrangler.toml to let a new phone pair. */
  async pair(round) { const p = await this.ctx.storage.get("pair"); if (p && p.round === round) return null; const token = b64u(crypto.getRandomValues(new Uint8Array(32))); await this.ctx.storage.put("pair", { round, hash: b64u(await crypto.subtle.digest("SHA-256", enc.encode(token))) }); return token; }
  async allowed(token, round) { const p = await this.ctx.storage.get("pair"); if (!p || p.round !== round || typeof token !== "string" || token.length > 100) return false; const h = b64u(await crypto.subtle.digest("SHA-256", enc.encode(token))); let d = h.length ^ p.hash.length; for (let i = 0; i < h.length; i++) d |= h.charCodeAt(i) ^ p.hash.charCodeAt(i); return d === 0; }
  async sign(endpoint) { const k = await this.keys(); return vapid(endpoint, k.jwk, k.pub); }
  async set(sub, seconds, label) { await this.ctx.storage.put("job", { sub, label, at: Date.now() + seconds * 1000 }); await this.ctx.storage.setAlarm(Date.now() + seconds * 1000); }
  async clear() { await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); }
  async alarm() {
    const job = await this.ctx.storage.get("job"); if (!job) return; await this.ctx.storage.deleteAll();
    if (Date.now() - job.at > 120000) return;                                     // too late to be useful
    const msg = JSON.stringify({ web_push: 8030, notification: { title: "Rest's up", body: job.label ? `Next set: ${job.label}` : "Next set.", navigate: PAGE, tag: "rest", silent: false } });
    const auth = await this.env.TIMERS.get(this.env.TIMERS.idFromName("signing-key")).sign(job.sub.endpoint);
    const r = await fetch(job.sub.endpoint, { method: "POST", redirect: "manual", headers: { authorization: auth, "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "60", urgency: "high", topic: "rest" }, body: await encrypt(job.sub, msg) });
    if (!r.ok) console.log("push failed", r.status);
  }
}

export default {
  async fetch(req, env) {
    const cors = { "access-control-allow-origin": APP, "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "content-type", "access-control-max-age": "86400", "vary": "origin", "cache-control": "no-store", "x-content-type-options": "nosniff" };
    const out = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "content-type": "application/json" } });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.headers.get("origin") && req.headers.get("origin") !== APP) return out({ error: "not allowed" }, 403);
    const path = new URL(req.url).pathname;
    if (req.method === "GET" && path === "/key") return out({ key: await env.TIMERS.get(env.TIMERS.idFromName("signing-key")).publicKey() });
    if (req.method !== "POST" || !["/pair", "/timer", "/cancel"].includes(path)) return out({ error: "not found" }, 404);
    if (req.headers.get("origin") !== APP || Number(req.headers.get("content-length") || 0) > 4096) return out({ error: "not allowed" }, 403);
    const owner = env.TIMERS.get(env.TIMERS.idFromName("signing-key")), round = String(env.PAIRING || "1");
    if (path === "/pair") { const token = await owner.pair(round); return token ? out({ token }) : out({ error: "already paired" }, 409); }
    let b; try { const t = await req.text(); if (t.length > 4096) throw 0; b = JSON.parse(t); } catch { return out({ error: "bad request" }, 400); }
    const sub = checkSub(b?.sub); if (!sub) return out({ error: "bad request" }, 400);
    if (!await owner.allowed(b.token, round)) return out({ error: "not paired" }, 401);
    const id = b64u(await crypto.subtle.digest("SHA-256", enc.encode(sub.endpoint))), box = env.TIMERS.get(env.TIMERS.idFromName("phone:" + id));
    if (path === "/cancel") { await box.clear(); return out({ ok: true }); }
    const s = Math.round(Number(b.seconds)); if (!(s >= 1 && s <= MAX_SECONDS)) return out({ error: "bad request" }, 400);
    await box.set(sub, s, String(b.label || "").replace(/[^\p{L}\p{N} ()'&+,.\/-]/gu, "").slice(0, 60)); return out({ ok: true });
  }
};
