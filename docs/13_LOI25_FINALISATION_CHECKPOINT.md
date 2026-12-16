# 13 — Loi 25 : finalisation du code et état réel

Date : 2026-12-09, 08:51 → 10:15 America/Toronto
Signature : Taktak
Branche : `taktak/loi25-20261209`, partie de la tête `91a4dc2` de la PR #6 (STUDIO-ENGINE). Rien n'a été recommencé.

## AVANT — relu dans GitHub et Drive

- `main` = `aa062e0`, CI verte. PR #3 et #4 fusionnées. Issue #5 ouverte.
- PR #6 en brouillon : consentement et verrous côté serveur solides, mais un test en échec (43/44), politique marquée « provisoire », enregistreur d'écran coupé, interface de consentement brute.
- PR #7 (notes du 8 déc.) ouverte. Elle est intégrée ici.
- Aucun serveur Coolify, domaine, secret ni consentement écrit consigné.

## PENDANT — ce qui a été terminé

| Exigence de l'issue #5 | État |
|---|---|
| Politique FR/EN, responsable nommé | **Fait.** `/privacy` complète dans les deux langues, liée depuis toutes les pages. Le nom et les coordonnées viennent de la configuration. En production, l'app refuse de démarrer sans `PRIVACY_OFFICER_CONTACT` et `ARCHIVE_RETENTION_MONTHS` : rien n'est inventé. |
| Consentement avant toute capture | **Fait.** Le navigateur ne demande pas la caméra avant l'accord. Le serveur refuse les images et l'accès aux écrans sans accord pour la version courante de la politique. Refus en un bouton, retrait immédiat. |
| Preuve du consentement | **Fait.** Chaque décision est inscrite au journal : compte, date, choix, version de la politique. |
| Aucun enregistrement d'écran sans accord | **Fait.** L'enregistreur de chaque écran ne tourne que sous un bail de 5 s, renouvelé seulement si la session est vivante, l'écran tenu et l'accord en vigueur. Un simple marqueur de verrou n'enregistre rien. |
| Canal réel pour les droits | **Fait.** Formulaire sur `/privacy` (accès, rectification, suppression, retrait, opposition, copie), téléchargement de ses propres données, file de traitement des superviseurs avec note obligatoire. |
| Sélecteur FR/EN/ES | **Fait.** Langue du navigateur par défaut, choix mémorisé, textes des nouveaux écrans traduits. |
| Traceurs | **Fait.** Un seul témoin essentiel ; aucun script d'analyse ou de publicité. Bandeau de choix présent. |
| Vérification mobile | **Fait en local seulement** (voir plus bas). Pas sur le vrai domaine : il n'existe pas. |
| Fenêtre d'inscription avec rabais | Sans objet : console privée à 3 comptes. Aucun rabais inventé. |

Autres corrections : `/privacy-requests` renvoie à la connexion si on n'est pas connecté (c'était le test en échec) ; barre du haut et bulle d'aide corrigées sur téléphone.

## APRÈS — vérifié

| Vérification | Résultat |
|---|---|
| Tests Salle de contrôle sur PostgreSQL 16 | **51/51** (44 de la PR #6 + 7 nouveaux) |
| Tests moteur | 12/12 |
| CI GitHub, commit `0a155e7` | **Verte** : Engine tests 48318799882, Compose smoke 48318800236 |
| Enregistreur dans un vrai conteneur d'écran (CI) | Marqueur seul : rien. Bail valide : l'enregistrement démarre (fichier mp4 de 86 Ko). Bail non renouvelé : arrêt, marqueur encore présent. |
| Vrai Chrome, largeur téléphone 390 px, caméra factice (`control-room/qa/browser_check.py`) | **24/24** : aucune demande de caméra ni envoi avant l'accord ; envoi après l'accord ; arrêt au retrait ; politique ; demande de droits ; export ; file superviseur ; langues ; aucun défilement horizontal |

## Limites honnêtes

- **Pas de vérification sur le vrai domaine** : rien n'est déployé.
- **Pas d'avis juridique.** La politique doit être relue par le responsable et par un conseiller en vie privée québécois.
- **Deux gestes restent manuels** : supprimer les données après une demande de suppression acceptée, et supprimer les archives Drive après la durée annoncée.
- **L'audio n'est pas capté** (caméra sans le son). La politique le dit.
- Le lieu d'hébergement du serveur n'est pas nommé dans la politique : il dépend du serveur que Matt choisira.

## Ce qui bloque le LIVE — à Matt

1. Fusionner la PR de cette branche (elle remplace les PR #6 et #7).
2. Confirmer les **coordonnées professionnelles du responsable** (`PRIVACY_OFFICER_CONTACT`) et que Pierre Lévesque accepte ce rôle.
3. Fixer la **durée de conservation des archives** (`ARCHIVE_RETENTION_MONTHS`).
4. Faire relire la politique (responsable + conseiller vie privée).
5. Choisir le **2ᵉ serveur Coolify** et le **domaine**.
6. Saisir les secrets dans Coolify : base, écrans, Twilio Verify, rclone.
7. Obtenir le **consentement écrit des 3 personnes**.
8. Déployer, puis refaire la vérification mobile sur le vrai domaine.

## Courriel de fin

Demandé par SMTP seulement. **Impossible depuis cette session** : aucun serveur ni identifiant SMTP n'est disponible ici. Il n'a pas été envoyé par un autre moyen.

Aucun secret saisi, aucun déploiement, aucun SMS, aucun achat. Aucun WordPress, aucun MongoDB.

— Taktak

---

## Revérification du 2026-12-09, 19:10 America/Toronto (Taktak)

Relu en direct : dépôt GitHub (PR, issue, commentaires, branches, `main`) et dossier Drive du projet, plus le fichier principal d'hébergement Coolify dans Drive.

- **Rien n'a bougé depuis 10:30.** `main` = `aa062e0`, CI verte.
- **PR #8** : ouverte, fusionnable, CI verte, **non fusionnée**. Aucune relecture, aucun nouveau commentaire. PR #6 (brouillon) et #7 toujours ouvertes ; issue #5 ouverte.
- **Drive** : aucune nouvelle consigne de Matt pour TAKATAKSTUDIO. Le fichier d'hébergement (modifié aujourd'hui) ne mentionne ni TAKATAKSTUDIO ni la Salle de contrôle.
- **Toujours absents** : coordonnées du responsable, durée de conservation des archives, relecture de la politique, choix du serveur et du domaine, secrets, consentement écrit des 3 personnes.
- **Rien de nouveau n'était faisable** sans ces éléments. Aucun code modifié dans cette passe.
- **Courriel « TERMINÉ — TAKATAKSTUDIO »** : toujours impossible. Accès manquant précis : un serveur SMTP et ses identifiants (hôte, port, compte, mot de passe) ; cette session n'en a aucun.

— Taktak

---

## Passe du 2026-12-11, 01:17 → 02:30 America/Toronto (Taktak)

### AVANT — relu en direct

- Rien n'a bougé côté Matt depuis le 9 déc. : PR #8 ouverte et non fusionnée, `main` = `aa062e0`, aucune consigne nouvelle dans le dossier Drive, aucun des éléments attendus (coordonnées, durée, serveur, domaine, secrets, consentements).
- Il restait deux gestes manuels annoncés par la politique, et aucune marche à suivre de déploiement.

### PENDANT — fait

- **Suppression après une demande acceptée** : nouvelle commande `node bin/admin.mjs erase <compte> --confirm <compte> [--request <nº>]`. Elle supprime le compte, les sessions, les notes, les consentements et les enregistrements de la personne sur le serveur, retire son nom du journal, garde la demande traitée comme preuve (sans le nom), et imprime les deux commandes pour l'archive Drive.
- **Destruction des archives à l'échéance** : l'archiveur supprime définitivement de Drive les enregistrements et sauvegardes plus vieux que `ARCHIVE_RETENTION_MONTHS`. Sans cette variable, il ne supprime rien.
- **Vérification du vrai domaine prête** : `control-room/qa/live_check.py` (29 contrôles publics, sans connexion ni envoi).
- **Marche à suivre** : `control-room/DEPLOY.md` et `docs/OWNER_ACTIONS.md` (gestes O-01 à O-10 pour Matt, C-01 à C-04 pour l'agent).

### APRÈS — vérifié

| Vérification | Résultat |
|---|---|
| Tests Salle de contrôle sur PostgreSQL 16 | **52/52** (dont la suppression : plus aucune trace du nom, du téléphone ni du texte de la demande ; les données des autres comptes intactes) |
| Tests moteur | 12/12 |
| CI GitHub, commit `199e53d` | **Verte** : Engine tests 48727847433, Compose smoke 48727847452 (push), et CI de la PR #8 |
| Vraie commande `erase` dans la pile de production (CI) | Refus sans `--confirm` ; suppression avec ; compte « not prepared » ensuite ; 0 ligne du journal au nom du compte |
| Vrai archiveur rclone (CI, dossier local à la place de Drive) | Sans durée : l'ancien enregistrement est archivé, rien n'est détruit. Avec 12 mois : seule l'archive de 400 jours est détruite ; celle de 100 jours, les fichiers récents et un fichier étranger restent |
| `live_check.py` contre l'app locale | 29/29 |
| `browser_check.py` (Chrome 390 px) rejoué après les changements | 24/24 |
| Commande `erase` réelle en local après ce parcours | 1 fichier caméra avant, 0 après |

Non vérifié : la destruction d'archives sur le vrai Google Drive (aucun jeton rclone ici) ; `live_check.py` sur un vrai domaine (il n'y en a pas).

### Toujours bloqué

Le LIVE dépend uniquement des gestes O-01 à O-10 de `docs/OWNER_ACTIONS.md`. Accès manquant côté agent : aucun accès à Coolify (ni interface ni API) et aucun secret. Aucun courriel envoyé (consigne de cette passe).

— Taktak

---

## Revérification du 2026-12-11, 17:34 America/Toronto (Taktak)

La passe de la nuit s'était arrêtée sur une limite d'utilisation, après le push de `199e53d` et avant la fin des notes. Reprise au même point, sans rien refaire.

- **Relu en direct** : PR, issue, commentaires, relectures, branches et `main` sur GitHub ; dossier Drive du projet.
- **Rien n'a bougé côté Matt.** `main` = `aa062e0`, CI verte. PR #8 ouverte, fusionnable, CI verte sur `199e53d`, **non fusionnée**, sans relecture ni commentaire. PR #6 (brouillon) et #7 ouvertes ; issue #5 ouverte.
- **Drive** : aucune consigne nouvelle pour TAKATAKSTUDIO. Le seul fichier modifié du dossier depuis le 9 déc. est une note du projet takatak-v1 (Social Manager), sans lien avec ce dépôt.
- **Fait dans cette reprise** : le tableau « vérifié » ci-dessus, complété à partir des journaux de CI relus aujourd'hui ; description de la PR #8 mise à jour ; note Drive de la passe du 11 déc. Aucun code modifié.
- **Rien d'autre n'est faisable sans Matt.** La suite est la liste O-01 à O-10 de `docs/OWNER_ACTIONS.md`.

Aucune fusion, aucun secret saisi, aucun déploiement, aucun envoi, aucun courriel, aucun achat.

— Taktak

---

## Passe du 2026-12-16, 11:20 America/Toronto (Taktak — Claude)

### AVANT — relu en direct (GitHub + Drive)

- `main` = `aa062e0`, CI verte. PR #8 ouverte, fusionnable, **non fusionnée**, tête `0497bd7`, CI verte, aucune relecture.
- **Nouveau depuis le 11 déc.** :
  - 14 déc. — une relève ChatGPT / Taktak a revérifié la PR #8 sans la modifier. Elle a ajouté, sur la branche séparée `taktak/succession-fallback-20261214`, deux notes et le script `control-room/qa/live_extra_check.py` (26 contrôles publics en lecture seule). Elle a relevé un manque : rien ne prouvait que `/login` et `/setup` étaient exclus des moteurs de recherche.
  - 16 déc. — le compte `takatakca` a fermé sans fusion les PR #6 et #7, remplacées par la PR #8. Issue #5 toujours ouverte.
- **Drive** : aucune décision de Matt pour O-01 à O-10. Les ajouts du 14 déc. à la note du 11 déc. sont ceux de la relève ; ils confirment NO-GO LIVE.

### PENDANT — fait

- **Exclusion des moteurs de recherche** : toutes les réponses de l'application portent `X-Robots-Tag: noindex, nofollow, noarchive`. Seule la politique `/privacy`, avis public, reste indexable. Le texte de la politique n'a pas changé : pas de nouvelle version.
- **Version de la politique** : nouveau test qui exige la même version dans le code du navigateur, sur le serveur et sur la page publiée.
- **Une seule branche de livraison** : la branche de relève est fusionnée dans `taktak/loi25-20261209` (ses 3 fichiers, auteur conservé). `live_check.py` gagne 2 contrôles sur l'indexation (31 au total).
- `docs/OWNER_ACTIONS.md` mis à jour (PR #6 et #7 fermées, deux scripts pour C-02).

### APRÈS — vérifié

| Vérification | Résultat |
|---|---|
| Tests Salle de contrôle sur PostgreSQL 16 | **54/54** (52 + 2 nouveaux) |
| `live_check.py` contre l'app locale | 31/31 |
| `live_extra_check.py` (script de la relève) contre l'app locale | **26/26** — avant ce correctif, ses 2 contrôles d'indexation auraient échoué |
| `browser_check.py` (Chrome 390 px) rejoué | 24/24 |
| CI GitHub sur la nouvelle tête | voir la ligne ajoutée au master après la CI |

Non vérifié : tout ce qui demande le vrai domaine (TLS, latence, parcours connecté réel, archives sur le vrai Drive).

### Bloqueurs exacts — inchangés

O-01 à O-10 de `docs/OWNER_ACTIONS.md`. Aucun n'est fait. Accès manquants côté agent : Coolify (interface ou API) et tout secret. Rien n'est en ligne.

Aucune fusion vers `main`, aucun déploiement, aucun secret, aucun courriel, aucun SMS, aucun achat.

— Taktak
