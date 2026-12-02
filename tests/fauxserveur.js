// Faux serveur Supabase pour les tests : reproduit nos_sous_lire / nos_sous_ecrire
module.exports=function creer(codeOk,docsInit){
  const docs=new Map(); for(const [c,id,d] of docsInit||[]) docs.set(c+"|"+id,{c,id,d});
  return async route=>{
    const url=route.request().url(), j=JSON.parse(route.request().postData()||"{}");
    if(j.p_code!==codeOk) return route.fulfill({status:400,contentType:"application/json",body:JSON.stringify({message:"code invalide"})});
    if(url.endsWith("nos_sous_lire")) return route.fulfill({status:200,contentType:"application/json",body:JSON.stringify([...docs.values()])});
    if(url.endsWith("nos_sous_ecrire")){ const k=j.p_collection+"|"+j.p_id; if(j.p_data==null) docs.delete(k); else docs.set(k,{c:j.p_collection,id:j.p_id,d:j.p_data}); return route.fulfill({status:204,body:""}); }
    route.fulfill({status:404,body:""});
  };
};
