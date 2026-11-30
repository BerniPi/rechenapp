// Einstellungen aus der Umgebung, die Server und Admin gemeinsam brauchen.
//   ANMELDUNG     codes (Einmal-Codes, Standard) | piazzi (Konto mit freigegebener Adresse + Passwort) | bgbb (Microsoft-Schulkonto)
//   MAIL_DOMAIN   erlaubte Adressen, Standard piazzi.at bzw. bgblumenstrasse.at
//   Nur bgbb:     M365_LOGIN_URL (Standard https://login.bgblumenstrasse.at), OEFFENTLICHE_ADRESSE (optional), DEV_M365_EMAIL (nur lokal)
const ANMELDUNG = ['codes', 'piazzi', 'bgbb'].includes(process.env.ANMELDUNG) ? process.env.ANMELDUNG : 'codes';
const STANDARD_DOMAIN = { piazzi: 'piazzi.at', bgbb: 'bgblumenstrasse.at' };
const devEmail = process.env.NODE_ENV !== 'production' ? (process.env.DEV_M365_EMAIL || '').trim().toLowerCase() : '';
const m365UrlRoh = process.env.M365_LOGIN_URL !== undefined
  ? process.env.M365_LOGIN_URL
  : (ANMELDUNG === 'bgbb' && !devEmail ? 'https://login.bgblumenstrasse.at' : '');

module.exports = {
  ANMELDUNG,
  DOMAIN: (process.env.MAIL_DOMAIN || STANDARD_DOMAIN[ANMELDUNG] || '').toLowerCase(),
  M365: {
    url: m365UrlRoh.trim().replace(/\/+$/, ''),
    devEmail,
  },
  ADRESSE: (process.env.OEFFENTLICHE_ADRESSE || '').replace(/\/+$/, ''),
};
