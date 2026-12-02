// Fonction serveur « banque » de Nos sous : relie l'appli au Crédit Agricole via Enable Banking (open banking DSP2, lecture seule),
// et envoie les alertes sur les téléphones (Web Push).
// - Les secrets (clé privée Enable Banking, clés d'alertes) sont dans le coffre chiffré Supabase (Vault), jamais dans la page.
// - Chaque appel venant de la page doit fournir le code famille ; la synchro automatique utilise un secret de tâche planifiée.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { createPrivateKey, createHash, randomBytes, sign } from "node:crypto";
import { Buffer } from "node:buffer";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const EB = "https://api.enablebanking.com";
const FOYER = "famille";
const APPLI = "https://contactalexjuanofficiel-eng.github.io/PERSONELLE-COMPTA/";
const ORIGINES = ["https://contactalexjuanofficiel-eng.github.io", "https://raw.githack.com"];
const JOUR = 86400000;

// ---------- utilitaires ----------
const entetes = (origine: string | null) => ({
  "Access-Control-Allow-Origin": origine && ORIGINES.includes(origine) ? origine : ORIGINES[0],
  "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
  "Content-Type": "application/json",
});
const b64u = (b: Buffer | string | Uint8Array) => Buffer.from(b as any).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const jourIso = (d: Date) => d.toISOString().slice(0, 10);
const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 40);
const num = (v: unknown) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(n) ? n : 0; };
const eur = (n: number) => (Math.round(n * 100) / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const nomCompte = (cfg: any, c: string) => c === "commun" ? "compte joint" : "compte " + ((cfg.reglages || {})[c] || c);

async function secret(nom: string): Promise<string | null> {
  const { data, error } = await sb.rpc("nos_sous_secret_lire", { p_nom: nom });
  if (error) throw new Error("coffre : " + error.message);
  return data ?? null;
}
async function secretEcrire(nom: string, valeur: string) {
  const { error } = await sb.rpc("nos_sous_secret_ecrire", { p_nom: nom, p_valeur: valeur });
  if (error) throw new Error("coffre : " + error.message);
}
async function codeOk(code: unknown): Promise<boolean> {
  if (typeof code !== "string" || code.length < 8 || code.length > 64) return false;
  const { data } = await sb.rpc("nos_sous_verifier", { p_foyer: FOYER, p_code: code });
  return data === true;
}
async function lire(cle: string) {
  const { data } = await sb.from("banque_etat").select("valeur").eq("cle", cle).maybeSingle();
  return data?.valeur ?? null;
}
async function ecrire(cle: string, valeur: unknown) {
  const { error } = await sb.from("banque_etat").upsert({ cle, valeur, maj: new Date().toISOString() });
  if (error) throw new Error(error.message);
}
async function docLire(collection: string, id: string) {
  const { data } = await sb.from("docs").select("data").eq("foyer", FOYER).eq("collection", collection).eq("id", id).maybeSingle();
  return data?.data ?? null;
}
async function docEcrire(collection: string, id: string, data: unknown) {
  const { error } = await sb.from("docs").upsert({ foyer: FOYER, collection, id, data, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

// ---------- alertes (Web Push) ----------
async function clesAlertes() {
  let pub = await secret("push_public"), priv = await secret("push_private");
  if (!pub || !priv) {
    const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    pub = b64u(new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey)));
    priv = (await crypto.subtle.exportKey("jwk", k.privateKey)).d!;
    await secretEcrire("push_public", pub); await secretEcrire("push_private", priv);
  }
  return { pub, priv };
}
async function envoyer(alertes: { titre: string; corps: string; tag?: string }[], seulement?: string) {
  if (!alertes.length) return 0;
  const abonnes: any[] = (await lire("push")) || [];
  if (!abonnes.length) return 0;
  const { pub, priv } = await clesAlertes();
  webpush.setVapidDetails(APPLI, pub, priv);
  const restants: any[] = []; let n = 0;
  for (const a of abonnes) {
    if (seulement && a.endpoint !== seulement) { restants.push(a); continue; }
    let garder = true;
    for (const al of alertes) {
      try { await webpush.sendNotification({ endpoint: a.endpoint, keys: a.keys }, JSON.stringify({ ...al, url: APPLI }), { TTL: 86400 }); n++; }
      catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) { garder = false; break; } }
    }
    if (garder) restants.push(a);
  }
  if (restants.length !== abonnes.length) await ecrire("push", restants);
  return n;
}

// ---------- Enable Banking ----------
async function jeton(): Promise<string> {
  const appId = await secret("eb_app_id"), pem = await secret("eb_cle");
  if (!appId || !pem) throw new Error("La banque n'est pas encore configurée (identifiant d'application et clé).");
  const t = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ typ: "JWT", alg: "RS256", kid: appId }));
  const p = b64u(JSON.stringify({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: t, exp: t + 3600 }));
  const s = sign("RSA-SHA256", Buffer.from(h + "." + p), createPrivateKey(pem));
  return h + "." + p + "." + b64u(s);
}
async function eb(chemin: string, opts: RequestInit = {}) {
  const r = await fetch(EB + chemin, { ...opts, headers: { Authorization: "Bearer " + await jeton(), "Content-Type": "application/json" } });
  const t = await r.text();
  if (!r.ok) throw new Error(`Réponse de la banque ${r.status} : ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : null;
}
const masque = (iban?: string) => iban ? iban.replace(/\s/g, "").replace(/^(.{4}).*(.{4})$/, "$1 •••• $2") : "";

// ---------- catégories (règles apprises d'abord, puis règles générales) ----------
// Même calcul que cleMarchand() dans la page : les 2 premiers mots significatifs du libellé
const MOTS_VIDES = new Set(["CB", "CARTE", "PAIEMENT", "PAR", "ACHAT", "PRLV", "SEPA", "VIR", "VIREMENT", "FACTURE", "DU", "LE", "LA", "LES", "DES", "DE", "SARL", "SAS", "SASU", "EURL", "SA", "SC", "FR", "FRA", "FRANCE", "PAYPAL", "SUMUP", "ZETTLE", "WWW", "COM", "RETRAIT", "DAB", "EUR"]);
const cleMarchand = (txt: string) => String(txt || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z ]/g, " ").split(/\s+/).filter((m) => m.length >= 3 && !MOTS_VIDES.has(m)).slice(0, 2).join(" ");
const REGLES: [RegExp, string][] = [
  [/LECLERC|CARREFOUR|AUCHAN|LIDL|ALDI|INTERMARCH|SUPER ?U|HYPER ?U|CASINO|MONOPRIX|FRANPRIX|NETTO|LEADER ?PRICE|GRAND FRAIS|PICARD|BIOCOOP|COLRUYT|MATCH|SPAR|DRIVE/i, "Courses"],
  [/TOTAL|ESSO|SHELL|BP |AVIA|STATION|CARBU|DYNEFF|AGIP/i, "Carburant"],
  [/PHARMA|DOCTEUR|DR |MEDEC|LABO|OPTIC|DENTIST|KINE|HOPITAL|CLINIQUE/i, "Santé"],
  [/TABAC|CIGAR|PRESSE/i, "Clopes"],
  [/KIABI|ZARA|H&M|H ET M|DECATHLON|CELIO|JULES|PRIMARK|VINTED|GEMO|LA HALLE/i, "Vêtements"],
  [/LEROY|CASTORAMA|BRICO|IKEA|CONFORAMA|BUT |GIFI|ACTION/i, "Maison / bricolage"],
  [/MCDO|MC DO|BURGER|KFC|RESTAU|PIZZ|CINEMA|CINE|BOWLING|DEEZER|SPOTIFY|NETFLIX|STEAM|PLAYSTATION/i, "Loisirs / sorties"],
  [/VETERI|ANIMAL|ZOOPLUS|MAXI ?ZOO/i, "Animaux"],
  [/CANTINE|ECOLE|CRECHE|NOUNOU|JOUET|KING JOUET|JOUE CLUB/i, "Enfants"],
];
const categorie = (txt: string, appris: Record<string, string>) => appris[cleMarchand(txt)] || (REGLES.find(([r]) => r.test(txt)) || [null, "Autre"])[1];
const estCarte = (txt: string) => /\b(CB|CARTE|PAIEMENT PAR CARTE|ACHAT|RETRAIT|DAB|PAYLIB|APPLE PAY|GOOGLE PAY)\b/i.test(txt) && !/\b(PRLV|PRELEVEMENT|VIR|VIREMENT|ECHEANCE|REMBOURSEMENT PRET)\b/i.test(txt);
const estFrais = (txt: string) => /\b(FRAIS|COMMISSION|AGIOS|INTERETS DEBITEURS|INT DEBITEURS|COTISATION|COTIS|REJET|IRREGULARITE|DEPASSEMENT|INCIDENT|TENUE DE COMPTE|LETTRE D'INFORMATION|OPPOSITION)\b/i.test(txt);

// ---------- synchronisation ----------
async function synchro() {
  const liens: any[] = (await lire("liens")) || [];
  const actifs = liens.filter((l) => l.compte);
  if (!actifs.length) return { message: "Aucun compte bancaire associé pour l'instant.", alertes: (await alertesPrevision()) + (await resumeDimanche()) };
  const maintenant = new Date(), aujourdhui = jourIso(maintenant);
  const config: any = (await docLire("foyer", "config")) || {};
  config.comptes = config.comptes || {};
  const appris: Record<string, string> = config.regles || {};
  const premiereFois = !(await lire("derniere_synchro"));
  // dépenses déjà présentes (pour reconnaître celles notées à la main) et opérations déjà connues
  const { data: depDocs } = await sb.from("docs").select("id,data").eq("foyer", FOYER).eq("collection", "depenses");
  const manuelles = (depDocs || []).filter((d: any) => d.data && !d.data.banque);
  const cartesAvant = (depDocs || []).filter((d: any) => d.data && d.data.banque);
  const { data: opsDocs } = await sb.from("docs").select("id").eq("foyer", FOYER).eq("collection", "operations");
  const connues = new Set((opsDocs || []).map((d: any) => d.id));
  const resume: string[] = [], alertes: { titre: string; corps: string; tag?: string }[] = [];
  let nOps = 0, nDep = 0, nRappro = 0;
  for (const l of actifs) {
    try {
      const nom = nomCompte(config, l.compte);
      // 1. Solde : on préfère le solde comptabilisé
      const b = await eb(`/accounts/${l.uid}/balances`);
      const ordre = ["CLBD", "ITBD", "XPCD", "ITAV", "CLAV", "OPBD", "OTHR"];
      const bal = (b?.balances || []).slice().sort((x: any, y: any) => (ordre.indexOf(x.balance_type) + 99) % 99 - (ordre.indexOf(y.balance_type) + 99) % 99)[0];
      if (bal) {
        const montant = num(bal.balance_amount?.amount), avant = config.comptes[l.compte] || {};
        const aut = num(avant.decouvert);
        if (!premiereFois && avant.source === "banque") {
          if (num(avant.montant) >= 0 && montant < 0) alertes.push({ titre: "🔴 Passage dans le rouge", corps: `Le ${nom} est à ${eur(montant)}.`, tag: "rouge-" + l.compte });
          else if (aut && num(avant.montant) >= -aut && montant < -aut) alertes.push({ titre: "⛔ Limite de la banque dépassée", corps: `Le ${nom} est à ${eur(montant)} (autorisé : ${eur(-aut)}). Des frais peuvent tomber.`, tag: "limite-" + l.compte });
          else if (num(avant.montant) < 0 && montant >= 0) alertes.push({ titre: "🟢 Retour au vert", corps: `Le ${nom} est repassé à ${eur(montant)}.`, tag: "vert-" + l.compte });
        }
        config.comptes[l.compte] = { ...avant, montant, date: aujourdhui, at: Date.now(), source: "banque" };
        await docEcrire("releves", "b" + hash(l.uid + aujourdhui).slice(0, 20), { compte: l.compte, date: aujourdhui, montant, banque: true });
      }
      // 2. Opérations depuis la dernière fois (ou 60 jours)
      const depuis = l.depuis || jourIso(new Date(maintenant.getTime() - 60 * JOUR));
      const ops: any[] = []; let suite: string | null = null;
      do {
        const q = new URLSearchParams({ date_from: depuis }); if (suite) q.set("continuation_key", suite);
        const r = await eb(`/accounts/${l.uid}/transactions?${q}`);
        ops.push(...(r?.transactions || [])); suite = r?.continuation_key || null;
      } while (suite && ops.length < 3000);
      // montant habituel d'un paiement carte sur ce compte (pour repérer l'inhabituel)
      const cartes = cartesAvant.filter((d: any) => d.data.qui === l.compte).map((d: any) => num(d.data.montant)).sort((a: number, b: number) => a - b);
      const mediane = cartes.length >= 8 ? cartes[Math.floor(cartes.length / 2)] : null;
      for (const t of ops) {
        if (t.status && t.status !== "BOOK") continue;
        const date = t.booking_date || t.value_date || t.transaction_date; if (!date) continue;
        const brut = num(t.transaction_amount?.amount), signe = t.credit_debit_indicator === "DBIT" ? -1 : 1;
        const montant = Math.abs(brut) * (t.credit_debit_indicator ? signe : Math.sign(brut) || 1);
        const texte = [...(t.remittance_information || []), t.creditor?.name, t.debtor?.name, t.bank_transaction_code?.description].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
        const id = "b" + hash(l.uid + "|" + (t.transaction_id || t.entry_reference || `${date}|${montant}|${texte}`));
        const nouvelle = !connues.has(id) && !premiereFois && (maintenant.getTime() - Date.parse(date)) < 6 * JOUR;
        await docEcrire("operations", id, { compte: l.compte, date, montant, libelle: texte.slice(0, 140) || "Opération", banque: true, frais: montant < 0 && estFrais(texte) });
        connues.add(id); nOps++;
        if (nouvelle) {
          if (montant >= 300) alertes.push({ titre: "💶 Argent reçu", corps: `${eur(montant)} sur le ${nom} : ${texte.slice(0, 60)}`, tag: "recu-" + id });
          else if (montant < 0 && estFrais(texte)) alertes.push({ titre: "💸 Frais bancaires", corps: `${eur(-montant)} prélevés sur le ${nom} : ${texte.slice(0, 60)}. Vous pouvez demander un geste à la banque.`, tag: "frais-" + id });
        }
        // Les paiements par carte deviennent des dépenses de la vie courante
        if (montant < 0 && estCarte(texte)) {
          const m = -montant;
          let cat = categorie(texte, appris), lib = texte.replace(/^(CB|CARTE|PAIEMENT PAR CARTE|ACHAT CB)\s*/i, "").replace(/\s\d{2}\/\d{2}(\/\d{2,4})?.*$/, "").slice(0, 60) || "Paiement carte";
          if (/RETRAIT|DAB/i.test(texte)) { cat = "Autre"; lib = "Retrait d'espèces"; }
          const i = manuelles.findIndex((d: any) => (d.data.qui || "commun") === l.compte && Math.abs(num(d.data.montant) - m) < 0.005 && Math.abs(Date.parse(d.data.date) - Date.parse(date)) <= 4 * JOUR);
          if (i >= 0) {
            const man = manuelles[i].data; cat = man.categorie || cat; if (man.libelle) lib = man.libelle;
            await sb.from("docs").delete().eq("foyer", FOYER).eq("collection", "depenses").eq("id", manuelles[i].id);
            manuelles.splice(i, 1); nRappro++;
          } else if (nouvelle && m >= 100 && mediane != null && m >= 3 * mediane) {
            alertes.push({ titre: "👀 Dépense inhabituelle", corps: `${eur(m)} sur le ${nom} : ${lib}.`, tag: "inhab-" + id });
          }
          const existe = await docLire("depenses", id);
          await docEcrire("depenses", id, { date, categorie: existe?.categorie || cat, libelle: existe?.libelle || lib, qui: l.compte, montant: m, banque: true });
          nDep++;
        }
      }
      l.depuis = jourIso(new Date(maintenant.getTime() - 5 * JOUR));
      l.derniere = maintenant.toISOString(); l.erreur = null;
    } catch (e) {
      l.erreur = String((e as Error).message || e).slice(0, 300);
      resume.push(`${l.nom || "compte"} : ${l.erreur}`);
    }
  }
  await docEcrire("foyer", "config", config);
  await ecrire("liens", liens);
  await ecrire("derniere_synchro", { quand: maintenant.toISOString(), operations: nOps, depenses: nDep, rapprochees: nRappro, erreurs: resume });
  // Ménage : on garde 120 jours d'opérations bancaires
  await sb.from("docs").delete().eq("foyer", FOYER).eq("collection", "operations").lt("data->>date", jourIso(new Date(maintenant.getTime() - 120 * JOUR)));
  const envoyees = await envoyer(alertes.slice(0, 8));
  const prev = (await alertesPrevision()) + (await resumeDimanche());
  return { message: `Synchronisé : ${nOps} opération(s), ${nDep} dépense(s) carte${nRappro ? `, ${nRappro} déjà notée(s) à la main reconnue(s)` : ""}.`, erreurs: resume, alertes: envoyees + prev };
}

// Résumé du dimanche soir (après 17 h, heure de Paris), une fois par semaine
async function resumeDimanche() {
  const parties = Object.fromEntries(new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", hour: "numeric", hour12: false, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  if (parties.weekday !== "dimanche" || Number(parties.hour) < 17) return 0;
  const dimanche = `${parties.year}-${parties.month}-${parties.day}`;
  if ((await lire("resume_semaine")) === dimanche) return 0;
  const jour = (n: number) => jourIso(new Date(Date.parse(dimanche + "T12:00:00Z") + n * JOUR));
  const { data } = await sb.from("docs").select("data").eq("foyer", FOYER).eq("collection", "depenses").gte("data->>date", jour(-34));
  const deps = (data || []).map((d: any) => d.data).filter((d: any) => d && d.date);
  const total = (de: string, a: string) => deps.filter((d: any) => d.date >= de && d.date <= a).reduce((t: number, d: any) => t + num(d.montant), 0);
  const cette = total(jour(-6), dimanche);
  const avant = [1, 2, 3, 4].map((k) => total(jour(-6 - 7 * k), jour(-7 * k)));
  const moyenne = avant.reduce((a, b) => a + b, 0) / 4;
  let corps = `Cette semaine : ${eur(Math.round(cette))} dépensés`;
  if (moyenne > 20) { const ecart = Math.round(cette - moyenne); corps += Math.abs(ecart) < 10 ? ", comme d'habitude." : ecart < 0 ? `, ${eur(-ecart)} de moins que d'habitude 👏` : `, ${eur(ecart)} de plus que d'habitude.`; }
  else corps += ".";
  const p: any = await docLire("foyer", "previsions");
  const s = p && p.semaine;
  if (s && s.calcule && s.calcule >= jour(-4)) {
    if (s.prochains && s.prochains.length) corps += ` La semaine prochaine : ${s.prochains.slice(0, 3).map((x: any) => x.libelle).join(", ")} tombent.`;
    const besoins = Object.values<any>(s.besoin || {}).filter((b) => b && b.montant >= 20).sort((a, b) => b.montant - a.montant);
    if (besoins.length) corps += ` Il faut ${eur(Math.round(besoins[0].montant))} sur le ${besoins[0].nom}.`;
  }
  await ecrire("resume_semaine", dimanche);
  return await envoyer([{ titre: "📊 Le résumé de la semaine", corps: corps.slice(0, 300), tag: "resume-" + dimanche }]);
}

// Alerte de prévision : la page enregistre « foyer/previsions » (premier jour dans le rouge de chaque compte) ;
// on prévient une fois par compte et par date, 3 jours à l'avance au plus.
async function alertesPrevision() {
  const p: any = await docLire("foyer", "previsions"); if (!p || !p.comptes) return 0;
  const deja: Record<string, string> = (await lire("alertes_prevision")) || {};
  const auj = jourIso(new Date()), dans3 = jourIso(new Date(Date.now() + 3 * JOUR)), jours = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  const alertes: any[] = [];
  for (const [c, x] of Object.entries<any>(p.comptes)) {
    if (!x || !x.premierRouge || x.premierRouge <= auj || x.premierRouge > dans3) continue;
    if (deja[c] === x.premierRouge) continue;
    const d = new Date(x.premierRouge + "T12:00:00Z");
    alertes.push({ titre: x.depasse ? "⚠️ Limite de la banque bientôt dépassée" : "⚠️ Bientôt dans le rouge", corps: `Le ${x.nom || c} passera à ${eur(num(x.montant))} ${jours[d.getUTCDay()]} ${d.getUTCDate()}${x.cause ? ` (${x.cause})` : ""}. Ouvrez Nos sous pour voir quoi faire.`, tag: "prev-" + c });
    deja[c] = x.premierRouge;
  }
  if (!alertes.length) return 0;
  await ecrire("alertes_prevision", deja);
  return await envoyer(alertes);
}

// ---------- point d'entrée ----------
Deno.serve(async (req) => {
  const origine = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: entetes(origine) });
  const repondre = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: entetes(origine) });
  try {
    if (req.method !== "POST") return repondre({ erreur: "méthode" }, 405);
    const corps = await req.json().catch(() => ({}));
    const action = String(corps.action || "");
    // Tâche planifiée : seule la synchro, avec le secret du coffre
    const cron = req.headers.get("x-cron");
    if (cron) {
      if (cron !== await secret("cron_secret") || action !== "sync") return repondre({ erreur: "refusé" }, 403);
      return repondre(await synchro());
    }
    if (!await codeOk(corps.code)) return repondre({ erreur: "code invalide" }, 403);

    switch (action) {
      case "etat": {
        const session = await lire("sessions");
        return repondre({ configure: !!(await secret("eb_app_id")) && !!(await secret("eb_cle")), liens: (await lire("liens")) || [], sessions: session || [], derniere: await lire("derniere_synchro") });
      }
      case "configurer": {
        const appId = String(corps.appId || "").trim(), pem = String(corps.pem || "").trim();
        if (!/^[A-Za-z0-9-]{8,80}$/.test(appId)) return repondre({ erreur: "Identifiant d'application invalide." }, 400);
        if (!/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(pem) || pem.length > 10000) return repondre({ erreur: "Ce fichier n'est pas une clé privée (.pem)." }, 400);
        try { createPrivateKey(pem); } catch { return repondre({ erreur: "La clé privée est illisible." }, 400); }
        await secretEcrire("eb_app_id", appId); await secretEcrire("eb_cle", pem);
        try { await eb("/aspsps?country=FR"); } catch (e) { return repondre({ ok: true, avertissement: String((e as Error).message) }); }
        return repondre({ ok: true });
      }
      case "banques": {
        const r = await eb("/aspsps?country=FR");
        const liste = (r?.aspsps || []).filter((a: any) => /agricole|lcl/i.test(a.name)).map((a: any) => ({ nom: a.name, max: a.maximum_consent_validity || null }));
        return repondre({ banques: liste });
      }
      case "connecter": {
        const aspsp = String(corps.banque || ""), redirection = String(corps.redirection || "");
        if (!ORIGINES.some((o) => redirection.startsWith(o + "/"))) return repondre({ erreur: "Adresse de retour non autorisée." }, 400);
        const r0 = await eb("/aspsps?country=FR");
        const b = (r0?.aspsps || []).find((a: any) => a.name === aspsp);
        if (!b) return repondre({ erreur: "Banque inconnue." }, 400);
        const maxSec = Number(b.maximum_consent_validity) || 180 * 86400;
        const validite = new Date(Date.now() + Math.min(maxSec * 1000, 180 * JOUR) - JOUR).toISOString();
        const etat = randomBytes(16).toString("hex");
        await ecrire("attente_" + etat, { banque: aspsp, cree: Date.now() });
        const r = await eb("/auth", { method: "POST", body: JSON.stringify({ access: { valid_until: validite }, aspsp: { name: aspsp, country: "FR" }, state: etat, redirect_url: redirection, psu_type: "personal" }) });
        return repondre({ url: r.url });
      }
      case "retour": {
        const etat = String(corps.etat || ""), codeBanque = String(corps.codeBanque || "");
        if (!/^[a-f0-9]{32}$/.test(etat)) return repondre({ erreur: "Retour de banque invalide." }, 400);
        const attente = await lire("attente_" + etat);
        if (!attente) return repondre({ erreur: "Ce retour de banque a expiré, recommencez la connexion." }, 400);
        await sb.from("banque_etat").delete().eq("cle", "attente_" + etat);
        const s = await eb("/sessions", { method: "POST", body: JSON.stringify({ code: codeBanque }) });
        const sessions: any[] = (await lire("sessions")) || [];
        sessions.push({ id: s.session_id, banque: attente.banque, jusqua: s.access?.valid_until || null, cree: new Date().toISOString() });
        await ecrire("sessions", sessions);
        const liens: any[] = (await lire("liens")) || [];
        for (const a of s.accounts || []) {
          const iban = masque(a.account_id?.iban);
          const ancien = liens.find((l) => l.uid === a.uid || (iban && l.iban === iban));
          const fiche = { uid: a.uid, iban, nom: a.name || a.product || a.details || "Compte", session: s.session_id, jusqua: s.access?.valid_until || null };
          if (ancien) Object.assign(ancien, fiche, { compte: ancien.compte, depuis: ancien.depuis }); else liens.push({ ...fiche, compte: "" });
        }
        await ecrire("liens", liens);
        return repondre({ ok: true, liens });
      }
      case "associer": {
        const uid = String(corps.uid || ""), compte = String(corps.compte || "");
        if (compte && !/^(commun|p\d{1,2})$/.test(compte)) return repondre({ erreur: "Compte invalide." }, 400);
        const liens: any[] = (await lire("liens")) || [];
        const l = liens.find((x) => x.uid === uid); if (!l) return repondre({ erreur: "Compte bancaire inconnu." }, 400);
        l.compte = compte; await ecrire("liens", liens);
        return repondre({ ok: true, liens });
      }
      case "oublier": {
        const uid = String(corps.uid || "");
        const liens: any[] = ((await lire("liens")) || []).filter((x: any) => x.uid !== uid);
        await ecrire("liens", liens); return repondre({ ok: true, liens });
      }
      case "sync":
        return repondre(await synchro());
      // --- alertes ---
      case "push_cle":
        return repondre({ cle: (await clesAlertes()).pub });
      case "abonner": {
        const s = corps.abonnement || {};
        if (typeof s.endpoint !== "string" || !/^https:\/\//.test(s.endpoint) || s.endpoint.length > 1000 || !s.keys?.p256dh || !s.keys?.auth) return repondre({ erreur: "Abonnement invalide." }, 400);
        const abonnes: any[] = ((await lire("push")) || []).filter((a: any) => a.endpoint !== s.endpoint);
        if (abonnes.length >= 10) abonnes.shift();
        abonnes.push({ endpoint: s.endpoint, keys: { p256dh: String(s.keys.p256dh).slice(0, 200), auth: String(s.keys.auth).slice(0, 100) }, nom: String(corps.nom || "Téléphone").slice(0, 60), cree: new Date().toISOString() });
        await ecrire("push", abonnes);
        return repondre({ ok: true, appareils: abonnes.length });
      }
      case "desabonner": {
        const ep = String(corps.endpoint || "");
        const abonnes: any[] = ((await lire("push")) || []).filter((a: any) => a.endpoint !== ep);
        await ecrire("push", abonnes); return repondre({ ok: true, appareils: abonnes.length });
      }
      case "tester": {
        const n = await envoyer([{ titre: "🔔 Nos sous", corps: "Les alertes fonctionnent sur ce téléphone !", tag: "test" }], String(corps.endpoint || "") || undefined);
        return repondre({ ok: true, envoyees: n });
      }
      default:
        return repondre({ erreur: "action inconnue" }, 400);
    }
  } catch (e) {
    return repondre({ erreur: String((e as Error).message || e).slice(0, 400) }, 500);
  }
});
