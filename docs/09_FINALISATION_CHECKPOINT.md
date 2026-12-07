# 09 — Finalisation : pile de production vérifiée en direct (CI)

Date : 2026-12-06, 13:09 → 17:15 America/Toronto
Signature : Taktak
Branche : `taktak/finalisation-20261206` (depuis `main` `9bfe191`, fusion de la PR #3)

## AVANT

- La PR #3 (migration PostgreSQL) a été fusionnée le 2026-12-06 à 08:14 par le compte `takatakca`. La CI est verte sur `main`. Aucune nouvelle note dans le dossier Drive depuis la nuit, aucune issue ni PR ouverte.
- Points encore ouverts dans `08_…` :
  - build Docker non vérifié ;
  - image PostgreSQL non épinglée ;
  - sauvegardes non copiées hors du serveur.
- Aucun connecteur Coolify n'existe dans le registre, et cette session n'a pas de démon Docker. Le registre Docker est aussi bloqué depuis ici. La vérification en direct se fait donc sur les runners GitHub Actions.

## PENDANT

- **Nouveau workflow `.github/workflows/compose-smoke.yml`.** Il tourne à chaque push et à chaque PR, avec le vrai `docker-compose.yml` :
  - build de l'image de l'app ;
  - démarrage de `control-db`, `control-db-backup` et `control-room` ;
  - `/healthz` (exige PostgreSQL) ;
  - `admin prepare` puis `status` ;
  - redémarrage de l'app et vérification que les données sont conservées ;
  - redémarrage du service de sauvegarde, dump après données, restauration dans une base vide.
  - Les valeurs Twilio sont fictives : aucune connexion, aucun SMS.
- **Job `screen-image`.** Il construit l'image du bureau KDE, puis contrôle son contenu.
- **PostgreSQL épinglé** : `postgres:16.15-bookworm@sha256:5264710be20f409750ac6dc4e5706dcef929c87e241605463f0f9aefa932a8d9`. Le digest a été lu sur le registre par la CI au premier passage. La CI échoue si le digest disparaît du compose, et avertit si le tag bouge.
- **Sauvegardes hors serveur.** L'archiver (rclone) copie aussi les dumps PostgreSQL vers `<ARCHIVE_REMOTE>/db-backups` (copie, jamais déplacement). Sans jeton rclone, rien n'est copié ni supprimé, comme avant.
- **Constat corrigé dans le test.** Le premier dump se fait au démarrage, avant les migrations de l'app : il est donc vide. Le test redémarre maintenant le service et vérifie un dump pris après les données. Le fonctionnement réel n'est pas touché : le dump suivant arrive 24 h plus tard.

## APRÈS — vérifié en direct (GitHub Actions)

| Vérification | Résultat (run 47706933267, commit `c53ee4c`) |
|---|---|
| Digest épinglé = digest du registre pour `16.15-bookworm` | identique |
| Build image app (`node:22.23.4-bookworm-slim` épinglée) | OK |
| `/healthz` dans le conteneur, avec PostgreSQL | 200 |
| `admin prepare` + redémarrage + `status` | compte conservé, 6 écrans |
| Dump après données + restauration dans une base vide | OK (compte retrouvé) |
| Build image écran (webtop épinglée) | OK — Node v22.23.5, git 2.47.3, gh 2.46.0, `code`, `cursor`, ffmpeg 7.1.6 |
| Engine tests (Python 12 + Node 24 sur postgres:16) | verts |

Premier passage (`01515a0`) : l'étape de sauvegarde a échoué. Elle restaurait le dump vide pris au démarrage. Corrigé dans `c53ee4c`, voir ci-dessus.

## Ce qui n'est PAS fait — gestes réservés à Matt (bloqués ici)

Le déploiement LIVE sur Coolify n'a pas eu lieu : aucun accès Coolify depuis cette session, et ces choix sont à Matt.

1. Choisir le 2ᵉ serveur Coolify (24–32 Go, 8 vCPU, 200 Go).
2. Choisir le domaine (`PUBLIC_ORIGIN`).
3. Saisir dans Coolify :
   - `CONTROL_DB_PASSWORD` et `SCREEN_PASSWORD` (`openssl rand -hex 24`) ;
   - les 3 secrets Twilio Verify ;
   - le jeton rclone.
4. Obtenir le consentement écrit des 3 personnes à l'enregistrement.

Ensuite, côté Coolify :
- créer la ressource « Docker Compose » depuis ce dépôt (`control-room/docker-compose.yml`) ;
- déployer ;
- vérifier `https://<domaine>/healthz` ;
- lancer `node bin/admin.mjs status`.

Le premier `prepare` envoie un lien et le premier login envoie un SMS : il faut le oui de Matt pour chacun.

Aucun achat, envoi externe, SMS, déploiement ni secret touché dans cette passe. Aucun WordPress, aucun MongoDB.

— Taktak
