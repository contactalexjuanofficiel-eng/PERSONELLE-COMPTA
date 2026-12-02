const PAGE='file://'+require('path').resolve(__dirname,'..','index.html');
const {chromium}=require('playwright');
const creer=require('./fauxserveur.js');
const docs=[["foyer","config",{reglages:{p1:"Alexis",p2:"Eva"},comptes:{commun:{date:"2026-12-02",montant:-200}}}],
 ["charges","c1",{libelle:"Loyer",montant:700,jour:5}]];
(async()=>{const b=await chromium.launch(); const p=await b.newPage({viewport:{width:420,height:900}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>localStorage.setItem('nos-sous-mode','complet')); await p.clock.install({time:new Date('2026-12-02T17:00:00')});
await p.route('**/rest/v1/rpc/**',creer("BonCode12345",docs));
await p.goto(PAGE+'#k=BonCode12345'); await p.clock.runFor(1200);
console.log('tips:',await p.$$eval('.tip',t=>t.map(x=>x.className+' | '+x.textContent.slice(0,60)))); const tip=p.locator('.tip.cliquable').first(); console.log('encadré cliquable :',await tip.count());
await tip.locator('> div').first().click(); await p.clock.runFor(300);
console.log('arrivé sur :',(await p.textContent('#app')).slice(0,120).replace(/\s+/g,' '),' ERR',errs); await b.close();})();
