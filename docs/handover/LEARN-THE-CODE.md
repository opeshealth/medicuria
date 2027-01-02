# Learn the code

For a new developer or IT person who takes over Medicuria without the earlier team. Checked against the code on 24 December 2026.
Read [AGENTS.md](../../AGENTS.md) first: its rules win over this page. Hospital people use the [study guide](STUDY-GUIDE.md) instead.

Words you do not know are in the [glossary](../spec/11-glossary.md). Nothing here is a clinical, legal or production approval.

## 1. How the repository is laid out

| Folder | Holds |
|---|---|
| `apps/web` | The staff and patient web pages (Next.js, TypeScript). Pages in `app/`, their parts in `components/`, helpers in `lib/` |
| `apps/workforce-mobile`, `apps/patient-mobile` | The staff and patient phone apps. `apps/staff-mobile` is an older, small one |
| `services/` | The programs that hold the rules and the data (Java 25, Spring Boot). Most have their own database |
| `services/<name>/db` | The database files of that service |
| `contracts/openapi` | What each service answers, as OpenAPI files |
| `registers/` | Lists that checks read: settings, screens, module owners, acceptance |
| `deploy/` | Installation, release, backup. `deploy/synthetic` is an old name: real installations use its files too |
| `tests/`, `tools/` | Web and contract tests; scripts that check or generate files |
| `docs/` | Documentation. Start at [docs/README.md](../README.md). The approved drawings are in `docs/drawings` |
| `.github/workflows` | The automatic checks. They do not run on GitHub at present: [run them here](../quality/LOCAL_CI.md) |

The services you meet first:

| Service | Work |
|---|---|
| `clinical-core` | Patients, triage, consultation, laboratory, imaging, wards, theatre. The largest |
| `operations-core` | Billing, stock, purchasing, messages, tasks |
| `pharmacy-core` | Prescriptions and dispensing |
| `hr-payroll-core` | Staff, leave, pay |
| `staff-signin` | Staff ID, password and PIN |
| `audit-core`, `audit-relay` | The audit log, and the worker that fills it |

The full list, and who owns which table, is in [architecture](../spec/01-architecture.md) and `registers/module-boundaries.d`.
A decision exists to merge the services into six programs. It has not been started. Since 2 January 2027 the aim is one software that is installed as Simple or Enterprise: [decision](../architecture/decisions/ADR-simple-and-enterprise-2027-01-02.md).

## 2. How one request travels: a laboratory order

Open each file as you read. Paths under "Java" start at `services/clinical-core/src/main/java/org/medicuria/`.

### From the doctor to the database

1. **Screen.** The doctor picks tests in `apps/web/components/consultation/ConsultationDrawers.tsx`. It sends the patient, the visit, the
   priority and the tests, with one command number. The screen says "saved" only after the service has answered.
2. **Browser helper.** `apps/web/lib/clinical-bff.ts` sends a POST to `/api/lab/proxy/orders` on the same web address. The command number goes
   along as `Idempotency-Key`.
3. **Gate in the web app.** `apps/web/app/api/lab/proxy/[...segments]/route.ts` checks the session and that the request comes from our own page.
   `apps/web/lib/lab/proxy-policy.ts` lists the allowed addresses; anything else gets 404. The gate adds the service token
   (`apps/web/lib/service-token.ts`) and passes the request on. It holds no hospital rule.
4. **Service, front door.** Java `laboratory/LabHttpHandler.java` receives `/api/v1/clinical/lab/orders`. `http/BearerAdmission.java` checks the token.
5. **Service, rule.** Java `laboratory/LabOrderService.java`, method `createOrder`, checks the right `lab:order`, whether this command was already done,
   whether this person may see this patient, and whether each test exists in the hospital's list.
6. **Database.** In one transaction it writes the order (`lab_orders`), its tests (`lab_order_items`), the event for other services
   (`clinical_outbox`) and the audit line (`lab_command_audit`). All are saved, or none.
7. **Back.** The answer returns the same way. If the reply is lost and the screen sends the same command number again, the service gives the first answer
   and makes no second order.

The database checks again. Row-level security hides every row of another hospital, even if the Java code is wrong. The tables are in
`services/clinical-core/db/migration/V091__m11_lab_orders_and_specimens.sql`, the service's rights on them in
`services/clinical-core/db/runtime-authority/R091__m11_lab_orders_specimens_runtime_scope.sql`.

### From the laboratory back to the doctor

| Step | Page | Java, in `laboratory/` | Main table |
|---|---|---|---|
| Take and receive the sample | `/workforce/laboratory/laboratory-orders` | `LabOrderService` | `lab_specimens` |
| Enter the result | `/workforce/laboratory/laboratory-bench-worklist` | `LabResultService` | `lab_results` |
| Validate it | `/workforce/laboratory/results` | `LabResultService` | `lab_result_verifications` |
| Dangerous value: alert at once | the same pages | `LabCriticalService` | `lab_critical_notifications` |
| Release the report | `/workforce/laboratory/results` | `LabReportService` | `lab_reports` |
| The doctor reads and marks it | `/workforce/laboratory/critical-result-acknowledgement` | `LabReportService` | `lab_report_acknowledgements` |

- The laboratory pages are in `apps/web/components/lab/drawn/LabFlow.tsx`, the doctor's in `apps/web/components/dashboards/doctor/ResultsInbox.tsx`.
- Before a sample is taken from an outpatient, Java `workflowrules/ServicePayment.java` asks billing whether the test is settled. If billing does not
  answer, nobody waits.
- Another person validates by default. This is the setting `lab.ownResultValidationAllowed`.
- The doctor is told when the whole order is validated. The message holds no patient name and no result.

The same story in hospital words: [laboratory workflow](../workflows/05-laboratory.md).

## 3. Sign-in and rights

1. A person types a staff ID and a password or PIN. `services/staff-signin` checks them.
2. The issuer (`deploy/synthetic/oidc-issuer/Issuer.java`) makes a signed token: who, which hospital, which rights, until when.
3. The browser holds a secure cookie. `apps/web/proxy.ts` sends anyone without a valid session to sign-in.
4. For each request the web app swaps the session for a token of the service that is asked.
5. The service checks the token and the right on **every** request. The hospital comes only from the token, never from the page.

A **right** is one thing a person may do, for example `lab:verify`. A **job** is a set of rights. A person has one or more job assignments.

- **A menu gives no right.** Hiding a line protects nothing; the service must refuse.
- Jobs and their rights: `deploy/synthetic/init/job-accounts.catalog`, `job-access.catalog` and `pilot-roles.catalog` in the same folder.
- Menus: `apps/web/lib/app-shell/role-nav.json`. After a change, `node tools/build_job_menus.mjs` makes `job-nav.json`.
- Existing installations need a rights refresh in a release. A changed file alone does nothing there.

More: [jobs and rights](../spec/07-jobs-and-rights.md), [security and privacy](../spec/08-security-and-privacy.md) and [staff accounts](../workflows/16-staff-accounts-and-leaving.md).

## 4. Add a setting

A choice that can differ between hospitals is a setting, not a constant. Follow a good example: `lab.ownResultValidationAllowed`.

1. Register it in a file of `registers/facility-settings.d/` (example: `lab-results-safety.json`): name in English and French, default, allowed values.
2. Add its place in the database with a migration (example: `V1246__m11_alert_at_entry_withdrawal_and_ranges.sql`).
3. Read it in Java (example: `laboratory/LabSettingsService.java`).
4. If the database checks the same rule, let it read the setting too. Stamp the value on the row, so a later change does not alter the past.
5. Show it on a settings page (example: `apps/web/components/lab/drawn/LabTeamSettings.tsx`).
6. Run `python tools/build_facility_settings.py`, then `python tools/check_hardcoded_settings.py`.

Some rules are never settings: see AGENTS.md, section 5. Ask before you weaken anything that protects patients. More: [configuration](../spec/04-configuration.md).

## 5. Add a database change

1. Make a new file in the service's `db/migration` folder. Take the next number above the highest on `main`. Never edit or renumber a merged file.
2. A new table needs forced row-level security, and its rights in an `R` file in `db/runtime-authority`. Without it the service gets "permission denied".
3. If the V file breaks running work until its R file is there, write `-- Apply R<number> straight after this file` in it.
4. Prefer adding. Do not drop or rename a column that the running program still reads: programs can go back, the database does not.
5. For `clinical-core`, add the file's checksum to `registers/migration-sha256-lock.json`.
6. Run, and commit the changed list:

```bash
python tools/check_duplicate_migration_versions.py
python tools/check_migration_order.py --working-tree
python tools/check_module_boundaries.py
bash deploy/release/release-files.sh write
```

The complete steps are in [how to change something](../spec/10-how-to-change.md), the design in [architecture](../spec/01-architecture.md), section 3.

## 6. How events travel between services

A service never writes in another service's tables. It leaves an event in its **outbox**, saved together with the change.

```text
change + audit line + event   one transaction
        -> relay reads the outbox
        -> sends it to the other service, with the event's own number
        -> receiver does the work, or sees that number again and does nothing
        -> relay marks it sent; on failure it waits and tries again
```

- The table is `clinical_outbox`. Reading and marking: Java `events/ClinicalOutboxDispatcher.java` and `events/ClinicalOutboxRunner.java`.
- Laboratory messages: Java `laboratory/LabNotificationRelay.java` sends to `operations-core`, where `NotificationDeliveryService.java` delivers.
- An event can arrive **twice**. Every receiver must accept that without doing the work twice.
- An event that keeps failing is set aside, not deleted. The administrator sees it under **Delivery failures**.
- Billing learns of a new laboratory order in another way: `ChargeCaptureWorker.java` in `operations-core` reads a few permitted columns
  (`services/operations-core/db/source-authority/clinical__m19_capture.sql`).

Never put names, results or free text in an event when a number is enough. More: [architecture](../spec/01-architecture.md), section 6.

## 7. Run the tests of one part

Examples for the laboratory. Run them from the top folder.

| What | Command | Needs |
|---|---|---|
| Web rules | `node --test tests/m11_lab_web.test.mjs apps/web/lib/lab/settings.test.mjs` | Node |
| Contract against the code | `python -m unittest tests.test_m11_laboratory_contract` | Python |
| TypeScript | `npm run lint` | `npm ci` first |
| Java | in `services/clinical-core`: `mvn -B -ntp test -Dtest='Lab*'` | Java 25 and Maven |
| Everything that your change needs | `python tools/check.py` | Docker for Java |
| The whole check | `python tools/local_ci.py --only m11-laboratory-gated-ci` | Docker; one run at a time |

- Java tests that use the database are **skipped** without PostgreSQL and the values in `.github/workflows/m11-laboratory-gated-ci.yml`.
  Skipped is not passed: read the numbers at the end.
- `local_ci.py` tests committed files only. See [local checks](../quality/LOCAL_CI.md).
- A new test file must be named in a workflow. `python tests/test_every_test_wired.py` tells you if it is not.
- One patient's visit in a real browser: `tests/e2e_training_visit_browser.cjs`, run by `.github/workflows/training-visit-browser.yml`.
- `npm run dev` starts only the web app. Without the services most pages cannot show data.

What must be proven before "done": [quality and release](../spec/06-quality-and-release.md).

## 8. Change a screen safely

Practise with one sentence: `Every list prints on the hospital's letterhead` in `apps/web/components/print-lists/PrintListsHome.tsx`.

1. Pull `main` and make a branch. `git status` must be clean.
2. Look at the page as it is, and at its drawing in `docs/drawings`. The page must keep every field, button and print it has.
3. Search for the text: `git grep -n "Every list prints on"`. Look for tests that expect the old words.
4. Change English **and** French. Use the shared colours, icons and sizes of [the interface rules](../spec/03-ui.md).
5. If the page needs a new address of a service, change the contract, the service and the web gate too.
6. Run the tests of that part and `npm run lint`.
7. Look at it signed in, on a computer and at phone width, in both languages. Save, reload, and try with a job that must be refused.
8. Correct the module's page in `docs/spec/05-modules` (gaps, settings) and its feature in `registers/tracker.d`. Run `python tools/check.py`, then commit and open a pull request.

A failed read must say that it failed. It must never look like an empty list or a zero.

## 9. Release and go back

Principle: back up, rehearse on a copy, change one group of services after another, check sign-in after each. **Going back returns the programs, not the database.**

| Need | Read |
|---|---|
| How the release script works, and going back | [deploy/release/README.md](../../deploy/release/README.md) |
| Release and deploy, step by step | [RELEASE-AND-DEPLOY.md](../operations/RELEASE-AND-DEPLOY.md) |
| Daily running and failures | [RUNBOOK.md](../deployment-manager/operations/RUNBOOK.md) |
| A new hospital | [INSTALL-HOSPITAL.md](../deployment-manager/operations/INSTALL-HOSPITAL.md) |
| Backup and restore in hospital words | [backup, release and going back](../workflows/24-backup-release-and-going-back.md) |

## 10. The ten mistakes made most often here

From earlier handovers, the release notes and [how to change something](../spec/10-how-to-change.md). The order is not a count.

| # | Mistake | What you see | Do this |
|---|---|---|---|
| 1 | New `clinical-core` address connected in `ProductionCompositionRoot` only | 404 on a running installation | Connect it in `SyntheticTestCompositionRoot` too: running installations use that one |
| 2 | Address or filter missing in the web gate's list, or more rows asked than it allows | 404 or a refused page, while the service is fine | Change `proxy-policy.ts` and its test in the same change |
| 3 | A merged migration edited, a number used twice, an R file or checksum forgotten | The release stops, or "permission denied" | Follow section 5 every time |
| 4 | A right added in one list only, or not refreshed on existing installations | Short menus, refused buttons | Check every catalogue and the release's rights step |
| 5 | A failed read shown as empty or zero | Staff believe there is no work | Show loading, empty, refused and failed as four different states |
| 6 | A retry sent with a new command number | Two orders or two payments | One number for one intention, kept until there is an answer |
| 7 | A hospital choice written in the code, or Java and database with different rules | It works in one hospital and is refused in another | Make it a setting; the database reads the same value |
| 8 | Building what exists, or drawing a page anew | Two pages for one task, lost fields | Search the code and look at the drawing first. Extend |
| 9 | Several people in one folder, uncommitted work, `reset` or `stash` | Lost work, or the wrong commit released | One writer at a time; small commits; read `git status` |
| 10 | Services started in the wrong order, or wrong compose files | Nobody can sign in | Use the release script. Never the new issuer with the earlier `clinical-core`. Never `docker compose down -v` |

One habit is behind many of these: saying "done" when the code only compiled. Done means saved, reloaded, retried and refused for the wrong job.

## 11. Two weeks, day by day

About half of each day is reading, half is trying. Use only an installation for practice and invented patients. Write down what you cannot explain.

| Day | Learn | Do | You are ready when you can |
|---|---|---|---|
| 1 | [Product requirements](../PRD.md), AGENTS.md, section 1 here | Open ten folders and say what each holds | Say what Medicuria is and is not |
| 2 | [Study guide](STUDY-GUIDE.md), parts 1 to 5 | Follow one invented outpatient on the screens | Tell the visit in the hospital's words |
| 3 | Section 2, up to the database | Open all the files of the order | Draw the seven steps without looking |
| 4 | Section 2, back to the doctor; section 6 | Follow one event from the outbox to its receiver | Explain why a retry makes no second order |
| 5 | Section 3; [jobs and rights](../spec/07-jobs-and-rights.md) | Find one right in the catalogue, the menu and the Java code | Say why a hidden button is no protection |
| 6 | [Architecture](../spec/01-architecture.md), section 3; section 5 here | Read V091 and R091 line by line. Write a practice migration on a branch; do not merge it | Add a table without looking up the steps |
| 7 | [Configuration](../spec/04-configuration.md), section 4 | Follow one setting from register to page | Say where its default, value and check are |
| 8 | [Quality and release](../spec/06-quality-and-release.md), section 7 here | Run the laboratory tests. Break a rule on your branch, see a test fail, put it back | Tell failed, skipped and passed apart |
| 9 | [Interface](../spec/03-ui.md), section 8 | Change the practice sentence in both languages, up to a pull request | Make a small change alone |
| 10 | [Operations](../spec/09-operations.md), section 9 | Read how the [release script](../../deploy/release/README.md) works. Say aloud what each step protects | Explain going back, and what it does not return |

With days left over: read a second module from [the module table](../spec/05-modules/README.md) in the same way. Pharmacy is a good choice, because it
has its own service. Rehearse a restore on a copy with the person who holds the server; never try it first on a working hospital.

### Questions to end with

1. Which step makes sure that two clicks do not make two orders?
2. Someone types an address that is not in their menu. What stops them?
3. Why does a new table need two files?
4. A page is empty. How do you find out whether there is no data or a failed read?
5. The release failed after the migrations. What goes back, and what does not?

Answers: sections 2, 3, 5, 10 and 9.

## 12. Before you change real things

- Read [the goal](../GOAL.md), [what is not built and not proven](../spec/12-not-built-not-proven.md) and the [testing guide](TESTING-GUIDE.md).
- The repository is public. No passwords, keys, server addresses, patient data or staff names in code, commits or reports.
- Modules behind Issue #71 stay behind their two installation values. Never invent an authorisation reference.
- Money, messages to outside people and deleting hospital data need the clear yes of the person responsible.
- When a page and the code disagree, the code shows what happens today. Then correct the page.

---

*Medicuria is developed by Opes Health Systems. Lead developer: Jude Nshome, CEO. © 2026 Opes Health Systems.*
