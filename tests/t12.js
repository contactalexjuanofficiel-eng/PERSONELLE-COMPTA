const PAGE='file://'+require('path').resolve(__dirname,'..','index.html');
const {chromium}=require('playwright');
const fs=require('fs'),path=require('path');
const creer=require('./fauxserveur.js');
// Données réalistes : celles exportées du foyer (copie locale)
const E='/tmp/claude-0/-home-user/9416db35-c57f-5eb4-a3ac-39b3c9afb2db/scratchpad/export';
const docs=[]; for(const c of fs.readdirSync(E)) for(const f of fs.readdirSync(path.join(E,c))) docs.push([c,f.replace('.json',''),JSON.parse(fs.readFileSync(path.join(E,c,f),'utf8'))]);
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
