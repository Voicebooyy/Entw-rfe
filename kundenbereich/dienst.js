'use strict';
/* Zwei Dienste mit denselben Funktionen: echt (Supabase) und muster (erfundene Daten im Speicher). */
class Fehler extends Error {}
const heute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());

function echterDienst({ url, schluessel, meldung }) {
  const MERK = 'pw_anmeldung', lies = () => { try { return JSON.parse(localStorage.getItem(MERK)); } catch { return null; } }, merke = x => x ? localStorage.setItem(MERK, JSON.stringify(x)) : localStorage.removeItem(MERK);
  let erneuern = null;
  async function roh(pfad, { method = 'GET', daten, kopf = {}, ausweis } = {}) {
    try { return await fetch(url + pfad, { method, headers: { apikey: schluessel, ...(ausweis ? { Authorization: 'Bearer ' + ausweis } : {}), ...(daten instanceof Blob ? { 'Content-Type': daten.type } : { 'Content-Type': 'application/json' }), ...kopf }, body: daten === undefined ? undefined : daten instanceof Blob ? daten : JSON.stringify(daten) }); }
    catch { throw new Fehler('Keine Verbindung. Bitte versuchen Sie es gleich noch einmal.'); }
  }
  const alsAnmeldung = d => merke({ ausweis: d.access_token, erneuern: d.refresh_token, bis: Date.now() + d.expires_in * 1000 });
  /* Ein Ausweis gilt eine Stunde und wird leise erneuert. Mehrere Anfragen teilen sich eine Erneuerung, weil jeder Erneuerungs-Schlüssel nur einmal gilt. */
  async function ausweis() {
    const a = lies(); if (!a) throw new Fehler('abgemeldet');
    if (a.bis - Date.now() > 60000) return a.ausweis;
    erneuern ??= (async () => { const r = await roh('/auth/v1/token?grant_type=refresh_token', { method: 'POST', daten: { refresh_token: a.erneuern } }); if (r.status >= 500) throw new Fehler('Der Dienst antwortet gerade nicht.'); if (!r.ok) { merke(null); throw new Fehler('abgemeldet'); } alsAnmeldung(await r.json()); })().finally(() => { erneuern = null; });
    await erneuern; return lies().ausweis;
  }
  async function frage(pfad, opt = {}) {
    const r = await roh(pfad, { ...opt, ausweis: await ausweis() });
    if (r.status === 401) { merke(null); throw new Fehler('abgemeldet'); }
    if (r.status === 403) throw new Fehler('Das ist gerade nicht erlaubt. Ihr Pflege-Paket ist vielleicht abgelaufen, oder es sind schon 20 Wünsche offen.');
    if (!r.ok) throw new Fehler('Das hat nicht geklappt. Bitte versuchen Sie es gleich noch einmal.');
    return r;
  }
  const db = async (tabelle, zusatz = '', opt = {}) => { const r = await frage(`/rest/v1/${tabelle}${zusatz}`, opt); return r.status === 204 || r.status === 201 && !opt.kopf?.Prefer?.includes('representation') ? null : r.json(); };
  const speichern = async (tabelle, id, felder) => (await db(tabelle, id ? `?id=eq.${id}` : '', { method: id ? 'PATCH' : 'POST', daten: felder, kopf: { Prefer: 'return=representation' } }))[0];
  return {
    angemeldet: () => !!lies(),
    async codeAnfordern(email) { const r = await roh('/auth/v1/otp', { method: 'POST', daten: { email, create_user: true } }); if (r.status === 429) throw new Fehler('Zu viele Versuche. Bitte warten Sie eine Minute.'); if (r.status >= 500) throw new Fehler('Der Code konnte nicht verschickt werden.'); /* unbekannte Adressen melden wir nicht */ },
    async anmelden(email, code) { const r = await roh('/auth/v1/verify', { method: 'POST', daten: { type: 'email', email, token: code } }); if (r.status === 429) throw new Fehler('Zu viele Versuche. Bitte warten Sie eine Minute.'); if (!r.ok) throw new Fehler('Der Code stimmt nicht oder ist abgelaufen.'); alsAnmeldung(await r.json()); },
    async abmelden() { try { await roh('/auth/v1/logout?scope=local', { method: 'POST', ausweis: await ausweis() }); } catch { /* ohne Verbindung wenigstens hier abmelden */ } merke(null); },
    vergessen: () => merke(null),
    async laden() {
      const chef = (await db('chefs', '?select=email')).length > 0, kunden = await db('kunden', '?select=*&order=name');
      if (!chef && !kunden.length) throw new Fehler('abgemeldet'); // Anmeldung älter als 30 Tage oder nicht mehr eingetragen
      const [websites, wuensche] = await Promise.all([db('websites', '?select=*&order=name'), db('wuensche', '?select=*&order=erstellt.desc&limit=200')]);
      return { chef, kunden, websites, wuensche };
    },
    async wunsch({ website, art, text = '', html = null, fotos = [], kunde }) {
      const namen = [];
      for (const f of fotos) { const n = `${website}/${crypto.randomUUID()}.${({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' })[f.type] ?? 'heic'}`; await frage(`/storage/v1/object/fotos/${n}`, { method: 'POST', daten: f }); namen.push(n); }
      await db('wuensche', '', { method: 'POST', daten: { website, art, text, html, fotos: namen }, kopf: { Prefer: 'return=minimal' } });
      if (meldung) fetch('https://formsubmit.co/ajax/' + meldung, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ _subject: 'Neue Änderung im Kundenbereich', Betrieb: kunde }) }).catch(() => {}); // nur der Hinweis, der Inhalt bleibt in der Datenbank
    },
    foto: async n => URL.createObjectURL(await (await frage('/storage/v1/object/authenticated/fotos/' + n)).blob()),
    kunde: (id, f) => speichern('kunden', id, f), website: (id, f) => speichern('websites', id, f), erledigt: id => speichern('wuensche', id, { status: 'erledigt' }),
  };
}

function musterDienst() {
  const id = () => crypto.randomUUID(), tag = n => { const d = new Date(); d.setDate(d.getDate() + n); return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(d); }, zeit = n => new Date(Date.now() + n * 864e5).toISOString(), bilder = {};
  const D = { kunden: [{ id: 'k1', name: 'Muster-Café', email: 'kunde@muster.example', bezahlt_bis: tag(24) }, { id: 'k2', name: 'Malerbetrieb Beispiel', email: 'abgelaufen@muster.example', bezahlt_bis: tag(-3) }],
    websites: [{ id: 'w1', kunde: 'k1', name: 'Muster-Café', adresse: 'https://polywerk-websites.de/beispiel/', html: null }, { id: 'w2', kunde: 'k2', name: 'Malerbetrieb Beispiel', adresse: 'https://maler.example/', html: null }],
    wuensche: [{ id: 'x1', website: 'w1', art: 'wunsch', text: 'Bitte das Foto vom Gastraum austauschen, das neue ist angehängt.', html: null, fotos: [], status: 'erledigt', erstellt: zeit(-9) }] };
  let wer = null; const warte = () => new Promise(r => setTimeout(r, 250)), finde = (l, i) => D[l].find(x => x.id === i), kopie = x => structuredClone(x);
  const setze = async (l, i, f) => { await warte(); if (i) return Object.assign(finde(l, i), f); const n = { id: id(), html: null, ...f }; D[l].push(n); return n; };
  return {
    muster: true, angemeldet: () => !!wer, async codeAnfordern() { await warte(); },
    async anmelden(email, code) { await warte(); if (code !== '123456') throw new Fehler('Der Code stimmt nicht oder ist abgelaufen. Im Muster ist es 123456.'); if (email !== 'polywerk@muster.example' && !D.kunden.some(k => k.email === email)) throw new Fehler('Der Code stimmt nicht oder ist abgelaufen.'); wer = email; },
    async abmelden() { wer = null; }, vergessen() { wer = null; },
    async laden() {
      await warte(); if (!wer) throw new Fehler('abgemeldet'); D.websites[0].html ??= await fetch('muster-seite.html').then(r => r.text());
      if (wer === 'polywerk@muster.example') return kopie({ chef: true, ...D });
      const k = D.kunden.find(x => x.email === wer), an = k.bezahlt_bis >= heute(), w = an ? D.websites.filter(x => x.kunde === k.id) : [];
      return kopie({ chef: false, kunden: [k], websites: w, wuensche: D.wuensche.filter(x => w.some(y => y.id === x.website)) });
    },
    async wunsch({ website, art, text = '', html = null, fotos = [] }) { await warte(); D.wuensche.unshift({ id: id(), website, art, text, html, fotos: fotos.map(f => { const n = id(); bilder[n] = URL.createObjectURL(f); return n; }), status: 'offen', erstellt: zeit(0) }); },
    foto: async n => bilder[n], kunde: (i, f) => setze('kunden', i, f), website: (i, f) => setze('websites', i, f), erledigt: i => setze('wuensche', i, { status: 'erledigt' }),
  };
}
