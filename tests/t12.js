const PAGE='file://'+require('path').resolve(__dirname,'..','index.html');
const {chromium}=require('playwright');
const fs=require('fs'),path=require('path');
const creer=require('./fauxserveur.js');
// Foyer inventé mais réaliste (aucune vraie donnée dans le dépôt)
const docs=[["foyer","config",{reglages:{p1:"Sam",p2:"Léa"},comptes:{commun:{date:"2026-11-30",montant:-150,decouvert:300},p1:{date:"2026-11-30",montant:420}}}],
 ["revenus","r1",{libelle:"Salaire Sam",montant:1530,jour:1,qui:"p1",frequence:"mensuel"}],["revenus","r2",{libelle:"Salaire Léa",montant:1500,jour:5,qui:"p2",frequence:"mensuel"}],
 ["charges","c1",{libelle:"Loyer",montant:700,jour:5,categorie:"Logement"}],["charges","c2",{libelle:"EDF",montant:62.4,jour:4,categorie:"Énergie"}],["charges","c3",{libelle:"Box internet",montant:45,jour:8,categorie:"Télécom"}],
 ["credits","k1",{libelle:"Crédit auto",type:"Auto",mensualite:230,jour:10,capitalRestant:5400,taux:5.5}],
 ["virements","v1",{de:"p1",vers:"commun",montant:600,jour:2}],["virements","v2",{de:"p2",vers:"commun",montant:550,jour:6}],
 ["livrets","l1",{prenom:"Nina",soldeDepart:300,sources:[{compte:"p1",montant:10,jour:5}]}],
 ["ponctuels","pp",{libelle:"Prime",montant:500,date:"2026-12-15",qui:"p1"}],
 ["depenses","d1",{date:"2026-11-28",montant:64,libelle:"Courses",categorie:"Courses",qui:"commun"}],["depenses","d2",{date:"2026-11-29",montant:12,libelle:"Tabac",categorie:"Clopes",qui:"p1"}]];
(async()=>{const b=await chromium.launch();
const cas=[["pc-complet-clair",{width:1400,height:950},"complet","light"],["pc-complet-sombre",{width:1400,height:950},"complet","dark"],["tel-simple-clair",{width:390,height:844},"simple","light"],["tel-complet-sombre",{width:390,height:844},"complet","dark"]];
for(const [nom,vp,mode,cs] of cas){
  const ctx=await b.newContext({viewport:vp,colorScheme:cs}); const p=await ctx.newPage(); const errs=[];
  p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{ if(m.type()==='error') errs.push(m.text()); });
  await p.clock.install({time:new Date('2026-11-30T21:00:00')});
  await p.addInitScript(m=>localStorage.setItem('nos-sous-mode',m),mode);
  await p.route('**/rest/v1/rpc/**',creer("BonCode12345",docs));
  await p.goto(PAGE+'#k=BonCode12345'); await p.clock.runFor(1500);
  await p.evaluate(()=>document.querySelector('.onglets').style.position='static');
  await p.screenshot({path:`z-${nom}-accueil.png`,fullPage:true});
  for(const t of (mode==="complet"?["banque","depenses","epargne","gerer"]:["depenses","epargne"])){ await p.click(t==="gerer"?"#gererbtn":`#tabs [data-t=${t}]`); await p.clock.runFor(1200); await p.screenshot({path:`z-${nom}-${t}.png`,fullPage:true}); }
  await p.click('#tabs [data-t=plus]'); await p.clock.runFor(500); await p.fill('#q-montant','12'); await p.click('.feuille button[type=submit]'); await p.clock.runFor(300);
  const t=await p.$('.ns-toast'); console.log(nom,'toast:',t?await t.textContent():'aucun');
  console.log(nom,'ERR',errs); await ctx.close(); }
// Écran code famille et hors ligne
const c2=await b.newContext({viewport:{width:390,height:844}}); const q=await c2.newPage(); await q.goto(PAGE+''); await q.waitForTimeout(400); await q.screenshot({path:'z-code.png'});
await b.close();})();
