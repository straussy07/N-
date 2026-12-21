# Noah & Émilie

Album privé à deux, en français. Déploiement sur Cloudflare Workers avec fichiers statiques et un bucket R2 privé. La démo du bowling disparaît à la première sortie. Le nouvel album démarre vide, sans importer d’éventuelles données de l’ancienne adresse.

## 1. GitHub

Décompresse le ZIP. Crée un dépôt privé, puis dépose **le contenu** à la racine. Vérifie que package.json, package-lock.json, build.js, worker.js, wrangler.jsonc, public/, tests/ et src/ sont visibles directement. Ne publie ni mot de passe, ni fichier .dev.vars, ni dossier .wrangler. Choisis Node 22 ou 24 pour le build.

## 2. Cloudflare

1. Dans R2, active le service si nécessaire. Crée un bucket nommé **noah-emilie-photos**, classe Standard. Laisse l’accès public désactivé. Wrangler peut aussi créer la ressource si le compte et les permissions le permettent. Le code lit les photos via une session authentifiée.
2. Dans Workers & Pages, crée un **Worker** en important le dépôt GitHub. Sélectionne la branche principale. Utilise les réglages ci-dessous.
3. Déploie. Dans les paramètres du Worker, ouvre **Variables and Secrets**, ajoute les deux secrets ci-dessous et applique le déploiement. Sans eux, l’album refuse la connexion.
4. Vérifie dans Bindings que **ALBUM** pointe vers **noah-emilie-photos**. La limitation de connexion LOGIN est également définie dans wrangler.jsonc.

| Réglage | Valeur |
| --- | --- |
| Nom du Worker | noah-emilie |
| Dossier racine | Racine du dépôt |
| Build command | npm run build |
| Deploy command | npx wrangler deploy |
| Secret NOAH_PASSWORD | Mot de passe aléatoire réservé à Noah |
| Secret EMILIE_PASSWORD | Autre mot de passe aléatoire réservé à Émilie |

Utilise deux mots de passe différents, au moins 12 caractères chacun, idéalement 20 caractères aléatoires. Ne les inscris pas dans les variables du build. Transmets à Émilie son mot de passe en privé. Conserve le même bucket et la même adresse pour les prochaines versions. Réserve l’accès en écriture au dépôt aux personnes de confiance. Les deux personnes peuvent supprimer une sortie ou une image de l’album.

## 3. Sur chacun des deux téléphones

- Ouvre l’adresse HTTPS du Worker. Sur iPhone avec iOS 16.4 ou plus récent, passe par Safari → Partager → Sur l’écran d’accueil, puis ouvre l’icône N&É. Sur Android, utilise Chrome et son option d’installation.
- Sélectionne ton prénom et saisis ton mot de passe. Touche la cloche près de ton prénom, active les notifications et accepte la demande du téléphone. Fais-le sur **les deux appareils**. Si la permission a été refusée, change-la dans les réglages de l’appareil.
- Avec +, crée une sortie avec son titre, sa date et de 1 à 8 photos. L’appareil photo permet d’ajouter d’autres lots ensuite. Les images sont converties au format JPEG, côté long limité à 1 800 px. Garde tes originaux. Si une photo est illisible, exporte-la en JPEG.
- Touche tes étoiles pour noter et écrire ton avis. Le champ du bas ajoute un commentaire à la sortie. L’album se rafraîchit toutes les 12 secondes quand la galerie est visible. La grille en haut à gauche ouvre les autres sorties.
- Les notifications Web Push ciblent les appareils inscrits de l’autre compte. Une alerte par lot de photos, commentaire ou avis. Le texte privé et les images restent hors de l’alerte. Toucher l’alerte ouvre la sortie. Les clés Web Push sont générées et conservées dans R2. Garde le fichier vapid privé et intact.
- Test conseillé après déploiement — ferme l’application d’Émilie, publie une photo avec Noah, puis inverse les rôles pour un commentaire. Si une alerte manque, vérifie le mode Concentration, les permissions et la cloche. Désactive puis réactive les alertes sur le téléphone concerné. Les services de notification du navigateur peuvent retarder ou refuser la livraison.
- Une session dure 90 jours. Pour arrêter les alertes sur un téléphone, désactive-les dans l’appli avant de te déconnecter. En cas de perte du téléphone, change le secret du profil et supprime l’objet devices du bucket pour réinitialiser les inscriptions des deux personnes, puis réactive les notifications sur les appareils conservés.

## Développement

Avec Node 22 ou 24, exécute npm ci, puis npm test et npm run build. Pour le serveur local, définis les deux secrets de test dans .dev.vars (une ligne NOM=valeur par secret) et lance npm run dev. Les données locales sont distinctes de la production. Vérification du paquet sans publication avec npx wrangler deploy --dry-run. Les tests simulent R2 et le service de livraison push.

[Cloudflare Workers avec GitHub](https://developers.cloudflare.com/workers/ci-cd/builds/) · [Secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [Web Push sur iPhone](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
