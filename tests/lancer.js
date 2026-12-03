// Lance tous les tests de Nos sous et dit clairement si tout va bien.
// Usage : node tests/lancer.js   (Playwright + Chromium doivent être installés)
// Les tests utilisent un faux serveur (fauxserveur.js) : ils ne touchent jamais aux vraies données.
const { spawnSync } = require("child_process");
const fs = require("fs"), os = require("os"), path = require("path");
const TESTS = [
  ["t12.js", "tous les écrans, clair/sombre, téléphone/ordinateur"],
  ["t18.js", "tuiles avec de vraies données"],
  ["t19.js", "écran Banque connectée (banque simulée)"],
  ["t20.js", "calculs : modèle de référence indépendant, 150 foyers au hasard"],
  ["t21.js", "robot qui clique partout (environ 1000 actions)"],
  ["t22.js", "encadré « Pourquoi du rouge » cliquable"],
  ["t23.js", "cartes cliquables, À vérifier, bilan, catégories qui apprennent"],
  ["t24.js", "semaine, plan, économies, objectifs, défis"],
  ["t25.js", "Gérer : revenus et argent exceptionnel"],
  ["t26.js", "bouton retour du téléphone, mode simple"],
  ["t27.js", "mode découverte : foyer inventé, rien enregistré, aucun appel réseau"],
  ["t29.js", "chiffres des comptes, semaine, bloc rouge : stables sur 75 jours"],
  ["t30.js", "phrase du jour, pourquoi le chiffre a changé, prélèvement du jour pas encore passé"],
  ["t28.js", "« Il restera » ne saute pas d'un jour à l'autre (75 jours, février compris)"],
];
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "nos-sous-tests-")); // captures d'écran ici
let echecs = 0;
for (const [f, quoi] of TESTS) {
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { cwd: dossier, encoding: "utf8", timeout: 300000 });
  const sortie = (r.stdout || "") + (r.stderr || "");
  const pb = [];
  if (r.status !== 0) pb.push(`code de sortie ${r.status}${r.signal ? " (" + r.signal + ")" : ""}`);
  for (const m of sortie.matchAll(/ERR \[([^\]]*)\]/g)) if (m[1].trim()) pb.push("erreur JS : " + m[1].trim().slice(0, 300));
  if (/\b[1-9]\d* écart/.test(sortie)) pb.push("écart de calcul");
  if (/\b[1-9]\d* problème/.test(sortie)) pb.push("problème trouvé par le robot");
  console.log(`${pb.length ? "ÉCHEC" : "ok   "}  ${f}  — ${quoi}`);
  if (pb.length) { echecs++; console.log("   " + pb.join("\n   ")); console.log(sortie.split("\n").slice(-25).map((l) => "   | " + l).join("\n")); }
}
console.log(`\n${echecs ? echecs + " test(s) en échec" : "Tous les tests passent"}. Captures d'écran : ${dossier}`);
process.exit(echecs ? 1 : 0);
