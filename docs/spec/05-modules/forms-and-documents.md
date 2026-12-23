# Forms and documents

**State:** Built; not accepted. Checked against the code on 23 December 2026. How the work goes, step by step: [workflow page](../../workflows/20-printing.md). All modules: [module table](README.md).

## Purpose

Holds document templates, prints, electronic signatures and countersignatures, and the hospital's print library.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Hospital director, Medical records officer.
- Users named in the source architecture: Template designer; document approver; authorized signer.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Template catalogue | `/workforce/documents/template-catalogue` | Template, module, locale, version, status and owner | Open template |
| Template editor | `/workforce/documents/template-editor` | Sections, fields, data bindings, validation, layout and language strings | Save template draft |
| Template preview and approval | `/workforce/documents/template-preview-and-approval` | Desktop mobile print previews, sample data, accessibility and approval | Approve template version |
| Document workbench | `/workforce/documents/document-workbench` | Template version, patient context, content, attachments and draft status | Save document draft |
| Document signature and amendment | `/workforce/documents/document-signature-and-amendment` | Final rendered content, signer authority, signature, prior versions and amendment reason | Sign reviewed document |
| Document archive and print | `/workforce/documents/document-archive-and-print` | Document version, status, access scope, retention and print metadata | Print authorized document |

## Main workflows

- Life cycle: template draft → approved → published; document draft → signed → amended; schema version preserved.
- Design, preview, validate, approve and publish template; signed documents preserve original version and amendments.
- Signed documents keep their original version; amendments are linked.
- Which document needs a countersignature is a setting.
- Cross-module journey led from here: Privacy disclosure.

## Settings

Made from the settings register on 23 December 2026 (21 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `admin_attachment_max_bytes` | Largest file, in bytes, that can be attached to an administration record | `5242880` | Yes |
| `admin_step_second_person` | A second person confirms each drawn administration step marked for a second person (for example Migration done) (1 = yes, 0 = no) | `0` | Yes |
| `document_store_max_bytes` | Largest image or attachment, in bytes, kept in the document store | `10485760` | Yes |
| `document_store_media_types` | File types accepted by the document store | `["IMAGE_JPEG", "IMAGE_PNG", "IMAGE_WEBP", "APPLICATION_PD...` | Yes |
| `m31.branding.address` | Address | empty | Yes |
| `m31.branding.contact` | Contact | empty | Yes |
| `m31.branding.footerEn` | Footer (English) | empty | Yes |
| `m31.branding.footerFr` | Footer (French) | empty | Yes |
| `m31.branding.nameEn` | Hospital name (English) | empty | Yes |
| `m31.branding.nameFr` | Hospital name (French) | empty | Yes |
| `m31.dischargeSummaryTitles` | Discharge summary titles | `["Discharge summary", "Résumé de sortie"]` | Yes |
| `m31.documentRules` | Who signs and countersigns which document | `[{"templateRef": null, "authorPrivileges": [], "countersi...` | Yes |
| `m31.externalProvider` | Allow independently issued signature evidence | On | Yes |
| `m31.keyDaysMax` | Longest validity of a signing key (days) | `365` | Yes |
| `m31.keyRevocationReasons` | Key revocation reasons | `["SIGNER_LEFT", "REPLACED", "PRIVILEGE_ENDED", "KEY_COMPR...` | Yes |
| `m31.nativeProvider` | Allow internal signatures | On | Yes |
| `m31.operativePrivileges` | Privileges that sign an operative summary | `[]` | Yes |
| `m31.printReopenMinutes` | Minutes in which a recorded print can be shown again | `10` | Yes |
| `m31.retentionCatalogue` | Document retention classes | none (entered by the hospital) | Yes |
| `m31.signatureRevocationReasons` | Signature revocation reasons | `["SIGNED_IN_ERROR", "WRONG_CONTENT", "WRONG_PERSON", "SIG...` | Yes |
| `m31.templateDefinitions` | Document templates | none (entered by the hospital) | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| Who signs and countersigns which document | `m31.documentRules` | Per document | already a setting | Already a setting. A countersignature is always by another person (fixed). |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: operations-core. Contract: 6 files, 42 operations, 25 with a described answer.
- Acceptance: 0 of 45 items in `registers/acceptance/modules/forms-and-documents.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- Print templates need hospital approval before they print (for example billing statements).
- Medical certificate template not approved yet.

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M31 |
| File stem | forms-and-documents |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-operations-admin-records-v1.yaml`, `medicuria-operations-document-store-v1.yaml`, `medicuria-operations-former-records-v1.json`, `medicuria-operations-m31-documents-v1.json`, `medicuria-operations-m31-print-releases-v1.yaml`, `medicuria-operations-native-signing-v1.json` |
| Screens | M31-S01, M31-S02, M31-S03, M31-S04, M31-S05, M31-S06 |
| Requirement IDs (`registers/acceptance/specifications/forms-and-documents.json`) | M31-SPEC-LIFECYCLE, M31-UX-PERSONAS, M31-UX-WORKFLOW, M31-S01-FIELDS, M31-S01-ACTION, M31-S02-FIELDS, M31-S02-ACTION, M31-S03-FIELDS, M31-S03-ACTION, M31-S04-FIELDS, M31-S04-ACTION, M31-S05-FIELDS, M31-S05-ACTION, M31-S06-FIELDS, M31-S06-ACTION, M31-FLOW-W13, M31-UX01, M31-UX02, M31-UX03, M31-UX04, M31-UX05, M31-UX06, M31-UX07, M31-UX08, M31-UX09, M31-UX10, M31-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-W13 |
| Other acceptance items (`registers/acceptance/modules/forms-and-documents.json`) | M31-LIFECYCLE, M31-GATE-FUNCTIONAL, M31-GATE-API, M31-GATE-DATABASE, M31-GATE-WEB, M31-GATE-NATIVE, M31-GATE-SECURITY, M31-GATE-RELIABILITY, M31-GATE-INTEGRATION, M31-GATE-REPORTS, M31-GATE-OPERATIONS, M31-GATE-CLINICAL |
