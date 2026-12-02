const PAGE='file://'+require('path').resolve(__dirname,'..','index.html');
const {chromium}=require('playwright');
const creer=require('./fauxserveur.js');
const ops=[];
for(const m of ["2026-10","2026-11"]){
  ops.push(["operations","e"+m,{compte:"commun",date:m+"-04",montant:m==="2026-11"?-68.4:-62.4,libelle:"PRLV SEPA EDF CLIENTS",banque:true}]);
  ops.push(["operations","n"+m,{compte:"p1",date:m+"-12",montant:-13.49,libelle:"PRLV NETFLIX.COM",banque:true}]);
}
ops.push(["operations","dbl1",{compte:"commun",date:"2026-11-20",montant:-39.9,libelle:"PRLV SEPA MAAF ASSURANCES",banque:true}]);
ops.push(["operations","dbl2",{compte:"commun",date:"2026-11-21",montant:-39.9,libelle:"PRLV SEPA MAAF ASSURANCES",banque:true}]);
const docs=[["foyer","config",{reglages:{p1:"Alexis",p2:"Eva"},comptes:{commun:{date:"2026-12-02",montant:-150,decouvert:300},p1:{date:"2026-12-02",montant:420}}}],
 ["charges","c1",{libelle:"EDF",montant:62.4,jour:4}],["charges","c2",{libelle:"Box internet SFR",montant:45,jour:8,categorie:"Télécom"}],
 ["charges","c3",{libelle:"Assurance auto MAAF",montant:80,jour:20,categorie:"Assurances"}],
 ["revenus","r1",{libelle:"Salaire Alexis",montant:1850,jour:28,qui:"p1"}],["revenus","r2",{libelle:"Salaire Eva",montant:1300,jour:5,qui:"commun"}],
 ["ponctuels","pp",{libelle:"Remboursement mutuelle",montant:85,date:"2026-11-20",qui:"commun"}],
 ["depenses","d0",{date:"2026-11-10",montant:60,libelle:"Tabac",categorie:"Clopes",qui:"p1"}],
 ["depenses","d1",{date:"2026-11-30",montant:45,libelle:"CB LECLERC",categorie:"Courses",qui:"commun"}],...ops];
(async()=>{const b=await chromium.launch(); const p=await b.newPage({viewport:{width:420,height:900}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
p.on('dialog',d=>d.accept('10'));
await p.addInitScript(()=>localStorage.setItem('nos-sous-mode','complet')); await p.clock.install({time:new Date('2026-12-02T17:00:00')});
await p.route('**/rest/v1/rpc/**',creer("BonCode12345",docs));
await p.goto(PAGE+'#k=BonCode12345'); await p.clock.runFor(1500); await p.waitForTimeout(300); await p.clock.runFor(500);
const T=async s=>(await p.textContent(s)).replace(/\s+/g,' ');
console.log('SEMAINE :',await T('.card.semaine'));
console.log('PLAN accueil :',await p.locator('.card.cliquable').count()?await T('.card.cliquable'):'-');
console.log('astuces :',await p.$$eval('.tip.cliquable',t=>t.map(x=>x.textContent.slice(0,60))));
await p.screenshot({path:'t24-accueil.png',fullPage:true});
await p.click('#tabs [data-t=banque]'); await p.clock.runFor(300);
console.log('PLAN banque :',(await T('#app')).match(/Notre plan pour sortir.{0,260}/)?.[0]);
await p.click('#gererbtn'); await p.click('.menu-tuile >> text=À vérifier'); await p.clock.runFor(300);
console.log('ECONOMIES :',(await T('#app')).slice(0,1400)); await p.screenshot({path:'t24-eco.png',fullPage:true});
// objectifs + défis
await p.click('#gererbtn'); await p.click('.menu-tuile >> text=Objectifs et défis'); await p.clock.runFor(300);
await p.click('summary >> text=+ Nouvel objectif'); await p.click('.puce >> text=🎄 Noël');
await p.locator('form.add',{hasText:'Créer l'}).locator('input').nth(1).fill('300');
await p.click('text=Créer l\'objectif'); await p.waitForTimeout(300); await p.clock.runFor(600); await p.waitForTimeout(300);
console.log('OBJECTIF :',(await T('#app')).match(/Nos objectifs.{0,200}/)?.[0]);
await p.locator('.objectif',{hasText:'Noël'}).locator('input').fill('300'); await p.locator('.objectif',{hasText:'Noël'}).locator('button:has-text("Ajouter")').click();
await p.waitForTimeout(300); await p.clock.runFor(300); console.log('fête :',await p.locator('.fete').count(), await p.textContent('.ns-toast').catch(()=>'-'));
await p.clock.runFor(4000);
await p.click('summary >> text=+ Nouveau défi'); await p.click('text=Commencer aujourd\'hui'); await p.waitForTimeout(300); await p.clock.runFor(600); await p.waitForTimeout(300);
console.log('DEFI :',(await T('#app')).match(/Nos défis.{0,200}/)?.[0]);
await p.screenshot({path:'t24-livrets.png',fullPage:true});
// le défi avance de 7 jours
await p.clock.fastForward(8*86400e3); await p.click('#tabs [data-t=accueil]'); await p.clock.runFor(300); await p.click('#gererbtn'); await p.click('.menu-tuile >> text=Objectifs et défis'); await p.clock.runFor(800);await p.waitForTimeout(500);
console.log('DEFI fini :',(await T('#app')).match(/Nos défis.{0,220}/)?.[0]);
console.log(' ERR',errs); await b.close();})();
