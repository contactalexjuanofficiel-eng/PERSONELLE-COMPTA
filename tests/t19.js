const PAGE='file://'+require('path').resolve(__dirname,'..','index.html');
const {chromium}=require('playwright');
const creer=require('./fauxserveur.js');
const docs=[["foyer","config",{reglages:{p1:"Alexis",p2:"Eva"},comptes:{commun:{date:"2026-12-01",montant:-600}}}],
 ["operations","bop1",{compte:"commun",date:"2026-11-29",montant:-42.3,libelle:"CB LECLERC 28/11",banque:true}]];
let etat={configure:false,liens:[],derniere:null}; const appels=[];
const faux=async route=>{ const j=JSON.parse(route.request().postData()||"{}"); appels.push(j.action);
  const rep=o=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(o)});
  if(j.code!=="BonCode12345") return route.fulfill({status:403,contentType:"application/json",body:'{"erreur":"code invalide"}'});
  switch(j.action){
    case "etat": return rep(etat);
    case "configurer": etat.configure=true; return rep({ok:true});
    case "banques": return rep({banques:[{nom:"Crédit Agricole Alpes Provence"},{nom:"Crédit Agricole Sud Méditerranée"}]});
    case "connecter": return rep({url:"https://exemple.invalid/banque"});
    case "retour": etat.liens=[{uid:"u1",iban:"FR76 •••• 1234",nom:"Compte joint CA",compte:"",jusqua:"2027-05-30T00:00:00Z"},{uid:"u2",iban:"FR76 •••• 9876",nom:"Compte Alexis CA",compte:"",jusqua:"2026-12-10T00:00:00Z"}]; return rep({ok:true,liens:etat.liens});
    case "associer": etat.liens.find(l=>l.uid===j.uid).compte=j.compte; return rep({ok:true});
    case "sync": etat.derniere={quand:"2026-12-01T18:00:00Z",operations:12,depenses:5,erreurs:[]}; return rep({message:"Synchronisé : 12 opération(s), 5 dépense(s) carte.",erreurs:[]});
  } };
(async()=>{const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:420,height:900}}); const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.clock.install({time:new Date('2026-12-01T18:00:00')}); await p.addInitScript(()=>localStorage.setItem('nos-sous-mode','complet'));
await p.route('**/rest/v1/rpc/**',creer("BonCode12345",docs)); await p.route('**/functions/v1/banque',faux);
await p.goto(PAGE+'#k=BonCode12345'); await p.clock.runFor(1200);
await p.click('#gererbtn'); await p.click('.menu-tuile >> text=Banque connectée'); await p.clock.runFor(800); await p.waitForTimeout(400);
await p.screenshot({path:'bq-1.png',fullPage:true});
console.log('étapes affichées :',(await p.textContent('#app')).includes('Register new application'));
// configurer
await p.fill('input[placeholder^="ex. 1a2b"]','MIIJQwIBADANBgkqhkiG9w0BAQEFAAS');
await p.setInputFiles('input[type=file][accept=".pem,.key,.txt"]',{name:'1e8fe2d0-1234-4abc-9def-0123456789a6.pem.txt',mimeType:'text/plain',buffer:Buffer.from('-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----')});
await p.click('text=Enregistrer la clé'); await p.clock.runFor(800); await p.waitForTimeout(400);
console.log('après config :',(await p.textContent('#app')).match(/La banque est configurée[^.]*\./)?.[0]);
// relier
await p.click('text=Relier un compte Crédit Agricole'); await p.clock.runFor(500); await p.waitForTimeout(400);
console.log('caisses :',await p.$$eval('#f-caisse option',o=>o.map(x=>x.textContent)));
// simuler le retour de Ma Banque
const ctx2=await b.newContext({viewport:{width:420,height:900}}); const q=await ctx2.newPage(); q.on('pageerror',e=>errs.push(e.message));
await q.clock.install({time:new Date('2026-12-01T18:05:00')});
await q.addInitScript(()=>{ localStorage.setItem('nos-sous-code','BonCode12345'); localStorage.setItem('nos-sous-mode','simple'); });
await q.route('**/rest/v1/rpc/**',creer("BonCode12345",docs)); await q.route('**/functions/v1/banque',faux);
await q.goto(PAGE+'?state=0123456789abcdef0123456789abcdef&code=xyz'); await q.clock.runFor(1500);
console.log('retour : toast =',await q.textContent('.ns-toast').catch(()=>'-'),'| url propre =',!q.url().includes('state='));
await q.clock.runFor(800);
console.log('comptes listés :',await q.$$eval('#app .item .t',e=>e.map(x=>x.textContent)));
await q.selectOption('#f-c-u1','commun'); await q.selectOption('#f-c-u2','p1'); await q.clock.runFor(300);
console.log('alerte expiration :',(await q.textContent('#app')).includes('expire bientôt'));
await q.screenshot({path:'bq-2.png',fullPage:true});
await q.click('text=Synchroniser maintenant'); await q.clock.runFor(400); await q.waitForTimeout(400); console.log('synchro :',await q.textContent('.ns-toast').catch(()=>'-'));
// opérations de la banque dans l'onglet Banque
await q.click('#tabs [data-t=banque]'); await q.clock.runFor(400); await q.click('summary >> text=Opérations de la banque'); console.log('opération :',(await q.textContent('#app')).includes('CB LECLERC'));
console.log('appels :',appels.join(','),' ERR',errs); await b.close();})();
