# 00 — TAKATAKSTUDIO — Master project and work log

Project: TAKATAKSTUDIO (canonical spelling, confirmed by owner)
Owner: TAKATAK / takatak.ca
Channel concept: Triple M (MMM)
Repository: https://github.com/takatakca/TAKATAKSTUDIO
Google Drive: https://drive.google.com/drive/folders/1cmnoM1gN8hvXPRvzXxGBYkTpORBVNWoO
Agent signature: STUDIO-ENGINE — Codex
Started: 2026-11-05 (America/Toronto)
Status: foundation in development; no autonomous publishing enabled.

## Owner's authorized direction
Build TAKATAK's own production engine. Develop video, books, and music in parallel. Reuse existing software, including the tool referred to as Songer/Songr, after verifying the actual product, account, integration options and commercial rights. Automate daily content production and YouTube upload. Commercialize books through Amazon. Keep signed documentation and handoff records in GitHub and Google Drive.

## Three named characters/personas
- Macyna
- Mariella
- Matthys

Only names are confirmed. Ages, appearance, personalities, voices, relationship, intended audience and languages remain unspecified. Do not infer these attributes or assume permission to clone a real person's voice or likeness. Character records begin with empty profiles.

## Parallel production architecture
A shared creative project supplies three independent production tracks: video, book, music. Each track has a persistent job record, explicit state, attempt history and provider requirement. Use shared character/version references and rights evidence across formats. Failures in a track must not falsely complete another track.

Pipeline target: brief → draft → generation/rendering → quality review → approved assets → scheduled publishing → verified destination receipt. Keep generation and publishing separate. Record remote IDs and reconcile ambiguous requests before retrying uploads.

## First implementation scope
Local runnable Python/SQLite engine with a browser dashboard, project creation, three linked track jobs, character editing, saved drafts, review/approval, content calendar, durable events and JSON project export. Generate provider request packs; do not pretend these packs are generated media. Queue dispatch reports missing provider connections explicitly. No production provider credentials are available in this session.

## Integration backlog
1. Confirm intended audience, language, character profiles and exact existing music software/account.
2. Generation adapters: scripts, images, narration, music; verify API availability and commercial-use terms individually.
3. Media storage, video rendering workers, book layout/export with visual verification.
4. YouTube OAuth, encrypted token storage, resumable uploads, scheduling and publication reconciliation.
5. Amazon KDP-ready exports and human submission/review workflow; do not assume a public publishing API.
6. Production authentication, permissions, backups, tenant isolation, rate limits and monitoring.
7. Unattended scheduler with spending caps, bounded retries and explicit publishing policy.

## Decisions and actual work
2026-11-05 — STUDIO-ENGINE: Found repository with only README.md. AGENTS.md and docs/AGENT_HANDOFF.md absent at inspection. Found no exact-name TAKATAKSTUDIO Drive item; created dedicated Drive folder. A separate private Sites workspace was registered before existing GitHub repository was identified; no application was published there. Canonical development will use this GitHub repository.
2026-11-05 — STUDIO-ENGINE: Recorded owner requirements and exact character names before coding. This file describes intended architecture separately from implemented behavior. Update completion/test results after verification.

## Logging rule
Append signed entries before changes, during implementation, and after validation. Preserve existing notes. Include pushed commit SHAs in the final handoff and Drive work log. Never record credentials, account secrets, or access tokens here.

Signed: STUDIO-ENGINE — Codex
2026-11-05 — STUDIO-ENGINE (during implementation): Added transactional SQLite project/job/event records, independent video/book/music tracks, exact-name character profiles, draft/review transitions, target-date planning and provider-blocked dispatch. The first server binds to loopback only and rejects cross-origin writes. It is a development foundation, not a deployed production engine.
2026-11-05 — STUDIO-ENGINE (after local validation): Six engine/HTTP tests passed; browser JavaScript syntax check passed. Implemented responsive workspace, character profile editing, production editors, review, target calendar, activity and JSON export. No browser QA or production deployment performed. Integration backlog remains open. Exact push SHA will be captured in the release receipt after GitHub synchronization.
2026-11-05 — STUDIO-ENGINE (new owner direction / before integration): Owner expanded scope to multi-client resale integrated with takatak-v1, TAK-TAK and KnowledgeAI. Inventoried 83 repositories and inspected the core source plus related product READMEs. Claimed work on foodhubca #105. V1 stays identity/credit authority; preserve open KnowledgeAI #194/#195.
2026-11-05 — STUDIO-ENGINE (during integration): Prepared guarded V1 project/drafting UI and routes reusing central provider keys and TAK-TAK credit ledger. Added explicit two-way creative-brief file exchange; discarded imported tenant/approval authority; pinned Studio character snapshots. Full framework dependency install was rejected by automatic review; no workaround attempted.
2026-11-05 — STUDIO-ENGINE (after focused validation): 11 V1 contract/service tests and pure-module semantic checks PASS; new TS/TSX syntax checks PASS. Studio 8 tests and browser-script syntax PASS. No production rollout, complete V1 build, confidential KnowledgeAI retrieval, media generation/rendering or publication. See docs/03_ECOSYSTEM_INTEGRATION.md for exact scope and pending work.


## 2026-11-05 — Design and agent continuation

See `05_DESIGN_AGENT_CHECKPOINT.md`: redesigned V1 Studio, manual scene editor, four text drafting formats, bounded daily task source and selected-account Social review. V1 PR #256 remains a draft. Academy receives a six-lesson training course in its own draft. Flags are off; full framework/database checks and genuine publishing/rendering remain outstanding. 19 focused tests pass and synthetic browser scene/queue flows were exercised. Existing Python engine remains local with explicit file exchange.

— STUDIO-ENGINE — Codex

Saved source: V1 `48d028a245b88a0400c4f9dde4412dc07b675b67` (draft #256); Academy `704d766ad4119d8801367ce8afa3e8626cd8f4fd` (draft #2). 19 V1 + 2 Academy focused checks passed. See `05_DESIGN_AGENT_CHECKPOINT.md` for exact boundaries. — STUDIO-ENGINE — Codex

2026-11-05 — STUDIO-ENGINE — Codex (before resumed validation): Restored the saved V1, Studio, Academy and KnowledgeAI sources into the new workspace; current draft heads match the handoff. Reviewed current board and open V1 PR titles. Continue the existing Studio lane. Audit tenant boundaries, worker ambiguity/attempt limits, Social handoff races, provenance and desktop/mobile behavior before extending media execution. Preserve the dependency-installation rejection; no alternative installer or remote CI, deployment, scheduler or provider spend.


2026-11-05 — STUDIO-ENGINE — Codex (during resumed implementation): Built the premium Create/Projects/Library/Your Agent/Scheduled/Apps navigation, tenant-scoped paginated library, guarded scene loading and transactional scene saves, one-attempt worker/held reconciliation, fresh Social handoff checks, retained request/model/token evidence and bounded retail plan quotes. The owner confirmed SONGER; official sources support a manual companion workflow, not unverified website automation. Cost-ranked routing and reuse helpers are policy only; supplier costs/margins and live parallel agents are not operational. Full dependency/framework/database/provider validation remains pending. See 06_PREMIUM_COST_SAFETY_CHECKPOINT.md.

2026-11-05 — STUDIO-ENGINE — Codex (after focused validation): 70 V1 focused tests, TAK-TAK routing/trial suites, 8 local Studio tests and 2 Academy checks pass. Actual-component synthetic browser checks pass at desktop/320/390/768 px; drawer screenshots and controls were visually reviewed and corrected. Existing React18/tool runtime is not the target React19/Node22 framework. Pure modules pass isolated ES2017 strict checking; database adapter syntax/service fixtures pass, real database races/full framework/provider E2E remain pending. Both Studio flags stay off. Source SHAs will be captured in the GitHub PR and Drive receipt after synchronization.


## Saved continuation source receipts

- V1 draft PR #256: `bb80d0cce4a0fe640b5a07d35114b7bdcbf55a96` — https://github.com/takatakca/takatak-v1/pull/256
- Academy draft PR #2: `2f939ae67972274b66cb88c8bf9067f72dbf856c` — https://github.com/takatakca/ACADEMYTAKATAK/pull/2
- Studio dossier continues saved `32b2d5c` on `docs/studio-premium-cost-safety-20261105`; documentation only, pending review.
- 70 focused V1 tests + 2 Academy checks + 8 local Studio tests pass; TAK-TAK routing/trial suites pass. Browser proof is synthetic actual-component QA with pre-existing React18, not authenticated React19/Next/database/provider E2E. Full framework checks remain pending after the earlier installation rejection. Nothing merged, deployed, scheduled or purchased.

— STUDIO-ENGINE — Codex


## 2026-12-05 22:30 EST — Reprise TAKATAKSTUDIO — audit initiale (Taktak)

- AVANT — Relecture de `AGENTS.md`, du master, du handoff, des checkpoints release/intégration/design/premium, du README Control Room, du compose, des sources et de l'inventaire Drive. HEAD `main` observé : `2520d86ebefd84b0d6d93e5ade607edeacb21863`. PR #1 (premium/cost/safety) et PR #2 (Control Room) sont fusionnées; aucune issue ouverte retournée; aucune PR ouverte confirmée par la recherche. Ne pas rejouer ces travaux.
- ÉTAT — Le dépôt contient deux surfaces distinctes : le moteur créatif local (`server.py` + `engine/studio.py`, SQLite/loopback) et la Salle de contrôle à six postes (`control-room/`, Node 22, SQLite). Le compose prévoit un second serveur Coolify (24–32 Go RAM, 8 vCPU, 200 Go), Twilio Verify, stockage Drive via rclone et variables de production. Ce sont des exigences documentées, pas des ressources ou connexions vérifiées en direct.
- BLOCAGE CRITIQUE — Les deux implémentations observées utilisent SQLite; l'ordre actuel de Matt exige PostgreSQL auto-hébergé sur Coolify et interdit MongoDB. Ne pas publier/déployer ces sources avant une migration PostgreSQL vérifiée, sauvegardes et tests de concurrence. Le `.env.example` mentionné dans les docs n'apparaît pas dans l'arborescence `control-room/` relue. Domaine de production, instance Coolify cible, secrets Twilio Verify et jeton rclone ne sont pas confirmés dans cette passe.
- SÉCURITÉ / AUTORISATION — Aucun SMS, courriel, invitation, configuration de compte, achat, abonnement, génération fournisseur, publication ou déploiement n'a été déclenché. Aucun secret lu ou modifié; aucune clé Stripe touchée. Les trois comptes et le consentement écrit à l'enregistrement doivent être confirmés avant activation.
- PENDANT — Audit en lecture seule uniquement; aucun fichier applicatif ni configuration n'a été modifié. Les anciens tests Docker (16/16) et les tests locaux (8 Studio) sont des preuves historiques du dossier, pas des tests rejoués sur HEAD actuel.
- APRÈS — Prochaine séquence sûre : confirmer la cible Coolify secondaire et son PostgreSQL; concevoir/migrer les deux stockages SQLite vers PostgreSQL sans perte; ajouter l'exemple d'environnement exact; exécuter tests sur la version exacte, Docker Compose et contrôles sécurité; vérifier les ressources/volumes/backup; ensuite seulement préparer le déploiement LIVE et demander l'autorisation explicite avant tout SMS ou message externe. Drive master non modifié pendant cette passe; synchronisation du journal Drive reste à faire.

— Taktak

## 2026-12-05 23:10 EST — Migration PostgreSQL (Taktak)

- AVANT — Repris du blocage critique de l'audit de 22:30 : les deux stockages sont SQLite, la règle impose PostgreSQL sur Coolify (MongoDB interdit). Branche `taktak/postgresql-20261205` depuis `e1e6717`.
- PENDANT — Salle de contrôle et moteur créatif migrés vers PostgreSQL avec un client intégré sans dépendance (Node / Python standard). Schémas versionnés, migrations sous verrou. Décisions sensibles prises en base : un détenteur par écran, une session par code SMS, échecs comptés. Compose : `control-db` (postgres 16 interne) + sauvegarde nuitière. `.env.example` ajouté (il était exclu par `.gitignore`). Copie unique depuis SQLite disponible pour les deux surfaces. CI : service PostgreSQL, deux suites.
- APRÈS — Sur PostgreSQL 16 réel : Salle de contrôle 24/24, moteur 12/12. Vrais processus, sauvegarde et restauration vérifiés. CI GitHub verte sur `5cf48cd` (PR #3). Non vérifié : build Docker (pas de démon ici). Rien de déployé ni envoyé. Détails : `08_POSTGRESQL_MIGRATION_CHECKPOINT.md`.

— Taktak

## 2026-12-06 17:15 EST — Finalisation vérifiée en direct (Taktak)

- AVANT — PR #3 fusionnée (`9bfe191`), CI verte sur main. Pas d'accès Coolify ni Docker depuis la session.
- PENDANT — Ajout de la CI `Compose smoke`, qui démarre la vraie pile de production à chaque push. PostgreSQL épinglé en 16.15-bookworm avec son digest. L'archiver copie aussi les dumps PostgreSQL vers Drive.
- APRÈS — Tout est vert en direct (run 47706933267) :
  - santé de l'app ;
  - données conservées après redémarrage ;
  - sauvegarde puis restauration ;
  - image des écrans construite.
- Reste à Matt avant LIVE : serveur Coolify, domaine, secrets, consentements. Détails : `09_FINALISATION_CHECKPOINT.md`.

— Taktak

## 2026-12-08 14:45 EST — État réel revérifié (Taktak)

- PR #4 fusionnée le 6 déc. (`4d4d169`) par `takatakca`. `main` = `aa062e0`, CI verte.
- Rien n'est en ligne. Serveur Coolify, domaine, secrets et consentements écrits : aucune trace dans le dépôt ni dans Drive.
- Nouveau bloqueur : issue #5 (Loi 25, non conforme). PR #6 en brouillon (STUDIO-ENGINE), tests Node 43/44, à ne pas fusionner.
- Courriel « TERMINÉ » non envoyé : le projet n'est pas terminé en ligne. Détails : fin de `09_FINALISATION_CHECKPOINT.md`.

— Taktak

## 2026-12-09 10:15 EST — Loi 25 terminée côté code (Taktak)

- AVANT — Issue #5 ouverte, PR #6 en brouillon avec un test en échec. Reprise à sa tête `91a4dc2`.
- PENDANT — Politique FR/EN, consentement avant toute capture avec preuve datée, canal des droits avec export, enregistreur d'écran sous bail, langues FR/EN/ES, correctifs mobiles. Analyse du concurrent Descript ajoutée.
- APRÈS — 51/51 et 12/12 ; CI verte sur `0a155e7` ; enregistreur vérifié dans un vrai conteneur ; Chrome en largeur téléphone 24/24 en local.
- Rien n'est en ligne. Reste à Matt : coordonnées du responsable, durée des archives, relecture juridique, serveur, domaine, secrets, consentements écrits. Courriel de fin impossible (pas de SMTP ici). Détails : `13_LOI25_FINALISATION_CHECKPOINT.md`.

— Taktak

## 2026-12-09 19:10 EST — Revérification (Taktak)

Rien n'a bougé depuis le matin : PR #8 ouverte, verte, non fusionnée ; aucune consigne nouvelle dans Drive ; aucun des éléments attendus de Matt n'est arrivé. Aucun code modifié. Courriel de fin impossible (pas de SMTP). Détails : fin de `13_LOI25_FINALISATION_CHECKPOINT.md`.

— Taktak

## 2026-12-11 — Gestes manuels automatisés, marche à suivre de mise en ligne (Taktak)

- AVANT — Rien de nouveau de Matt depuis le 9 déc. Deux gestes de la politique restaient manuels ; aucune marche à suivre de déploiement.
- PENDANT — Commande `erase` (suppression d'un compte après une demande acceptée). Destruction automatique des archives Drive après `ARCHIVE_RETENTION_MONTHS`. `qa/live_check.py` pour le vrai domaine. `control-room/DEPLOY.md` et `docs/OWNER_ACTIONS.md`.
- APRÈS — 52/52 et 12/12 ; CI verte sur `199e53d` (Engine 48727847433, Compose smoke 48727847452), avec la vraie commande `erase` et le vrai archiveur rclone ; contrôles navigateur 24/24 et 29/29 en local.
- 17:34 — Revérification : rien n'a bougé ; PR #8 toujours ouverte, non fusionnée. Le LIVE attend O-01 à O-10 de `OWNER_ACTIONS.md`. Détails : fin de `13_LOI25_FINALISATION_CHECKPOINT.md`.

— Taktak

## 2026-12-16 11:20 EST — Revérification et correctif d'indexation (Taktak — Claude)

- AVANT — PR #8 ouverte, non fusionnée. PR #6 et #7 fermées sans fusion ce jour par `takatakca`. Relève ChatGPT du 14 déc. sur une branche séparée (notes + `live_extra_check.py`). Aucune décision de Matt pour O-01 à O-10.
- PENDANT — `X-Robots-Tag: noindex` sur tout sauf `/privacy` ; test de cohérence de la version de la politique ; branche de relève fusionnée dans la branche de la PR #8.
- APRÈS — 54/54 sur PostgreSQL ; contrôles locaux 31/31, 26/26 et 24/24. CI verte sur le commit de code `78b05f7` : Engine tests 49845413322 (push) et 49845428451 (PR), Compose smoke 49845413654 (push) et 49845428366 (PR). Ce commit-ci n'ajoute que cette note.
- Rien n'est en ligne. Bloqueurs inchangés : O-01 à O-10 de `OWNER_ACTIONS.md`.

— Taktak

## 2026-12-17 00:43 EST — PR #8 fusionnée, `main` vérifié (Taktak — Claude)

- PR #8 fusionnée le 16 déc. à 18:03 par `takatakca` : `main` = `a120702`. O-01 fait.
- `main` a le même contenu que la tête vérifiée `363445a` (même arbre git). Aucune CI n'a tourné sur le commit de fusion (`[skip ci]` hérité dans le message du squash).
- Rien n'est en ligne. Restent O-02 à O-10, tous à Matt. Détails : `14_APRES_FUSION_CHECKPOINT.md`.

— Taktak
