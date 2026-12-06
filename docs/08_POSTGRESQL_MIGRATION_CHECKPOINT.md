# 08 — Migration SQLite → PostgreSQL (moteur créatif + Salle de contrôle)

Date : 2026-12-05, 22:46 → 23:10 America/Toronto
Signature : Taktak
Branche : `taktak/postgresql-20261205` (depuis `main` `e1e6717`)

## AVANT — point de départ vérifié

- Dernier état vérifié : note « Reprise TAKATAKSTUDIO — audit initiale » du 5 déc. 22:30 (master + Drive). Blocage critique relevé : les deux stockages sont SQLite alors que la règle de Matt impose PostgreSQL auto-hébergé sur Coolify et interdit MongoDB.
- PR #1 et #2 fusionnées le 14 nov. Aucune issue ni PR ouverte (API REST GitHub). Rien n'a été rejoué.
- Les deux surfaces ont une règle « aucune dépendance » (Node built-ins / Python stdlib), et `npm`/`pip` sont bloqués dans cette session. Choix retenu : un petit client PostgreSQL intégré dans chaque surface, plutôt qu'une dépendance externe.

## PENDANT — ce qui a été fait

### Salle de contrôle (`control-room/`)

- `app/lib/pg.mjs` : client PostgreSQL sans dépendance (protocole v3, SCRAM-SHA-256 / MD5, TLS `sslmode=require`, requêtes paramétrées `$1…`, pool, transactions avec ROLLBACK).
- `app/lib/db.mjs` : schéma PostgreSQL versionné (`schema_migrations`), migrations sous verrou consultatif (deux conteneurs qui démarrent ensemble ne migrent pas deux fois). Les heures restent en millisecondes (BIGINT).
- `auth`, `screens`, `camera`, `server`, `bin/admin` : passés en asynchrone. Les décisions sensibles sont prises dans PostgreSQL :
  - un écran ne peut avoir qu'un seul détenteur (`SELECT … FOR UPDATE`) ;
  - un code SMS n'ouvre qu'une seule session, même envoyé 6 fois en même temps ;
  - les mauvais mots de passe envoyés en parallèle comptent tous (compteur atomique) ;
  - un battement de cœur ne ressuscite pas un écran libéré de force.
- `/healthz` répond 200 seulement si PostgreSQL répond. Arrêt propre sur SIGTERM.
- `bin/admin.mjs import-sqlite <fichier>` : copie unique d'un ancien fichier SQLite. Refusée si PostgreSQL contient déjà des données. Aucun fichier SQLite n'a été déployé, mais la porte existe.
- `docker-compose.yml` :
  - service `control-db` (postgres 16, réseau interne, aucun port, aucun domaine) ;
  - service `control-db-backup` (pg_dump chaque nuit, 14 jours) ;
  - l'app attend que la base soit saine ; le volume `control-data` est retiré.
- `.env.example` ajouté. Il était cité dans la doc mais introuvable : le `.gitignore` racine (`.env.*`) l'excluait. Ajout de l'exception `!.env.example`.

### Moteur créatif (`engine/`, `server.py`)

- `engine/pg.py` : même client, en Python standard (pool thread-safe).
- `engine/studio.py` :
  - schéma versionné ;
  - `FOR UPDATE` sur les actions de job (remplace `BEGIN IMMEDIATE`) ;
  - ordre explicite (colonnes `position` / `seq`) au lieu du `rowid` SQLite ;
  - sortie JSON identique.
- `server.py` exige `STUDIO_DATABASE_URL` (postgres:// seulement). Toujours lié à 127.0.0.1 : ce n'est pas une mise en ligne.
- `engine/import_sqlite.py` : copie unique en lecture seule d'un ancien `data/studio.sqlite3`.

### CI

`.github/workflows/engine-tests.yml` : service `postgres:16`, exécute les deux suites (Python et Salle de contrôle). Avant, seule la suite Python tournait.

## APRÈS — vérifié dans cette session

Serveur PostgreSQL 16.15 local, authentification SCRAM-SHA-256. Aucun faux : les tests échouent tout de suite sans `TEST_DATABASE_URL`.

| Vérification | Résultat |
|---|---|
| Salle de contrôle `npm test` | **24/24** (16 existants + 8 nouveaux), 3 passes stables |
| Moteur `python3 -m unittest` | **12/12** (8 existants + 4 nouveaux) |
| Concurrence | 8 personnes sur 1 écran → 1 seul gagnant ; 6 vérifications SMS simultanées → 1 session ; 6 actions parallèles sur 1 job → aucune mise à jour perdue |
| Vrai processus `server.mjs` + `bin/admin.mjs prepare/status` | OK sur base vide, migrations appliquées, 6 écrans créés, SIGTERM propre |
| Vrai processus `server.py` + création de projet par HTTP | OK |
| Sauvegarde `pg_dump` (même commande que le compose) + restauration dans une base vide | OK, données retrouvées |
| `docker compose config` (prod et dev) | valide ; refuse de démarrer sans `CONTROL_DB_PASSWORD` |
| Imports SQLite → PostgreSQL | testés (copie, séquences, refus d'une 2ᵉ importation) |
| CI GitHub sur `5cf48cd` (postgres:16, Python + Node) | **verte** — runs 47606057977 (push) et 47606083392 (PR #3) |

## Non vérifié / bloqué (honnête)

- **Build Docker des images** : pas de démon Docker dans cette session. `docker compose build/up` reste à faire sur le serveur Coolify (ou en CI).
- **Image `postgres:16-bookworm`** : étiquette majeure, pas épinglée au correctif. À épingler (ex. `16.x-bookworm`) au moment du déploiement.
- **Copie des sauvegardes hors serveur** : non automatisée (les dumps restent dans le volume `control-db-backups`).
- **Toujours requis avant LIVE** (inchangé depuis l'audit) :
  - choix du 2ᵉ serveur Coolify (24–32 Go, 8 vCPU, 200 Go) ;
  - domaine `PUBLIC_ORIGIN` ;
  - secrets Twilio Verify et jeton rclone saisis par Matt dans Coolify ;
  - consentement écrit des 3 personnes à l'enregistrement.
- PR : https://github.com/takatakca/TAKATAKSTUDIO/pull/3 — note Drive : « 2026-12-05 — TAKATAKSTUDIO — Migration PostgreSQL (PR #3) — Taktak ».
- Aucun déploiement, aucun SMS, courriel, achat, abonnement, appel fournisseur ni publication. Aucun secret lu ni écrit. Aucun WordPress, aucun MongoDB.

## Suite logique

1. Revue puis fusion par Matt.
2. Sur le serveur Coolify choisi :
   - créer la ressource Compose ;
   - saisir les variables de `.env.example` ;
   - lancer `docker compose up` ;
   - vérifier `/healthz` ;
   - lancer `node bin/admin.mjs status`.
3. Demander l'oui de Matt avant le premier SMS réel (`prepare` des 3 comptes).

— Taktak
