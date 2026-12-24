const {chromium}=require('playwright'),assert=require('assert');(async()=>{const b=await chromium.launch(),c=await b.newContext({viewport:{width:1100,height:900}}),p=await c.newPage();p.on('pageerror',e=>{console.log('FEHLER',e);process.exitCode=1});
await p.addInitScript(()=>{window.print=()=>window.gedruckt=document.title});const u='file://'+require('path').resolve(__dirname,'..')+'/werkzeuge/rechnung.html';await p.goto(u);
await p.click('#druck');assert(await p.textContent('#fehlt')!=='' && !await p.evaluate('window.gedruckt'));
for(const[k,v]of Object.entries({k_name:'Salon <b>Test</b>',k_person:'Eva Muster',k_str:'Weg 1',k_ort:'14542 Werder',i_name:'Max Muster',i_str:'Straße 2',i_ort:'14532 Musterort'}))await p.fill('#'+k,v);
await p.click('#pflege');assert.match(await p.textContent('#blatt'),/419,00/);assert.equal(await p.locator('#blatt b').count(),1);
await p.click('#druck');assert.match(await p.evaluate('window.gedruckt'),/^A-\d{4}-001 Salon/);
await p.click('#zurechnung');assert.match(await p.textContent('#fehlt'),/Steuernummer/);await p.fill('#leistung','15.03.2027');await p.fill('#i_steuer','000/000/00000');await p.fill('#i_iban','DE00 0000');
await p.locator('.pos input').first().fill('1.250,50');assert.match(await p.textContent('#blatt'),/1\.269,50/);await p.locator('.pos input').first().fill('abc');assert.match(await p.textContent('#fehlt'),/Preis/);await p.locator('.pos input').first().fill('590');
await p.click('#druck');assert.match(await p.evaluate('window.gedruckt'),/^\d{4}-001 /);await p.reload();assert.equal(await p.inputValue('#k_ort'),'14542 Werder');
await p.click('#neu');await p.click('#neu');assert.match(await p.inputValue('#nummer'),/-002$/);assert.equal(await p.inputValue('#i_name'),'Max Muster');
await p.fill('#k_name','Salon Test');await p.setViewportSize({width:390,height:800});assert.equal(await p.evaluate('document.documentElement.scrollWidth'),390);console.log('alles ok');await b.close()})()
