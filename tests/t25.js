const PAGE='file://'+require('path').resolve(__dirname,'..','index.html');
const {chromium}=require('playwright'); const creer=require('./fauxserveur.js');
const docs=[["foyer","config",{reglages:{p1:"Alexis",p2:"Eva"},comptes:{commun:{date:"2026-12-02",montant:200}}}],["revenus","r1",{libelle:"Salaire Alexis",montant:1530,jour:1,qui:"p1"}],["ponctuels","pp",{libelle:"Remboursement GAZ",montant:80,date:"2026-12-10",qui:"p1"}]];
(async()=>{const b=await chromium.launch(); const p=await b.newPage({viewport:{width:420,height:900}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>localStorage.setItem('nos-sous-mode','complet')); await p.clock.install({time:new Date('2026-12-02T17:00:00')});
await p.route('**/rest/v1/rpc/**',creer("BonCode12345",docs));
await p.goto(PAGE+'#k=BonCode12345'); await p.clock.runFor(1500);
await p.click('#gererbtn'); console.log('menu :',await p.$$eval('.menu-tuile .menu-txt b',e=>e.map(x=>x.textContent).join(' | ')));
await p.screenshot({path:'t25-menu.png',fullPage:true});
for(const s of ["Revenus de chaque mois","Argent exceptionnel"]){ await p.click('#gererbtn'); await p.click(`.menu-tuile >> text=${s}`); await p.clock.runFor(300);
 console.log('==',(await p.textContent('#app')).replace(/\s+/g,' ').slice(0,260)); }
await p.click('summary >> text=+ Ajouter'); await p.fill('input[name=libelle]','Vente vélo'); await p.fill('input[name=montant]','120'); await p.click('form.add button'); await p.waitForTimeout(300); await p.clock.runFor(500);
console.log('après ajout :',(await p.textContent('#app')).includes('Vente vélo'),' ERR',errs); await b.close();})();
