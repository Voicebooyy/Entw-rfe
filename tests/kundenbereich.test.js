// NODE_PATH=$(npm root -g) node tests/kundenbereich.test.js [Ordner für Bilder]
// Teil 1: Muster im Browser wie ein Kunde. Teil 2: der echte Dienst gegen einen nachgebauten Supabase-Server.
const { chromium } = require('playwright'), assert = require('assert'), http = require('http'), fs = require('fs'), path = require('path'), dir = path.join(__dirname, '../kundenbereich'), bilder = process.argv[2];
const typ = { '.html': 'text/html', '.js': 'text/javascript' };
(async () => {
  const log = []; let zustand = { ablauf: 3600, gesperrt: false, erneuert: 0 };
  const srv = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); let b = []; q.on('data', d => b.push(d)).on('end', () => {
    const j = (s, d) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(d === undefined ? '' : JSON.stringify(d)); }, roh = Buffer.concat(b), P = u.pathname;
    if (/^\/(auth|rest|storage)\//.test(P)) {
      let daten; try { daten = JSON.parse(roh); } catch { daten = roh.length; } log.push([q.method, P + u.search, daten, q.headers.authorization]);
      if (P === '/auth/v1/otp') return daten.email === 'anna@x.de' ? j(200, {}) : j(403, { message: 'nicht eingetragen' });
      if (P === '/auth/v1/verify') return daten.token === '111222' ? j(200, { access_token: 'A0', refresh_token: 'R0', expires_in: zustand.ablauf }) : j(403, {});
      if (P === '/auth/v1/token') { zustand.erneuert++; return daten.refresh_token === 'R0' ? j(200, { access_token: 'A1', refresh_token: 'R1', expires_in: 3600 }) : j(400, {}); }
      if (P === '/auth/v1/logout') return j(204);
      if (!/^Bearer A[01]$/.test(q.headers.authorization ?? '')) return j(401, {});
      if (P === '/rest/v1/chefs') return j(200, []); if (P === '/rest/v1/kunden') return j(200, zustand.gesperrt ? [] : [{ id: 'k', name: 'Anna', email: 'anna@x.de', bezahlt_bis: '2099-01-01' }]);
      if (P === '/rest/v1/websites') return j(200, [{ id: 'w', kunde: 'k', name: 'Anna', adresse: 'https://a.example/', html: null }]); if (P === '/rest/v1/wuensche') return q.method === 'POST' ? j(201) : j(200, []);
      return j(200, {});
    }
    let f = path.join(dir, P === '/' ? 'index.html' : P); if (P === '/echt/') f = path.join(dir, 'index.html'); else if (P.startsWith('/echt/')) f = path.join(dir, P.slice(6));
    if (P === '/echt/konfig.js') { r.writeHead(200, { 'content-type': 'text/javascript' }); return r.end(`const KONFIG = { url: location.origin, schluessel: 'anon', meldung: 'x@x.de' };`); }
    fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': typ[path.extname(f)] ?? 'text/plain' }); r.end(d); }); }); }).listen(0);
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1100, height: 900 }, locale: 'de-DE', acceptDownloads: true }), p = await c.newPage(), fehler = []; p.setDefaultTimeout(5000);
  p.on('pageerror', e => fehler.push(e.message)); p.on('dialog', d => d.accept()); const meldungen = []; await c.route(/formsubmit\.co/, r => { meldungen.push(r.request().postData()); r.fulfill({ status: 200, body: '{}' }); }); await c.route(/polywerk-websites\.de/, r => r.abort());
  const O = `http://localhost:${srv.address().port}`, kn = t => p.getByRole('button', { name: t, exact: true }).first().click(), text = () => p.locator('#main').innerText(), warte = t => p.waitForFunction(t => document.querySelector('#main').innerText.includes(t), t), bild = n => bilder && p.screenshot({ path: `${bilder}/${n}.png`, fullPage: true });
  // Teil 1: Anmelden
  await p.goto(O + '/'); await bild('k-anmelden'); await p.fill('#mail', 'Fremd@x.example'); await kn('Code schicken'); await warte('Code eingeben'); await p.fill('#code', '123456'); await warte('stimmt nicht'); await kn('Andere Adresse');
  await p.fill('#mail', ' Kunde@Muster.example '); await kn('Code schicken'); await warte('Code eingeben'); await p.fill('#code', '12 34-5x'); assert.equal(await p.inputValue('#code'), '12345'); await p.fill('#code', '000000'); await warte('stimmt nicht'); await p.fill('#code', '123456'); await warte('Muster-Café'); assert.match(await text(), /bezahlt bis[\s\S]*Selbst bearbeiten[\s\S]*erledigt/); await p.waitForTimeout(300); await bild('k-kunde');
  assert.equal(await p.locator('.bild iframe').getAttribute('sandbox'), '');
  // Wunsch mit Foto; Skript im Text bleibt Text; zu großes oder falsches Foto wird abgelehnt
  await kn('Änderung wünschen'); await p.fill('#text', 'Cappuccino 3,80 € <img src=x onerror=alert(1)>'); await p.setInputFiles('#fotos', { name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') }); await kn('Absenden'); await warte('nur Fotos'); await p.setInputFiles('#fotos', { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }); await kn('Absenden'); await warte('Ihr Wunsch ist angekommen'); assert.match(await text(), /<img src=x onerror=alert\(1\)>[\s\S]*in Arbeit/);
  // Selbst bearbeiten: Werkzeug öffnet die eigene Seite, Absenden schickt die neue Datei
  await kn('Selbst bearbeiten'); const w = p.frameLocator('.werkzeug iframe'); await w.locator('#save').waitFor(); assert.equal(await w.locator('#save').innerText(), 'Absenden'); assert.equal(await w.locator('.steps').isVisible(), false);
  await kn('Schließen'); assert.equal(await p.locator('.werkzeug').count(), 0); await kn('Selbst bearbeiten'); await w.locator('#notice-text').fill('Heute Livemusik'); await kn('Schließen'); await p.getByRole('button', { name: 'Ohne Absenden schließen?' }).waitFor(); await w.locator('#notice-until').fill('2099-12-31'); await bild('k-werkzeug'); await w.locator('#save').click(); await warte('stellen sie online'); assert.equal(await p.locator('.werkzeug').count(), 0); assert.match(await text(), /Selbst bearbeitet/);
  // Polywerk: sieht die Wünsche, lädt die Datei, hakt ab, sperrt und öffnet
  await kn('Polywerk'); await warte('2 offene Änderungen'); await bild('k-polywerk'); const [dl] = await Promise.all([p.waitForEvent('download'), kn('Neue index.html laden')]); assert.equal(dl.suggestedFilename(), 'index.html'); assert.match(fs.readFileSync(await dl.path(), 'utf8'), /Heute Livemusik/); await kn('Ist online, erledigt'); await warte('1 offene Änderung');
  await kn('Kunde, nicht bezahlt'); await warte('Ihr Pflege-Paket ist am'); assert.doesNotMatch(await text(), /Änderung wünschen/); assert.match(await text(), /bleibt online/); await bild('k-gesperrt');
  await kn('Polywerk'); await warte('Kunden'); await p.getByLabel('Malerbetrieb Beispiel: bezahlt bis').fill('2099-01-01'); await p.locator('li', { hasText: 'abgelaufen@muster.example' }).getByRole('button', { name: 'Speichern' }).click(); await p.waitForFunction(() => !document.querySelector('#main').innerText.includes('gesperrt')); await kn('Kunde, nicht bezahlt'); await warte('Änderung wünschen');
  await kn('Polywerk'); await warte('Kunden'); await kn('Kunde eintragen'); await p.fill('#name', 'Neu GmbH'); await p.fill('#email', 'Neu@x.example'); await p.fill('#bis', '2099-01-01'); await kn('Speichern'); await warte('neu@x.example'); await p.locator('li', { hasText: 'neu@x.example' }).getByRole('button', { name: 'Website eintragen' }).click(); await p.fill('#adresse', 'http://unsicher.de'); await kn('Speichern'); await warte('mit https://'); await p.fill('#adresse', 'https://neu.example/'); await kn('Speichern'); await warte('https://neu.example/');
  await kn('Kunde'); await warte('Pflege-Paket bezahlt'); await p.setViewportSize({ width: 360, height: 740 }); assert.equal(await p.evaluate('document.documentElement.scrollWidth'), 360); await bild('k-handy'); await p.setViewportSize({ width: 1100, height: 900 });
  // Teil 2: echter Dienst
  await p.goto(O + '/echt/'); assert.equal(await p.locator('#muster').isVisible(), false); await p.fill('#mail', 'fremd@x.de'); await kn('Code schicken'); await warte('Code eingeben'); /* verrät nicht, ob die Adresse eingetragen ist */ await kn('Andere Adresse');
  zustand.ablauf = 30; await p.fill('#mail', 'anna@x.de'); await kn('Code schicken'); await warte('Code eingeben'); await p.fill('#code', '999999'); await warte('stimmt nicht'); await p.fill('#code', '111222'); await warte('Pflege-Paket bezahlt'); assert.equal(zustand.erneuert, 1, 'nur eine Erneuerung trotz mehrerer Anfragen');
  await kn('Änderung wünschen'); await p.fill('#text', 'Bitte ändern'); await p.setInputFiles('#fotos', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('jpg') }); await kn('Absenden'); await warte('Ihr Wunsch ist angekommen'); const post = log.find(x => x[0] === 'POST' && x[1] === '/rest/v1/wuensche'), foto = log.find(x => x[1].startsWith('/storage/')); assert.match(foto[1], /^\/storage\/v1\/object\/fotos\/w\/[\w-]{36}\.jpg$/); assert.deepEqual(post[2].fotos, [foto[1].slice(25)]); assert.equal(post[3], 'Bearer A1'); assert.equal(meldungen.length, 1); assert.doesNotMatch(meldungen[0], /Bitte ändern/);
  await p.reload(); await warte('Pflege-Paket bezahlt'); /* bleibt angemeldet */ zustand.gesperrt = true; await p.reload(); await warte('neu an'); /* nach 30 Tagen liefert die Datenbank nichts mehr */ assert.equal(await p.evaluate("localStorage.getItem('pw_anmeldung')"), null);
  assert.deepEqual(fehler, []); console.log('alles ok'); await b.close(); srv.close();
})().catch(async e => { console.error(e); process.exit(1); });
