# Workflows of Medicuria

How work moves through the hospital in Medicuria, one page for each workflow. For hospital staff, trainers and developers. The pages describe the code as it was on 24 December 2026.

| Page | About |
| --- | --- |
| [1. Registration and consent](01-registration-and-consent.md) | Finding or creating the patient's record |
| [2. Queue and triage](02-queue-and-triage.md) | Ticket, first look, priority |
| [3. Emergency and mass casualty](03-emergency-and-mass-casualty.md) | Treating before the name or the payment |
| [4. Consultation](04-consultation.md) | The doctor's visit from call to signature |
| [5. Laboratory](05-laboratory.md) | Request, sample, result, release |
| [6. Imaging](06-imaging.md) | Request, scan, report, release |
| [7. Prescription, payment and pharmacy](07-prescription-payment-and-pharmacy.md) | From signature to handover |
| [8. Paying before service](08-paying-before-service.md) | The rule and its exceptions |
| [9. Inpatient stay](09-inpatient-stay.md) | Admission, round, medicines, handover, discharge |
| [10. Maternity and newborn](10-maternity-and-newborn.md) | Pregnancy, labour, birth, child |
| [11. Theatre](11-theatre.md) | Booking, readiness, operation, recovery |
| [12. Blood bank](12-blood-bank.md) | Donor, unit, request, transfusion |
| [13. Death and mortuary](13-death-and-mortuary.md) | Confirmation, custody, release |
| [14. Cashier, billing and insurance](14-cashier-billing-and-insurance.md) | Charges, payments, claims, accounts |
| [15. Stock and purchasing](15-stock-and-purchasing.md) | Requests, orders, deliveries |
| [16. Staff accounts and leaving](16-staff-accounts-and-leaving.md) | Account, jobs, approval, leaving |
| [17. Payroll](17-payroll.md) | From changes to payslips |
| [18. Alerts](18-alerts.md) | Who is told, and what if nobody answers |
| [19. Appointments and follow-ups](19-appointments-and-follow-ups.md) | Booking and returning |
| [20. Printing](20-printing.md) | Lists, documents, paper sheets |
| [21. Privacy and activity log](21-privacy-and-activity-log.md) | Patient requests, who did what |
| [22. Offline work and phones](22-offline-and-phones.md) | When the connection is lost |
| [23. Administrator settings](23-administrator-settings.md) | Changing how the hospital works |
| [24. Backup, release and going back](24-backup-release-and-going-back.md) | Keeping the system safe |

## How a patient usually moves

```mermaid
flowchart LR
  A[Reception] --> B[Cashier] --> C[Triage] --> D[Doctor]
  D --> E[Cashier] --> F[Laboratory or imaging] --> D
  D --> G[Cashier] --> H[Pharmacy] --> I[Home]
  D --> J[Ward] --> K[Cashier] --> I
```

An emergency patient goes straight to care and pays later.

## How to read a page

- **Bold** words are the names of pages in the menu. The address after the name is the part after the hospital's own web address.
- A person sees only the pages of their jobs. The side menu shows the pages used most. For another page of your job, open **All my pages** in the account menu, or search with Ctrl+K. A page that is not there either belongs to another job.
- Some approvals need a person who holds the job **and** is ticked as head of department on the staff account. The pages say "head" for this. If nobody is ticked, that step waits for everyone: tick at least one person before the hospital starts.
- Setting names in `code` are for administrators and developers. "Default" is the value before the hospital chooses. The hospital may have changed it: see [Administrator settings](23-administrator-settings.md).
- "From the next release" says what changes when the next version is installed. Until then, use the way written for today.
- "Not built" says what the system does not do today.

## What these pages are not

They explain the software. They are not clinical instructions, and they are not a clinical, legal or production approval. Limits and doses are decided by the hospital.

## Keeping them true

Change the page in the same pull request as the workflow. If a page and the code differ, the code is what happens: correct the page.

---

*Medicuria is developed by Opes Health Systems. Lead developer: Jude Nshome, CEO. © 2026 Opes Health Systems.*
