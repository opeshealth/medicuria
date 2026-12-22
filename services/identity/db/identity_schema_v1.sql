-- The schema every other file of this folder writes into (restore-order.txt runs it first). On an installed stack the schema already exists and
-- nothing changes; in the empty restore database of the backups (deploy/synthetic/backup/targets.yml, target identity) it is made here.
CREATE SCHEMA IF NOT EXISTS medicuria_identity;
