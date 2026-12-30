# TAKATAKSTUDIO — Agent handoff

Date: 2026-11-05 (America/Toronto)
Signature: STUDIO-ENGINE — Codex

Read `00_TAKATAKSTUDIO_MASTER.md` first. Repository initially contained only README.md; existing README preserved.

## Implemented and locally verified

- `engine/studio.py`: persistent SQLite projects, exact-name characters, three independent production tracks, transactional updates and event history.
- `server.py`: local development HTTP API with loopback binding, host validation, same-origin JSON writes and body limits.
- `web/index.html`: responsive dark studio dashboard; real CRUD, character editing, editorial review, planning calendar, activity and JSON request-pack download.
- `tests/test_studio.py`: six passing tests including persistence, separate track states, approval invalidation, validation atomicity and HTTP request boundaries.
- `docs/QUICKSTART.md`: run instructions and explicit limitations.

Validation: `python3 -m unittest discover -s tests -v` passed (6 tests). Extracted browser script passed `node --check`. Browser visual/interaction QA has not been run. No generation, rendering, OAuth, media upload, or publishing has been tested or enabled. No production application has been deployed.

## Scope boundary / next work

This is a runnable foundation, not the completed autonomous media engine. Start production architecture with authenticated deployment, character versions, media storage and provider contracts. Choose queue/workers for rendering and scheduled work. The present dispatch only records a missing-provider blocker; do not describe it as an asynchronous worker. There are no job leases or remote retries yet.

Keep external publishing separate from editorial draft approval. Obtain exact music service identification before implementing Songer/Songr integration. Unknown ages, appearances, relationships, audience and language remain owner decisions. Provider licenses and account rights must be verified before commercial production.

Owner requested signed GitHub and Drive notes. Dedicated Drive folder:
https://drive.google.com/drive/folders/1cmnoM1gN8hvXPRvzXxGBYkTpORBVNWoO

A private Sites registration exists from initial workspace exploration (project id appgprj_6aecea012008819194223061e67e732c), unpublished and not connected to this GitHub project. Do not treat it as the live studio or create another without grounding the intended hosting path.

## Synchronization

Commit SHA will be recorded in a separate signed release receipt after the source commit is pushed (a commit cannot embed its own SHA). Final response and Drive receipt must carry that exact SHA. No secrets belong in any of these notes.

## 2026-11-05 — V1/KnowledgeAI integration continuation

Read `03_ECOSYSTEM_INTEGRATION.md`. Studio is now a child production service under V1's canonical identity/commercial authority. A V1 draft candidate reuses TAK-TAK's provider/credit/saved-output workflow for text drafting. Studio and V1 share a version-1 request-pack file format. Local import discards approval/tenant authority and snapshots characters per project. This is not live automatic synchronization.

Focused tests: V1 11 PASS, Studio 8 PASS; TS/TSX and browser JS syntax PASS; pure V1 Studio module semantic check PASS. Full framework dependency installation was rejected by automatic approval review; do not bypass via another installer or CI. Commits are marked skip-ci until authorization resolves that validation step. No deploy, migration, provider spend or private KnowledgeAI ingestion.

Next: exact draft review and full checks authorization, Studio entitlement/commercial model, canonical KnowledgeAI PR #194/#195 consolidation, authenticated job exchange and media workers. Source commit/PR receipts are recorded after publication in the signed integration checkpoint.


## 2026-11-05 — Design and agent continuation

See `05_DESIGN_AGENT_CHECKPOINT.md`: redesigned V1 Studio, manual scene editor, four text drafting formats, bounded daily task source and selected-account Social review. V1 PR #256 remains a draft. Academy receives a six-lesson training course in its own draft. Flags are off; full framework/database checks and genuine publishing/rendering remain outstanding. 19 focused tests pass and synthetic browser scene/queue flows were exercised. Existing Python engine remains local with explicit file exchange.

— STUDIO-ENGINE — Codex

Saved source: V1 `48d028a245b88a0400c4f9dde4412dc07b675b67` (draft #256); Academy `704d766ad4119d8801367ce8afa3e8626cd8f4fd` (draft #2). 19 V1 + 2 Academy focused checks passed. See `05_DESIGN_AGENT_CHECKPOINT.md` for exact boundaries. — STUDIO-ENGINE — Codex

## 2026-11-06 — Salle de contrôle (control-room/) — signed: CONTROL-ROOM — Claude Code

Owner's request: control room for the TAKATAK team (takatak, sheroz, abdullah), 6 screens, SMS at every login, locks, camera and recording, notes, Drive archive after 30 days. Reuses the Food Hub screens technology (linuxserver/Selkies, `/s01/`…`/s06/`, 1/2/3/4/6 grid, tabs, custom board, shared layout).

Owner's decision 2026-11-06 ("most premium, files, folders, a real desktop, apps from a store"): **each screen = a separate KDE desktop** (pinned webtop debian-kde) with Discover + Flathub, Cursor, VS Code, git/gh, Claude Code, Codex, Chromium + "IA TAKATAK" bookmarks (53 sites). Official ChatGPT/Claude/Copilot desktop apps do not exist on Linux (web apps instead); Windows + Microsoft Store remains a later option, at higher cost.

Verified locally (Docker):
- 16/16 node tests;
- browser E2E: login with password + console SMS code, camera on, take a screen, HTTP and WebSocket proxy, KDE desktop displayed in the tile, views 6/tabs/custom, move and resize, shared layout;
- recording: MP4 segments readable, new segment when the size changes;
- Flathub install and launch of an app (Flatseal) as the desktop user;
- Chromium autostart with the managed bookmarks.

Found and fixed along the way:
- the screens had no Internet (internal network): added a separate `screens-out` network;
- the Chromium image was in Wayland mode, so nothing was recorded: X11 mode now;
- odd capture sizes broke x264: rounded to even;
- resize corner off-screen: page laid out as a flex column.

Not done / not verified:
- no deployment (the owner paused it; never on the TAKATAK-V1 Coolify);
- real Twilio not tested (console mode only);
- Drive archive not tested (no token);
- Selkies upload/download not tested end to end;
- Docker Hub 429 during the build (classic builder used locally).

Next steps:
- the owner chooses the second Coolify server (24–32 GB RAM) and provides the Twilio Verify and rclone token in Coolify;
- `node bin/admin.mjs prepare` for each of the 3 accounts;
- the owner signs into each screen himself.

## Latest continuation — premium workspace and cost control

See `06_PREMIUM_COST_SAFETY_CHECKPOINT.md` for the resumed source, user direction, tenant/worker/scene/handoff safety, retail-versus-supplier cost controls, manual SONGER boundary and actual verification limits. Preserve V1 #256, Academy #2 and KnowledgeAI #7; do not replay ambiguous operations or activate the scheduler. — STUDIO-ENGINE — Codex


## Saved continuation source receipts

- V1 draft PR #256: `bb80d0cce4a0fe640b5a07d35114b7bdcbf55a96` — https://github.com/takatakca/takatak-v1/pull/256
- Academy draft PR #2: `2f939ae67972274b66cb88c8bf9067f72dbf856c` — https://github.com/takatakca/ACADEMYTAKATAK/pull/2
- Studio dossier continues saved `32b2d5c` on `docs/studio-premium-cost-safety-20261105`; documentation only, pending review.
- 70 focused V1 tests + 2 Academy checks + 8 local Studio tests pass; TAK-TAK routing/trial suites pass. Browser proof is synthetic actual-component QA with pre-existing React18, not authenticated React19/Next/database/provider E2E. Full framework checks remain pending after the earlier installation rejection. Nothing merged, deployed, scheduled or purchased.

— STUDIO-ENGINE — Codex


## 2026-12-05 — PostgreSQL (Taktak)

Les deux stockages sont maintenant PostgreSQL :
- Salle de contrôle : `DATABASE_URL`, service compose `control-db` ;
- moteur : `STUDIO_DATABASE_URL`.

SQLite est retiré du code applicatif. Il ne reste qu'un import unique, en lecture seule.

Tests : `TEST_DATABASE_URL` obligatoire, sur un vrai serveur PostgreSQL.

Ne jamais réintroduire SQLite ni MongoDB.

Voir `08_POSTGRESQL_MIGRATION_CHECKPOINT.md` pour :
- les preuves ;
- ce qui n'est pas vérifié (build Docker, CI au push) ;
- les étapes avant LIVE.

— Taktak

## 2026-12-06 — Finalisation (Taktak)

- La CI `compose-smoke.yml` est la preuve de déploiement : elle démarre le vrai compose à chaque push. Ne pas la contourner.
- PostgreSQL est épinglé par digest. Pour le mettre à jour, changer le tag et le digest ensemble.
- Le LIVE attend uniquement les gestes de Matt listés dans `09_FINALISATION_CHECKPOINT.md`.

— Taktak

## 2026-12-08 — État réel (Taktak)

- PR #3 et #4 sont fusionnées. Ne pas les rejouer.
- La PR #6 (issue #5, Loi 25) appartient à STUDIO-ENGINE : brouillon, un test Node en échec. Ne pas la fusionner tant que son auteur ne l'a pas levée du brouillon et que la CI n'est pas verte.
- Le LIVE attend deux choses : la conformité Loi 25 (issue #5) et les gestes de Matt (serveur Coolify, domaine, secrets, consentements écrits).
- Le courriel « TERMINÉ — TAKATAKSTUDIO » ne part qu'après une vérification en direct sur le vrai domaine.

— Taktak

## 2026-12-09 — Loi 25 (Taktak)

- La branche `taktak/loi25-20261209` contient tout le travail de la PR #6 plus sa finalisation, et les notes de la PR #7. Sa PR remplace les deux.
- Ne jamais remettre un enregistrement qui démarre sur un simple marqueur de verrou : seul le bail fait foi.
- Changer le texte de la politique impose de changer `POLICY_VERSION` (les accords donnés pour l'ancienne version cessent de valoir).
- Vérification navigateur : `control-room/qa/browser_check.py`. À refaire sur le vrai domaine après le déploiement.
- Prochaine étape : gestes de Matt listés dans `13_LOI25_FINALISATION_CHECKPOINT.md`.

— Taktak

## 2026-12-11 — Point de reprise (Taktak)

- Tête de la PR #8 : voir le dernier commit de `taktak/loi25-20261209`. Tout y est : Loi 25, commande `erase`, rétention des archives, `DEPLOY.md`, `OWNER_ACTIONS.md`.
- Côté code, il ne reste rien à faire sans Matt. Ne pas inventer de travail : relire `docs/OWNER_ACTIONS.md` et vérifier si un geste O-xx a été fait.
- Dès qu'un domaine existe : `python3 control-room/qa/live_check.py https://<domaine>`, puis le parcours connecté à la main.
- Ne pas fusionner la PR #8, ne saisir aucun secret, ne rien déployer ni envoyer sans le oui de Matt pour ce geste précis.

— Taktak

## 2026-12-16 — Point de reprise (Taktak — Claude)

- La branche `taktak/succession-fallback-20261214` est fusionnée dans `taktak/loi25-20261209` : la PR #8 contient tout. Ne plus écrire sur la branche de relève.
- PR #6 et #7 fermées sans fusion le 16 déc. par `takatakca`. Seule la PR #8 est ouverte.
- Ajouté le 16 déc. : `X-Robots-Tag: noindex` partout sauf `/privacy` ; test de cohérence de la version de la politique.
- Après le déploiement : `live_check.py` (31) puis `live_extra_check.py` (26) sur le vrai domaine, puis le parcours connecté à la main.
- Toujours rien à faire sans Matt au-delà de ça : voir `docs/OWNER_ACTIONS.md`.

— Taktak

## 2026-12-17 — Point de reprise (Taktak — Claude)

- La PR #8 est fusionnée. Tout le travail Loi 25 est dans `main` (`a120702`). Ne rien rejouer.
- Attention aux squash : un `[skip ci]` dans un message de commit de la branche fait sauter la CI de `main`. Ne plus écrire `[skip ci]`.
- Prochain geste d'agent : C-02, dès que Matt a fait O-05 à O-08 (un vrai domaine).
- Bloqueurs : O-02 à O-10 de `docs/OWNER_ACTIONS.md`.

— Taktak

## 2026-12-29 — KLEAN (Claude, file C)

- README racine écrit (il faisait 15 octets). Aucun code modifié.
- Sur `710cdc7`, PostgreSQL 16 jetable avec SCRAM : Python 12/12, Node 54/54. CI de `main` verte.
- Aucun déploiement. Vérification LIVE impossible : rien n’est en ligne et Coolify est signalé en panne.
- Reste au propriétaire : O-02 à O-10 (`docs/OWNER_ACTIONS.md`).

— KLEAN
