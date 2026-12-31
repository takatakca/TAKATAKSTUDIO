# TAKATAKSTUDIO

Deux outils indépendants de TAKATAK dans un même dépôt. *Two independent TAKATAK tools in one repository.*

| Partie | Dossier | Ce que c'est | État (29 déc. 2026) |
|---|---|---|---|
| **Studio Engine** (Python) | `server.py`, `engine/`, `web/`, `tests/` | Productions vidéo, livre et musique sur un dossier commun (personnages, textes, approbations, calendrier). Aucune génération ni publication : les fournisseurs manquants sont affichés comme bloqués. | Local seulement (`127.0.0.1`). Pas d'authentification de production. |
| **Salle de contrôle** (Node 22) | `control-room/` | Six écrans virtuels pour l'équipe, connexion avec code SMS, consentement Loi 25 avant toute capture. | Code dans `main`. Rien n'est en ligne. |

## Essayer le Studio Engine

Python 3.10+ et PostgreSQL (16 recommandé), aucune dépendance à installer :

```sh
STUDIO_DATABASE_URL=postgres://studio:motdepasse@127.0.0.1:5432/takatakstudio python3 server.py
```

Puis ouvrir http://127.0.0.1:8787. Détails : [`docs/QUICKSTART.md`](docs/QUICKSTART.md).

## Tester

Les deux suites exigent un vrai PostgreSQL **jetable** (jamais une base de production) :

```sh
export TEST_DATABASE_URL=postgres://ci:motdepasse@127.0.0.1:5432/ci
python3 -m unittest discover -s tests -v
(cd control-room/app && npm test)
```

Utiliser l'authentification par mot de passe SCRAM (comme la CI) : en mode `trust`, le test du client SCRAM échoue.

GitHub Actions : `engine-tests.yml` (les deux suites) et `compose-smoke.yml` (pile Docker Compose, santé, redémarrage, sauvegarde et restauration).

## Mettre en ligne

Aucun déploiement sans l'accord de Matt. Suivre [`control-room/DEPLOY.md`](control-room/DEPLOY.md) ; les gestes qui restent au propriétaire sont dans [`docs/OWNER_ACTIONS.md`](docs/OWNER_ACTIONS.md). Variables : `control-room/.env.example` (ne jamais committer de valeurs).

## Lire avant de travailler

[`AGENTS.md`](AGENTS.md) · [`docs/00_TAKATAKSTUDIO_MASTER.md`](docs/00_TAKATAKSTUDIO_MASTER.md) · [`docs/AGENT_HANDOFF.md`](docs/AGENT_HANDOFF.md) · [`control-room/README.md`](control-room/README.md)

*English: run and test commands above apply as written. The Studio Engine is a local-only tool; the Control Room is merged but not deployed. Do not deploy without the owner's approval.*
