const PAGE='file://'+require('path').resolve(__dirname,'..','index.html');
const {chromium}=require('playwright');
const creer=require('./fauxserveur.js');
const C=(id,d)=>["charges",id,Object.assign({mois:1,frequence:"mensuel"},d)];
const docs=[
 C("c1",{qui:"p1",jour:10,libelle:"Electricité",montant:55,categorie:"Énergie"}),C("c2",{qui:"p1",jour:5,libelle:"gaz",montant:112,categorie:"Énergie"}),
 C("c3",{qui:"p1",jour:10,libelle:"Loyer",montant:930,categorie:"Logement"}),C("c4",{qui:"p1",jour:19,libelle:"Orange",montant:100,categorie:"Télécom"}),
 C("c5",{qui:"p1",jour:5,libelle:"assurance voiture",montant:50,categorie:"Assurances"}),C("c6",{qui:"p1",jour:5,libelle:"assurance habitation",montant:17,categorie:"Assurances"}),
 C("c7",{qui:"p2",jour:17,libelle:"Ecole",montant:50,categorie:"Enfants"}),
 ["credits","k1",{qui:"p1",jour:5,taux:0,type:"Consommation",dateFin:"",libelle:"Prêt Conso",mensualite:174,capitalRestant:0}],
 ["credits","mx3pgf9iqiw80",{qui:"p2",jour:5,taux:0,type:"Auto",dateFin:"",libelle:"Remboursement Hugo",mensualite:100,capitalRestant:2500}],
 ["credits","mx3pk13rp6ree",{qui:"p2",jour:5,taux:0,type:"Auto",dateFin:"",libelle:"Remboursement Talisman",mensualite:200,capitalRestant:4225.88}],
 ["foyer","config",{plan:{mensuel:30},banque:{date:"2026-11-30",montant:0},budgets:{},comptes:{p1:{date:"2026-11-30",montant:-472},p2:{date:"2026-11-30",montant:-300},commun:{date:"2026-11-30",montant:-600}},epargne:{montant:0,objectif:100},reglages:{p1:"Alexis",p2:"Eva"}}],
 ["livrets","l1",{jour:5,prenom:"Lena",sources:[{jour:5,compte:"p1",montant:10}],objectif:0,soldeDepart:30}],
 ["livrets","l2",{jour:5,prenom:"Giulia",sources:[{jour:5,compte:"p1",montant:10},{jour:5,compte:"p2",montant:20}],objectif:0,soldeDepart:60}],
 ["ponctuels","p1",{qui:"p1",date:"2027-01-02",libelle:"Prime Deplacement",montant:500}],
 ["ponctuels","p2",{qui:"p1",date:"2026-12-10",libelle:"Remboursement GAZ",montant:80}],
 ["revenus","r1",{fin:"",qui:"p1",jour:1,mois:1,libelle:"Salaire Alexis",montant:1530,frequence:"mensuel"}],
 ["revenus","r2",{qui:"p2",jour:5,mois:1,libelle:"Salaire Eva",montant:1500,frequence:"mensuel"}]];
(async()=>{const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:390,height:844}}); const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.clock.install({time:new Date('2026-12-01T17:47:00')}); await p.addInitScript(()=>localStorage.setItem('nos-sous-mode','complet'));
await p.route('**/rest/v1/rpc/**',creer("BonCode12345",docs));
await p.goto(PAGE+'#k=BonCode12345'); await p.clock.runFor(1500);
console.log(await p.$$eval('.tuile',e=>e.map(x=>x.innerText.replace(/\n/g,' | '))));
console.log(await p.$$eval('.compte',e=>e.map(x=>x.innerText.split('\n').slice(0,4).join(' | '))));
console.log('ERR',errs); await b.close();})();
