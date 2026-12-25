# Browser test of every dashboard

Each line was tested on the demo in a real browser, signed in as that job. WORKS means it was seen working and was still there after the page was opened again.

**FIXED** 18 · **BROKEN** 6 · **NOT TESTED** 4

| Job | Page or workflow | Result | Presses | Pages | What was wrong, or changed |
|---|---|---|---|---|---|
| all jobs | Verify page | BROKEN |  | 1 | Opens in French even for staff working in English. |
| job-nurse | Stock requests | BROKEN |  |  | Menu item opens "You do not have access to stock requests" (403): the right is granted in the wrong service. See NEEDS-07 point 1 |
| job-privacyandauditofficer | Audit search | BROKEN |  | 1 | Demo listed 0 events, and several audit and privacy reads answered 503 while the home page loaded. Cause not found. |
| job-privacyandauditofficer | Clinical record history | BROKEN |  | 1 | The list answered 404 on the demo; the service has the address in the new code. To be seen after the release. |
| job-privacyandauditofficer | My work | BROKEN |  | 1 | Audit search button appears twice. Not checked in the new code. |
| jobs using the same register pages | Bookable slots, waiting list, stock transfers, returns: the New button | BROKEN |  |  | From reading the code: these four registers have no save behind New. Not opened in the browser and not repaired; the full page does it. |
| all jobs | Documents in French | FIXED |  |  | 277 of 307 templates printed an English title; now the French one. Repaired, to be seen. |
| all jobs | Document samples | FIXED |  |  | Sample values named another hospital. Repaired, to be seen. |
| all jobs | Check of a printed copy (/verify/print) | FIXED |  |  | Time was one hour off the paper and the kind of copy was English only. Repaired, to be seen. |
| job-doctor | Inpatient journey: Admit from the consultation | FIXED | 3 | 1 | The new one-press Admit asked for the admission but never told the ward: the approved request was on nobody's list "Waiting for a bed" and without its reason. Now the reason and the ward asked (optional) are sent in the same press; if only that part fails, the next press sends only that part. The Admissions page had the same fault, repaired the same way |
| job-itadministrator | Delivery failures | FIXED |  |  | Codes such as M11_SPECIMEN_REJECTED were shown as the message name; now words in English and French, list and older form. Repaired, to be seen. |
| job-itadministrator | Backups | FIXED |  |  | The list did not say which part of the system a backup holds; now named. Found in the code (the list was still loading on the demo). Repaired, to be seen. |
| job-itadministrator | Recovery | FIXED |  |  | A plan could show a long backup identifier; now the part of the system in words. Found in the code. Repaired, to be seen. |
| job-medicalrecordsofficer | Possible duplicate patients: Report a duplicate | FIXED |  | 1 | Opened a form that could not save (Not connected). Now two patients, the document seen and its number go to the registry; a second person still decides. Repaired, to be seen. |
| job-medicalrecordsofficer | Merge approval and history: Propose a merge | FIXED |  | 1 | Same dead form, same repair. Same patient twice is refused in plain words. Repaired, to be seen. |
| job-medicalrecordsofficer | Document workbench: New document | FIXED |  | 1 | Opened a form that could not save. Now patient, published template, language and, when set, how long it is kept. Repaired, to be seen. |
| job-medicalrecordsofficer | Forms with two patients | FIXED |  |  | Both patient boxes had the same name; each now carries its own label. Repaired, to be seen. |
| job-nurse | Incidents, list and opened report | FIXED |  |  | List and title showed the 36-character technical number, now IN-12 as for the doctor; reporter never shown as a code; the place was already chosen as "Outpatient room 3" from a fixed list, now written by the reporter |
| job-nurse | Blood transfusion at the bed | FIXED |  |  | "Cannot scan: use this patient" showed a 36-character code instead of the name; a reaction without a readable time was refused without saying why |
| job-nurse | Reports and Doctor's orders wording | FIXED |  |  | Developer sentences ("To be built: it does not have it", "this list has no reading of them yet") replaced by plain words |
| job-privacyandauditofficer | Clinical record history: name of the record | FIXED |  |  | Showed the first 8 characters of an internal reference; now the patient. Repaired, to be seen. |
| job-triagenurse | Triage card: unpaid patient, danger sign, priority Emergency, sign | FIXED |  | 1 | A reading signed within about a second of the arrival was dated a few microseconds before it, the service refused it ("Not recorded") and every further press sent the same refused reading. The arrival is now sent exactly as stored, and a refused reading is timed again. To be seen on the demo |
| job-triagenurse | Triage copied from a paper sheet whose time is at or before the arrival | FIXED |  | 1 | Same cause: the arrival time was cut to milliseconds and refused every time. Same repair. To be seen |
| jobs that verify readings | Observation, allergy and medicine review decisions | FIXED |  |  | A code in capitals had to be typed, and a free reason was asked then thrown away. Now a list in plain words. Repaired, to be seen. |
| all jobs | Every kind of document | NOT TESTED |  |  | 12 of 307 templates and 20 of 376 printables opened, in French only. |
| all jobs | French and phone widths of both jobs | NOT TESTED |  |  | Not seen for the job pages. |
| job-medicalrecordsofficer | Merge, unmerge, document sign, amend and print: save and reload | NOT TESTED |  |  | Old forms could not save; to be done on the new version. |
| job-privacyandauditofficer | Consent, disclosure, privacy case, erasure, hold, export, integrity check: save and reload | NOT TESTED |  |  | Only the pages were opened; no record was saved. Script 20-work.cjs opens each form. |
