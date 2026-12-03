// Phrase du jour, « pourquoi ça a changé depuis hier », semaine qui compte aujourd'hui, prélèvement du jour pas encore passé.
const {chromium}=require('playwright'); const creer=require('./fauxserveur.js');
const PAGE='file://'+require('path').resolve(__dirname,'..','index.html')+'#k=BonCode12345';
const docs=[["foyer","config",{reglages:{p1:"Alexis",p2:"Eva"},comptes:{commun:{date:"2026-12-02",montant:-150,decouvert:300},p1:{date:"2026-12-02",montant:420}}}],
 ["charges","c1",{libelle:"Loyer",montant:700,jour:3,qui:"commun"}],["charges","c2",{libelle:"Box",montant:40,jour:20,qui:"commun"}],
 ["revenus","r1",{libelle:"Salaire Eva",montant:1500,jour:3,qui:"commun"}],["revenus","r2",{libelle:"Salaire Alexis",montant:1800,jour:28,qui:"p1"}],
 ["credits","k1",{libelle:"Prêt",mensualite:150,jour:2,qui:"p1",taux:0}],
 ["depenses","d1",{date:"2026-12-01",montant:30,libelle:"Courses",categorie:"Courses",qui:"commun"}]];
(async()=>{const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:420,height:900}}); let p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await ctx.addInitScript(()=>localStorage.setItem('nos-sous-mode','complet')); await p.clock.install({time:new Date('2026-12-02T20:00:00')});
await p.route('**/rest/v1/rpc/**',creer("BonCode12345",docs)); await p.goto(PAGE); await p.clock.runFor(1500);
const pb=[]; const V=(ok,t)=>{ if(!ok) pb.push(t); };
const T=async s=>(await p.locator(s).first().innerText()).replace(/\n/g,' | ').replace(/[\u202f\u00a0]/g,' ');
const ph=await T('.phrase-du-jour'); console.log('PHRASE :',ph); V(/joint : on peut dépenser 29 € par jour/.test(ph)&&/Alexis : on peut dépenser 16 €/.test(ph),'phrase du jour'); const se=await T('.card.semaine'); console.log('SEMAINE :',se); V(/dimanche soir \| 226 €/.test(se),'semaine');
console.log('RESTE j1 :',await T('.tuile:has-text("Il re")'));
const ls=await p.evaluate(()=>localStorage.getItem('nos-sous-reste')); await p.close(); p=await ctx.newPage(); await p.addInitScript(v=>{ if(v) localStorage.setItem('nos-sous-reste',v); },ls); // file:// : le stockage n'est pas toujours partagé entre pages
 p.on('pageerror',e=>errs.push(e.message)); await p.clock.install({time:new Date('2026-12-03T07:00:00')});
await p.route('**/rest/v1/rpc/**',creer("BonCode12345",docs)); await p.goto(PAGE); await p.clock.runFor(1500); await p.waitForSelector('.tuile');
const r2=await T('.tuile:has-text("Il re")'); console.log('RESTE j2 :',r2); V(/2 650 €/.test(r2)&&/−150 € depuis hier/.test(r2),'reste j2');
await p.locator('.tuile:has-text("Il re")').first().click(); await p.clock.runFor(300); const fe=(await p.innerText('.feuille')).replace(/\n/g,' | ').replace(/[\u202f\u00a0]/g,' '); console.log('FEUILLE :',fe); V(/« Prêt » du 2 janv\. entre dans les 30 jours \| − 150 €/.test(fe)&&/« Loyer » du 3 déc\. est passé/.test(fe),'pourquoi');
await p.click('.feuille >> text=Fermer');
// solde du jour avec prélèvement pas encore passé
await p.locator('.compte').first().locator('button:has-text("Mettre à jour")').click();
console.log('FORM :',(await p.locator('.compte').first().locator('form').innerText()).replace(/\n/g,' | '));
await p.locator('.compte').first().locator('input[name=montant]').fill('-150');
await p.locator('.compte').first().locator('button:has-text("Enregistrer")').click(); await p.waitForTimeout(300); await p.clock.runFor(1000);
const ca=await T('.compte'); console.log('COMPTE après :',ca); V(/-850,00 €/.test(ca),'prélèvement du jour pas encore passé');
console.log(pb.length+' problème(s) '+pb.join(', ')); console.log(' ERR ['+errs.join(' | ')+']'); await b.close();})();
