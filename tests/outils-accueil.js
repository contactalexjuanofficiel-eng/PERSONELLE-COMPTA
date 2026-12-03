// Outils communs : ouvre l'appli à une date donnée avec un foyer inventé et lit l'accueil
const {chromium}=require('playwright');
const creer=require('./fauxserveur.js');
const PAGE='file://'+require('path').resolve(__dirname,'..','index.html');
const iso=d=>d.toISOString().slice(0,10), plus=(s,n)=>iso(new Date(Date.parse(s+"T12:00:00Z")+n*864e5));
const lire=t=>{ if(t==null) return null; const m=String(t).match(/[−-]?\s?[\d   ]+(,\d+)?\s?€/); if(!m) return null; return Number(m[0].replace(/[^\d,−-]/g,"").replace("−","-").replace(",",".")); };
let browser;
async function ouvrir(date,docs,{mode="complet",heure="19:00:00"}={}){
  browser=browser||await chromium.launch();
  const ctx=await browser.newContext({viewport:{width:420,height:900},reducedMotion:'reduce'}), p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(m=>localStorage.setItem('nos-sous-mode',m),mode); await p.clock.install({time:new Date(date+'T'+heure)});
  await p.route('**/rest/v1/rpc/**',creer("BonCode12345",docs)); await p.goto(PAGE+'#k=BonCode12345'); await p.clock.runFor(1500);
  return {p,ctx,errs};
}
async function accueil(p){
  return p.evaluate(()=>{
    const T=e=>e?e.innerText.replace(/\s+/g,' ').trim():null;
    const comptes=[...document.querySelectorAll('.compte')].map(e=>({nom:T(e.querySelector('.lib')),solde:T(e.querySelector('.solde')),statut:T(e.querySelector('.statut'))}));
    const tuiles=Object.fromEntries([...document.querySelectorAll('.tuile')].map(e=>{const l=e.innerText.split('\n').map(s=>s.trim()).filter(Boolean); return [l[0],l.slice(1).join(' | ')];}));
    return {comptes,semaine:T(document.querySelector('.card.semaine')),afaire:T(document.querySelector('.afaire')),tuiles,
      etat:T(document.querySelector('.etat-mois')),simpleComptes:T(document.querySelector('.simple .card'))};
  });
}
const fin=async()=>{ if(browser) await browser.close(); };
module.exports={ouvrir,accueil,fin,lire,plus,iso};
