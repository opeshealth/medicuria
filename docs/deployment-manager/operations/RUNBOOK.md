# Runbook of an installed hospital / Guide d'exploitation d'un hôpital installé

Commands are run in `deploy/synthetic` on the server. *Les commandes se lancent dans `deploy/synthetic` sur le serveur.*
**Never / Jamais: `docker compose down -v`.** It deletes the records, the keys and the backups. *Elle efface les dossiers, les clés et les sauvegardes.*

## English

| Situation | Do this |
|---|---|
| Every morning | `tail -n 3 <backup folder>/medicuria-backup.log` must end with `done`. The administrator is also told when the set is missing, when its copy did not leave the server, and 30 days before a certificate ends |
| Is everything running? | `bash readiness.sh`, then `bash check-links.sh` |
| One service does not answer | It is restarted by itself after about 10 minutes (`~/.medicuria-restarts/restarts.log`). By hand: `docker restart medicuria-synthetic-<service>-1` |
| Nobody can sign in | `bash renew-certificates.sh` shows the end dates; renew with `--apply` at a quiet hour. Then look at `staff-signin` and `oidc-issuer` with `readiness.sh` |
| The disk is nearly full | `df -h`. Old backup sets go by themselves after 14 days. Never delete a Docker volume |
| The server or the network is down | Work on the paper sheets. Note the time on each. Enter them when the system is back, oldest first |
| The power was cut | Start the server. The services start by themselves; wait 10 minutes, then `readiness.sh` |
| Update | Backup, then `upgrade.sh` or the release script. See [INSTALL-HOSPITAL.md](INSTALL-HOSPITAL.md), section 6 |
| A person leaves | Human Resources close the account the same day |

**The server is lost.** Take a new server and the same release. Copy the newest complete set (one that has its `.sha256` file) from the second place, and the passphrase from one of its two holders.

1. `export MEDICURIA_BACKUP_PASSPHRASE_FILE=/root/medicuria-backup-passphrase`
2. `bash restore-server.sh /path/medicuria-<date>.sha256 --check`
3. `bash restore-server.sh /path/medicuria-<date>.sha256`
4. Follow the four lines it prints at the end. Work done after the set was made is entered from paper.

It refuses a machine that already has the system and deletes nothing. **It has not been run on a real server yet: rehearse it on a spare one with `tests/full_restore_rehearsal.sh` (it installs, backs up, deletes, restores and compares; never on the hospital's server), and write down how long it takes.**
One database only, on a working server, is restored from the Backups screen: one person asks, another approves.

## Français

| Situation | À faire |
|---|---|
| Chaque matin | `tail -n 3 <dossier des sauvegardes>/medicuria-backup.log` doit finir par `done`. L'administrateur est aussi prévenu quand la sauvegarde manque, quand sa copie n'a pas quitté le serveur, et 30 jours avant la fin d'un certificat |
| Tout fonctionne-t-il ? | `bash readiness.sh`, puis `bash check-links.sh` |
| Un service ne répond pas | Il redémarre seul après environ 10 minutes (`~/.medicuria-restarts/restarts.log`). À la main : `docker restart medicuria-synthetic-<service>-1` |
| Personne ne peut se connecter | `bash renew-certificates.sh` affiche les dates de fin ; renouveler avec `--apply` à une heure calme. Regarder ensuite `staff-signin` et `oidc-issuer` avec `readiness.sh` |
| Le disque est presque plein | `df -h`. Les anciennes sauvegardes partent seules après 14 jours. Ne jamais supprimer un volume Docker |
| Le serveur ou le réseau est en panne | Travailler sur les fiches papier et noter l'heure sur chacune. Les saisir au retour du système, les plus anciennes d'abord |
| Coupure de courant | Démarrer le serveur. Les services démarrent seuls ; attendre 10 minutes, puis `readiness.sh` |
| Mise à jour | Sauvegarde, puis `upgrade.sh` ou le script de version. Voir [INSTALL-HOSPITAL.md](INSTALL-HOSPITAL.md), partie 6 |
| Une personne quitte l'hôpital | Les Ressources humaines ferment le compte le jour même |

**Le serveur est perdu.** Prendre un nouveau serveur et la même version. Copier la dernière sauvegarde complète (celle qui a son fichier `.sha256`) depuis le second emplacement, et la phrase secrète chez l'une des deux personnes qui la gardent.

1. `export MEDICURIA_BACKUP_PASSPHRASE_FILE=/root/medicuria-backup-passphrase`
2. `bash restore-server.sh /chemin/medicuria-<date>.sha256 --check` (vérifie, ne change rien)
3. `bash restore-server.sh /chemin/medicuria-<date>.sha256` (restaure)
4. Suivre les quatre lignes affichées à la fin. Le travail fait après la sauvegarde est saisi à partir du papier.

Le script refuse une machine qui a déjà le système et n'efface rien. **Il n'a pas encore été lancé sur un vrai serveur : faire un essai sur une machine de réserve avec `tests/full_restore_rehearsal.sh` (installation, sauvegarde, effacement, restauration, comparaison ; jamais sur le serveur de l'hôpital) et noter la durée.**
Une seule base, sur un serveur qui fonctionne, se restaure depuis l'écran Sauvegardes : une personne demande, une autre approuve.
