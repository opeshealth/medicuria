# Forms and documents

**State on 24 December 2026:** built; not accepted. Step by step: [workflow page](../../workflows/20-printing.md). All modules: [module table](README.md).

## What it is for

Holds document templates, prints, electronic signatures and countersignatures, stored files and the hospital's print library.

## Who uses it

- Every department prints. The records office and IT administrator manage templates and files.
- Jobs with its pages in their menu: Doctor, Finance manager, Hospital director, IT administrator, Laboratory manager, Medical records officer, Mortuary attendant, Nurse, Pharmacist, Receptionist, Specialist doctor, Surgeon.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Every paper uses the hospital's letterhead, in English or French.
- **Print lists** (`/workforce/print-lists`) gives every department its lists on the letterhead. A person sees only the lists their rights allow.
- Eight blank paper sheets can be printed for power cuts, and their data entered afterwards.
- Templates are written, checked, approved and published. A signed document keeps its version; a change is a linked amendment.
- Files and images are stored on the hospital's own drive or backup server. Opening a stored file is recorded.
- The patient portal reads only signed documents of that patient that staff released.
- Records of a former system can be read.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Template catalogue | `/workforce/documents/template-catalogue` | Template, module, locale, version, status and owner | Open template |
| Template editor | `/workforce/documents/template-editor` | Sections, fields, data bindings, validation, layout and language strings | Save template draft |
| Template preview and approval | `/workforce/documents/template-preview-and-approval` | Desktop mobile print previews, sample data, accessibility and approval | Approve template version |
| Document workbench | `/workforce/documents/document-workbench` | Template version, patient context, content, attachments and draft status | Save document draft |
| Document signature and amendment | `/workforce/documents/document-signature-and-amendment` | Final rendered content, signer authority, signature, prior versions and amendment reason | Sign reviewed document |
| Document archive and print | `/workforce/documents/document-archive-and-print` | Document version, status, access scope, retention and print metadata | Print authorized document |

Other pages in the menus: Former system records, Possible duplicate patients, Merge approval and history, Signature and amendment, Reports.

## Settings

21 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `admin_attachment_max_bytes` | Largest file, in bytes, that can be attached to an administration record | `5242880` | on a page |
| `admin_step_second_person` | A second person confirms each drawn administration step marked for a second person (for example Migration done) (1 = yes, 0 = no) | `0` | on a page |
| `document_store_max_bytes` | Largest image or attachment, in bytes, kept in the document store | `10485760` | on a page |
| `document_store_media_types` | File types accepted by the document store | `["IMAGE_JPEG", "IMAGE_PNG", "IMAGE_WEBP", "APPLICATION_PD...` | on a page |
| `m31.branding.address` | Address | empty | on a page |
| `m31.branding.contact` | Contact | empty | on a page |
| `m31.branding.footerEn` | Footer (English) | empty | on a page |
| `m31.branding.footerFr` | Footer (French) | empty | on a page |
| `m31.branding.nameEn` | Hospital name (English) | empty | on a page |
| `m31.branding.nameFr` | Hospital name (French) | empty | on a page |
| `m31.dischargeSummaryTitles` | Discharge summary titles | `["Discharge summary", "Résumé de sortie"]` | on a page |
| `m31.documentRules` | Who signs and countersigns which document | `[{"templateRef": null, "authorPrivileges": [], "countersi...` | on a page |
| `m31.externalProvider` | Allow independently issued signature evidence | on | on a page |
| `m31.keyDaysMax` | Longest validity of a signing key (days) | `365` | on a page |
| `m31.keyRevocationReasons` | Key revocation reasons | `["SIGNER_LEFT", "REPLACED", "PRIVILEGE_ENDED", "KEY_COMPR...` | on a page |
| `m31.nativeProvider` | Allow internal signatures | on | on a page |
| `m31.operativePrivileges` | Privileges that sign an operative summary | `[]` | on a page |
| `m31.printReopenMinutes` | Minutes in which a recorded print can be shown again | `10` | on a page |
| `m31.retentionCatalogue` | Document retention classes | none (the hospital enters it) | on a page |
| `m31.signatureRevocationReasons` | Signature revocation reasons | `["SIGNED_IN_ERROR", "WRONG_CONTENT", "WRONG_PERSON", "SIG...` | on a page |
| `m31.templateDefinitions` | Document templates | none (the hospital enters it) | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: operations-core. Contract: 7 files, 44 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (21, in the database of operations-core, schema `medicuria_operations`): `document_*`, `stored_document*`, `template_definitions`, `m31_*`.
- Sends: print releases counted by analytics-feed.
- Receives: files of patients from M18.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Every module prints and stores files through here.
- Purchases, repairs and releases can be confirmed here by the records office.
- Leads this path across modules: privacy disclosure.

## Not built or not proven

- Printing on the hospital's real printers is not proven.
- No outside electronic signature service is connected.
- None of the 45 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M31 |
| File stem | forms-and-documents |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m31-portal-documents-v1.yaml`, `medicuria-operations-admin-records-v1.yaml`, `medicuria-operations-document-store-v1.yaml`, `medicuria-operations-former-records-v1.json`, `medicuria-operations-m31-documents-v1.json`, `medicuria-operations-m31-print-releases-v1.yaml`, `medicuria-operations-native-signing-v1.json` |
| Screens | M31-S01, M31-S02, M31-S03, M31-S04, M31-S05, M31-S06 |
| Requirement IDs (`registers/acceptance/specifications/forms-and-documents.json`) | M31-SPEC-LIFECYCLE, M31-UX-PERSONAS, M31-UX-WORKFLOW, M31-S01-FIELDS, M31-S01-ACTION, M31-S02-FIELDS, M31-S02-ACTION, M31-S03-FIELDS, M31-S03-ACTION, M31-S04-FIELDS, M31-S04-ACTION, M31-S05-FIELDS, M31-S05-ACTION, M31-S06-FIELDS, M31-S06-ACTION, M31-FLOW-W13, M31-UX01, M31-UX02, M31-UX03, M31-UX04, M31-UX05, M31-UX06, M31-UX07, M31-UX08, M31-UX09, M31-UX10, M31-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-W13 |
| Other acceptance items (`registers/acceptance/modules/forms-and-documents.json`) | M31-LIFECYCLE, M31-GATE-FUNCTIONAL, M31-GATE-API, M31-GATE-DATABASE, M31-GATE-WEB, M31-GATE-NATIVE, M31-GATE-SECURITY, M31-GATE-RELIABILITY, M31-GATE-INTEGRATION, M31-GATE-REPORTS, M31-GATE-OPERATIONS, M31-GATE-CLINICAL |
