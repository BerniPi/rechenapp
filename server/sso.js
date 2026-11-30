// Anmeldung über den zentralen M365-Login (oauth2-proxy unter login.bgblumenstrasse.at + Caddy forward_auth).
// Ablauf: App → /auth/microsoft (Caddy prüft Anmeldung und setzt X-Auth-Request-*) → App /#sso=<Übergabe> → POST /api/sso/einloesen
const crypto = require('node:crypto');
const E = require('./einstellungen');

const MAX_UEBERGABEN = 1000;
const b64 = (buf) => buf.toString('base64url');

const bereit = (cfg = E.M365) => Boolean(cfg && (cfg.url || cfg.devEmail));
const abmeldeAdresse = (cfg = E.M365) => (cfg && cfg.url ? `${cfg.url}/oauth2/sign_out` : null);

function kopf(req, name) {
  const v = req && req.headers ? req.headers[name] : '';
  if (Array.isArray(v)) return String(v[0] || '').trim();
  return String(v || '').trim();
}

// Identitäts-Header des zentralen Proxys lesen (bzw. DEV_M365_EMAIL lokal außerhalb von production)
function ausAnfrage(req, cfg = E.M365) {
  if (cfg && cfg.url) {
    return {
      email: kopf(req, 'x-auth-request-email'),
      preferredUsername: kopf(req, 'x-auth-request-preferred-username'),
      userId: kopf(req, 'x-auth-request-user'),
    };
  }
  if (cfg && cfg.devEmail) {
    return {
      email: cfg.devEmail,
      preferredUsername: cfg.devEmail,
      userId: `dev:${cfg.devEmail}`,
    };
  }
  return { email: '', preferredUsername: '', userId: '' };
}

// Einmalige Übergabe an die App (60 s), damit der Geräteschlüssel nie in einer Adresse steht
const uebergaben = new Map(); // token → { spielerId, bis }
function uebergabe(spielerId) {
  const jetzt = Date.now();
  for (const [k, v] of uebergaben) if (v.bis < jetzt) uebergaben.delete(k);
  while (uebergaben.size >= MAX_UEBERGABEN) {
    const aeltester = uebergaben.keys().next().value;
    if (aeltester === undefined) break;
    uebergaben.delete(aeltester);
  }
  const t = b64(crypto.randomBytes(24));
  uebergaben.set(t, { spielerId, bis: jetzt + 60e3 });
  return t;
}
function einloesen(t) {
  const u = uebergaben.get(String(t || ''));
  uebergaben.delete(String(t || ''));
  return u && u.bis > Date.now() ? u.spielerId : null;
}

setInterval(() => {
  const jetzt = Date.now();
  for (const [k, v] of uebergaben) if (v.bis < jetzt) uebergaben.delete(k);
}, 60e3).unref();

module.exports = { bereit, abmeldeAdresse, ausAnfrage, uebergabe, einloesen };
