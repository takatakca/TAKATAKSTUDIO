# Salle de contrôle — mise en ligne sur Coolify, pas à pas

2026-12-11 — Taktak. À suivre par Matt (gestes O-05 à O-10 de `docs/OWNER_ACTIONS.md`). Rien ici n'a encore été exécuté : aucun serveur ni domaine n'est choisi.

## Avant de commencer

- La PR #8 est fusionnée dans `main` et la CI de `main` est verte.
- Le serveur a 24–32 Go de mémoire, 8 vCPU et 200 Go de disque libres.
- Le domaine pointe vers le serveur (enregistrement A).
- Les coordonnées du responsable et la durée des archives sont connues.

## 1. Créer la ressource

1. Coolify → le serveur choisi → **New Resource → Docker Compose**.
2. Dépôt : `takatakca/TAKATAKSTUDIO`, branche `main`.
3. **Base Directory** : `/control-room`. Fichier : `docker-compose.yml`.
4. Domaine : sur le service **`control-room` seulement**, port 8080, en `https://`. Aucun domaine sur `control-db`, les écrans, la sauvegarde ou l'archiveur.

## 2. Variables d'environnement

Copier les noms depuis `control-room/.env.example`. Sans les six premières, l'application refuse de démarrer.

| Variable | Valeur |
|---|---|
| `PUBLIC_ORIGIN` | l'adresse exacte, par exemple `https://salle.exemple.ca` |
| `CONTROL_DB_PASSWORD` | `openssl rand -hex 24` (lettres et chiffres) |
| `SCREEN_PASSWORD` | `openssl rand -hex 24` |
| `PRIVACY_OFFICER_CONTACT` | coordonnées professionnelles confirmées du responsable |
| `ARCHIVE_RETENTION_MONTHS` | nombre de mois décidé par Matt |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` | console Twilio → Verify |
| `GDRIVE_RCLONE_TOKEN` | jeton rclone pour Google Drive (sans lui : rien n'est archivé ni supprimé) |

## 3. Déployer et vérifier

1. **Deploy**. Le premier build des 6 écrans prend plusieurs minutes.
2. Ouvrir `https://<domaine>/healthz` : doit répondre `{"ok":true}`.
3. Terminal Coolify du service `control-room` : `node bin/admin.mjs status` doit lister 3 comptes « not prepared » et 6 écrans « free ».
4. Dire à l'agent « O-08 fait » avec l'adresse : il lance `python3 control-room/qa/live_check.py https://<domaine>`.

## 4. Ouvrir aux 3 personnes (un oui de Matt par envoi)

1. `node bin/admin.mjs prepare <compte> <courriel> <+téléphone>` : imprime un lien à usage unique (48 h).
2. Remettre ce lien à la personne, à elle seule. Elle choisit son mot de passe.
3. À la première connexion, elle reçoit un SMS, puis voit le panneau de consentement.

## En cas de problème

- L'application redémarre en boucle : lire ses journaux ; la variable manquante y est nommée.
- Revenir en arrière : Coolify → **Deployments → Rollback**. La base n'est pas touchée.
- Restaurer la base : `gunzip -c /backups/control_room-<date>.sql.gz | psql` dans le service `control-db-backup`, vers une base vide.

## Demande de suppression acceptée

1. `node bin/admin.mjs erase <compte> --confirm <compte> --request <numéro>` dans le service `control-room`.
2. Exécuter dans le service `archiver` les deux commandes `rclone` que la commande imprime (archives Drive).
