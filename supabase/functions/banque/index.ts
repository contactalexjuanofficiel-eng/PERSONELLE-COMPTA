// Fonction serveur « banque » de Nos sous : relie l'appli au Crédit Agricole via Enable Banking (open banking DSP2, lecture seule).
// - Les secrets (clé privée Enable Banking, identifiant d'application) sont dans le coffre chiffré Supabase (Vault), jamais dans la page.
// - Chaque appel venant de la page doit fournir le code famille ; la synchro automatique utilise un secret de tâche planifiée.
import { createClient } from "npm:@supabase/supabase-js@2";
import { createPrivateKey, createHash, randomBytes, sign } from "node:crypto";
import { Buffer } from "node:buffer";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const EB = "https://api.enablebanking.com";
const FOYER = "famille";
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
const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const jourIso = (d: Date) => d.toISOString().slice(0, 10);
const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 40);
const num = (v: unknown) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(n) ? n : 0; };

async function secret(nom: string): Promise<string | null> {
  const { data, error } = await sb.rpc("nos_sous_secret_lire", { p_nom: nom });
  if (error) throw new Error("coffre : " + error.message);
  return data ?? null;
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

// ---------- catégories devinées ----------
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
const categorie = (txt: string) => (REGLES.find(([r]) => r.test(txt)) || [null, "Autre"])[1];
const estCarte = (txt: string) => /\b(CB|CARTE|PAIEMENT PAR CARTE|ACHAT|RETRAIT|DAB|PAYLIB|APPLE PAY|GOOGLE PAY)\b/i.test(txt) && !/\b(PRLV|PRELEVEMENT|VIR|VIREMENT|ECHEANCE|REMBOURSEMENT PRET)\b/i.test(txt);

// ---------- synchronisation ----------
async function synchro() {
  const liens: any[] = (await lire("liens")) || [];
  const actifs = liens.filter((l) => l.compte);
  if (!actifs.length) return { message: "Aucun compte bancaire associé pour l'instant." };
  const maintenant = new Date(), aujourdhui = jourIso(maintenant);
  const config: any = (await docLire("foyer", "config")) || {};
  config.comptes = config.comptes || {};
  // dépenses déjà présentes (pour reconnaître celles notées à la main)
  const { data: depDocs } = await sb.from("docs").select("id,data").eq("foyer", FOYER).eq("collection", "depenses");
  const manuelles = (depDocs || []).filter((d: any) => d.data && !d.data.banque);
  const resume: string[] = [];
  let nOps = 0, nDep = 0, nRappro = 0;
  for (const l of actifs) {
    try {
      // 1. Solde : on préfère le solde comptabilisé
      const b = await eb(`/accounts/${l.uid}/balances`);
      const ordre = ["CLBD", "ITBD", "XPCD", "ITAV", "CLAV", "OPBD", "OTHR"];
      const bal = (b?.balances || []).slice().sort((x: any, y: any) => (ordre.indexOf(x.balance_type) + 99) % 99 - (ordre.indexOf(y.balance_type) + 99) % 99)[0];
      if (bal) {
        const montant = num(bal.balance_amount?.amount);
        config.comptes[l.compte] = { ...(config.comptes[l.compte] || {}), montant, date: aujourdhui, at: Date.now(), source: "banque" };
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
      for (const t of ops) {
        if (t.status && t.status !== "BOOK") continue;
        const date = t.booking_date || t.value_date || t.transaction_date; if (!date) continue;
        const brut = num(t.transaction_amount?.amount), signe = t.credit_debit_indicator === "DBIT" ? -1 : 1;
        const montant = Math.abs(brut) * (t.credit_debit_indicator ? signe : Math.sign(brut) || 1);
        const texte = [...(t.remittance_information || []), t.creditor?.name, t.debtor?.name, t.bank_transaction_code?.description].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
        const id = "b" + hash(l.uid + "|" + (t.transaction_id || t.entry_reference || `${date}|${montant}|${texte}`));
        await docEcrire("operations", id, { compte: l.compte, date, montant, libelle: texte.slice(0, 140) || "Opération", banque: true });
        nOps++;
        // Les paiements par carte deviennent des dépenses de la vie courante
        if (montant < 0 && estCarte(texte)) {
          const m = -montant;
          let cat = categorie(texte), lib = texte.replace(/^(CB|CARTE|PAIEMENT PAR CARTE|ACHAT CB)\s*/i, "").replace(/\s\d{2}\/\d{2}(\/\d{2,4})?.*$/, "").slice(0, 60) || "Paiement carte";
          if (/RETRAIT|DAB/i.test(texte)) { cat = "Autre"; lib = "Retrait d'espèces"; }
          // une dépense notée à la main (même compte, même montant, à 4 jours près) est remplacée
          const i = manuelles.findIndex((d: any) => (d.data.qui || "commun") === l.compte && Math.abs(num(d.data.montant) - m) < 0.005 && Math.abs(Date.parse(d.data.date) - Date.parse(date)) <= 4 * JOUR);
          if (i >= 0) {
            const man = manuelles[i].data; cat = man.categorie || cat; if (man.libelle) lib = man.libelle;
            await sb.from("docs").delete().eq("foyer", FOYER).eq("collection", "depenses").eq("id", manuelles[i].id);
            manuelles.splice(i, 1); nRappro++;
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
  return { message: `Synchronisé : ${nOps} opération(s), ${nDep} dépense(s) carte${nRappro ? `, ${nRappro} déjà notée(s) à la main reconnue(s)` : ""}.`, erreurs: resume };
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
        await sb.rpc("nos_sous_secret_ecrire", { p_nom: "eb_app_id", p_valeur: appId });
        await sb.rpc("nos_sous_secret_ecrire", { p_nom: "eb_cle", p_valeur: pem });
        // petit test : la liste des banques françaises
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
      default:
        return repondre({ erreur: "action inconnue" }, 400);
    }
  } catch (e) {
    return repondre({ erreur: String((e as Error).message || e).slice(0, 400) }, 500);
  }
});
