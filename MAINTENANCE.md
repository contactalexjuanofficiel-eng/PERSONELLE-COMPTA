# Entretien de la semaine (fait par Claude, tâche programmée)

Une session Claude s'ouvre toute seule chaque semaine et suit ces consignes. Le but : que l'appli
« Nos sous » marche toujours, sans rien casser et sans jamais toucher aux données ni aux secrets.

## 1. Vérifier
- `node tests/lancer.js` : tous les tests (faux serveur, aucune vraie donnée). Doit finir par « Tous les tests passent ».
- Erreurs du serveur : journaux Supabase de la fonction `banque` (projet `xbeiurguwhemeuahmyrl`) sur les 7 derniers jours,
  et la dernière synchro (`select valeur from banque_etat where cle='derniere_synchro'`) : regarder seulement
  `quand` et `erreurs`. Lecture seule.
- Vérifier que la synchro automatique a tourné (`quand` de moins de 2 jours). Sinon, regarder pourquoi (journaux, tâche `nos-sous-banque`).
- Vérifier si l'accès à la banque expire bientôt : `select valeur from banque_etat where cle='sessions'`, regarder seulement les dates `jusqua`.

- Bon sens des chiffres, pas seulement « le calcul suit la formule » : avancer l'horloge de jour en jour sur un foyer
  inventé et vérifier qu'aucun chiffre de l'accueil ne saute sans qu'il se soit rien passé (voir `tests/t28.js`).
  Chaque nouveau chiffre affiché doit avoir un test de ce genre.

## 2. Corriger (seulement s'il y a un vrai problème constaté)
- Corriger le bug au plus petit, dans `index.html` (ou `supabase/functions/banque/index.ts`, puis la redéployer).
- Ajouter ou adapter un test qui montre le bug, relancer `node tests/lancer.js` : tout doit passer avant d'envoyer.
- Ne pas faire de « nouveautés » ni de changements de goût : seulement des corrections.
- Envoyer sur `main` (c'est ce qui met l'appli en ligne via GitHub Pages).

## 3. Interdits
- Jamais de code famille, clé, jeton ou secret dans le dépôt (il est public) ni dans un message.
- Jamais d'écriture ni de suppression dans la base (`docs`, `foyers`, `banque_etat`) : lecture seule pour vérifier.
- Ne jamais copier dans un rapport les montants, libellés d'opérations ou noms de la famille.
- Ne pas modifier le modèle de calcul de la prévision sans que `tests/t20.js` (modèle de référence) passe.

## 4. Compte rendu
Terminer par un court résumé en français simple : ce qui a été vérifié, ce qui a été corrigé (ou « rien à corriger »),
et ce qu'Alexis doit faire lui-même (par exemple : « l'accès à la banque expire le 15 mai, il faudra relier à nouveau le compte »).
