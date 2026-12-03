// Soldes fixés le 2026-11-27, rien de nouveau noté ; on avance jour par jour (75 jours, février et mois de 30 j compris)
// et on compare chaque chiffre de l'accueil à un calcul fait à la main.
const {ouvrir,accueil,fin,lire,plus}=require('./outils-accueil.js');
const SOLDE_LE="2026-11-27", SOLDES={commun:{montant:400,decouvert:300},p1:{montant:-50,decouvert:0},p2:{montant:900,decouvert:100}};
// [collection,id,doc,compte,montant signé,jour]
const IT=[["revenus","r1",{qui:"p1",jour:31,libelle:"Salaire A",montant:1600},"p1",1600,31],
 ["revenus","r2",{qui:"p2",jour:15,libelle:"Salaire B",montant:1400},"p2",1400,15],
 ["charges","c1",{qui:"commun",jour:5,libelle:"Loyer",montant:900,categorie:"Logement"},"commun",-900,5],
 ["charges","c2",{qui:"p1",jour:30,libelle:"Box",montant:40},"p1",-40,30],
 ["charges","c3",{qui:"p2",jour:1,libelle:"Assurance",montant:60},"p2",-60,1],
 ["credits","k1",{qui:"p2",jour:10,taux:0,type:"Autre",libelle:"Prêt",mensualite:200,capitalRestant:0,dateFin:""},"p2",-200,10]];
const VIR=[["virements","v1",{de:"p1",vers:"commun",montant:700,jour:2}],["virements","v2",{de:"p2",vers:"commun",montant:500,jour:16}]];
const docs=[["foyer","config",{reglages:{p1:"A",p2:"B"},budgets:{},comptes:Object.fromEntries(Object.entries(SOLDES).map(([c,v])=>[c,{date:SOLDE_LE,...v}]))}],
 ...IT.map(x=>[x[0],x[1],x[2]]),...VIR];
const dim=s=>{const [y,m]=s.split("-").map(Number); return new Date(Date.UTC(y,m,0)).getUTCDate();};
const day=s=>+s.slice(8);
function ops(s,c){ let t=0; for(const it of IT) if(it[3]===c && day(s)===Math.min(it[5],dim(s))) t+=it[4];
  for(const [, ,v] of VIR){ if(day(s)!==Math.min(v.jour,dim(s))) continue; if(v.de===c) t-=v.montant; if(v.vers===c) t+=v.montant; } return t; }
const MOISC=["janv.","févr.","mars","avr.","mai","juin","juil.","août","sept.","oct.","nov.","déc."];
const jl=s=>`${day(s)} ${MOISC[+s.slice(5,7)-1]}`;
function main(auj){ const r={};
  for(const [c,v] of Object.entries(SOLDES)){ let s=v.montant; for(let d=plus(SOLDE_LE,1); d<=auj; d=plus(d,1)) s+=ops(d,c);
    const pts=[[auj,s]]; for(let i=1;i<=30;i++){ const d=plus(auj,i); s+=ops(d,c); pts.push([d,s]); }
    const pl=-v.decouvert; let pj=Infinity; for(let i=1;i<=30;i++) pj=Math.min(pj,(pts[i][1]-pl)/i); if(pts[0][1]<pl) pj=-1;
    let pja=pts[0][1]-pl; for(let i=1;i<=30;i++) pja=Math.min(pja,(pts[i][1]-pl)/(i+1)); if(pts[0][1]<pl) pja=-1;
    let min=pts[0]; for(const x of pts) if(x[1]<min[1]) min=x;
    const prem=pts.find(x=>x[1]<(v.decouvert?pl:0));
    r[c]={soldeAuj:pts[0][1],min,prem,pj,pja}; }
  return r; }
(async()=>{ let pbs=0;
for(let j=0;j<75;j++){ const auj=plus(SOLDE_LE,j), M=main(auj), {p,ctx,errs}=await ouvrir(auj,docs), A=await accueil(p);
  const jd=new Date(auj+"T12:00:00Z").getUTCDay(), jRest=(7-jd)%7+1;
  const pb=[];
  ["commun","p1","p2"].forEach((c,i)=>{ const m=M[c], k=A.comptes[i];
    if(lire(k.solde)!==Math.round(m.soldeAuj*100)/100) pb.push(`${c} solde ${k.solde} attendu ${m.soldeAuj}`);
    const st=k.statut||""; const pjTxt=(st.match(/([\d  ]+) €\/jour/)||[])[1];
    const pjAff=pjTxt?Number(pjTxt.replace(/\D/g,"")):null, pjAtt=m.pj>=1?Math.round(m.pj):null;
    if(pjAff!==pjAtt) pb.push(`${c} €/jour ${pjAff} attendu ${pjAtt}`);
    if(m.prem && m.prem[0]!==auj && !st.includes(jl(m.prem[0]))) pb.push(`${c} statut « ${st} » sans la date ${jl(m.prem[0])}`);
    if(!m.prem && m.min[1]>=0 && !/Ça va/.test(st)) pb.push(`${c} statut « ${st} » attendu ça va`);
  });
  const sem=Object.values(M).reduce((t,m)=>t+(m.pja>=1?Math.floor(m.pja*jRest):0),0);
  const semAff=A.semaine && /dépenser/.test(A.semaine)? lire(A.semaine.split(/dimanche soir :?|aujourd'hui :?/)[1]) : 0;
  if(semAff!==sem) pb.push(`semaine ${semAff} attendu ${sem}`);
  // bloc rouge : le compte le plus bas
  const pire=Object.entries(M).filter(([,m])=>m.min[1]<0).sort((a,b)=>a[1].min[1]-b[1].min[1])[0];
  if(pire){ const t=A.afaire||""; const mt=Math.round(pire[1].min[1]); if(!t.includes(`${mt.toLocaleString('fr-FR').replace(/\s/g,' ')} €`)&&!t.replace(/\s/g,'').includes(`${mt}€`)) pb.push(`bloc rouge « ${t.slice(0,120)} » attendu ${mt}`); }
  if(errs.length) pb.push('ERR '+errs.join('|'));
  if(pb.length){ pbs++; console.log(auj,pb.join(' ; ')); }
  await ctx.close(); }
console.log(pbs+" écart(s) sur 75 jours (soldes, €/jour, premier rouge, semaine, bloc rouge)"); await fin(); })();
