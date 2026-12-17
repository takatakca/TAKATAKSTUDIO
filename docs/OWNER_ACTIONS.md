# TAKATAKSTUDIO — Gestes du propriétaire (Matt) et gestes de l'agent

Mis à jour : 2026-12-17 — Taktak
Même principe que le fichier principal d'hébergement dans Drive : Matt fait un geste **O-xx**, le dit à l'agent (« O-03 fait »), et l'agent enchaîne les gestes **C-xx** qui en dépendaient. Aucune valeur secrète n'est écrite ici.

État du jour : **rien n'est en ligne.** Le code est dans `main` depuis le 16 déc. (PR #8 fusionnée, commit `a120702`). O-01 est fait ; O-02 à O-10 attendent Matt.

## O — à faire par Matt

| Nº | Geste | Détail | Débloque |
|---|---|---|---|
| O-01 | ~~Fusionner la PR #8~~ **FAIT** | Fusionnée le 2026-12-16 à 18:03 (Toronto) par le compte `takatakca`, commit `a120702`. PR #6 et #7 fermées sans fusion le même jour. | C-01 | Vérifier `main` après la fusion | O-01 | **fait le 17 déc.** — voir `docs/14_APRES_FUSION_CHECKPOINT.md` |
| O-02 | Confirmer le responsable de la vie privée | Pierre Lévesque accepte-t-il ce rôle ? Donner ses coordonnées **professionnelles** (courriel, téléphone ou adresse) à afficher dans la politique. | O-06 |
| O-03 | Fixer la durée de conservation des archives | Un nombre de mois. Après ce délai, l'archiveur **détruit définitivement** les enregistrements et les sauvegardes archivés dans Google Drive. | O-06 |
| O-04 | Faire relire la politique | Par le responsable et par un conseiller en vie privée québécois. Texte : `control-room/app/public/privacy.html`. Tout changement de texte se fait par l'agent (nouvelle version de la politique). | O-09 |
| O-05 | Choisir le serveur et le domaine | Serveur Coolify : 24–32 Go de mémoire, 8 vCPU, 200 Go de disque (6 bureaux KDE). Les serveurs vps1 et vps2 existants hébergent déjà d'autres sites : vérifier la mémoire libre ou prendre un 3ᵉ serveur (**achat = décision de Matt**). Domaine : par exemple un sous-domaine de takatak.ca. | O-06, O-07 |
| O-06 | Saisir les variables dans Coolify | Liste exacte : `control-room/.env.example`. Secrets à générer ou à coller par Matt seulement : `CONTROL_DB_PASSWORD`, `SCREEN_PASSWORD`, les 3 valeurs Twilio Verify, `GDRIVE_RCLONE_TOKEN`. Non secrets : `PUBLIC_ORIGIN`, `PRIVACY_OFFICER_CONTACT`, `ARCHIVE_RETENTION_MONTHS`. | O-08 |
| O-07 | Pointer le DNS du domaine vers le serveur | Un enregistrement A. Le courriel du domaine ne bouge pas. | O-08 |
| O-08 | Créer la ressource et déployer | Marche à suivre pas à pas : `control-room/DEPLOY.md`. | C-02 |
| O-09 | Obtenir le consentement écrit des 3 personnes | Takatak, Sheroz, Abdullah. À conserver hors du dépôt. Le consentement à l'écran, lui, est demandé et prouvé par l'application. | O-10 |
| O-10 | Dire oui au premier lien de compte et au premier SMS | Un oui par envoi : `prepare` produit un lien à remettre à chaque personne ; la première connexion envoie un SMS Twilio. | C-03 |

## C — fait par l'agent

| Nº | Geste | Attend | État |
|---|---|---|---|
| C-01 | Vérifier `main` après la fusion (CI verte), fermer les notes de la PR | O-01 | en attente |
| C-02 | Vérification publique sur le vrai domaine : `python3 control-room/qa/live_check.py https://<domaine>` (31 contrôles, téléphone et ordinateur) puis `python3 control-room/qa/live_extra_check.py https://<domaine>` (26 contrôles, lecture seule). Sans connexion ni envoi. | O-08 | prêts, testés en local (31/31 et 26/26) |
| C-03 | Vérification connectée sur le vrai domaine avec un vrai compte (consentement, caméra, écran, droits), puis notes finales GitHub + Drive | O-10 | en attente |
| C-04 | Mettre à jour le texte de la politique après la relecture (nouvelle version) | O-04 | en attente |

## Déjà fait et vérifié (ne pas refaire)

- PostgreSQL partout, sauvegarde chaque nuit, image épinglée (PR #3 et #4, fusionnées).
- Loi 25 : politique FR/EN, consentement avant toute capture avec preuve, enregistreur d'écran sous bail, canal des droits, export de ses données, langues FR/EN/ES (PR #8).
- Suppression d'un compte après une demande acceptée : `node bin/admin.mjs erase <compte> --confirm <compte>` (PR #8).
- Destruction automatique des archives Drive après la durée de conservation (PR #8).
- Pages privées exclues des moteurs de recherche ; seule la politique reste indexable (PR #8, 16 déc.).

— Taktak
