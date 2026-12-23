# 20. Printing lists and documents

**Who:** every job, for the lists and papers it may read.

```mermaid
flowchart TD
  A[Open the list or the record] --> B[Choose dates and language] --> C[Preview on the hospital letterhead]
  C --> D[Print, or save as PDF] --> E[Reference and QR code on the page]
  E --> F[Anyone can check the document later]
```

## Steps

1. **Print lists**, `/workforce/print-lists`: find the list of your department, choose the dates, read the preview, print.
2. A document of one patient (prescription, result, certificate, receipt, discharge summary) is printed from its own page. **Clinical documents**: `/workforce/documents/document-workbench`.
3. The records office prints from **Archive and print**, `/workforce/records/document-archive-and-print`.
4. **Check a document**, `/workforce/billing/billing-account?tab=verify`, compares a billing paper with the system.

### Paper sheets for a computer failure

Print lists also holds blank sheets for reception, triage, vital signs, orders, results, notes, medicines given and the cashier. Print them beforehand and keep them at each desk. See [Offline work and phones](22-offline-and-phones.md).

## What the system does by itself

- Puts the hospital's name, seal, reference, page numbers and QR code on each page.
- Shows only what the job of the person may read.
- Prints in English or French.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| The list could not be read | Do not take it as empty. Try again, or ask the department. |
| Your job may not read it | Ask the department that owns the list. |
| The letterhead is incomplete | The administrator completes the hospital's profile. |

## Settings

| Setting | Default |
| --- | --- |
| `m29.facilityProfile.taxNumber`, `m29.facilityProfile.authorisationNumber`, `m29.facilityProfile.openingHours` | empty |
| `m29.facilityProfile.confidentialityLine`, `m29.facilityProfile.sealWatermark` | hospital's choice |
| `print_a5_documents` | hospital's list |

## Not built

- Sending a printed document to the patient by e-mail or message.

## For developers

`apps/web/components/print-lists`, `apps/web/lib/print-lists`, `apps/web/app/ui/printables`.
