const PAGE='file://'+require('path').resolve(__dirname,'..','index.html');
// Vérification indépendante des calculs de Nos sous : un modèle de référence réécrit de zéro,
// comparé à l'appli sur des foyers générés au hasard, à des dates au hasard.
const {chromium}=require('playwright');
const creer=require('./fauxserveur.js');

// ---------- générateur pseudo-aléatoire reproductible ----------
let graine=12345; const rnd=()=>{ graine=(graine*1103515245+12345)%2147483648; return graine/2147483648; };
const choix=a=>a[Math.floor(rnd()*a.length)], ent=(a,b)=>a+Math.floor(rnd()*(b-a+1)), arr=x=>Math.round(x*100)/100;

// ---------- dates (midi local, comme l'appli) ----------
const iso=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const parse=s=>{ const [y,m,d]=s.split("-").map(Number); return new Date(y,m-1,d||1,12); };
const plus=(d,n)=>{ const x=new Date(d); x.setDate(x.getDate()+n); return x; };
const dim=(y,m)=>new Date(y,m,0).getDate();
const n=v=>{ const x=parseFloat(String(v??"").replace(",",".")); return isFinite(x)?x:0; };

// ---------- modèle de référence ----------
function reference(D,aujIso){
  const auj=parse(aujIso), mc=aujIso.slice(0,7), cpt=x=>(x&&x.qui)||"commun";
  const PAS={mensuel:1,trimestriel:3,semestriel:6,annuel:12};
  const jourDe=(x,y,m)=>{ const j=Math.round(n(x.jour)); return j>=1? Math.min(j,dim(y,m)) : 1; };
  const tombe=(x,m)=>{ const p=PAS[x.frequence]||1; return p===1 || (((m-(x.mois||1))%p)+p)%p===0; };
  const actif=(x,mois)=>!x.fin || mois<=x.fin;
  function finCredit(c){
    if(c.dateFin) return c.dateFin;
    const K=n(c.capitalRestant), M=n(c.mensualite), r=n(c.taux)/1200; if(!(K>0&&M>0)) return null;
    let k; if(r>0){ if(M<=K*r) return null; k=Math.ceil(-Math.log(1-K*r/M)/Math.log(1+r)); } else k=Math.ceil(K/M);
    const t=parse(c.capitalLe), j=n(c.jour)||1;
    const prem=new Date(t.getFullYear(),t.getMonth()+(t.getDate()<j?0:1),1,12), fin=new Date(prem.getFullYear(),prem.getMonth()+k-1,1,12);
    return iso(fin).slice(0,7);
  }
  const creditOn=(c,mois)=>{ const f=finCredit(c); return !f || f>=mois; };
  const sources=l=>Array.isArray(l.sources)? l.sources.filter(x=>n(x.montant)>0) : (n(l.versementMensuel)>0?[{compte:"commun",montant:n(l.versementMensuel),jour:l.jour}]:[]);
  const fait=(l,mois,compte)=>D.versements.some(v=>v.livretId===l.id&&v.date.slice(0,7)===mois&&n(v.montant)>0&&(v.compte||"commun")===compte);
  function tombeReg(r,dt){ const ds=iso(dt); if(ds<r.depuis) return false; if(r.premiereNotee&&ds===r.depuis) return false; if(!actif(r,ds.slice(0,7))) return false;
    const d0=parse(r.depuis); if(r.frequence==="semaine") return Math.round((dt-d0)/864e5)%7===0; return dt.getDate()===Math.min(d0.getDate(),dim(dt.getFullYear(),dt.getMonth()+1)); }
  // mouvements prévus d'un jour (compte c, ou tout le foyer sans les virements internes si c absent)
  function prevus(dt,c){
    const y=dt.getFullYear(), m=dt.getMonth()+1, d=dt.getDate(), ds=iso(dt), mois=ds.slice(0,7), o=[], ok=x=>!c||cpt(x)===c;
    for(const r of D.revenus) if(ok(r)&&actif(r,mois)&&tombe(r,m)&&jourDe(r,y,m)===d) o.push({t:"in",v:n(r.montant)});
    for(const x of D.charges) if(ok(x)&&actif(x,mois)&&tombe(x,m)&&jourDe(x,y,m)===d) o.push({t:"pre",v:-n(x.montant)});
    for(const x of D.credits) if(ok(x)&&creditOn(x,mois)&&jourDe(x,y,m)===d) o.push({t:"cre",v:-n(x.mensualite)});
    for(const l of D.livrets) for(const s of sources(l)) if((!c||s.compte===c)&&jourDe(s,y,m)===d&&!fait(l,mois,s.compte)) o.push({t:"liv",v:-n(s.montant)});
    for(const r of D.regulieres) if(ok(r)&&tombeReg(r,dt)) o.push({t:"reg",v:-n(r.montant)});
    for(const p of D.ponctuels) if(ok(p)&&p.date===ds) o.push({t:"in",v:n(p.montant)});
    if(c) for(const v of D.virements) if(jourDe(v,y,m)===d){ if(v.de===c) o.push({t:"vir",v:-n(v.montant)}); if(v.vers===c) o.push({t:"vir",v:n(v.montant)}); }
    return o;
  }
  function notes(ds,c){ const o=[];
    for(const x of D.depenses) if(x.date===ds&&(!c||cpt(x)===c)) o.push({t:"dep",v:-n(x.montant)});
    for(const v of D.versements) if(v.date===ds&&(!c||(v.compte||"commun")===c)) o.push({t:"liv",v:-n(v.montant)});
    return o; }
  function estim(c){
    const hier=iso(plus(auj,-1)), deb=iso(plus(auj,-60)), ds=D.depenses.filter(x=>cpt(x)===c&&x.date&&x.date<=hier);
    if(ds.length){ const pr=ds.map(x=>x.date).sort()[0], j=Math.min(60,Math.round((parse(hier)-parse(pr))/864e5)+1);
      return ds.filter(x=>x.date>=deb).reduce((s,x)=>s+n(x.montant),0)/Math.max(30,j); }
    const bud=Object.values(D.budgets||{}).reduce((s,v)=>s+n(v),0);
    if(bud&&c==="commun") return bud/30;
    return 0;
  }
  const comptes=["commun","p1","p2"], res={};
  for(const c of comptes){
    const b=Object.assign({montant:0,date:"",decouvert:0}, c==="commun"?(D.banque||{}):{}, (D.comptes||{})[c]||{});
    if(!b.date){ res[c]=null; continue; }
    let d0=parse(b.date); if(d0>auj) d0=new Date(auj);
    let s=n(b.montant);
    for(let d=plus(d0,1); iso(d)<=aujIso; d=plus(d,1)) for(const o of [...prevus(d,c),...notes(iso(d),c)]) s+=o.v;
    const soldeAuj=s, e=estim(c), aut=n(b.decouvert); let min={s,d:aujIso};
    for(let i=1;i<=30;i++){ const d=plus(auj,i); s-=e; for(const o of [...prevus(d,c),...notes(iso(d),c)]) s+=o.v; if(s<min.s) min={s,d:iso(d)}; }
    res[c]={soldeAuj,min,fin:s,niveau:min.s>=0?"vert":min.s>=-aut?"orange":"rouge"};
  }
  // tuiles des 30 prochains jours (de demain, comme la prévision) ; le reste part des soldes du jour
  const F={in:0,pre:0,cre:0,reg:0,notes:0};
  const cs=comptes.filter(c=>res[c]); // seulement les comptes dont on connaît le solde
  for(let i=1;i<=30;i++){ const d=plus(auj,i); for(const c of cs){
    for(const o of prevus(d,c)){ if(o.v>0) F.in+=o.v; else if(o.t==="cre") F.cre-=o.v; else if(o.t==="reg") F.reg-=o.v; else F.pre-=o.v; }
    for(const o of notes(iso(d),c)){ if(o.t==="liv") F.pre-=o.v; else F.notes-=o.v; } } }
  const vie=Math.round(cs.reduce((s,c)=>s+estim(c),0)*30);
  res.tuiles={entrees:F.in,prelev:F.pre,credits:F.cre,depenses:vie+F.reg+F.notes,reste:comptes.reduce((s,c)=>s+(res[c]?res[c].soldeAuj:0),0)+F.in-F.pre-F.cre-vie-F.reg-F.notes};
  return res;
}

// ---------- foyers au hasard ----------
function foyer(aujIso){
  const auj=parse(aujIso), C=()=>choix(["commun","p1","p2"]), id=k=>k+Math.floor(rnd()*1e9).toString(36)+"zzzzz";
  const dAuHasard=(a,b)=>iso(plus(auj,ent(a,b))), moisAuHasard=(a,b)=>iso(new Date(auj.getFullYear(),auj.getMonth()+ent(a,b),1,12)).slice(0,7);
  const FREQ=["mensuel","mensuel","mensuel","trimestriel","semestriel","annuel"];
  const D={reglages:{p1:"Alexis",p2:"Eva"},budgets:rnd()<.3?{Courses:ent(100,500)}:{},comptes:{},revenus:[],charges:[],credits:[],livrets:[],versements:[],ponctuels:[],virements:[],regulieres:[],depenses:[],releves:[]};
  for(const c of ["commun","p1","p2"]) if(rnd()<.85) D.comptes[c]={montant:arr(ent(-150000,300000)/100),date:dAuHasard(-12,0),decouvert:choix([0,0,200,500,1000])};
  for(let i=0;i<ent(0,3);i++) D.revenus.push({id:id("r"),qui:C(),libelle:"R"+i,montant:ent(50,2500),frequence:choix(FREQ),mois:ent(1,12),jour:choix([0,1,3,5,15,28,29,30,31]),fin:rnd()<.3?moisAuHasard(-2,3):""});
  for(let i=0;i<ent(0,8);i++) D.charges.push({id:id("c"),qui:C(),libelle:"C"+i,categorie:"Autre",montant:arr(ent(500,90000)/100),frequence:choix(FREQ),mois:ent(1,12),jour:choix([0,1,2,5,10,15,20,28,29,30,31]),fin:rnd()<.2?moisAuHasard(-2,3):""});
  for(let i=0;i<ent(0,3);i++){ const t=rnd()<.5?0:choix([1.5,5,18]); const avecFin=rnd()<.4;
    D.credits.push({id:id("k"),qui:C(),libelle:"K"+i,type:"Autre",mensualite:ent(50,900),jour:choix([0,1,5,10,31]),taux:t,capitalRestant:rnd()<.8?ent(100,20000):0,capitalLe:dAuHasard(-400,0),dateFin:avecFin?moisAuHasard(-3,24):""}); }
  for(let i=0;i<ent(0,2);i++){ const l={id:id("l"),prenom:"F"+i,soldeDepart:ent(0,500),objectif:0}; if(rnd()<.7) l.sources=[{compte:C(),montant:ent(5,30),jour:choix([0,5,12,31])},{compte:C(),montant:ent(0,30),jour:ent(1,28)}]; else { l.versementMensuel=ent(5,30); l.jour=ent(1,28); }
    D.livrets.push(l); if(rnd()<.5) D.versements.push({id:id("v"),livretId:l.id,compte:C(),date:dAuHasard(-20,5),montant:ent(-20,40)}); }
  for(let i=0;i<ent(0,3);i++) D.ponctuels.push({id:id("p"),qui:C(),libelle:"P"+i,date:dAuHasard(-15,35),montant:ent(10,800)});
  for(let i=0;i<ent(0,2);i++) D.virements.push({id:id("w"),de:C(),vers:C(),montant:ent(50,1500),jour:choix([0,1,15,29,31])});
  for(let i=0;i<ent(0,2);i++) D.regulieres.push({id:id("g"),qui:C(),categorie:"Courses",libelle:"G"+i,montant:ent(5,120),frequence:choix(["semaine","mois"]),depuis:dAuHasard(-60,20),fin:rnd()<.3?moisAuHasard(0,2):"",premiereNotee:rnd()<.5});
  for(let i=0;i<ent(0,25);i++) D.depenses.push({id:id("d"),qui:C(),categorie:"Courses",libelle:"D"+i,date:dAuHasard(-45,10),montant:arr(ent(100,15000)/100)});
  return D;
}

// ---------- comparaison avec l'appli ----------
const proche=(a,b)=>Math.abs(a-b)<0.01;
const lireEur=t=>{ const m=String(t).replace(/[\s  ]/g,"").replace("€","").replace(",","."); return Number(m); };
(async()=>{
  const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1300,height:900}});
  let cas=0, ecarts=0, comptesVerifies=0; const erreurs=[];
  const DATES=["2026-12-01","2026-11-30","2026-12-31","2027-01-01","2027-02-28","2027-03-01","2026-12-15","2027-06-30","2028-02-29","2026-12-05"];
  for(let k=0;k<150;k++){
    const aujIso=DATES[k%DATES.length], D=foyer(aujIso), attendu=reference(D,aujIso);
    const docs=[["foyer","config",{reglages:D.reglages,budgets:D.budgets,comptes:D.comptes}]];
    for(const l of ["revenus","charges","credits","livrets","versements","ponctuels","virements","regulieres","depenses"]) for(const x of D[l]) docs.push([l,x.id,x]);
    const p=await ctx.newPage(); p.on('pageerror',e=>erreurs.push(`cas ${k} : ${e.message}`));
    await p.clock.install({time:parse(aujIso).getTime()-2*3600*1000}); // 10 h du matin
    await p.addInitScript(()=>localStorage.setItem('nos-sous-mode','complet'));
    await p.route('**/rest/v1/rpc/**',creer("BonCode12345",docs));
    await p.goto(PAGE+'?test=1#k=BonCode12345'); await p.clock.runFor(900); await p.waitForTimeout(150);
    const obtenu=await p.evaluate(()=>{ const r={}; for(const c of ["commun","p1","p2"]){ const x=window.__ns.prevision(c); r[c]=x&&{soldeAuj:x.soldeAuj,min:{s:x.min.s,d:x.min.d.getFullYear()+"-"+String(x.min.d.getMonth()+1).padStart(2,"0")+"-"+String(x.min.d.getDate()).padStart(2,"0")},fin:x.fin,niveau:x.niveau}; }
      r.tuiles=[...document.querySelectorAll('.tuile .v')].map(e=>e.textContent); return r; });
    cas++;
    for(const c of ["commun","p1","p2"]){ const a=attendu[c], o=obtenu[c];
      if(!a&&!o) continue; comptesVerifies++;
      const pb=!a||!o||!proche(a.soldeAuj,o.soldeAuj)||!proche(a.min.s,o.min.s)||a.min.d!==o.min.d||!proche(a.fin,o.fin)||a.niveau!==o.niveau;
      if(pb){ ecarts++; if(ecarts<=8) console.log(`ÉCART cas ${k} (${aujIso}) compte ${c} :\n  attendu ${JSON.stringify(a)}\n  obtenu  ${JSON.stringify(o)}`); } }
    const t=attendu.tuiles, vt=obtenu.tuiles.map(lireEur), att=[t.entrees,t.prelev,t.credits,t.depenses,Math.abs(t.reste)].map(Math.round);
    if(vt.length!==5 || vt.some((v,i)=>Math.abs(v-att[i])>1)){ ecarts++; if(ecarts<=8) console.log(`ÉCART tuiles cas ${k} (${aujIso}) : attendu ${att} obtenu ${vt} (${obtenu.tuiles})`); }
    await p.close();
  }
  console.log(`\n${cas} foyers, ${comptesVerifies} comptes vérifiés jour par jour sur 30 jours, ${ecarts} écart(s), ${erreurs.length} erreur(s) JS`);
  if(erreurs.length) console.log(erreurs.slice(0,5));
  await b.close();
})();
