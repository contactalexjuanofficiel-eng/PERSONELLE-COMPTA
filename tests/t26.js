const PAGE='file://'+require('path').resolve(__dirname,'..','index.html');
const {chromium}=require('playwright'); const fs=require('fs');
const src=fs.readFileSync(__dirname+'/t24.js','utf8'); const docs=eval(src.match(/const ops=\[\];[\s\S]*?\.\.\.ops\];/)[0].replace('const docs=','globalThis.D2=')+';globalThis.D2');
const creer=require('./fauxserveur.js');
(async()=>{const b=await chromium.launch(); const errs=[];
for(const mode of ['complet','simple']){
 const p=await b.newPage({viewport:{width:390,height:844}}); p.on('pageerror',e=>errs.push(e.message));
 await p.addInitScript(m=>localStorage.setItem('nos-sous-mode',m),mode); await p.clock.install({time:new Date('2026-12-02T17:00:00')});
 await p.route('**/rest/v1/rpc/**',creer("BonCode12345",JSON.parse(JSON.stringify(docs))));
 await p.goto(PAGE+'#k=BonCode12345'); await p.clock.runFor(1500);
 await p.screenshot({path:`t26-${mode}.png`,fullPage:true});
 if(mode==='complet'){ await p.click('#gererbtn'); await p.clock.runFor(3000); await p.waitForTimeout(800); await p.screenshot({path:'t26-gerer.png',fullPage:true});
   await p.click('.menu-tuile >> text=Les prélèvements'); await p.clock.runFor(300); console.log('page :',(await p.textContent('#app')).slice(0,40));
   await p.goBack(); await p.clock.runFor(300); console.log('après retour :',(await p.textContent('#app')).slice(0,30));
   await p.goBack(); await p.clock.runFor(300); console.log('après 2e retour :',(await p.textContent('#app')).slice(0,30));
   await p.click('#tabs [data-t=plus]'); await p.clock.runFor(200); console.log('saisie ouverte :',await p.locator('.voile').count());
   await p.goBack(); await p.clock.runFor(200); console.log('retour ferme la saisie :',await p.locator('.voile').count()===0,'| toujours dans l\'appli :',p.url().includes('index.html'));
 } else console.log('simple :',(await p.textContent('#app')).replace(/\s+/g,' ').slice(0,500));
}
console.log('ERR',errs); await b.close();})();
