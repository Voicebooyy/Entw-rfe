'use strict';
const dienst = KONFIG.url ? echterDienst(KONFIG) : musterDienst();
const $ = s => document.querySelector(s), main = $('#main'), datum = d => d ? d.slice(0, 10).split('-').reverse().join('.') : '';
/* Alle Inhalte gehen als Text hinein, nie als HTML. */
function h(t, p, ...kinder) {
  const [n, ...c] = t.split('.'), e = document.createElement(n); if (c.length) e.className = c.join(' ');
  for (const [k, v] of Object.entries(p ?? {})) if (v === undefined || v === null || v === false) continue; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  e.append(...kinder.flat(9).filter(x => x !== null && x !== undefined && x !== false)); return e;
}
const knopf = (t, onclick, art = '') => h('button' + (art && '.' + art), { type: 'button', onclick }, t);
function zeige(...inhalt) { main.replaceChildren(...inhalt.flat(9).filter(Boolean)); scrollTo(0, 0); }
let D = null;

/* Führt etwas aus, sperrt solange die Knöpfe und zeigt Fehler an Ort und Stelle. */
async function tu(wo, aufgabe) {
  const ks = [...wo.querySelectorAll('button')], meld = wo.querySelector('[role=alert]') ?? wo.appendChild(h('p.rot', { role: 'alert' })); meld.textContent = ''; ks.forEach(k => { k.disabled = true; });
  try { await aufgabe(); return true; } catch (e) { if (e instanceof Fehler && e.message === 'abgemeldet') { dienst.vergessen(); anmelden('Bitte melden Sie sich neu an.'); } else { meld.textContent = e instanceof Fehler ? e.message : 'Das hat nicht geklappt. Bitte versuchen Sie es noch einmal.'; if (!(e instanceof Fehler)) console.error(e); } return false; } finally { ks.forEach(k => { k.disabled = false; }); }
}

/* ===== Anmelden: E-Mail, dann Code ===== */
function anmelden(hinweis) {
  D = null; $('#abmelden').hidden = true;
  const mail = h('input', { type: 'email', id: 'mail', autocomplete: 'email', required: true, autofocus: true });
  const form = h('form', { onsubmit: e => { e.preventDefault(); const m = mail.value.trim().toLowerCase(); tu(form, () => dienst.codeAnfordern(m)).then(ok => ok && code(m)); } }, h('label', null, 'Ihre E-Mail-Adresse', mail), h('button.haupt', { type: 'submit' }, 'Code schicken'));
  zeige(h('h1', null, 'Anmelden'), h('p.leise', null, hinweis ?? 'Sie bekommen einen Code per E-Mail. Ein Passwort brauchen Sie nicht.'), form); mail.focus();
}
function code(mail) {
  const feld = h('input.code', { id: 'code', inputMode: 'numeric', autocomplete: 'one-time-code', required: true, pattern: '[0-9]{6}', title: 'Sechs Ziffern', oninput: () => { feld.value = feld.value.replace(/\D/g, '').slice(0, 6); if (feld.value.length === 6) form.requestSubmit(); } });
  const form = h('form', { onsubmit: e => { e.preventDefault(); tu(form, async () => { await dienst.anmelden(mail, feld.value); await laden(); }).then(ok => { if (!ok && feld.isConnected) { feld.value = ''; feld.focus(); } }); } }, h('label', null, 'Code aus der E-Mail', feld), h('div.reihe', null, h('button.haupt', { type: 'submit' }, 'Anmelden'), knopf('Andere Adresse', () => anmelden(), 'link')));
  zeige(h('h1', null, 'Code eingeben'), h('p.leise', null, `Ist ${mail} bei uns eingetragen, kommt gleich ein Code mit sechs Ziffern an. Schauen Sie auch im Spam-Ordner nach.`), form); feld.focus();
}
async function laden() { D = await dienst.laden(); $('#abmelden').hidden = false; D.chef ? chef() : kunde(); main.focus({ preventScroll: true }); }

/* ===== Vorschau: das HTML läuft abgeschottet, ohne Skripte und ohne Zugriff auf den Kundenbereich ===== */
const mitBasis = (html, adresse) => html.replace(/<head>/i, () => `<head><base href="${adresse.replace(/"/g, '&quot;')}">`);
const vorschau = w => h('div.bild', { 'aria-hidden': 'true' }, w.html && h('iframe', { sandbox: '', tabIndex: -1, title: '', srcdoc: mitBasis(w.html, w.adresse), loading: 'lazy' }));
const wunschText = x => x.art === 'bearbeitet' ? 'Selbst bearbeitet: Zeiten, Karte oder Hinweise' : x.text;
const fotos = x => x.fotos.length ? h('div.reihe.fotos', null, x.fotos.map(n => { const b = h('img', { alt: 'Foto zum Wunsch' }); dienst.foto(n).then(u => { b.src = u; }).catch(() => { b.alt = 'Foto nicht erreichbar'; }); return D.chef ? h('a', { href: '#', onclick: e => { e.preventDefault(); if (b.src) h('a', { href: b.src, download: n.split('/').pop() }).click(); }, title: 'Foto laden' }, b) : b; })) : null;

/* ===== Kunde ===== */
function kunde(meldung) {
  const k = D.kunden[0], an = k.bezahlt_bis && k.bezahlt_bis >= heute();
  if (!an) return zeige(h('h1', null, k.name), h('p', null, h('span.rot', null, k.bezahlt_bis ? `Ihr Pflege-Paket ist am ${datum(k.bezahlt_bis)} abgelaufen.` : 'Sie haben noch kein Pflege-Paket.')), h('p', null, 'Ihre Website bleibt online und gehört Ihnen. Änderungen können Sie wieder schicken, sobald das Paket bezahlt ist.'),
    h('h2', null, 'Pflege-Paket buchen'), h('p', null, h('b', null, '19 € im Monat'), ' oder ', h('b', null, '190 € im Jahr'), ', im Voraus bezahlt. Wir ändern für Sie Texte, Preise, Zeiten und Fotos.'), h('div.reihe', null, h('a.knopf.haupt', { href: `mailto:nicolas@polywerk-websites.de?subject=${encodeURIComponent('Pflege-Paket für ' + k.name)}&body=${encodeURIComponent('Guten Tag,\r\n\r\nwir möchten das Pflege-Paket buchen: monatlich / jährlich\r\n\r\nViele Grüße\r\n')}` }, 'Per E-Mail buchen')), h('p.klein.leise', { style: 'margin-top:12px' }, 'nicolas@polywerk-websites.de'));
  zeige(meldung && h('p.gut', { role: 'status' }, meldung), h('h1', null, k.name), h('p.leise', null, `Pflege-Paket bezahlt bis ${datum(k.bezahlt_bis)}`), h('h2', null, D.websites.length > 1 ? 'Ihre Websites' : 'Ihre Website'),
    D.websites.length ? D.websites.map(w => h('section.seite', null, vorschau(w), h('div', null, h('h3', null, w.name), h('a', { href: w.adresse, target: '_blank', rel: 'noopener' }, w.adresse.replace(/^https:\/\/|\/$/g, '')), h('div.reihe', null, w.html && knopf('Selbst bearbeiten', () => werkzeug(w), 'haupt'), knopf('Änderung wünschen', () => wunsch(w)))))) : h('p.leise', null, 'Ihre Website wird gerade eingerichtet.'),
    h('h2', null, 'Ihre Änderungen'), D.wuensche.length ? h('ul', null, D.wuensche.map(x => h('li', null, h('div.zwei', null, h('span', null, wunschText(x)), h(x.status === 'offen' ? 'span.rot' : 'span.gut', null, x.status === 'offen' ? 'in Arbeit' : 'erledigt')), h('div.klein.leise', null, datum(x.erstellt)), fotos(x)))) : h('p.leise', null, 'Noch keine. Schicken Sie uns einfach, was anders sein soll.'));
}
function wunsch(w) {
  const text = h('textarea', { id: 'text', required: true, maxLength: 5000, placeholder: 'Zum Beispiel: Der Cappuccino kostet ab Montag 3,80 €.' }), bilder = h('input', { type: 'file', id: 'fotos', multiple: true, accept: 'image/jpeg,image/png,image/webp,image/heic' });
  const form = h('form.breit', { onsubmit: e => { e.preventDefault(); tu(form, async () => {
    const fs = [...bilder.files]; if (!text.value.trim()) throw new Fehler('Bitte schreiben Sie, was wir ändern sollen.'); if (fs.length > 10) throw new Fehler('Bitte höchstens 10 Fotos auf einmal.'); if (fs.some(f => f.size > 10485760)) throw new Fehler('Ein Foto ist größer als 10 MB.'); if (fs.some(f => !/^image\/(jpeg|png|webp|hei[cf])$/.test(f.type))) throw new Fehler('Bitte nur Fotos anhängen.');
    await dienst.wunsch({ website: w.id, art: 'wunsch', text: text.value.trim(), fotos: fs, kunde: D.kunden[0].name }); await laden(); kunde('Danke, Ihr Wunsch ist angekommen.');
  }); } }, h('label', null, 'Was sollen wir ändern?', text), h('label', null, 'Fotos (wenn nötig)', bilder), h('div.reihe', null, h('button.haupt', { type: 'submit' }, 'Absenden'), knopf('Zurück', () => kunde(), 'link')));
  zeige(h('h1', null, 'Änderung wünschen'), h('p.leise', null, `${w.name}. Texte, Preise, Zeiten und Fotos sind im Paket enthalten. Bei größeren Wünschen nennen wir vorher einen Preis.`), form); text.focus();
}
/* Das Bearbeitungs-Werkzeug läuft im Rahmen und holt sich Datei und Rückweg über KUNDENBEREICH. */
function werkzeug(w) {
  const zu = () => { delete window.KUNDENBEREICH; box.remove(); document.body.style.overflow = ''; }, leiste = h('div', null, h('b', null, w.name), knopf('Schließen', () => { rahmen.contentWindow.onbeforeunload = null; if (leiste.dataset.sicher || !geaendert()) return zu(); leiste.dataset.sicher = 1; leiste.lastChild.textContent = 'Ohne Absenden schließen?'; }));
  const rahmen = h('iframe', { title: 'Website bearbeiten', src: 'bearbeiten.html' }), box = h('div.werkzeug', null, leiste, rahmen), geaendert = () => /ungespeichert/i.test(rahmen.contentDocument?.querySelector('#state')?.textContent ?? '');
  window.KUNDENBEREICH = { html: w.html, name: w.name, adresse: w.adresse, async speichern(html, fertig) { if (await tu(leiste, async () => { await dienst.wunsch({ website: w.id, art: 'bearbeitet', html, kunde: D.kunden[0].name }); fertig(); await laden(); })) { zu(); kunde('Danke, wir prüfen Ihre Änderung und stellen sie online.'); } else if (!D) zu(); } };
  document.body.style.overflow = 'hidden'; document.body.append(box);
}

/* ===== Polywerk ===== */
function chef() {
  const offen = D.wuensche.filter(x => x.status === 'offen').reverse(), seite = id => D.websites.find(w => w.id === id), wem = id => D.kunden.find(k => k.id === id);
  const laeuft = k => k.bezahlt_bis && k.bezahlt_bis >= heute();
  zeige(h('h1', null, offen.length ? `${offen.length} offene ${offen.length === 1 ? 'Änderung' : 'Änderungen'}` : 'Alles erledigt'), h('ul', null, offen.map(x => { const w = seite(x.website), li = h('li', null, h('b', null, `${wem(w.kunde).name} `), h('span.klein.leise', null, `${w.name}, ${datum(x.erstellt)}`), h('p', { style: 'white-space:pre-line' }, wunschText(x)), fotos(x),
      h('div.reihe', null, x.html && knopf('Neue index.html laden', () => { const u = URL.createObjectURL(new Blob([x.html], { type: 'text/html' })); h('a', { href: u, download: 'index.html' }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000); }, 'haupt'), knopf('Ist online, erledigt', () => tu(li, async () => { if (x.html) await dienst.website(w.id, { html: x.html }); await dienst.erledigt(x.id); await laden(); })))); return li; })),
    h('h2', null, 'Kunden'), h('ul', null, D.kunden.map(k => { const bis = h('input', { type: 'date', value: k.bezahlt_bis ?? '', 'aria-label': `${k.name}: bezahlt bis` }), ws = D.websites.filter(w => w.kunde === k.id);
      const li = h('li', null, h('div.zwei', null, h('span', null, h('b', null, k.name), h('div.klein.leise', null, k.email)), h(laeuft(k) ? 'span.gut' : 'span.rot', null, laeuft(k) ? 'offen' : 'gesperrt')), h('div.reihe', null, 'Bezahlt bis', bis, knopf('Speichern', () => tu(li, async () => { await dienst.kunde(k.id, { bezahlt_bis: bis.value || null }); await laden(); }))),
        ws.map(w => h('p.klein', { style: 'margin:12px 0 0' }, `${w.name}: ${w.adresse} `, h('span.leise', null, w.html ? '(Datei hinterlegt)' : '(noch ohne index.html, Kunde kann nicht selbst bearbeiten)'))), h('div.reihe', null, knopf('Website eintragen', () => websiteForm(k), 'link'), ws.map(w => knopf(`${w.name}: neue index.html hinterlegen`, () => websiteForm(k, w), 'link')))); return li; })), h('div.reihe', null, knopf('Kunde eintragen', kundeForm, 'haupt')));
}
function formular(titel, felder, senden) { const form = h('form.breit', { onsubmit: e => { e.preventDefault(); tu(form, async () => { await senden(Object.fromEntries(felder.map(([id, , , , datei]) => [id, datei ? form.elements[id].files[0] : form.elements[id].value.trim()]))); await laden(); }); } }, felder.map(([id, label, typ, wert, datei]) => h('label', null, label, h('input', { id, name: id, type: typ, value: datei ? undefined : wert ?? '', required: !datei, ...(datei ? { accept: '.html,text/html' } : {}) }))), h('div.reihe', null, h('button.haupt', { type: 'submit' }, 'Speichern'), knopf('Zurück', chef, 'link'))); zeige(h('h1', null, titel), form); }
const kundeForm = () => formular('Kunde eintragen', [['name', 'Betrieb', 'text'], ['email', 'E-Mail zum Anmelden', 'email'], ['bis', 'Bezahlt bis', 'date']], v => dienst.kunde(null, { name: v.name, email: v.email.toLowerCase(), bezahlt_bis: v.bis }));
const websiteForm = (k, w) => formular(w ? `${w.name}: Website` : `Website für ${k.name}`, [['name', 'Name', 'text', w?.name ?? k.name], ['adresse', 'Adresse', 'url', w?.adresse ?? 'https://'], ['datei', 'Aktuelle index.html', 'file', null, true]], async v => { if (!/^https:\/\/\S+\.\S+/.test(v.adresse)) throw new Fehler('Die Adresse muss mit https:// beginnen.'); await dienst.website(w?.id, { kunde: k.id, name: v.name, adresse: v.adresse, ...(v.datei ? { html: await v.datei.text() } : {}) }); });

$('#abmelden').onclick = async () => { await dienst.abmelden(); anmelden('Sie sind abgemeldet.'); };
if (dienst.muster) { $('#muster').hidden = false; $('#muster').onclick = async e => { const m = e.target.dataset.als; if (m) { await dienst.abmelden(); await dienst.anmelden(m, '123456'); laden(); } }; }
if (dienst.angemeldet()) tu(main, laden); else anmelden();
