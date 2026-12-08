/**
 * Bonsai de Kevin — service de rappels push
 * Cloudflare Worker (offre gratuite) : aucune dépendance, tout repose sur WebCrypto.
 *
 * Rôle : l'app envoie ici son abonnement push et la liste de ses échéances.
 * Chaque heure, un déclencheur planifié (cron) regarde qui doit être prévenu
 * et envoie un récapitulatif chiffré (Web Push, RFC 8291 + VAPID RFC 8292).
 *
 * Liaison requise : un espace KV nommé « KV ».
 * Variables facultatives : VAPID_SUBJECT (ex. mailto:toi@exemple.fr), ALLOWED_ORIGIN (ex. https://toi.github.io).
 */

const enc = new TextEncoder();
const DAY_SECONDS = 86400;
const KEEP_SECONDS = 180 * DAY_SECONDS; // un abonnement inactif pendant 6 mois est oublié

/* ---------- base64url / octets ---------- */
const b64u = {
  enc(buf) {
    const bytes = new Uint8Array(buf);
    let s = "";
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  dec(str) {
    let s = String(str).replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  }
};
function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
async function sha256hex(text) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text)));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* ---------- chiffrement du message (RFC 8291, aes128gcm) ---------- */
async function hkdf(salt, ikm, info, bits) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bits));
}
async function encryptPayload(plain, uaPublic, authSecret, opts = {}) {
  const asKeys = opts.asKeys || (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]));
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", asKeys.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, asKeys.privateKey, 256));
  const keyInfo = concat(enc.encode("WebPush: info\0"), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, secret, keyInfo, 256);
  const salt = opts.salt || crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 128);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 96);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, concat(plain, new Uint8Array([2]))));
  const header = concat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([asPublic.length]), asPublic); // taille de bloc 4096
  return { body: concat(header, cipher), debug: { secret, ikm, cek, nonce } };
}

/* ---------- identité du serveur (VAPID, RFC 8292) ---------- */
let vapidCache = null;
async function getVapid(env) {
  if (vapidCache) return vapidCache;
  let v = await env.KV.get("vapid", "json");
  if (!v) {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    v = {
      priv: await crypto.subtle.exportKey("jwk", pair.privateKey),
      pub: b64u.enc(await crypto.subtle.exportKey("raw", pair.publicKey))
    };
    await env.KV.put("vapid", JSON.stringify(v));
  }
  return (vapidCache = v);
}
async function vapidAuthorization(env, endpoint) {
  const v = await getVapid(env);
  const host = await env.KV.get("meta:host");
  const subject = env.VAPID_SUBJECT || (host ? `https://${host}` : "mailto:bonsai@localhost.invalid");
  const head = b64u.enc(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u.enc(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey("jwk", v.priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${head}.${claims}`));
  return `vapid t=${head}.${claims}.${b64u.enc(sig)}, k=${v.pub}`;
}

/* ---------- envoi ---------- */
const PUSH_HOSTS = [/(^|\.)push\.apple\.com$/, /^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];
function allowedEndpoint(ep) {
  try {
    const u = new URL(ep);
    return u.protocol === "https:" && PUSH_HOSTS.some((r) => r.test(u.hostname));
  } catch { return false; }
}
async function sendPush(env, sub, message) {
  const { body } = await encryptPayload(enc.encode(JSON.stringify(message)), b64u.dec(sub.keys.p256dh), b64u.dec(sub.keys.auth));
  return fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapidAuthorization(env, sub.endpoint),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(DAY_SECONDS),
      Urgency: "normal"
    },
    body
  });
}

/* ---------- alerte météo (prévisions Open-Meteo, gratuit, sans clé) ---------- */
async function fetchForecast(lat, lon, tz, cache) {
  const ck = `${lat},${lon},${tz}`;
  if (cache && cache.has(ck)) return cache.get(ck);
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_min,temperature_2m_max&timezone=${encodeURIComponent(tz)}&forecast_days=2`;
  const r = await fetch(u);
  if (!r.ok) throw new Error("meteo " + r.status);
  const j = await r.json(), d = j && j.daily;
  if (!d || !Array.isArray(d.time) || !d.time.length) throw new Error("meteo vide");
  const days = d.time.map((t, i) => ({ d: t, min: Number(d.temperature_2m_min[i]), max: Number(d.temperature_2m_max[i]) }));
  if (cache) cache.set(ck, days);
  return days;
}
const HARD_FROST = -5;
const fmtNames = (arr) => { const u = [...new Set(arr)]; return u.length > 5 ? u.slice(0, 5).join(", ") + "…" : u.join(", "); };
const deg = (n) => `${Math.round(n)} °C`;
/* Renvoie la liste des alertes pour ces prévisions : gel (nuit qui vient), gel fort, forte chaleur */
function weatherAlerts(days, wx) {
  const out = [], trees = wx.trees || [];
  if (!days || !days.length || !trees.length) return out;
  const night = (days[1] || days[0]).min;           // la nuit qui vient = minimum de demain matin
  const hot = Math.max(days[0].max, days[1] ? days[1].max : -99);
  const hotDay = days[0].max >= wx.chaleur ? "aujourd'hui" : "demain";
  if (night <= HARD_FROST) {
    out.push({ k: "hardfrost", text: `🥶 Gel fort cette nuit (${deg(night)}) : protège tous tes arbres d'extérieur (voile d'hivernage, pots contre un mur ou à l'abri, paillage sur le substrat).` });
  } else {
    const fragile = trees.filter((t) => t.f && night <= wx.gel - (t.s ? 2 : 0)).map((t) => t.n);
    if (fragile.length) out.push({ k: "frost", text: `🥶 Gel annoncé cette nuit (${deg(night)}) : rentre ${fmtNames(fragile)} à l'abri.` });
  }
  if (hot >= wx.chaleur) out.push({ k: "heat", text: `🔥 Forte chaleur ${hotDay} (${deg(hot)}) : ombre l'après-midi, arrose matin et soir si besoin${trees.length ? ` — ${fmtNames(trees.map((t) => t.n))}` : ""}.` });
  return out;
}
function weatherMessage(days, wx) {
  const al = weatherAlerts(days, wx);
  if (!al.length) return null;
  return { title: "⚠️ Alerte météo", body: al.map((a) => a.text).join("\n").slice(0, 400), tag: "bonsai-meteo", url: "./" };
}

/* ---------- récapitulatif quotidien ---------- */
function localParts(tz, now = new Date()) {
  let fmt;
  try { fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }); }
  catch { fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }); }
  const p = Object.fromEntries(fmt.formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}
function buildMessage(due, date) {
  const late = due.filter((x) => x.d < date).length;
  const groups = new Map();
  for (const x of due) {
    const k = `${x.i || "🌿"} ${x.v}`;
    if (!groups.has(k)) groups.set(k, []);
    if (x.n) groups.get(k).push(x.n);
  }
  const lines = [...groups].map(([k, names]) => (names.length ? `${k} : ${[...new Set(names)].join(", ")}` : k));
  return {
    title: due.length === 1 ? "🌿 1 intervention à faire" : `🌿 ${due.length} interventions à faire`,
    body: ((late ? `${late} en retard\n` : "") + lines.join("\n")).slice(0, 400),
    tag: "bonsai-jour",
    url: "./"
  };
}
async function runDigest(env, now = new Date()) {
  const out = { checked: 0, sent: 0, removed: 0, errors: 0, weather: 0 };
  const cache = new Map();
  let cursor;
  do {
    const page = await env.KV.list({ prefix: "s:", cursor });
    for (const k of page.keys) {
      const rec = await env.KV.get(k.name, "json");
      if (!rec || !rec.sub) continue;
      out.checked++;
      const { date, hour } = localParts(rec.tz, now);
      if (hour < (rec.hour ?? 9)) continue;
      let changed = false, gone = false;
      // 1) récapitulatif des soins
      if (rec.lastNotified !== date) {
        const due = (rec.items || []).filter((it) => it.d <= date);
        if (due.length) {
          try {
            const res = await sendPush(env, rec.sub, buildMessage(due, date));
            if (res.status === 404 || res.status === 410) gone = true;
            else if (res.ok) { rec.lastNotified = date; changed = true; out.sent++; }
            else out.errors++;
          } catch { out.errors++; }
        }
      }
      // 2) alerte météo (une vérification par jour)
      if (!gone && rec.wx && rec.lastWx !== date) {
        try {
          const days = await fetchForecast(rec.wx.lat, rec.wx.lon, rec.tz || "Europe/Paris", cache);
          const msg = weatherMessage(days, rec.wx);
          if (!msg) { rec.lastWx = date; changed = true; }
          else {
            const res = await sendPush(env, rec.sub, msg);
            if (res.status === 404 || res.status === 410) gone = true;
            else if (res.ok) { rec.lastWx = date; changed = true; out.weather++; }
            else out.errors++;
          }
        } catch { out.errors++; }
      }
      if (gone) { await env.KV.delete(k.name); out.removed++; }
      else if (changed) await env.KV.put(k.name, JSON.stringify(rec), { expirationTtl: KEEP_SECONDS });
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}

/* ---------- API HTTP ---------- */
function cors(env, req) {
  return {
    "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Backup-Code",
    "Access-Control-Expose-Headers": "X-Backup-Ts",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin"
  };
}
const json = (data, status, headers) => new Response(JSON.stringify(data), { status: status || 200, headers: { "Content-Type": "application/json", ...headers } });
const clip = (v, n) => String(v ?? "").slice(0, n);

function cleanItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .filter((x) => x && /^\d{4}-\d{2}-\d{2}$/.test(String(x.d)))
    .slice(0, 300)
    .map((x) => ({ i: clip(x.i, 8), v: clip(x.v, 80), n: clip(x.n, 60), d: String(x.d) }));
}

/* ---------- Sauvegarde automatique (une copie par code, remplacée à chaque envoi) ---------- */
const BACKUP_MAX = 24 * 1024 * 1024; // une valeur KV peut faire 25 Mo
const BACKUP_TTL = 400 * 24 * 3600;  // supprimée après ~13 mois sans nouvelle sauvegarde
async function handleBackup(req, env, url, h) {
  const code = req.headers.get("X-Backup-Code") || "";
  if (!/^[A-Za-z0-9]{24,64}$/.test(code)) return json({ error: "Code de sauvegarde invalide" }, 400, h);
  const key = "b:" + (await sha256hex(code)).slice(0, 40); // le code lui-même n'est jamais stocké
  if (url.pathname === "/backup" && req.method === "PUT") {
    const len = parseInt(req.headers.get("Content-Length") || "0");
    if (len > BACKUP_MAX) return json({ error: "Sauvegarde trop volumineuse" }, 413, h);
    const body = await req.text();
    if (body.length > BACKUP_MAX) return json({ error: "Sauvegarde trop volumineuse" }, 413, h);
    if (body.charCodeAt(0) !== 123) return json({ error: "Format invalide" }, 400, h);
    const ts = new Date().toISOString();
    await env.KV.put(key, body, { expirationTtl: BACKUP_TTL, metadata: { ts, size: body.length } });
    return json({ ok: true, ts, size: body.length }, 200, h);
  }
  if (url.pathname === "/restore" && req.method === "POST") {
    const r = await env.KV.getWithMetadata(key);
    if (r.value === null) return json({ error: "Aucune sauvegarde pour ce code" }, 404, h);
    return new Response(r.value, { status: 200, headers: { "Content-Type": "application/json", "X-Backup-Ts": (r.metadata && r.metadata.ts) || "", ...h } });
  }
  if (url.pathname === "/backup" && req.method === "DELETE") {
    await env.KV.delete(key);
    return json({ ok: true }, 200, h);
  }
  return json({ error: "Introuvable" }, 404, h);
}

function cleanWx(x) {
  if (!x || typeof x !== "object") return null;
  const lat = Number(x.lat), lon = Number(x.lon);
  if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return null;
  const clamp = (v, lo, hi, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
  return {
    lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100,
    gel: clamp(x.gel, -10, 10, 2), chaleur: clamp(x.chaleur, 20, 50, 32),
    trees: (Array.isArray(x.trees) ? x.trees : []).slice(0, 100).map((t) => ({ n: clip(t && t.n, 40), f: t && t.f ? 1 : 0, s: t && t.s ? 1 : 0 }))
  };
}

async function handle(req, env) {
  const h = cors(env, req);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (!env.KV) return json({ error: "Liaison KV manquante : ajoute un espace KV nommé « KV » à ce Worker." }, 500, h);
  const origin = req.headers.get("Origin");
  if (env.ALLOWED_ORIGIN && origin && origin !== env.ALLOWED_ORIGIN) return json({ error: "Origine non autorisée" }, 403, h);

  const url = new URL(req.url);
  if (!(await env.KV.get("meta:host"))) await env.KV.put("meta:host", url.hostname);

  if (req.method === "GET" && url.pathname === "/") return new Response("Bonsai de Kevin — service de rappels : OK", { headers: h });
  if (req.method === "GET" && url.pathname === "/vapid") return json({ publicKey: (await getVapid(env)).pub }, 200, h);
  if (url.pathname === "/backup" || url.pathname === "/restore") return handleBackup(req, env, url, h);
  if (req.method !== "POST") return json({ error: "Introuvable" }, 404, h);

  const raw = await req.text();
  if (raw.length > 120000) return json({ error: "Message trop gros" }, 413, h);
  let data;
  try { data = JSON.parse(raw); } catch { return json({ error: "JSON invalide" }, 400, h); }

  if (url.pathname === "/sync") {
    const s = data.subscription;
    if (!s || !allowedEndpoint(s.endpoint) || !s.keys || !s.keys.p256dh || !s.keys.auth) return json({ error: "Abonnement invalide" }, 400, h);
    const key = "s:" + (await sha256hex(s.endpoint)).slice(0, 40);
    const old = await env.KV.get(key, "json");
    const hour = Math.min(23, Math.max(0, parseInt(data.hour) || 9));
    const wx = cleanWx(data.wx);
    const sameWx = !!(old && old.wx && wx && old.wx.lat === wx.lat && old.wx.lon === wx.lon && old.wx.gel === wx.gel && old.wx.chaleur === wx.chaleur);
    const rec = {
      sub: { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } },
      tz: clip(data.tz, 60) || "Europe/Paris",
      hour,
      items: cleanItems(data.items),
      wx,
      lastNotified: old ? old.lastNotified : null,
      lastWx: sameWx ? old.lastWx || null : null, // réglages changés : on revérifie aujourd'hui
      updated: new Date().toISOString()
    };
    await env.KV.put(key, JSON.stringify(rec), { expirationTtl: KEEP_SECONDS });
    return json({ ok: true, items: rec.items.length }, 200, h);
  }

  if (url.pathname === "/unsubscribe") {
    if (!allowedEndpoint(data.endpoint)) return json({ error: "Abonnement invalide" }, 400, h);
    await env.KV.delete("s:" + (await sha256hex(data.endpoint)).slice(0, 40));
    return json({ ok: true }, 200, h);
  }

  if (url.pathname === "/test") {
    if (!allowedEndpoint(data.endpoint)) return json({ error: "Abonnement invalide" }, 400, h);
    const key = "s:" + (await sha256hex(data.endpoint)).slice(0, 40);
    const rec = await env.KV.get(key, "json");
    if (!rec) return json({ ok: false, error: "Abonnement inconnu : active d'abord les notifications." }, 404, h);
    try {
      const res = await sendPush(env, rec.sub, { title: "🌿 Bonsai de Kevin", body: "Les notifications fonctionnent.", tag: "bonsai-test", url: "./" });
      const detail = res.ok ? "" : clip(await res.text(), 300);
      if (res.status === 404 || res.status === 410) await env.KV.delete(key);
      return json({ ok: res.ok, status: res.status, detail }, 200, h);
    } catch (e) {
      return json({ ok: false, status: 0, detail: clip(e && e.message, 200) }, 200, h);
    }
  }
  return json({ error: "Introuvable" }, 404, h);
}

export default {
  fetch(req, env) {
    return handle(req, env).catch((e) => json({ error: "Erreur interne", detail: clip(e && e.message, 200) }, 500, cors(env, req)));
  },
  scheduled(event, env, ctx) {
    ctx.waitUntil(runDigest(env));
  }
};
