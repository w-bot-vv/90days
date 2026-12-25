/*
 * Meditace – upozornění, když není splněný měsíční cíl.
 *
 * Potřebuje: KV namespace připojený jako DB a Cron Trigger "0 17 * * *".
 * Klíče pro odesílání si vyrobí sám při prvním použití a uloží do KV.
 * Z appky dostává jen počty meditací za měsíc, žádné názvy.
 */
const APP_ORIGIN = "https://w-bot-vv.github.io";
const APP_URL = APP_ORIGIN + "/90days/meditace/";
const MAX_DEVICES = 5;
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/];

const enc = new TextEncoder();
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

async function vapid(env) {
  let k = await env.DB.get("vapid", "json");
  if (!k) {
    const p = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    k = { priv: await crypto.subtle.exportKey("jwk", p.privateKey), pub: b64(await crypto.subtle.exportKey("raw", p.publicKey)) };
    await env.DB.put("vapid", JSON.stringify(k));
  }
  return k;
}
async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}
/* šifrování zprávy podle RFC 8291 (aes128gcm) */
async function encrypt(sub, text) {
  const ua = un64(sub.keys.p256dh), auth = un64(sub.keys.auth), salt = crypto.getRandomValues(new Uint8Array(16));
  const me = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", me.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, me.privateKey, 256));
  const ikm = await hkdf(auth, secret, cat(enc.encode("WebPush: info\0"), ua, pub), 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(enc.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, pub.length]), pub, body);
}
async function send(env, sub, msg) {
  const k = await vapid(env);
  const key = await crypto.subtle.importKey("jwk", k.priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" }))) + "." +
    b64(enc.encode(JSON.stringify({ aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: APP_URL })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(head));
  return fetch(sub.endpoint, {
    method: "POST",
    headers: { "Authorization": `vapid t=${head}.${b64(sig)}, k=${k.pub}`, "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", "TTL": "86400", "Urgency": "normal" },
    body: await encrypt(sub, JSON.stringify(msg)),
  });
}

/* Kdy a co poslat: 20. den, 4 dny před koncem a poslední den, jen když cíl chybí. */
export function reminder(rec, now) {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(now).split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate(), left = last - d;
  if (d !== 20 && left !== 4 && left !== 0) return null;
  const miss = rec.goal - ((rec.months || {})[`${y}-${String(m).padStart(2, "0")}`] || 0);
  if (miss <= 0) return null;
  const what = miss === 1 ? "chybí 1 meditace" : miss < 5 ? `chybí ${miss} meditace` : `chybí ${miss} meditací`;
  return { title: "Chvilka pro sebe", badge: miss,
    body: left ? `Do měsíčního cíle ti ${what}. ${left < 5 ? "Zbývají" : "Zbývá"} ještě ${left} ${left < 5 ? "dny" : "dní"}.` : `Dnes je poslední den měsíce a do cíle ti ${what}.` };
}
const cleanState = b => ({
  goal: Math.min(31, Math.max(1, Math.round(Number(b.goal)) || 2)),
  months: Object.fromEntries(Object.entries(b.months || {}).filter(([k, v]) => /^\d{4}-\d\d$/.test(k) && Number.isInteger(v)).slice(-3)),
});

export default {
  async fetch(req, env) {
    const cors = { "Access-Control-Allow-Origin": APP_ORIGIN, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Vary": "Origin" };
    const out = (t, s = 200) => new Response(t, { status: s, headers: { ...cors, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (!env.DB) return out("V Cloudflare chybí úložiště: připoj KV jako DB.", 500);
    if (req.headers.get("Origin") !== APP_ORIGIN) return out("Forbidden", 403);
    const path = new URL(req.url).pathname;
    if (req.method === "GET" && path === "/key") return out((await vapid(env)).pub);
    if (req.method !== "POST") return out("Not found", 404);
    let b; try { const t = await req.text(); if (t.length > 5000) throw 0; b = JSON.parse(t); } catch (e) { return out("Neplatná data", 400); }
    if (!/^[0-9a-f]{32}$/.test(b.id || "")) return out("Neplatné zařízení", 400);
    const key = "dev:" + b.id, rec = await env.DB.get(key, "json");
    if (path === "/sub") {
      let host = ""; try { const u = new URL(b.sub.endpoint); if (u.protocol === "https:") host = u.hostname; } catch (e) {}
      if (!PUSH_HOSTS.some(h => h.test(host)) || !b.sub.keys || !b.sub.keys.p256dh || !b.sub.keys.auth) return out("Neplatné přihlášení", 400);
      if (!rec && (await env.DB.list({ prefix: "dev:" })).keys.length >= MAX_DEVICES) return out("Příliš mnoho zařízení", 403);
      await env.DB.put(key, JSON.stringify({ sub: { endpoint: b.sub.endpoint, keys: { p256dh: b.sub.keys.p256dh, auth: b.sub.keys.auth } }, ...cleanState(b) }));
      return out("ok");
    }
    if (path === "/off") { await env.DB.delete(key); return out("ok"); }
    if (!rec) return out("Zařízení není přihlášené, zapni upozornění znovu.", 404);
    if (path === "/state") { await env.DB.put(key, JSON.stringify({ sub: rec.sub, ...cleanState(b) })); return out("ok"); }
    if (path === "/test") {
      const r = await send(env, rec.sub, { title: "Meditace", body: "Upozornění fungují." });
      return r.ok ? out("ok") : out("Upozornění se nepodařilo odeslat (" + r.status + ")", 502);
    }
    return out("Not found", 404);
  },
  async scheduled(ev, env) {
    const { keys } = await env.DB.list({ prefix: "dev:" });
    for (const { name } of keys) {
      const rec = await env.DB.get(name, "json"), msg = rec && reminder(rec, new Date(ev.scheduledTime));
      if (!msg) continue;
      const r = await send(env, rec.sub, msg);
      if (r.status === 404 || r.status === 410) await env.DB.delete(name);
      else if (!r.ok) console.log("push", r.status, await r.text());
    }
  },
};
