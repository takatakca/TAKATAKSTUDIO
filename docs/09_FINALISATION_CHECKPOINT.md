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

---

## Mise à jour du 2026-12-08, 14:45 America/Toronto — état réel revérifié (Taktak)

### Vérifié en direct sur GitHub

- **PR #4 : fusionnée** le 2026-12-06 à 19:25 (America/Toronto) par le compte `takatakca`, commit de fusion `4d4d169`. Rien à fusionner dans cette relance.
- **`main`** : tête `aa062e0` (ajout de `docs/10_LOI25_UX_AUDIT_20261207.md` par STUDIO-ENGINE). CI verte sur ce commit : `test`, `stack`, `screen-image`.
- **Issue #5 ouverte** (Loi 25) : l'audit du 7 déc. classe la Salle de contrôle **non conforme** et liste des correctifs obligatoires avant LIVE.
- **PR #6 ouverte, en brouillon**, branche `fix/issue-5-privacy-20261207`, tête `91a4dc2` (STUDIO-ENGINE, dernière activité le 8 déc. à 02:27). Son auteur la marque « incomplète, ne pas fusionner ni déployer ». CI sur cette tête : `stack` et `screen-image` verts, **`test` en échec** (Node 43/44 ; échec du test 39 « privacy rights requests are authenticated, stored and administratively reviewable » ; Python 12/12). Je n'y ai pas touché : c'est le travail en cours d'un autre agent.

### Mise en ligne — état réel

| Élément | État constaté |
|---|---|
| 2ᵉ serveur Coolify | Aucune trace d'un choix dans le dépôt ni dans le dossier Drive. Non vérifiable d'ici (aucun accès Coolify). |
| Domaine (`PUBLIC_ORIGIN`) | Aucun domaine réel consigné. `.env.example` et le README ne donnent que des exemples. |
| Secrets (`CONTROL_DB_PASSWORD`, `SCREEN_PASSWORD`, Twilio Verify, rclone) | Aucune trace de saisie. Aucun secret lu ni saisi par l'agent. |
| Consentement écrit des 3 personnes | Aucun document de consentement trouvé dans le dossier Drive du projet. |
| Déploiement | **Aucun.** Rien n'est en ligne ; aucune URL à vérifier. |

### Nouveau bloqueur avant LIVE (depuis le 7 déc.)

L'issue #5 s'ajoute aux quatre gestes de Matt. Selon l'audit `10_…`, il faut avant toute mise en ligne :

- une politique de confidentialité FR/EN, avec le responsable nommé et des coordonnées confirmées ;
- un consentement explicite **avant** toute capture caméra ou écran, avec refus et retrait ;
- un canal réel pour les demandes d'accès, de rectification, de suppression et de retrait ;
- un sélecteur de langue FR/EN/ES et une vérification mobile sur le vrai domaine.

Ces points sont en cours dans la PR #6, pas terminés. L'audit demande aussi une relecture par le responsable et par un conseiller en vie privée québécois.

### Conclusion

Le projet **n'est pas terminé en ligne**. Le courriel « TERMINÉ — TAKATAKSTUDIO » n'a donc pas été envoyé. Aucun secret saisi, aucun déploiement, aucun envoi, aucun achat dans cette passe.

— Taktak
