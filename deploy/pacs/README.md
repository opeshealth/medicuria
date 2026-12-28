# Optional local PACS for M12

Orthanc (archive and modality worklist), OHIF (viewer) and a gateway. The images are pinned by digest. Hospitals with their own PACS do not need this profile: point the M12 settings at that PACS.

1. `sh init-secrets.sh /srv/pacs-secrets <facility uuid>` makes the credentials and the launch signing key. It never overwrites.
2. Put `tls.crt` and `tls.key` for the viewer and API host names in one directory. The key must be readable by the gateway only.
3. Copy `modalities.example.json` and list every scanner with its AE title and address. An unlisted device is refused.
4. Write `pacs.env` with `PACS_VIEWER_HOST`, `PACS_API_HOST`, `PACS_CLINICAL_ORIGIN`, `PACS_TLS_DIR`, `PACS_SECRETS_DIR`, `PACS_MODALITIES_FILE`, `PACS_DATA_DIR` (an encrypted disk) and `PACS_DICOM_BIND`. Add `PACS_VIEWER_BIND` and `PACS_API_BIND` to publish them beyond this computer.
5. `docker compose --profile pacs --env-file pacs.env up -d`
6. Set clinical-core: `MEDICURIA_M12_PACS_VIEWER_URL=https://<viewer host>/IHEInvokeImageDisplay`, `MEDICURIA_M12_PACS_DICOMWEB_URL=https://<api host>:9443/dicom-web`, `MEDICURIA_M12_WORKLIST_URL=https://<api host>:9443`, `MEDICURIA_M12_WORKLIST_ZONE=<time zone of the scanners>`, and both credential directories. The other settings are in `docs/architecture/contracts/M12_PACS_AND_SCHEDULING_INTERFACE_CONTRACT_2026-11-08.md`.

The gateway asks clinical-core before every viewer request. A launch link opens once, for one person and one study, for at most 900 seconds. clinical-core away means the viewer is closed.

DICOM on port 104 is not encrypted. Keep it on a separate imaging network. Back up `PACS_DATA_DIR` together with the Medicuria backups.

`bash test-gateway.sh` checks the gateway rules with stub services. It does not start Orthanc or OHIF. Run one synthetic examination through a real scanner or simulator before use. This profile does not authorize M12: its gate stays closed until the independent review is recorded.
