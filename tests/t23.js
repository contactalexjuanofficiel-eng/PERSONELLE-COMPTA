const PAGE='file://'+require('path').resolve(__dirname,'..','index.html');
const {chromium}=require('playwright');
const creer=require('./fauxserveur.js');
const ops=[];
for(const m of ["2026-10","2026-11"]){
  ops.push(["operations","e"+m,{compte:"commun",date:m+"-04",montant:-62.4+(m==="2026-11"?-6:0),libelle:"PRLV SEPA EDF CLIENTS PARTICULIERS",banque:true}]);
  ops.push(["operations","n"+m,{compte:"p1",date:m+"-12",montant:-13.49,libelle:"PRLV NETFLIX.COM",banque:true}]);
  ops.push(["operations","s"+m,{compte:"p1",date:m+"-28",montant:1850,libelle:"VIR SALAIRE ACME LOGISTIQUE",banque:true}]);
  ops.push(["operations","f"+m,{compte:"commun",date:m+"-15",montant:-8,libelle:"FRAIS COMMISSION INTERVENTION",banque:true,frais:true}]);
}
const docs=[["foyer","config",{reglages:{p1:"Alexis",p2:"Eva"},comptes:{commun:{date:"2026-12-02",montant:-200,source:"banque"},p1:{date:"2026-12-02",montant:300}}}],
 ["charges","c1",{libelle:"EDF",montant:62.4,jour:4}],["revenus","r1",{libelle:"Salaire Alexis",montant:1850,jour:28,qui:"p1"}],
 ["depenses","d1",{date:"2026-12-01",montant:45,libelle:"CB LECLERC 19/11",categorie:"Autre",banque:true,qui:"commun"}],
 ["depenses","d2",{date:"2026-12-02",montant:30,libelle:"CB LECLERC 24/11",categorie:"Autre",banque:true,qui:"commun"}],...ops];
(async()=>{const b=await chromium.launch(); const p=await b.newPage({viewport:{width:420,height:900}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>localStorage.setItem('nos-sous-mode','complet')); await p.clock.install({time:new Date('2026-12-02T17:00:00')});
await p.route('**/rest/v1/rpc/**',creer("BonCode12345",docs));
await p.goto(PAGE+'#k=BonCode12345'); await p.clock.runFor(1500);
console.log('cartes cliquables :',await p.locator('.tuile.cliquable').count());
for(const t of ["Ce qui va rentrer","Prélèvements","Dépenses courantes","Il en reste"]){
  await p.locator('.tuile.cliquable',{hasText:t}).first().click(); await p.clock.runFor(200);
  console.log(' ',t,'→',(await p.textContent('.feuille')).replace(/\s+/g,' ').slice(0,150)); await p.click('.feuille >> text=Fermer'); }
await p.locator('.tuile.cliquable',{hasText:"Prélèvements"}).first().click(); await p.click('.feuille >> text=Ajouter ou modifier'); await p.clock.runFor(200);
console.log('  bouton →',(await p.textContent('#app')).slice(0,40));
await p.screenshot({path:'t23-accueil.png'});
console.log('astuces accueil :',await p.click('#tabs [data-t=accueil]').then(()=>p.clock.runFor(300)).then(()=>p.$$eval('.tip.cliquable',t=>t.map(x=>x.textContent.slice(0,70)))));
for(const s of ["À vérifier","Bilan du mois","Alertes sur le téléphone"]){
  await p.click('#gererbtn'); await p.click(`.menu-tuile >> text=${s}`); await p.clock.runFor(300);
  console.log('==',s,':',(await p.textContent('#app')).replace(/\s+/g,' ').slice(0,420)); await p.screenshot({path:'t23-'+s.split(' ')[0]+'.png',fullPage:true}); }
// ajouter une suggestion
await p.click('#gererbtn'); await p.click('.menu-tuile >> text=À vérifier'); await p.clock.runFor(300);
const btns=await p.$$eval('#app button',b=>b.map(x=>x.textContent)); console.log('boutons :',btns.filter(x=>/Mettre|Ajouter|Ignorer/.test(x)).join(' | '));
await p.click('#app button:has-text("Mettre")'); await p.waitForTimeout(500); await p.clock.runFor(500); await p.waitForTimeout(300);
console.log('après maj :',(await p.textContent('#app')).replace(/\s+/g,' ').slice(0,300));
// catégorie qui apprend
await p.click('#tabs [data-t=depenses]'); await p.clock.runFor(300);
const mods=p.locator('#app button[aria-label^="Modifier"], #app button:has-text("Modifier")'); console.log('boutons modifier :',await mods.count());
await p.locator('#app .item',{hasText:'LECLERC 19/11'}).locator('button').first().click(); await p.clock.runFor(200);
await p.selectOption('#e-categorie','Courses'); await p.click('text=Enregistrer les modifications'); await p.waitForTimeout(800); await p.clock.runFor(800); await p.waitForTimeout(500);
console.log('toast :',await p.textContent('.ns-toast').catch(()=>'-'));
console.log('dépenses :',await p.$$eval('#app .item',e=>e.map(x=>x.textContent).filter(t=>/LECLERC/.test(t)).map(t=>t.slice(0,60))));
console.log(' ERR',errs); await b.close();})();
