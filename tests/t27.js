const PAGE='file://'+require('path').resolve(__dirname,'..','index.html');
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch(); const errs=[], reseau=[];
for(const mode of ['simple','complet']){
const p=await b.newPage({viewport:{width:390,height:844}}); p.on('pageerror',e=>errs.push(e.message)); p.on('request',r=>{ if(!r.url().startsWith('file:')&&!/fonts/.test(r.url())) reseau.push(r.url()); });
await p.addInitScript(m=>{ try{ localStorage.setItem('nos-sous-mode',m); }catch(e){} },mode);
await p.goto(PAGE+''); await p.waitForTimeout(400);
await p.click('text=Découvrir avec un foyer d\'exemple'); await p.waitForTimeout(800);
console.log(mode,':',(await p.textContent('body')).replace(/\s+/g,' ').slice(0,330));
await p.screenshot({path:'t27-'+mode+'.png',fullPage:true});
if(mode==='complet'){ for(const t of ['banque','depenses','epargne']){ await p.click(`#tabs [data-t=${t}]`); await p.waitForTimeout(300); }
  await p.click('#gererbtn'); for(const s of ['Revenus de chaque mois','À vérifier','Bilan du mois','Objectifs et défis','Alertes sur le téléphone','Banque connectée']){ await p.click('#gererbtn'); await p.click(`.menu-tuile >> text=${s}`); await p.waitForTimeout(400); }
  await p.click('#tabs [data-t=plus]'); await p.fill('#q-montant','12'); await p.click('text=Enregistrer'); await p.waitForTimeout(300);
  console.log('ajout démo :',await p.textContent('.ns-toast').catch(()=>'-'));
  console.log('rien enregistré :',await p.evaluate(()=>Object.keys(localStorage).filter(k=>!/mode/.test(k)).join(',')||'aucune donnée stockée')); }
}
console.log('réseau :',reseau.length?reseau:'aucun appel',' ERR',errs); await b.close();})();
