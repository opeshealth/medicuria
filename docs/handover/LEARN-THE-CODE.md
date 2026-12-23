# Learn the code in two days

For the owner, 24 and 25 December 2026. You do not need to be a programmer. You will open files, read them and find things. You change nothing until the exercise at the end.

To see what the system does before you look inside it, start with the [study guide](STUDY-GUIDE.md): ten sittings of 30 minutes on the screens.

Every file path starts from the project folder. In the editor press **Ctrl + P** and type the file name to open it. Press **Ctrl + Shift + F** to search for words in all files.

## Day 1, morning: the parts

First read [WHAT-WE-ARE-BUILDING.md](../WHAT-WE-ARE-BUILDING.md), then the first page of [the specification](../spec/README.md) and [the architecture](../spec/01-architecture.md). They explain what the platform is for. The table below only says where each part is.

| Part | Folder | In plain words |
|---|---|---|
| Screens | `apps/web` | What staff see in the browser. It shows and asks. It decides nothing |
| Phone apps | `apps/workforce-mobile`, `apps/patient-mobile` | For staff and for patients. `apps/staff-mobile` is an older, small staff app |
| Services | `services` | The programs that check rights, apply the rules and save |
| Database changes | `services/<name>/db/migration` | Numbered files. Each adds something. An old one is never edited |
| Agreements | `contracts/openapi` | What a screen may ask a service, and what comes back |
| Settings list | `registers/facility-settings.d` | Every choice a hospital can make |
| Automatic checks | `.github/workflows` | GitHub runs these on each change |
| Release | `deploy` | How a version reaches the demo and the hospital |

The services you will meet most:

| Service | Looks after |
|---|---|
| `clinical-core` | Patients, triage, consultation, laboratory, imaging, prescriptions, wards |
| `operations-core` | Bills, payments, stock, messages, documents |
| `pharmacy-core` | Giving out medicines |
| `hr-payroll-core` | Staff files, rosters, leave, pay |
| `staff-signin` | Signing in, staff accounts |
| `audit-core`, `audit-relay` | The logs |

There are 20 services in all. The others look after one subject each, for example `insurance-core`, `scheduling-core`, `specialty-core` and `privacy-core`.

**The one idea to remember.** Every action takes the same road:

> screen → web address → small gate in the web app → service (checks the right, applies the rule) → table in the database, plus a line in the log

If something is wrong, ask at which step of the road it stops.

## Day 1, afternoon: follow one patient

Open the demo beside the code. For each step, do it on the screen with an invented patient, then open the files in the row. Look only for words you recognise.

Shortened folders:
- **screens** = `apps/web/components/`
- **gate** = `apps/web/app/api/`
- **clinical** = `services/clinical-core/src/main/java/org/medicuria/`
- **money** = `services/operations-core/src/main/java/org/medicuria/operations/`

| Step | Screen file | Address in the browser | Gate | Service file | Table |
|---|---|---|---|---|---|
| 1. The patient arrives | screens `dashboards/office/ReceptionPages.tsx` | `/workforce?desk=arrivals` | gate `clinical/triage/arrivals` | clinical `triage/ConsultationArrivals.java` | `consultation_arrivals` |
| 2. Registration | same file | `/workforce?desk=register` | gate `registry/proxy` | clinical `registration/PatientRegistryHttpHandler.java` | `patient_master_index`, `patient_registration_demographics` |
| 3. The cashier takes the fee | screens `billing-and-cashier/cx/CashierDesk.tsx` | `/workforce/billing/cashier-payment` | gate `billing-and-cashier/proxy` | money `billing/CashierService.java` | `m19_payments`, `m19_receipts` |
| 4. Triage | screens `nursing/NurseTriage.tsx` | `/workforce/triage/triage-queue` | gate `clinical/triage/commands` | clinical `triage/TriageAssessmentService.java` | `medicuria_triage_secure_cases_quarantine`, then `consultation_queue_entries` |
| 5. Consultation | screens `consultation/ConsultationOverview.tsx` | `/workforce/clinical-notes/clinical-workspace` | gate `clinical/longitudinal` | clinical `longitudinal/NoteActions.java` | `medicuria_longitudinal_cases_quarantine` |
| 6. Laboratory | screens `lab/drawn/LabFlow.tsx` | `/workforce/laboratory/laboratory-orders` | gate `lab/proxy` | clinical `laboratory/LabOrderService.java`, `LabResultService.java` | `lab_orders`, `lab_specimens`, `lab_results`, `lab_reports` |
| 7. The doctor reads the result | screens `dashboards/doctor/ResultsInbox.tsx` | `/workforce/laboratory/critical-result-acknowledgement` | gate `lab/proxy` | clinical `laboratory/LabReportService.java` | `lab_reports` |
| 8. Prescription | screens `consultation/ConsultationDrawers.tsx` | opened inside the consultation | gate `medication/proxy` | clinical `medication/MedicationJdbc.java` | `medication_orders` |
| 9. Pharmacy | screens `pharmacy/drawn/dispense.tsx` | `/workforce/pharmacy/dispensing-queue` | gate `pharmacy/proxy` | `services/pharmacy-core/src/main/java/org/medicuria/pharmacy/DispenseService.java` | `dispenses`, `handovers` |

An X-ray or scan takes the same road: screens `imaging-drawn/ImagingDrawnPages.tsx`, `/workforce/radiology/arrival-queue`, clinical `imaging/ImagingJdbc.java`, table `imaging_requests`.

The word "quarantine" in two table names is an old name. Those tables hold the real work.

**Paying first.** Everyone pays before a service, except emergency and admitted patients. Look at:

- the consultation fee: checked before triage goes on;
- laboratory: clinical `workflowrules/ServicePayment.java`;
- imaging: setting `m12.workflow.paymentBeforeScan` on from the start;
- pharmacy: `services/pharmacy-core/src/main/java/org/medicuria/pharmacy/MedicinePayments.java`.

The same road is told without code in [the workflow pages](../workflows/README.md). Start with [queue and triage](../workflows/02-queue-and-triage.md) and [consultation](../workflows/04-consultation.md).

## Day 2, morning: where things live

### Settings

- **On the screen:** sign in as IT administrator, menu **Settings**. The director has **Hospital settings**. Use **Find a setting**, change it, write the reason, press **Save**. **Change history** shows who changed what. Some settings wait for a second person.
- **In the code:** one entry per setting in `registers/facility-settings.d`. It holds the name in both languages, the starting value and the reason for it. How this works: [04-configuration.md](../spec/04-configuration.md).

### Rights (who may do what)

- **On the screen:** IT administrator, menu **Roles and permissions**.
- **In the code:** the list of jobs is `deploy/synthetic/init/job-accounts.catalog`; the rights behind them are in `pilot-roles.catalog` beside it. The rules for giving a job to a person are in `services/identity/db`.
- **Menus** are in `apps/web/lib/app-shell/role-nav.json`. A menu line gives no right. The service checks the right each time.
- **New staff member:** the administrator prepares the account, Human Resources approves it. Who approves is a setting.

### Texts

Each text is in its screen file, English and French side by side. To find one, copy the words from the screen and search for them in all files.

### Prints

- **On the screen:** your name at the top right, then **Print lists**.
- **In the code:** `apps/web/components/print-lists/lists` has one file per department. The letterhead is `apps/web/components/print/Letterhead.tsx`. The hospital's name, seal and tax number are settings.

### Logs

- Each service writes a log line together with the change itself. If the line cannot be written, the change is not saved either.
- `services/audit-relay` collects the lines, `services/audit-core` keeps them.
- **On the screen:** your name, then **Activity log**. A head of department sees that department. Administration, directors and IT see all. The rules: [SPEC-advanced-audit-log.md](../specs/SPEC-advanced-audit-log.md).

## Day 2, afternoon: change something safely

### Change one setting (on the demo)

1. Sign in on the **demo** as IT administrator and open **Settings**.
2. Find **Red Emergency mark on emergency arrivals**. Write down its value.
3. Change it, give the reason "practice", save.
4. Open reception's Arrivals and look at an emergency arrival.
5. Put the old value back. Look at **Change history**: both changes are there.

### Change one text

Do this only when nobody else, person or agent, is working in the project folder.

1. Search for `Every list prints on the hospital's letterhead`. It is in `apps/web/components/print-lists/PrintListsHome.tsx`.
2. The English sentence is on one line and the French on the next. Change **both**.
3. Change only the words between the quotation marks. Leave quotation marks, commas and brackets alone.
4. Ask Claude: "I changed this text. Check it, send it through GitHub and put it on the demo."
5. Look at it on the demo in English, in French and on a phone. Only then ask for live.

### Never do these by hand

- Edit or delete a numbered database file.
- Change a table directly in the database.
- Put a password, a key or a patient's name in a file. The code is public.
- Use a real patient to try something.

## How a release works, and going back

Full steps for the operator: [RELEASE-AND-DEPLOY.md](../operations/RELEASE-AND-DEPLOY.md). In short:

1. A change goes to GitHub. GitHub checks it and builds the programs.
2. It goes to the demo. People look at it.
3. For live: a full backup first, then the database changes, then one program at a time. Sign-in is checked.
4. If a program does not start well, the release script puts the earlier programs back.

**Going back** returns the earlier programs. It does **not** return the earlier database, so nothing that staff typed is lost. Restoring a backup would lose everything typed after it. That is a last resort and your decision.

## Can you answer these?

1. A screen says "Not paid yet". Which service knows about payments?
2. You want one more sentence in French. Where do you look?
3. A nurse cannot open a page. Is it the menu, the right, or a fault? How would you find out?
4. Who approved the last staff account?
5. After going back to an earlier version, is yesterday's registration still there?

<details><summary>Answers</summary>

1. `operations-core`.
2. In the screen's own file, beside the English. Search for the English words.
3. Look at **Roles and permissions** for that job. If the right is there and the page still refuses, fill in a [bug sheet](BUG-SHEET.md).
4. HR's menu **Waiting for me** leads to the **Staff account requests**. The log shows it too.
5. Yes. The database stays as it is.

</details>

Next: the [study guide](STUDY-GUIDE.md) if you have not done it, then [HUMAN-TEST-SHEETS.md](HUMAN-TEST-SHEETS.md), then [BUG-SHEET.md](BUG-SHEET.md).
