# Nos sous — compta du foyer

Petite appli de budget pour notre famille : trois comptes (joint, Alexis, Eva), salaires, prélèvements,
crédits, dépenses, dépenses régulières, livrets A des filles, prévision du compte sur 30 jours et plan
pour sortir du découvert. Un mode simple (par défaut) et un mode complet.

## Comment ça marche

- La page est publiée par **GitHub Pages** depuis ce dépôt (branche `main`, dossier racine).
- Les chiffres ne sont **pas** dans ce dépôt : ils sont dans une base Supabase privée, accessible
  uniquement avec le **code famille**.
- Le lien partagé entre nous contient ce code après `#k=`. Il ne doit **jamais** être collé dans ce dépôt,
  une issue, un commit ou un message public. Le dépôt est public.
- Sans le code, la page affiche un écran « code famille ». Le bouton « Oublier le code sur cet appareil »
  (Gérer → Prénoms et sauvegarde) l'efface d'un téléphone.

## Sauvegarde

Gérer → Prénoms et sauvegarde → « Exporter une sauvegarde ». Ne déposez jamais ce fichier ici
(le `.gitignore` bloque les exports `.json` et `.csv`).
