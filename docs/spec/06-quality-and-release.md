# Quality and release: what "done" means

This is the only definition of done. The order of work, the timeline and the checklist before the first patient are in [the goal](../GOAL.md).

**Done is confirmed by a person who used it.** A merge, a green check on GitHub, a page that opens or a sentence of an agent never confirms it, and none of them is a clinical, legal or production approval.

## 1. One change is ready for staff when

- [ ] It was tried signed in, in a browser, with the real service and PostgreSQL
- [ ] What was saved is still there after a reload, and its audit record exists
- [ ] A second try after a lost answer makes no duplicate
- [ ] The wrong job and the wrong facility are refused by the service
- [ ] The next department sees it in its queue
- [ ] It works in English and French, at desktop and phone width, and with the keyboard; screenshots are kept
- [ ] Each hospital choice in it is a setting with a default
- [ ] The contract and the module page say the same as the code
- [ ] It is merged, on the demo and live, after a backup, and sign-in was checked
- [ ] Its proof is recorded in the tracker

The report names the commit, the changed pages and endpoints, the test results, what did not apply, and what is not proven.

## 2. The state of a feature

The state of each feature is in [TRACKER.md](TRACKER.md). `tools/tracker.py` makes that page from `registers/tracker.d/` ([how it works](../../registers/tracker.d/README.md)) and from the code. **A level is worked out, never typed**, and it falls back by itself when the code changes after the proof.

- **NOT BUILT**: nothing is there yet.
- **PARTIAL**: built, but something a user needs is missing.
- **BUILT**: every file and page exists, and nothing is left.
- **TESTED**: an automatic test covers it and passed.
- **SEEN**: used by hand in a browser, in English and French, and a wrong job was refused.
- **ACCEPTED**: a member of the hospital's staff did the work with it. Only the hospital gives this level, and only this level is "done".

## 3. The first day at a hospital

A supervised start with paper beside it, not "production ready". It may begin when:

- every line marked "Yes" in [the goal, section 7](../GOAL.md) is done by the person named there. A place with an open line begins on paper;
- the database started empty: no demo patients, demo accounts or demo sign-in;
- the owner has decided to start, and the hospital has decided to treat patients with it;
- a developer can be reached all day.

The next place opens when the one before has worked for a full day.

## 4. The platform is production ready when

Every line is confirmed in writing, with name and date. **All lines are targets. None is shown yet** ([not built, not proven](12-not-built-not-proven.md)).

| Condition | How it is shown | Who confirms |
|---|---|---|
| **Function.** Every feature the hospital uses is ACCEPTED, and was used for a full week without paper beside it. No open fault stops work or misleads staff | One week of real work; the list of faults | Head of each department |
| **Patient safety.** Every hazard in section 6 has a severity, an owner and a tested control. Danger limits and medicine rules are in force. The Issue #71 review is done for the modules in use | Signed hazard log; a trial alert reaches the person on duty and is answered | Medical director, with the independent clinical reviewer |
| **Security and privacy.** An independent test left no serious finding open. Rights were compared with each person's job. The privacy notice and keeping periods are decided | Test report (kept private); signed list of accounts; signed notice | IT manager, privacy officer |
| **Data.** A nightly backup is restored on another machine and nothing in it is lost: patients, payments, documents, keys and audit records agree. Work after the backup is entered again from paper. The time needed is accepted | Restore with a comparison of counts and samples, repeated every three months | IT manager; finance for the payments |
| **Speed.** With 50 people working at once, 95 of 100 requests are answered within 1 second for a full working day, then no stop in 72 hours | Measured on the hospital's own server and network | IT manager |
| **Going back.** The version before is running again within 30 minutes, and nothing typed is lost | Done once after a finished release, on the hospital's kind of server | IT manager |
| **Support.** Someone answers at every hour the hospital works. A fault that stops work gets an answer within 30 minutes. Staff know the paper way | Signed support agreement; one practice of "the system is down" | Hospital director |
| **Training.** Each user did the main work of the job alone. Each department has one person who helps the others | Signed list for each department | Head of each department, human resources |
| **Printed papers.** Every paper in use prints on the hospital's printers with the right name, seal and amounts | A signed sample of each | Head of the department; finance for receipts |
| **Both languages.** A native speaker has read the French; a clinician has read the clinical words | The [review list](../certification/FRENCH_REVIEW_QUEUE.json) with nothing left open for the pages in use | The two readers |
| **Responsible people.** Named, with a deputy: director, medical director, IT, finance, pharmacy, laboratory, nursing, human resources, privacy | Signed list, kept by the hospital, not in this public folder | Hospital director |

The numbers (50 people, 1 second, 72 hours, 30 minutes, three months) are proposed defaults. Each hospital confirms or changes them before the test, by its size.

**The decision:** when all lines are confirmed, the hospital director and the medical director sign.

## 5. Issue #71: the clinical review

Fourteen modules wait for an **independent review** of their program and clinical content. **It is outstanding for all fourteen.**

Allergies (M07), prescribing (M08), giving medicines (M09), nursing (M10), laboratory (M11), imaging (M12), pharmacy (M13), theatre (M14), blood bank (M15), specialty clinics (M17), patient portal (M18), billing (M19), insurance (M20), devices (M36).

- Two installation values open a module: `MEDICURIA_<M>_ENABLED` and `MEDICURIA_<M>_AUTHORIZATION_REF`. Without them it answers "not authorized". In the web app, M15, M18, M19 and M36 are open unless switched off.
- The owner decided on 19 December 2026 that all modules run. That is not the review and does not replace it.
- Developers and agents never invent a reference and never switch a gate.

## 6. Hazards

These stay in force. Severity, likelihood and the risk that may remain are still empty in the [hazard log](../certification/HAZARD_LOG.md). Only the hospital's clinical safety lead fills them in.

| Hazard | Main control in the design |
|---|---|
| Wrong patient or action | Identity and wristband checks; merges are reviewed |
| Old allergy or order used | The safety version is checked before a medicine is released |
| Dose, dispensing or payment recorded twice | One fixed number for each action, also when it is sent again |
| Wrong unit, dose or rule | Approved clinical content with versions; units are checked |
| Critical result missed | A named receiver, and the next person when nobody answers |
| Offline records that disagree | One owner at a time; conflicts go to a list for a person |
| Data seen by the wrong person | Rights, consent and hospital are checked on the server |
| Records lost or damaged after a restore | Separate backup; counts are compared |
| Too many alerts, or a waiting action not seen | One design for critical alerts; waiting is shown |
| Outside messages sent twice after a restore | Sending stays stopped until the records are compared |

## 7. The project is finished when

- the first hospital has confirmed every line of section 4 and signed;
- every feature is ACCEPTED, or the hospital has written that it does not use it;
- somebody who did not write the program installed it on an empty server with the instructions alone, and set it up for another hospital by settings, without a change of code;
- the hospital's own IT person made a release, went back and restored a backup without the developers;
- "Not built" in [this list](12-not-built-not-proven.md) is empty, or the owner has written that the rest is not wanted.

After that there is only maintenance: repairs, security updates, and what the owner orders. **Target: none of these is reached.**

## 8. Automatic checks

They find mistakes early and confirm nothing in sections 3, 4 or 7. These kinds matter:

| Kind | What it protects |
|---|---|
| Fast checks for every pull request (`release-gate`) | Migration numbers, merged migrations unchanged, module boundaries, no hospital value in code, settings list, menus, TypeScript |
| Service tests with a real PostgreSQL | Rules, rights, hospital separation (row-level security), no duplicates, audit records |
| Sign-in, consent and medicine safety | Who gets in, who may see, what may be given |
| Contract against service; French against English | Page and service agree; no text is missing in one language |
| Real pages in a browser | Above all the whole visit, from reception to result and medicine (`training-visit-browser`); also printed papers and accessibility |
| Backup and restore (`server-restore-rehearsal`) | A server with invented patients is deleted, restored and compared |
| Libraries and images (`publish-images`) | Known security faults are reported; each merged version is built once |

- **The checks on GitHub do not run at present.** `python tools/check.py` runs what a change needs, and `python tools/local_ci.py` runs the same jobs on your own computer, one at a time: [LOCAL_CI.md](../quality/LOCAL_CI.md).
- Only a version whose checks passed goes to the demo or live. A red check is read: repair the program, or repair a check that is out of date and say why. Never switch it off to get through.
- Release and going back: [operations](09-operations.md).

## 9. Load test (k6)

It measures whether a test stack carries a hospital's working day: people sign in, open the page of their desk and leave it open, so that it reads its lists again by itself. The scripts stand in `deploy/synthetic/load/k6`. They refuse every address except localhost, 127.0.0.1, medicuria.hospital or one host named in `LOAD_TEST_STACK_HOST`; an address of medicuria.com is always refused. Never run them against a hospital that is working.

In PowerShell, with the demo running and nothing else heavy on the machine (the image is k6 2.4.0):

```powershell
docker run --rm --memory 1g --add-host medicuria.hospital:host-gateway --add-host oidc-synthetic.test:host-gateway -v D:/Medicuria/deploy/synthetic/load/k6:/k6:ro grafana/k6@sha256:3d8e5c7f1d53ec59408c2ffbd9943602a0985ffcbd4a2430ec00f3ffca89796e run -e SCENARIO=smoke /k6/reads.js
```

| `SCENARIO` | People signed in | Time |
|---|---|---|
| `smoke` | 1, at each of the nine desks in turn | a few minutes at most |
| `normal` | 60 | 2 minutes to sign in, then 20 |
| `busy` | 90 | 3, then 20 |
| `peak` | 120 | 4, then 10 |
| `soak` | 60 | 2, then 60 |

- `-e HOLD=60m` changes the second time. Start with `smoke`, and go on only when it is clean.
- Sign-in uses the demo's job buttons. `-e SIGNIN=staff -e ACCOUNTS_FILE=...` uses staff numbers and PINs of a test stack instead, from a file kept outside the repository (its form is written in `session.js`).
- Writes are a separate script and stay in the database: replace the end by `run -e WRITE=TEST /k6/writes.js`. It registers three patients named TEST, each with an arrival, a visit and a laboratory order; `USERS` and `ROUNDS` ask for more.

**Reading the result.** The run fails when one line under "thresholds" is marked with a cross. `page_ms` and `list_ms`: 95 of 100 answers within 1 second, for everybody, for each desk and for each address, so the slow one is named. `signin_ms`: within 2 seconds. `errors` and `signin_failed`: below 0.5 percent. `refused` counts lists which that job may not read or which are switched off; they are not in the times, so a high number means that the test measured too little. An address with no answers shows 0: that is "not measured", not "fast".

**What it does not show.** Drawing the page in the browser, the hospital's own server and network, and 58,000 patients when the demo holds fewer: write the number of patients beside every result. With the buttons, 120 people share 30 accounts, and lists remembered for each person look faster than they are. k6 on the same machine as the demo takes power away from it.

After a change to the scripts or to a desk's page: `node --test deploy/synthetic/load/k6/guard.test.mjs`. It needs no k6 and no stack, and fails when an address is no longer in the web app's code.
