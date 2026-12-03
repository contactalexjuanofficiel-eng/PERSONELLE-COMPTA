// La case « Il restera » ne doit pas sauter d'un jour à l'autre quand rien ne se passe.
// On fixe les soldes à une date, on avance l'horloge jour par jour pendant 75 jours (février compris)
// et on compare à un calcul fait à la main : soldes + tout ce qui tombe entre le jour du solde et dans 30 jours.
const PAGE='file://'+require('path').resolve(__dirname,'..','index.html');
const {chromium}=require('playwright');
const creer=require('./fauxserveur.js');
const SOLDE_LE="2026-11-28", SOLDES={commun:-600,p1:-472,p2:250};
const ITEMS=[["revenus","r1",{qui:"p1",jour:1,libelle:"Salaire A",montant:1530,frequence:"mensuel",mois:1},+1530,1],
 ["revenus","r2",{qui:"p2",jour:15,libelle:"Salaire B",montant:1500,frequence:"mensuel",mois:1},+1500,15],
 ["charges","c1",{qui:"commun",jour:5,libelle:"Loyer",montant:930,frequence:"mensuel",mois:1,categorie:"Logement"},-930,5],
 ["charges","c2",{qui:"p1",jour:28,libelle:"Box",montant:40,frequence:"mensuel",mois:1,categorie:"Télécom"},-40,28],
 ["credits","k1",{qui:"p2",jour:10,taux:0,type:"Autre",libelle:"Prêt",mensualite:174,capitalRestant:0,dateFin:""},-174,10]];
const docs=[["foyer","config",{reglages:{p1:"A",p2:"B"},budgets:{},comptes:Object.fromEntries(Object.entries(SOLDES).map(([c,m])=>[c,{date:SOLDE_LE,montant:m}]))}],
  ...ITEMS.map(([col,id,d])=>[col,id,d])];
const iso=d=>d.toISOString().slice(0,10), plus=(d,n)=>new Date(d.getTime()+n*86400e3);
const lire=t=>Number(String(t).replace(/[^\d,-]/g,"").replace(",","."));
(async()=>{const b=await chromium.launch(); let pbs=0, prec=null; const errs=[];
for(let j=0;j<75;j++){
  const auj=plus(new Date(SOLDE_LE+"T12:00:00Z"),j), fin=plus(auj,30);
  let att=Object.values(SOLDES).reduce((s,v)=>s+v,0);
  for(let d=plus(new Date(SOLDE_LE+"T12:00:00Z"),1); iso(d)<=iso(fin); d=plus(d,1)) for(const it of ITEMS) if(d.getUTCDate()===it[4]) att+=it[3];
  const ctx=await b.newContext({viewport:{width:420,height:900}}), p=await ctx.newPage(); p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(()=>localStorage.setItem('nos-sous-mode','complet')); await p.clock.install({time:new Date(iso(auj)+'T19:00:00')});
  await p.route('**/rest/v1/rpc/**',creer("BonCode12345",docs)); await p.goto(PAGE+'#k=BonCode12345'); await p.clock.runFor(1500);
  const t=await p.locator('.tuile',{hasText:/Il restera|Il manquera/}).first().innerText(), signe=/manquera/.test(t)?-1:1;
  const v=signe*lire(t.split('\n').find(l=>/€/.test(l)));
  if(Math.abs(v-Math.round(att))>1){ pbs++; console.log(`${iso(auj)} : case ${v}, attendu ${Math.round(att)}`); }
  prec=v; await ctx.close();
}
console.log(`${pbs} écart(s) sur 75 jours`); console.log(' ERR ['+errs.join(' | ')+']'); await b.close();})();
