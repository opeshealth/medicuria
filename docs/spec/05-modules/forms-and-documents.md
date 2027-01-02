# Forms and documents

**Stage: 2 Built.** Staff print the lists and papers of their department on the hospital's letterhead, and write a certificate or report on an approved template, store it and print it once it is signed.
**Next step to the following stage:** give the demo its signing keys and trusted time, then sign, print and amend one document there; without them signing is refused.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** yes, for printing. Signed documents: after the first week.

Step by step: [workflow page](../../workflows/20-printing.md). All modules: [module table](README.md).

## Done when

- [ ] Reception, cashier, laboratory and pharmacy each print one list from **Print lists** on the hospital's own printer, readable, with the right name and seal.
- [ ] The eight blank sheets for a power cut are printed and lie at each desk.
- [ ] The records office puts the usual templates in use, and a second person approves them.
- [ ] A doctor writes a certificate on a template, signs it and prints it. The signed text can no longer be changed; a correction is a new version beside the old one.
- [ ] A second print is numbered as a copy.
- [ ] A person without the right does not see the list or the document.
- [ ] The same paper comes out complete in French.
- [ ] A scanned file is attached to a patient, opened again, and the opening is in the activity log.

## Who uses it

Every department prints. The records office and the IT administrator manage templates and files. A person sees only the lists and documents their rights allow; the server checks this at every request.

## How the work goes

- Every paper uses the one letterhead and print design, in English, French or both.
- **Print lists** (`/workforce/print-lists`) gives every department its lists.
- Eight blank paper sheets can be printed for power cuts, and their data entered afterwards.
- The usual templates (certificates, reports, copy of a record) come with the program. Two presses put them in use: one person asks, another approves.
- Other templates are written, approved and published. A published template is frozen; a change is a new version.
- A document is stored, read by its signer, signed, then printed. A draft is not printed as a final document.
- Files and images are kept in the document store on the hospital's own drive or backup server. They are never changed or deleted; opening one is recorded.
- The patient portal reads only signed documents of that patient that staff released.
- Records of a former system can be read.

## Screens

| Screen | Address | Main action |
|---|---|---|
| Print lists | `/workforce/print-lists` | Print a list of the department |
| Template catalogue | `/workforce/documents/template-catalogue` | Open a template |
| Template editor | `/workforce/documents/template-editor` | Save a template draft |
| Template preview and approval | `/workforce/documents/template-preview-and-approval` | Approve a template version |
| Document workbench | `/workforce/documents/document-workbench` | Write a document |
| Document signature and amendment | `/workforce/documents/document-signature-and-amendment` | Sign or amend a document |
| Document archive and print | `/workforce/documents/document-archive-and-print` | Print a signed document |

## Settings

53 settings, changed on the settings page unless marked. How settings work: [configuration](../04-configuration.md).

| Setting | Meaning | Default |
|---|---|---|
| `admin_attachment_max_bytes` | Largest file, in bytes, that can be attached to an administration record | `5242880` |
| `admin_step_second_person` | A second person confirms the administration steps marked for two people (1 = yes, 0 = no) | `0` |
| `document_approval_jobs` | Jobs that approve documents and signing keys | `BY_RIGHT` |
| `document_store_max_bytes` | Largest image or attachment, in bytes, kept in the document store | `10485760` |
| `document_store_media_types` | File types accepted by the document store | a starting list |
| `m31.branding.address` | Address | none (the hospital enters it) |
| `m31.branding.contact` | Contact | none (the hospital enters it) |
| `m31.branding.footerEn` | Footer (English) | none (the hospital enters it) |
| `m31.branding.footerFr` | Footer (French) | none (the hospital enters it) |
| `m31.branding.nameEn` | Hospital name (English) | none (the hospital enters it) |
| `m31.branding.nameFr` | Hospital name (French) | none (the hospital enters it) |
| `m31.dischargeSummaryTitles` | Discharge summary titles | `["Discharge summary", "Résumé de sortie"]` |
| `m31.documentRules` | Who signs and countersigns which document | a starting list |
| `m31.externalProvider` | Allow independently issued signature evidence | on |
| `m31.keyDaysMax` | Longest validity of a signing key (days) | `365` |
| `m31.keyRevocationReasons` | Key revocation reasons | a starting list |
| `m31.nativeProvider` | Allow internal signatures | on |
| `m31.operativePrivileges` | Privileges that sign an operative summary | `[]` |
| `m31.printReopenMinutes` | Minutes in which a recorded print can be shown again | `10` |
| `m31.retentionCatalogue` | Document retention classes | none (the hospital enters it) |
| `m31.signatureRevocationReasons` | Signature revocation reasons | a starting list |
| `m31.templateDefinitions` | Document templates | none (the hospital enters it) |
| `retention_needs_second_person` | How long documents are kept is approved by another person than the one who proposed it (1 = yes, 0 = no) | `1` |
| `signing_settings_need_second_person` | The settings of signatures are approved by another person than the one who proposed them (1 = yes, 0 = no) | `1` |
| `template_needs_second_person` | A document template is approved by another person than the one who wrote it (1 = yes, 0 = no) | `1` |
| `usual_documents_keep_months` | How long documents written on the usual templates are kept (months) | `240` |
| `m31.print.*` (27 settings) | Paper, margins, letterhead, languages, text size, colours, page numbers, check code, copies and reasons for printing | on the settings page, section printing |

## Connections

- Service: operations-core. Contract: 8 files, 47 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (21, in the database of operations-core, schema `medicuria_operations`): `document_*`, `stored_document*`, `template_definitions`, `m31_*`.
- Sends: print releases counted by analytics-feed.
- Receives: files of patients from M18.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Every module prints and stores files through here. Receipts and their reprints are kept by [billing](billing-and-cashier.md).

## Not built or not proven

- The demo has no signing keys. A new hospital needs its keys, a trusted time and an approved list of signers before anybody can sign here.
- Printing on the hospital's real printers is not proven.
- No outside electronic signature service is connected.
- Papers cannot be sent to the patient by e-mail or message.

## In the code

| Item | Values |
|---|---|
| Module ID | M31 |
| File stem | forms-and-documents |
| Contracts (`contracts/openapi/`) | `medicuria-m31-portal-documents-v1.yaml`, `medicuria-operations-admin-records-v1.yaml`, `medicuria-operations-document-store-v1.yaml`, `medicuria-operations-former-records-v1.json`, `medicuria-operations-m31-documents-v1.json`, `medicuria-operations-m31-print-releases-v1.yaml`, `medicuria-operations-m31-usual-templates-v1.json`, `medicuria-operations-native-signing-v1.json` |
