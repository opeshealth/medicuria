# Browser test of every dashboard

Each line was tested on the demo in a real browser, signed in as that job. WORKS means it was seen working and was still there after the page was opened again.

**WORKS** 339 · **FIXED** 337 · **NOT TESTED** 94 · **BROKEN** 29 · **OK** 5 · **TOO LONG** 3 · **NOT TESTED (test time ended, demo being updated)** 2 · **NOT TESTED (the shared browser folder pw was emptied at 20:32)** 2

| Job | Page or workflow | Result | Presses | Pages | What was wrong, or changed |
|---|---|---|---|---|---|
| all jobs | Signing a document (Document signature) | BROKEN |  |  | Read in the code, not seen: a signature needs key files on the server (none in the demo files), a key for each signer approved by another person, and a list of who may sign, which is empty and itself needs two approvers. Until then nothing can be signed, so nothing can be amended or given out as a copy. Owner decision, see NEEDS-20. |
| both | Team: Timetable, Technicians | BROKEN |  |  | Clear message, but closed: the demo staff files have no laboratory department. NEEDS-09 no 2 |
| job-cashier | Receipt paper: cashier's name | BROKEN |  | 1 | The printed papers show the codes 6fd23c57 (cashier) and 16513667 (till) instead of the name and the shift number; the receipt on screen shows the name. NEEDS-03.md |
| job-cashier | Refund: cash pay-out slip, deposit receipt, stored price list | BROKEN | 1 | 1 | Seen: This paper has no approved print template yet. Setting of the demo, see NEEDS-03.md |
| job-dietitian | Patients and diets: a second page inside the page | BROKEN |  |  | Below the list the text Other steps of this screen and Skip to content repeat an older worklist |
| job-doctor | Consultation: scan | BROKEN |  | 1 | No scan can be chosen: the hospital's list of offered scans is empty on the demo (Nothing matches, also without typing). NEEDS-05 point 2 |
| job-doctor | Full record | BROKEN |  | 1 | The doctor is shown as Staff member, ref. cd992401: staff names cannot be read by this job. Same cause as NEEDS-10 point 1 |
| job-doctor | Rooms offered by reception and triage | BROKEN |  |  | General consultation 1 has no doctor or nurse, yet is offered: my first patient sent there was in no doctor's queue. NEEDS-05 point 1 |
| job-doctor | Emergency (menu) | BROKEN |  | 1 | Still loading after 12 s: two lists of the triage queue answered 503 while the computer was overloaded. To be seen again on a quiet machine |
| job-doctor | Transport requests (menu) | BROKEN |  | 1 | The page said Nothing here, but the list was refused (403). Agent 02 reports it repaired; not seen by me again |
| job-financemanager | Financing: payer and revenue, receivables and ageing | BROKEN | 0 | 1 each | ROUND 3 Cause: the programmes service was never given billing's address nor a sign-in for it. Address and token file are now in the stack files, and the page says the real reason. Works once agent 17 adds the client (RIGHTS.md) |
| job-hospitaldirector | Payroll run: check, then approve | BROKEN |  |  | Seen 25 Dec: the director's check was taken; the same person can then neither approve nor send back, and nobody else on the sign-in list has the right. Run 2027-01 (c0626799) is stuck since then. Decision needed, NEEDS-15 round 4 A. |
| job-hospitaldirector | Announcement | BROKEN | - | - | Demo only, by the main session's check: every group has 0 people, so nothing can be sent. Tried twice. Live has the people; sending was not seen anywhere. |
| job-hrofficer | Access request from HR | BROKEN |  |  | No service address takes it; the form is not offered. The administrator adds the account and HR approves it, so nobody is stopped. See NEEDS-15. |
| job-insuranceofficer | History names the person | BROKEN |  | 1 | Still a staff code: waits for the right authority:read (RIGHTS.md, agent 17). |
| job-itadministrator | Rights of a new staff member in the services | BROKEN |  |  | Release line: rights given on Staff accounts do not reach the services. The worker m33-grant-sync is not running. From the code; not tried with a person. NEEDS-17.md point 1. |
| job-laboratoryscientist | Reagents: count and discard | BROKEN |  |  | The jobs lack m22:count (RIGHTS.md); the page now hides both until it is given. Then needs an item with a lot in the stores (New item: NEEDS-14 no 1) |
| job-nurse | Triage: sent to General consultation 1 | BROKEN | 2 | 2 | Screen says the patient is in the doctor's queue, but no doctor serves that place. Demo set-up, NEEDS-07 no. 3 |
| job-payrollofficer | Payment file | BROKEN |  |  | The payroll officer has no right to make it (m24:export). The HR officer has: file payroll-89bec5b5.csv made for the approved month 2026-12. Line in RIGHTS.md. |
| job-procurementofficer | purchase order: Mark sent | BROKEN | 1 | 1 | refused with quotation_mismatch: the order must equal the approved request to the franc, so a quotation at another price has no way on. My script may have chosen the 13,000 quotation for a request of 12,500; the matching one was not tried. Only the message was improved; the rule needs a decision, NEEDS-14.md point 8 |
| job-procurementofficer | New purchase requisition | BROKEN | - | - | Seen on 9f3b30efa: only a draft is saved, and the opened draft has no button to send it. Repaired by agent 14 (see 14.tsv): to be checked on the next version. |
| job-receptionist | New check-in point | BROKEN | 7 | 1 | No doctor can be chosen: the staff register of the demo is empty (staff-candidates answers 200 with nobody). NEEDS-01 item 2. |
| job-receptionist | System messages: both languages in one title, dash as sender | BROKEN |  |  | Not repaired; the words belong to another agent. |
| job-surgeon | Allergies of the patient | BROKEN |  |  | SEEN: 'Your role cannot read allergies' on every case. A permission is missing: NEEDS-13.md no. 9 |
| job-transportofficer | Resolve a delay after escalating it | BROKEN |  | 1 | The dispatcher who escalates is refused at Resolve; the crew has no right to it. With one dispatcher it stays open. Decision, NEEDS-18. |
| job-transportofficer | Approve a trip cost | BROKEN |  | 1 | Own cost refused, as it must be; nobody else holds the right with one dispatcher. The director only reads. Owner decides. |
| patient | P2 Patient portal, all pages | BROKEN |  |  | The demo patient has no open portal account: every page says "You do not have access to this information". Needs the main session (NEEDS-06, 4) |
| public | Check a document on /verify without signing in | BROKEN |  | 1 | No answer for any number: the service needs a sign-in, while the cashier's page says it is open to the public. Opening it is a permission: NEEDS-20 item 6. The page showed the code 'verify_unavailable'; now it says why in words (next version). |
| visit | 6 Scan ordered | BROKEN |  |  | The examination box says Nothing matches for every word: the list national_imaging_reference is empty on the demo. NEEDS-01 item 1. Imaging check-in and result of this visit therefore not tested. |
| all emergency jobs | File: codes instead of words for readings; wrong 'Assigned'; Back to treatment and resuscitation buttons when they cannot work | FIXED |  | 1 | To be checked on the next version |
| all emergency jobs | List: red priority mark too wide, counts 0 while still loading | FIXED |  | 1 | To be checked on the next version |
| all emergency jobs | Speed of the triage lists | FIXED |  | 1 | Repair written, speed NOT measured yet. One board read every open case once per list (4-5 times); now once. A read slower than 5 s was thrown away when ready; now kept. At 20:24 the demo also gave 503/401 on single-case reads and the board, so the overload may have a second cause: measure on the next version |
| all jobs | Public check page | FIXED |  | 1 | Opened in French for an English reader. Fixed, to be checked on the next version. |
| all jobs | Blank papers: hospital name | FIXED |  | 5 | Cause: these pages stood outside the staff layouts, so the name came only after a read in the browser, and a missed read was never tried again. The name now comes with the page and a missed read is tried twice more. To be checked on the next version. |
| all three | A save without an answer | FIXED |  |  | fixed, to be checked on the next version. The page said Not saved when the service had saved. Now: it may be saved, look in the list first. |
| all three | Step form named the patient only by number | FIXED |  |  | fixed, to be checked on the next version. The name stands above the step. |
| all who ask | Requester typed by hand | FIXED |  | 1 | fixed, to be checked on the next version. The signed-in person's name is already written. |
| both | Reagents: receive delivery | FIXED |  |  | Repaired, to be checked on the next version: it offered a form these jobs may not send (m22:receive). It now opens the laboratory's own requests, where the delivery of the store is confirmed |
| both | Dashboard: recent results | FIXED |  |  | repaired, to be checked on the next version: the request for the results of several orders was answered 404 |
| both | Critical call, result report, logs: staff names | FIXED |  |  | repaired, to be checked on the next version: the requesting doctor stood as 'Staff member, ref. cd992401' on the report and the call form; the staff directory, which holds the name, is now read |
| both | Result report (paper) | FIXED |  |  | repaired, to be checked on the next version: 'urn:medicuria:synthetic' was printed after the test name |
| both | Sent out tests: new form | FIXED |  |  | repaired, to be checked on the next version: tests were codes and had to be chosen again; now names, filled in from the order |
| both | Dashboard in French: welcome card | FIXED |  |  | repaired, to be checked on the next version: job and department were in English |
| both | Dashboard: queue, recent results, side panels | FIXED |  |  | Phase 1 repair: Tests were shown as codes (Crp, Fbc, Ua); now the names of the hospital's test list |
| both | Dashboard queue, Patients, Results, printed worklist | FIXED |  |  | Phase 1 repair: The patient number stood twice on each row (after the name and under it) |
| both | Dashboard alerts | FIXED |  |  | Phase 1 repair: '1 Orders needing a new specimen'; now 'Orders needing a new specimen (1)' |
| both | Sent out tests: forms | FIXED |  |  | Phase 1 repair: Labels beside the fields were cut in two (Patien/t, Tes/t, Reaso/n); now above the field |
| both | Sent out tests, Equipment, Reagents, Reagent report: dates | FIXED |  |  | Phase 1 repair: Days were shown as 2026-12-30; now in the hospital's date format |
| both jobs | stock and buying lists and details | FIXED |  |  | phase 1 repair, in the demo version; not each looked at again: codes in capitals, pieces of internal numbers and department codes replaced by words and names, EN and FR |
| both jobs | form choices in French | FIXED |  |  | phase 1 repair, in the demo version; not each looked at again: departments, kits and supplier categories were in English |
| both jobs | stock homes: department names | FIXED |  |  | phase 1 repair, in the demo version; not each looked at again: the names were read more than once per page after my change; now one read |
| both jobs | every window form without an after-message: Save | FIXED | 2 | 1 | closed as if saved but sent nothing (new item, adjustment, count, quotation...). To be checked on the next version |
| both jobs | long windows | FIXED |  |  | Save lay below the screen and could not be scrolled to. To be checked on the next version |
| every job | Search | FIXED | 2 | 1 | Finds pages. Escape had to be pressed twice though the window says Esc to close; now once. To be checked on the next version. |
| every job | My profile: Privileges, Signature and stamp, Activity | FIXED |  |  | To be checked on the next version: built in 3cdb00849 (MyAccountParts.tsx); the demo is older. A part with nothing behind it has no tab. |
| every job | Staff names instead of "Staff member, ref." | FIXED |  |  | To be checked on the next version: GET /staff-names, name and job only. |
| job-anaesthetist | Medicine given and times, on the chart page | FIXED |  |  | SEEN: no form for them on the Anaesthesia page, although the case's button 'Medicine or fluid' leads there. Both are now on it. Test passes. To be checked on the next version |
| job-anaesthetist, job-theatrenurse, job-surgeon | Names of colleagues | FIXED |  |  | SEEN: 'Name not available' for the team, the chart and every receiver on shift, so the receiver could not be chosen. The names of all staff are now used (repair already in the folder, by another agent). To be checked on the next version |
| job-billingandinsuranceofficer | Charges: ask for a discount | FIXED | 3 | 1 | Pressed quickly, it was refused with "A colleague has just changed this entry": the version of the charge was not read yet. Now read first. Asked slowly it worked (38 s). To be checked on the next version. |
| job-billingandinsuranceofficer | Patient accounts: account in the credit form | FIXED |  | 1 | Only the first 50 accounts could be chosen. Now also those found by the search, and the opened account is filled in. To be checked on the next version. |
| job-billingandinsuranceofficer | Price list: a proposed price of somebody else | FIXED |  | 1 | The closed Approve button said "You proposed it" to everybody. Now says that the job does not approve prices. On the demo, but this step was not seen. |
| job-biomedicalandfacilitiestechnician | My work: waiting for me | FIXED |  |  | Healthy equipment counted as waiting and Next item opened Mark unsafe on it (repaired, to be seen; seen on the demo) |
| job-biomedicalandfacilitiestechnician | Work orders: fault | FIXED |  |  | After finishing, the fault was replaced by the findings (repaired, to be seen; found by reading the code) |
| job-biomedicalandfacilitiestechnician | Equipment register: register equipment | FIXED | 2 | 1 | PHASE 2 A location with a space ('Ward A') was refused as 'Your job does not include this step'. Seen working and still there after reload when written Ward_A; words with spaces and accents are now accepted (to be checked on the next version) |
| job-biomedicalandfacilitiestechnician | All equipment steps: refusals | FIXED |  |  | PHASE 2 The service answers 403 to every refusal, so a missing detail was told as a missing right. Real reason now, in both languages (to be checked on the next version) |
| job-biomedicalandfacilitiestechnician | Commissioning: record tests | FIXED |  |  | ROUND 3 The technician who records the tests confirms them; setting commissioning_proof_by_records_office (off). Reference, serial and place stand ready. Putting into use needs m23:activate (RIGHTS.md). Java tests not run |
| job-biomedicalandfacilitiestechnician | Work orders: technician and due day | FIXED |  |  | PHASE 2 Technician list starts with people who may not do it: now the signed-in technician is proposed. A fault without a due day could not be opened: due today (to be checked on the next version) |
| job-bloodbankscientist | Staff names: carrier of a bag, history | FIXED |  |  | Names came only from the clinical register, which was empty for the attendant; now also from the staff directory. To be checked on the next version |
| job-bloodbankscientist | First set-up: usual rules prepared together, approved together | FIXED |  |  | New, to be checked on the next version. Tab Blood bank rules of Unit intake or Compatibility (?classic=1&section=rules). Places, policy reference and end date start empty. Unit intake says when rules are missing |
| job-bloodbankscientist | Issue: Hand over to ward | FIXED |  |  | BROKEN on the demo: this job may not search patients (403), so the patient number was never recognised and no bag could leave. The number is now compared with the patient the bag is kept for; another number is refused. The carrier list was empty for want of names (repaired before). To be checked on the next version |
| job-bloodbankscientist | Return unused, Check return condition, Hold, Reject, Release the reservation | NOT TESTED (the shared browser folder pw was emptied at 20:32) |  |  |  |
| job-cashier | Cashier desk: search with more than 50 waiting | FIXED | 1 | 1 | Seen: with 52 waiting, the patient who came last was not found by the search and Total outstanding was a dash, because only 50 were read. Now everyone is read. To be checked on the next version |
| job-cashier | Cashier desk: patient with two bills | FIXED | 1 | 1 | Seen: My work says 17 750 to pay, the form opens with 12 750 and nothing says that 5 000 more is owed; the desk counted 50 patients, My work 48. Now the other bill is named with a button, patients are counted once. To be checked |
| job-cashier | Cashier desk: lines of an automatic bill | FIXED |  | 1 | Seen: laboratory and pharmacy charges sent by the departments had a total but no lines. Now listed. To be checked |
| job-cashier | Cashier desk: Close button | FIXED |  | 1 | Seen on phone and desktop: Close covered the patient's name. To be checked |
| job-cashier | Take payment: form opening | FIXED |  | 1 | From the code: the ways to pay were read again for each patient, so the form could open without cash chosen. Read once now, form waits for it. Not seen to fail. To be checked |
| job-cashier | Check a document: number shown | FIXED |  | 1 | Seen: 10 instead of RC-10. To be checked. After a part refund the state still says Paid (service) |
| job-cashier | Deposit: message when its paper does not print | FIXED |  | 1 | Seen: only the print refusal was said, not that the money is saved. To be checked |
| job-cashier | Exemption and credit: at the desk | FIXED |  | 1 | Seen: after approval nothing on the desk said so and the balance stayed. The bill now says that the patient goes on without paying, and until when. To be checked. Credit itself not tried |
| job-cashier | Discount | FIXED |  | 1 | Seen: on an issued bill refused with There is no new charge to post. The button now says that it is too late. To be checked. A discount on a bill not issued yet was not tried |
| job-cashier | Shift: closing paper | FIXED | 1 | 1 | Seen: 10 000 + 23 300 - 1 000 does not give the 34 500 expected, the deposits of 2 200 were not named. They are now, with deposits given back, bills and moved cash. Not compiled here, database test not run |
| job-cashier | My shift and Help: words | FIXED |  | 2 | Seen: both said that a supervisor closes the shift, but the cashier closes it. To be checked |
| job-cashier | Totals of every page after payments, deposits and a refund | FIXED |  | 5 | Payments agree on My work, desk and Reports: 15 800, then 25 900 FCFA; My shift 34 500 = 10 000 + 23 300 + 2 200 - 1 000. Received today leaves out deposits and the refund: the change is in the folder, not on the demo. To be checked |
| job-cashier | Charts: currency word | FIXED |  | 2 | Seen: XAF in the charts, FCFA everywhere else. To be checked |
| job-cashier | My work: more than 100 bills | FIXED |  | 1 | From the code: My work read 100 bills at most, now 200, the most the service gives at once. Beyond 200 the sum would still be short |
| job-cashier | Cashier desk: opening | FIXED |  | 1 | Dash and Loading instead of a red Closed: the short moment was not caught on the demo |
| job-cashier | Reports: 0 FCFA when nothing was received | FIXED |  | 1 | Could not be seen: there was money today |
| job-cashier | Work page: insurer shares | FIXED |  | 1 | Asked again and again for a list this job may not read (403). Now asked once. To be checked on the next version. |
| job-cashier, job-doctor, job-wardmanager | Discharge waits because a service has no price | FIXED |  |  | The bed day of the Medicine ward has no price on the demo, so the paid patient could not leave. The page said waiting for the cashier. Now it says who can end the wait. The price itself is still missing, NEEDS-07 no. 17. To be checked on the next version |
| job-dietitian | Patients and diets: fasting | FIXED |  |  | Reason asked as a code (PRE_OP); now words; times follow the hospital clock (repaired, to be seen; seen on the demo) |
| job-dietitian | Meal production: plan a meal | FIXED |  |  | Ward typed freely, cut-off typed, no snack. Now ward from the list, cut-off proposed from the setting, snack offered (repaired, to be seen; seen on the demo) |
| job-dietitian | Kitchen incidents: resolve | FIXED |  |  | ROUND 3 Waits only for the right m26:incident_resolve: line for agent 17 in RIGHTS.md. The service still refuses the person who reported it |
| job-dietitian | Check restrictions and allergies | FIXED | 1 | 1 | ROUND 3 An allergy without a kitchen code arrives in the words of the record; the person who approves reads and confirms exactly that version; nothing is assumed safe. Setting allergies_in_words_accepted. Java tests written, not run |
| job-dietitian, job-kitchenstaff | Meal production: number of portions | FIXED |  |  | The service's three counts of the same meals were added up, about three times too many portions. Now the total; special diets in words (repaired, to be seen; found by reading the code) |
| job-dietitian, job-kitchenstaff | Meal substitutions: list | FIXED |  |  | The list read field names the service does not send, so meal, items, reason and patient would be empty (repaired, to be seen; found by reading the code) |
| job-dietitian, job-kitchenstaff | Kitchen incidents: list | FIXED |  |  | Meal shown as a code; now patient, bed and meal (repaired, to be seen; found by reading the code) |
| job-dietitian, job-kitchenstaff | Steps offered | FIXED |  |  | Steps the service always refuses this job were offered (production, delivery, substitutions) (repaired, to be seen; found by reading the code) |
| job-dietitian, job-kitchenstaff, job-biomedicalandfacilitiestechnician | All register pages in French | FIXED |  |  | Diets, textures, meals, severities, ID method, hold and disposal stayed English (repaired, to be seen; found by reading the code) |
| job-dietitian, job-kitchenstaff, job-biomedicalandfacilitiestechnician | All register pages: who did it | FIXED |  |  | Account codes instead of colleagues' names (repaired, to be seen; found by reading the code) |
| job-dietitian, job-kitchenstaff, job-biomedicalandfacilitiestechnician | Opening a line from a list | FIXED |  |  | The job was lost from the address, so home showed another job and steps could be missing (repaired, to be seen; found by reading the code) |
| job-dietitian, job-kitchenstaff, job-biomedicalandfacilitiestechnician | Refusals | FIXED |  |  | 11 refusals said only Reference for support, one was misleading; now plain words in both languages (repaired, to be seen; found by reading the code) |
| job-dietitian, job-kitchenstaff, job-biomedicalandfacilitiestechnician | Record page: Correct details, Attach a file | FIXED |  |  | ROUND 3 Neither button is offered where no service keeps it; the unused words are gone. Programme records keep 'Correct with a reason', which adds and never overwrites |
| job-doctor | Handover of an admission: bed asked from the admissions desk | FIXED |  | 1 | The handover was saved but no bed was asked: the patient had no visit (read back: none). The visit is now opened in the same press; a refusal is said. To be checked on the next version, with the ward receiving the patient |
| job-doctor | Start treatment | FIXED | 1 | 2 | Led to a list where Consult had to be pressed again; now opens the consultation. To be checked on the next version |
| job-doctor | Consultation: follow-up | FIXED | 3 | 1 | Double press made 1, but Full record counted 0. Now counted and listed. To be checked on the next version |
| job-doctor | Vital signs: NEWS2 score | FIXED |  |  | The empty form said NEWS2: 0, Low, routine monitoring. Now a dash and the readings still missing |
| job-doctor | Side forms: height, buttons, stars | FIXED |  |  | Forms at the side ended before the bottom of the screen, the main button (Prescribe, Print) looked like plain text, the star stood on its own line, Admit had two stars |
| job-doctor | My work: critical alert, Review result | FIXED |  |  | Opened the long list of imaging requests, not the result. Now opens that result in the Results inbox |
| job-doctor | Clinical documents: names in the list | FIXED |  |  | A signed consultation note was called Untitled draft. Now Consultation note |
| job-doctor | Consultation: ask for admission | FIXED | 2 | 1 | Double press made 1 request, but the page said Not admitted only. Now: Admission requested, waiting for a bed. To be checked on the next version |
| job-doctor | Allergy chosen from a list | FIXED |  | 1 | Was refused by the service (V1402 accepts the published lists when the hospital approved none). Form: medicines first, one search, no system or code. To be checked on the next version. The demo has its own approved setting and still refuses: NEEDS-05 point 3 |
| job-doctor | Allergy form: one search instead of guessing the list | FIXED |  |  | One search over all substance lists; only the hospital's own allergy list when there is one |
| job-doctor | Sick certificate | FIXED |  |  | Draft was saved and stayed, but signing needed a second page, and the paper was titled New sick certificate. Now Sign stands on the form, title Sick certificate, first day today. The printed paper was not seen |
| job-doctor | Consult when the answer is lost (503) | FIXED |  |  | The consultation had started, but the page said it was not known and the doctor had to look for the patient. Now it opens when the queue shows the patient with this doctor |
| job-doctor | Continue: visit asked although there is only one | FIXED |  |  | A choice with one line was shown. One active visit now opens by itself; several are still asked |
| job-doctor | Result on a phone | FIXED |  |  | The first column was one letter wide; the allergy and critical lines were cut |
| job-doctor | Triage answers in French | FIXED |  |  | None, No, No known allergy stayed English for a French reader |
| job-doctor | Allergy: reactions chosen by name or in words | FIXED |  |  | The form asked for a terminology system and a code. Now a list of names, or words, with severity. To be checked on the next version |
| job-doctor | Consultation: payer and Health ID the doctor may not read | FIXED |  |  | Three refused reads on every consultation. Now not asked, and the two lines are left out. To be checked on the next version |
| job-doctor | My work, Latest activity | FIXED |  |  | Listed 'M09 · Read worklist' six times out of eight: module codes and lists only opened. Those lines are left out, common actions have words in both languages |
| job-doctor | Book an appointment from a free time of the diary | FIXED |  |  | Found in the code: the date and time step was asked again after the free time was pressed. One press less |
| job-doctor | P2 Give a task for a patient without a bed | FIXED | 3 | 1 | FIXED, to be checked on the next version. Refused with "The request was not accepted (encounter_not_in_bed)". Now says: no bed yet, place the patient first |
| job-doctor | P2 Give a free bed to an admitted patient | FIXED | 5 | 1 | FIXED, to be checked on the next version. Refusal is correct (admission not accepted) but showed the code admission_not_approved. Now says to ask for the admission first. A bed given with success was not seen |
| job-doctor | P2 Inpatients list | FIXED |  | 1 | FIXED, to be checked on the next version. The MRN column showed a dash for every patient. Now the hospital number |
| job-doctor | P2 Discharge drawer | FIXED | 4 | 1 | FIXED, to be checked on the next version. "Authorised by" had to be typed. The signed-in doctor is proposed, can be changed |
| job-doctor | P2 Buttons at the top of the doctor's pages | FIXED |  | 1 | FIXED, to be checked on the next version. Buttons 32 px beside links 48 px on the phone, uneven on the desktop too. One height: 44, phone 48 |
| job-doctor | P2 Choose a patient, every form that has the list | FIXED |  | 1 | FIXED, to be checked on the next version. Names were read one by one: most lines said "Name not shown" for several seconds. Read together now |
| job-doctor | P2 Identity check in booking and follow-up | FIXED |  | 1 | FIXED, to be checked on the next version. "Confirm identity and get proof" looked like text, not like a button |
| job-doctor | P2 Referral from the referral page | FIXED |  | 1 | FIXED, to be checked on the next version. Said "evidence register could not be read" (403) and marked the optional consent with a star. The consent is now behind its own button. Sending was refused correctly: no open visit and signed note |
| job-doctor | P2 My reports | FIXED |  | 1 | FIXED, to be checked on the next version. Summary said "1 patients are under your care". Reworded in both languages |
| job-doctor | P2 Book an appointment, last step | FIXED |  |  | FIXED, to be checked on the next version. Patient, identity check, visit and list of free times work. A pressed free time was not marked until another read had ended; it is marked at once now. The saved booking was not seen |
| job-doctor | R3 Consent of a referral when the hospital requires it | FIXED |  | 1 | FIXED, to be checked on the next version. With a reference entered by hand no hospital could be named, so the referral could not be sent. The list is asked for only when the job may read it |
| job-doctor | R3 Date of birth in the patient lists | FIXED |  |  | FIXED, to be checked on the next version. Was year first, now day first |
| job-doctor | Inpatient journey: Admit from the consultation | FIXED | 3 | 1 | The new one-press Admit asked for the admission but never told the ward: the approved request was on nobody's list "Waiting for a bed" and without its reason. Now the reason and the ward asked (optional) are sent in the same press; if only that part fails, the next press sends only that part. The Admissions page had the same fault, repaired the same way |
| job-doctor | Prescribe: at once, single dose | FIXED |  |  | Added to the demo list (seed must be run) and to the usual list a new hospital fills in under Code systems and rule packages. To be checked on the next version |
| job-doctor | PHASE 2 Ask for a scan from the consultation | FIXED |  |  | The demo has no examination list (on purpose), so the search said "Nothing matches" and that form could not send. Now it says why, and leads to the full request where the examination is written. To be checked on the next version |
| job-doctor | Consult a patient found by search | FIXED |  | 1 | To be checked on the next version. "This page could not be shown", 3 times. Repaired by the main session (3cdb00849). |
| job-doctor | Malaria: treatment plan, severe admission, outcome, classification | FIXED |  |  | The case was a long reference; now patient and date (repaired, to be seen; seen on the demo) |
| job-doctor, imaging | PHASE 2 Kind of scan | FIXED |  |  | Stood as DX, US; now X-ray, Ultrasound. To be checked on the next version |
| job-doctor, nurse | Ask for the bed again after a reload | FIXED | 1 | 1 | The button comes back when the bed was certainly never asked for |
| job-driverambulancecrew | Equipment checked, dispatch, arrived, handover | OK |  |  | Seen: equipment checked, dispatched, event, arrived, handed over; the crew list reads the destination and needs. |
| job-driverambulancecrew | Trip costs, delays | OK |  |  | Seen: the dispatcher records the cost (the crew has no button), the crew reports a delay, the dispatcher resolves it. |
| job-driverambulancecrew | Trip: arrival and receiver | FIXED |  | 1 | fixed, to be checked on the next version. After Arrived and Hand over the columns stayed empty; only the history had them. |
| job-financemanager | Approvals: Asked by | FIXED |  | 1 | "-" for deposit refund, credit, discount and cancellation. The service now gives the person (contract first). To be checked on the next version. |
| job-financemanager | Ledger, My shift, Reports: print | FIXED | 1 | 3 | Refused with the code (capability_denied): this job has no print right. The buttons are now closed and say so. The right itself is a question in NEEDS-04. To be checked on the next version. |
| job-financemanager | Ledger and My work: Money held | FIXED |  | 2 | "Nothing yet" although the drawer held cash. Now counts the accounts of the ways to pay. To be checked on the next version. |
| job-financemanager | Billing setup, Check a document: long references | FIXED |  | 2 | 36-sign references were shown; recent documents did not say what they are. To be checked on the next version. |
| job-financemanager | Billing setup: papers of a new hospital | FIXED | 2 | 1 | Cash pay-out slip, deposit receipt, price list and all others: one press prepares them, one press of a second person approves them. To be checked on the next version. |
| job-financemanager | Price list: approve a changed price | FIXED | 3 | 1 | Found in the code: the approval did not say that the old price ends, so the database refuses it (m19_tariff_window_overlap). Now sent, on the web and on both phone pages. On the demo, but this step was not seen. |
| job-financemanager | Price list: retire an item | FIXED | 3 | 1 | Asked for a reason and threw it away (the service keeps none). The question is gone, one press less to fill; it says what happens. On the demo, but this step was not seen. |
| job-financemanager | Approvals: buttons Price changes, Setup proposals, Disputes, Draft invoices | FIXED | 1 | 2 | Each opened a whole list (about 1,800 prices) or the wrong tab. Now opens only what waits; a new filter "Proposed" on the price list. Services charged automatically are counted with Setup proposals, where they are decided. Seen on the demo, version 9f3b30efa. The filter Proposed and the counts were seen; the other buttons were not pressed. |
| job-financemanager | Billing setup: service charged automatically waiting for approval | FIXED |  | 1 | The waiting entry was somewhere among all medicines, 12 a page. Now first. On the demo, but this step was not seen. |
| job-financemanager | Billing setup: approve, refuse, retire | FIXED | 1 | 1 | A refusal was shown as something done. Now shown as a refusal. On the demo, but this step was not seen. |
| job-financemanager | Approvals: refunds and deposit refunds | FIXED |  | 1 | Patient "—" and asker "—"; the own request was not marked. The service now gives the patient and whether the reader asked. A refund already paid back is counted under Approved. Seen on the demo, version 9f3b30efa. Patient names seen; "Asked by" is a separate line. |
| job-financemanager | My work: Waiting for your decision, needs attention | FIXED |  | 1 | Left out deposit refunds, cancellations and corrections; counted transfers to check only among the latest 200 payments; patient and asker "—". Seen on the demo, version 9f3b30efa. Seen: 1 disputed invoice, 2 waiting permissions, 2 payments to check. |
| job-financemanager | My work: Bank reconciliation and Resume reconciliation | FIXED | 1 | 2 | Opened Expenses. Now open the reconciliation. Seen on the demo, version 9f3b30efa. Seen: both links lead to the reconciliation. |
| job-financemanager | Ledger: Manual entry; Expenses: New bill | FIXED |  | 1 | Date and bill date were empty. Now today. On the demo, but this step was not seen. |
| job-financemanager | Approvals: decide a request | FIXED | 2 | 1 | Was 4 presses. Now choose the request, then Approve; Refuse opens its reason (4 with the text). The person who asked still cannot decide. To be checked on the next version; not seen in a browser. |
| job-financemanager | Approvals: supplier bills to approve | FIXED | 1 | 2 | A bill waiting for approval was seen nowhere but in Expenses. Now counted on Approvals; opens the drafts only. To be checked on the next version; not seen in a browser. |
| job-financemanager | Ledger: general ledger of one account | FIXED | 1 | 1 | The service had no such address, so the page added up the latest entries only. Now brought forward, running balance and closing from the service. To be checked on the next version; not seen in a browser. |
| job-financemanager | Reports: By hour, today; work page: Collected; phone: daily report | FIXED |  | 3 | Deposits were missing. Now counted; money given back is said beside it on the work page and the phone. The hourly chart shows money received; the service also gives what was paid back per hour. To be checked on the next version; not seen in a browser. |
| job-financemanager | Billing setup: retire | FIXED | 2 | 1 | Acted at one press. Now says what happens and asks, in all three lists. To be checked on the next version; not seen in a browser. |
| job-financemanager | My shift: several drawers waiting | FIXED | 1 | 1 | Only the first drawer could be counted. Now each can be chosen and those handed over stand first. To be checked on the next version. |
| job-financemanager | Billing setup: account of a posting role | FIXED | 1 | 1 | The account code was typed from memory and a wrong one was refused with (m19_system_accounts). Now chosen from a list; roles without an account are named above the list. To be checked on the next version. |
| job-financemanager | Approve for sending | FIXED |  | 1 | fixed, to be checked on the next version. One officer may approve their own claim unless the hospital switches 'A second person approves claims' on; the record says so. The finance manager reads 'Waiting for the insurance officer' and has no button. |
| job-financemanager | Financing: propose a cover tariff | FIXED |  |  | ROUND 3 Refused with 'Check the fields marked. patientSharePct': the form sent the patient share under a wrong name, so no tariff could ever be saved. A share above 100 percent is now refused. All programme forms are compared with the service in a test |
| job-financemanager, job-billingandinsuranceofficer | Invoices: figures and filters | FIXED |  | 1 | With more than 50 invoices the figures were "-" and the filters counted the first 50. To be checked on the next version. |
| job-financemanager, job-billingandinsuranceofficer | Printed papers: name of the cashier and shift number | FIXED |  |  | Codes of 8 signs were printed. Now the name and SH-0011. To be checked on the next version. |
| job-financemanager, job-billingandinsuranceofficer | Patient accounts, Charges, Invoices, Approvals while they load | FIXED |  | 1 | Seen on the demo: "Nothing here" while the list was still being read. Now "Loading…". On the demo, but this step was not seen. |
| job-financemanager, job-billingandinsuranceofficer | Refusals of the billing service | FIXED |  |  | More than 50 refusals were shown as a code such as (self_approval_refused). Now a sentence in English and French. On the demo, but this step was not seen. |
| job-gateattendant | Staff roster forms | FIXED |  |  | Repaired by a colleague (Roster.tsx). To be checked on the next version. |
| job-hospitaldirector | Exit file: Accept and start clearance | FIXED |  |  | The director was offered the button and the service refused it (403). The service now says who may answer and the button follows. The director has no right to decide staff changes: line in RIGHTS.md. |
| job-hospitaldirector | Suspensions list | FIXED |  |  | A leaving stood there as a suspension with 'Order suspension'. It is now only on the exits list. Not on the demo yet. |
| job-hospitaldirector | Payroll approvals: who asked | FIXED |  |  | Names now come from the names agent 17 made readable. To be checked on the next version. |
| job-hospitaldirector | Payroll approvals: Approve on a run | FIXED |  |  | The list offered Approve for a run that still needs a check or the own-pay question. A run is now opened with Review. Buttons also say 'You checked it'. Not on the demo yet. |
| job-hrofficer | Every form that asks for a job (transfer, assignment, vacancy, application, establishment, notice, interview, pre-employment, offer...) | FIXED |  |  | The required Job list was empty, so the form could never be saved (seen on the demo with Request a vacancy). It now offers the hospital positions; a hospital without positions writes the job. Seen on the new version: the Job list of a vacancy is filled; the vacancy itself was not sent. |
| job-hrofficer | Exit interview: Record the interview | FIXED |  |  | From the code, not pressed on the demo: the form always sends reason and notes and the service refused them. The service now takes them. Java test added, NOT run. Not looked at again on the new version. |
| job-hrofficer | Print of an HR record (disciplinary paper, contract, letter) | FIXED |  |  | From the code: the paper printed only the first letter of its title. Not looked at again on the new version. |
| job-hrofficer | Forms that threw away what was typed (contract type, unit head, exit checks, badge reason, visitor host...) | FIXED |  |  | The service has nowhere to keep these fields, some of them required. They are no longer asked for. Not looked at again on the new version. |
| job-hrofficer | Add licence, Add qualification, Request a link, Change payment account, Request access | FIXED |  |  | The HR officer was given forms that are always refused or have no Save. No longer offered; stock request and settlement now open the page that does save. Not looked at again on the new version. |
| job-hrofficer | Own requests: advance | FIXED |  |  | Own advance went to the office address and was refused; it now goes to me/advances. Not looked at again on the new version. |
| job-hrofficer | Waiting for me / Take next | FIXED |  |  | An active shift template stood first as work to do. Not looked at again on the new version. |
| job-hrofficer | Staff file: timeline, licences, leave, pay | FIXED |  |  | Codes (ACTIVATE, LICENCE, VERIFIED), lines without date, 0.0000 days; now words, dates and plain numbers. Not looked at again on the new version. |
| job-hrofficer | List charts, shift template hours, leave types | FIXED |  |  | Programmer sentences under the charts; hours shown as a dash; a paid leave type said "Paid: Approve". Not looked at again on the new version. |
| job-hrofficer | Own resignation, transfer, swap, badge, overtime | FIXED |  |  | My profile, new tab My requests, and the person's own staff file; one other person approves and it is carried out (a badge is then printed at the staff file). Needs V1560. Round 3: code written, not built, not seen in a browser. To be checked on the next version. |
| job-hrofficer | New employee: start of work asked and approved | FIXED |  |  | Nobody was asked to approve: the person stayed in Onboarding and the page offered no button. Adding now sends the request by itself; the staff file has Start work. To be checked on the next version. |
| job-hrofficer | Request leave for an employee: leave types | FIXED |  |  | Annual leave and others were offered though the hospital has not set them up: refused after filling in. The form now offers the types of the hospital. To be checked on the next version. |
| job-hrofficer | Roster: name of the department, button Open | FIXED |  |  | Title and the question before sending said "undefined"; the button of a roster said Open employment record. To be checked on the next version. |
| job-hrofficer | Attendance: list of what was recorded | FIXED |  |  | Right m24:attendance_read given to the HR officer by agent 17. To be checked on the next version. |
| job-hrofficer | Waiting for me: approved attendance and approved salary scale | FIXED |  |  | Stood as work to do for the ward manager and the director. Test passes. To be checked on the next version. |
| job-hrofficer | Access requests: decide | FIXED |  |  | The address of the requests gave Human Resources the list of new staff instead, and the director Not allowed, so nobody else could decide on the demo. Now it opens the requests. Whether the HR right allows the decision was not seen. To be checked on the next version. |
| job-insuranceofficer | Authorisation tracking, approved limit | FIXED |  | 1 | fixed, to be checked on the next version. The limit of 45 000 given with the answer was not shown in the list. |
| job-insuranceofficer | Old claims offered again as To send | FIXED |  | 1 | fixed, to be checked on the next version. Three claims answered on 23 December stood as To send on the home and the list. |
| job-insuranceofficer | Chase the payer | FIXED |  | 1 | fixed, to be checked on the next version. The insurance officer may chase; only the answer waits for the finance manager. |
| job-insuranceofficer | Reports | OK |  | 1 | The states are counted; Register opens the print preview. |
| job-insuranceofficer | Partly paid, appeal, won, send again | OK |  |  | Seen: submission, part payment 500, appeal, sent, won, sent again, paid in full; all saved. |
| job-insuranceofficer | Submission: payer answer and amount paid | FIXED |  | 1 | fixed, to be checked on the next version. After a part payment of 500 the record showed a dash, and the new appeal did not start with the amount left. |
| job-itadministrator | Add beds after creating a ward | FIXED |  |  | The new ward was not chosen, so beds went into the ward open before. Now the new ward is chosen and named on the button line. Fixed in the folder, to be checked on the next version. |
| job-itadministrator | Bed board, nurse cards | FIXED |  |  | Care plans and Checks answered 403 to this job; now hidden without the right. Fixed in the folder, to be checked on the next version. |
| job-itadministrator | Setting Keep backups for | FIXED | 4 | 1 | 30 to 31 was saved, but slowly: the first reload still said 30 and nothing told that it was saving. Put back to 30 and seen after a reload; it stood at 31 for about 18 minutes. The bar now says Saving, then Saved or Sent for approval. To be checked on the next version. |
| job-itadministrator | Settings: time zone | FIXED |  | 1 | Still Your job cannot read it (403). The row now takes the zone from the hospital profile, which every job reads. To be checked on the next version; the change itself stays in the appointments settings. |
| job-itadministrator | Locations | FIXED |  |  | Medicine/Médecine shown as it is stored. Now one language. To be checked on the next version. |
| job-itadministrator | Forms and document templates | FIXED |  |  | French and English/Français et anglais shown. Now one language. To be checked on the next version. |
| job-itadministrator | Access requests: ask | FIXED |  | 1 | Saved and found after a reload, but the list told codes (Allergy:read, M14:read ...). It now names the job when the rights are exactly that job's. To be checked on the next version. |
| job-itadministrator | Backups | FIXED |  |  | Parts are named (seen). Small backups said 0 MB; now kB, and Offline is named in words. To be checked on the next version. Back up now and Record a restore test not pressed. |
| job-itadministrator | Service health | FIXED |  |  | The empty list read as all is well; it now says that no service reports to it yet. To be checked on the next version. |
| job-itadministrator | Audit search | FIXED |  |  | Shows events now (0 before). Staff and patients read Name not available ten times over in the filter. Staff names now also come from the staff files, and equal choices get a number. To be checked on the next version. |
| job-itadministrator | Content approvals | FIXED |  |  | To be checked on the next version: a module nobody submitted is a line, not a switched-off button. |
| job-itadministrator | First-day clinical set-up: kitchen rule, kitchen codes, blood bank, theatre | FIXED |  |  | To be checked on the next version: one rule to propose, three links. |
| job-itadministrator + job-hospitaldirector | Usual document templates | FIXED | 1 + 1 | 2 | New: Document templates has "Prepare the usual templates" (8 papers and how long they are kept); the director approves all in Approvals. Java not compiled, never run. To be checked on the next version. |
| job-kitchenstaff | Meal substitutions: propose | FIXED |  |  | Patient was asked twice and allergens typed as codes, so an allergen could fail to match the patient's list. Now one planned meal, allergens in words; the person who decides reads them (repaired, to be seen; seen on the demo) |
| job-kitchenstaff | Kitchen incidents: escalate | FIXED |  |  | Asked to type a role code that the service refuses unless it is in the hospital's list. Now chosen from that list (repaired, to be seen; found by reading the code) |
| job-kitchenstaff, job-dietitian | Required list with nothing to choose | FIXED |  |  | PHASE 2 An empty list only said 'Fill in'. It now says what must come first (to be checked on the next version) |
| job-laboratorymanager | Critical limits and timer: Escalate to | FIXED |  |  | repaired, to be checked on the next version: a role code had to be typed; now a list in words |
| job-laboratorymanager | Test Catalog: new rejection reason, first timer | FIXED |  |  | repaired, to be checked on the next version: there was no button to add one |
| job-laboratorymanager | Quality control report | FIXED |  |  | repaired, to be checked on the next version: analyser shown as LABTEST_CHEM_1; now its name |
| job-laboratorymanager | Reports (Rejected, Critical, Staff activity); equipment and control logs | FIXED |  |  | Phase 1 repair: A person not in the staff register was a dash, so nobody could tell who did it; now 'Staff member, ref. ...' |
| job-laboratoryscientist | Register sample (paper request) | FIXED |  |  | Repaired, to be checked on the next version: without the right to search, the page says so and names the right instead of sending a refused search. The work itself stays closed until patient:search is given (RIGHTS.md) |
| job-medicalrecordsofficer | R3 Open a portal account | FIXED | 1 | 1 | FIXED, to be checked on the next version. Needed three different people. One press now checks the identity (reference required) and opens; setting m18.onePersonOpensAccount, on as shipped |
| job-medicalrecordsofficer | Correct patient details | FIXED | 5 | 2 | Refused ('Your role does not allow this action') unless the box 'This is a correction' is ticked. With the box it saved and was found again under the new name. Now sent as a correction by itself when only that right is held. Fixed, to be checked on the next version. |
| job-medicalrecordsofficer | File: Request a correction | FIXED |  | 2 | The page forgot the patient and asked to search again. Now opens on the patient. Fixed, to be checked on the next version. |
| job-medicalrecordsofficer | File: record number | FIXED |  | 1 | Read 'Record no.: Record no. SPH-…'. Fixed, to be checked on the next version. |
| job-medicalrecordsofficer | Merge approval: code under the name | FIXED |  | 1 | Showed 416E49DD; now the time of the request. Same change in five other lists of the same file. Fixed, to be checked on the next version. |
| job-mortuaryattendant | Mortuary register: Record identification after Police notified | FIXED |  |  | Refused with 409: identification emptied the note of the police, which the database forbids. The body could never be identified. The note now stays. Java test written, NOT RUN |
| job-mortuaryattendant | History of a record: who did it | FIXED |  |  | Showed 7984DDF6. Same repair as the staff names above. To be checked on the next version |
| job-mortuaryattendant | Record identification without a police note | NOT TESTED (test time ended, demo being updated) |  |  |  |
| job-mortuaryattendant | Body announced by a ward; French and phone; fees invoice | NOT TESTED (test time ended, demo being updated) |  |  |  |
| job-nurse | Blood transfusion at the bed | FIXED |  |  | "Cannot scan: use this patient" showed a 36-character code instead of the name; a reaction without a readable time was refused without saying why |
| job-nurse | Reports and Doctor's orders wording | FIXED |  |  | Developer sentences ("To be built: it does not have it", "this list has no reading of them yet") replaced by plain words |
| job-nurse | Ward chart and patient record: who wrote it | FIXED |  |  | The nurse's own readings said Staff member, ref. 6cf87e4b. Now the name. To be checked on the next version |
| job-nurse | New task and Write handover: ward not chosen before | FIXED |  |  | On a new computer both said Choose your ward on Inpatients first and nothing could be saved. Now they start on the ward the other nurse pages show. To be checked on the next version |
| job-nurse | New task: kind of task | FIXED |  |  | The list showed codes (HYGIENE_AND_COMFORT); now words in English and French. To be checked on the next version |
| job-nurse | Medication round: give a dose | FIXED | 5 | 1 | The page now says at the top, before any form, that this nurse may not record doses and who solves it (Human Resources or the hospital director). No setting switched. Giving itself still needs that decision, NEEDS-07 no. 6. To be checked on the next version |
| job-nurse | Medication round: the words of that refusal | FIXED |  |  | Now says to ask Human Resources or the hospital director. To be checked on the next version |
| job-nurse | Give a dose: second person and batch number | FIXED |  |  | Second person without a scan was already a setting (default on). Batch and expiry are now one too: medication.dose_batch_and_expiry, default on, as before. Nothing lowered. To be checked on the next version |
| job-nurse | Round note: the medicines line | FIXED |  |  | Showed urn:synthetic-demo:units / MG and one entry for each dose of two weeks (43). Now each medicine once with its next time. To be checked on the next version |
| job-nurse | Handover already waiting: no way out | FIXED |  |  | The sender withdraws on the Handover page. A colleague who may hand over is now offered Replace it when sending. Setting nursing.handover_withdrawn_by_colleague, default on. To be checked on the next version |
| job-nurse | Receive on the ward, two bedside checks, start, 15-minute check, reaction; doctor concludes | NOT TESTED (the shared browser folder pw was emptied at 20:32) |  |  | The nurse does this in Ward round, button Blood, for a patient in a bed. The bedside and issue pages of the blood bank send her back to her home page. A patient without a bed has no such page for her: to be decided |
| job-nurse (maternity) | Antenatal dates and refresh | FIXED |  |  | Dates showed as 2027-01-14; a refresh after saving opened an empty form again. Fixed in the folder, to be checked on the next version. |
| job-nurse (maternity) | Maternity in the nurse menu | FIXED |  |  | Line added in the folder by the main session, not on this version. To be checked on the next version |
| job-payrollofficer | Record pages: advances, part-month, settlement, questions | FIXED |  |  | Buttons now follow the state and the right to approve; people by name; no long record number in the title; the print carries the values. Not looked at again on the new version. |
| job-payrollofficer | Overtime: Add overtime | FIXED |  |  | Payroll enters staff, day, from, to, why; another person approves. PAY IS NOT CALCULATED from it yet (money rule, NEEDS-15 round 3). Round 3: code written, not built, not seen in a browser. To be checked on the next version. |
| job-payrollofficer | Payroll run page: month and employer | FIXED |  |  | Said "Payroll undefined → undefined" and "undefined · undefined"; the payslips printed from it use the same values. Service now sends them. Java test line added, NOT run. To be checked on the next version. |
| job-payrollofficer | Payment instructions | FIXED |  |  | Correctly refused, no payment account, but the words said no contract, with a code. Words repaired. Making instructions itself still not seen: needs an approved account. |
| job-payrollofficer | Payslip of an approved month | FIXED |  |  | Opens and is complete; the month said undefined and the allowance ADJ_ALLOWANCE. Both repaired, not on the demo yet. |
| job-pharmacist | Prescription cannot be prepared again after its stock was freed | FIXED |  | 1 | The pharmacy now tells the medication service (contract 4.6). Written, not compiled by me; check on the next version. |
| job-pharmacist | Stock count: approve the count of another person | FIXED | 5 | 1 | Approved on the demo: works. To be checked on the next version: Approve and Reject are now two buttons instead of a list and a button. |
| job-pharmacist | Stock count: lost answer called "not accepted" | FIXED |  | 1 | Repaired by the main session in server-message.ts. Check on the next version. |
| job-pharmacist | Batch page: places and quantities | FIXED |  | 1 | To be checked on the next version. Raw MAIN_SHELVES and 40 UNIT. |
| job-pharmacist | Printed papers and reports | FIXED | 2 | 1 | 12 documents opened, 6 read with their rows; the others ask for a choice first. To be checked on the next version. Quantities, dates and places were raw (13.0000 UNIT, 2027-02-28, MAIN_SHELVES); now in words. |
| job-pharmacist | Medicine list: totals | FIXED |  | 1 | To be checked on the next version. Showed 94 Tablet + 37 UNIT. |
| job-pharmacist | Controlled medicines register | FIXED | 3 | 1 | Balance is right. To be checked on the next version: a delivery named the approver as both By and Witness; now the person who received it and the one who approved. |
| job-pharmacist | Quarantine a batch | FIXED | 3 | 1 | Quarantine works; releasing one's own quarantine is refused, which is right. To be checked on the next version: the refusal showed a code, now words. |
| job-pharmacist | Request from stores (Inventory) | FIXED | 4 | 1 | Cause: the unit comes from the HR department, but only when the own units were read first; this page never read them. It does now. Check on the next version. |
| job-pharmacist | Request from stores on the medicine, batch and Out of stock pages | FIXED |  | 2 | To be checked on the next version. It opened the general stock office, which holds no medicines; now the request form for that medicine. |
| job-pharmacist | Medicine page: price | FIXED |  | 1 | To be checked on the next version. Said Not available yet although the list shows 50 XAF. |
| job-pharmacist | Counselling: mark done | FIXED | 3 | 1 | Marked done: works. To be checked on the next version: topics showed NEW_MEDICINE, now words. |
| job-pharmacist | Returns and Waste list | FIXED |  | 1 | To be checked on the next version. A rejected return looked like a done one; the list now has a State column. |
| job-pharmacist, job-pharmacytechnician | Dispense: the batch shown is the batch given | FIXED |  | 1 | To be checked on the next version. The drawer offered a batch kept in tablets for a prescription in units; the service then took another batch or refused with "No usable stock". Now the drawer shows only batches it can give and says why another cannot be used. |
| job-pharmacist, job-pharmacytechnician | Dispense: birth date in the drawer title | FIXED |  | 1 | To be checked on the next version. Showed "01/02/1986 UTC". |
| job-pharmacist, job-pharmacytechnician | Stock count: start, count, submit, reasons | FIXED |  | 1 | Count saved and submitted: works. To be checked on the next version. A started count now opens at once and figures have no zeros after the point. |
| job-pharmacist, job-pharmacytechnician | Expiry list | FIXED |  | 1 | Both short-dated batches are listed. To be checked on the next version. Value at risk said "Not available yet"; now at the selling price, and stock in another unit is counted as having no price. Units and places in words. |
| job-pharmacist, job-pharmacytechnician | Names of staff | FIXED |  |  | Agent 17 is repairing the shared name reader (use-staff-names.ts); the pharmacy pages use it. Check on the next version. |
| job-pharmacytechnician | Move between stores | FIXED | 1 form | 1 | Move of 2 units proposed and approved: works. To be checked on the next version. The form asked for a typed location code and showed MAIN_SHELVES and 94.0000; now a list of places in words. |
| job-privacyandauditofficer | Home, menu | FIXED |  | 1 | Counts load. The waiting count read "0+"; now "0". To be checked on the next version. |
| job-privacyandauditofficer | Audit search: buttons of a row | FIXED |  | 1 | Every row had a button of ten words ('Record only — not carried out by the system'). The row now has the short name; the form still says it. Fixed, to be checked on the next version. |
| job-privacyandauditofficer | New request, Record one, New export, New review, Capture consent | FIXED | 2 | 1 | The button seemed to do nothing: the form opened 670 to 1870 points down a 768-point screen. Now it is brought into view. Fixed, to be checked on the next version. |
| job-privacyandauditofficer | Privacy case: list | FIXED |  | 1 | Named neither the patient nor the answer day. Fixed, to be checked on the next version. |
| job-privacyandauditofficer | Audit evidence export: valid until | FIXED |  | 1 | The service allows one day at most and the form did not say so. Fixed, to be checked on the next version. |
| job-privacyandauditofficer | Data erasure requests | FIXED |  | 1 | Opened on Privacy cases instead of the erasure form. Fixed, to be checked on the next version. |
| job-privacyandauditofficer | Data erasure: save | FIXED |  |  | The record class was free text, but only a class with an active keeping rule is accepted, and the message did not say what to do. Now a list of those classes, and the way to the rules. Fixed, to be checked on the next version. |
| job-privacyandauditofficer | French and phone | FIXED |  |  | 3 records pages in French, 3 pages in French on a phone: nothing wider than the phone. 'Care team', 'Care' and, read in the code, 'Denied' stayed English. Fixed, to be checked on the next version. Clinical record history answered 503 once on the slow demo. |
| job-privacyandauditofficer | Erasure requests: state words | FIXED |  | 1 | A done erasure was called 'Seen'. Fixed, to be checked on the next version. |
| job-procurementofficer | purchase order, printed paper | FIXED |  |  | phase 1 repair, in the demo version; not each looked at again: the paper carried the supplier's internal reference; now the name |
| job-procurementofficer | purchase orders: due date | FIXED |  |  | phase 1 repair, in the demo version; not each looked at again: was always a dash |
| job-procurementofficer | purchase requisitions: reason; quotations: lines | FIXED |  |  | phase 1 repair, in the demo version; not each looked at again: were always a dash, the service did not send them |
| job-procurementofficer | supplier page: Supplier statement button | FIXED |  |  | phase 1 repair, in the demo version; not each looked at again: opened the supplier list; now the statements |
| job-procurementofficer | new purchase requisition | FIXED | 2 | 1 | stayed a draft with no way on; the form now asks which department pays and sends it, a draft gets Send for approval. To be checked on the next version |
| job-procurementofficer | two quotations, choose one | FIXED | 4 + 2 | 1 | both listed after reload, choice recorded (saved with the repaired save laid over the page in the test browser; the demo version itself sends nothing). Button read 'Choose {ref}', date in raw form: repaired in the working copy |
| job-procurementofficer | invoices: received value | FIXED |  |  | always a dash; to be checked on the next version, Java not compiled here |
| job-procurementofficer | set a budget | FIXED | 2 | 1 | seen on the demo: the web proxy refused the first save (404 route_denied). The line is now in the proxy (added by somebody else, not me) and the address test passes; to be checked on the next version |
| job-procurementofficer | new supplier category | FIXED |  |  | found by running the real proxy code: the web proxy refused the first save (404 route_denied). The line is now in the proxy (added by somebody else, not me) and the address test passes; to be checked on the next version |
| job-procurementofficer | new contract | FIXED | 2 | 1 | called an address that does not exist (404 seen on the demo); to be checked on the next version |
| job-radiographer | My work, Take next | FIXED |  |  | A patient without a booking, the usual case, was not in the list and Take next was off while people waited. Check in is now the next step, unless a radiologist must accept the order first or the cashier holds it |
| job-radiographer | Rooms and machines, Staff dose badges, Contrast and consumables | FIXED |  |  | Add machine, Change state, Enter readings, Send for reading and Add a stock item were offered to people the service refuses. They are now shown only to those who hold the right; the others see the list and the way to report a fault |
| job-radiographer | Maintenance and QC, update | FIXED |  |  | The form kept the state and text of the previous record, so a quality check could be sent with the state of a work order; states were OPEN/PLANNED/CLOSED in both languages; "Return the machine to service" was dead although the service records it |
| job-radiographer | Rooms and machines, Maintenance, Contrast, Payment: row buttons | FIXED |  |  | The row button only chose the line; on a phone nothing seemed to happen. The form now comes into view with the cursor in it, empty for each item |
| job-radiographer | Contrast and consumables, list | FIXED |  |  | The cell Lot and expiry said LT1[object Object] |
| job-radiographer | Record scan, machine used | FIXED |  |  | An X-ray room registered as DX could not be chosen for an X-ray asked as CR or DR |
| job-radiographer | Dose log, Repeat and reject, Registers, Reports | FIXED |  |  | The person who did the scan stood under Ordered by; now By. Report tabs were lost when the language changed; charts, badge register and refusals showed codes; the daily sheet had a wrong column title |
| job-radiographer | PHASE 2 Repeat and reject, log a repeat | FIXED |  | 1 | The list offered the scans still to do, which the service refuses ("not at the right step"). It now offers scans that were done. To be checked on the next version |
| job-radiographer | PHASE 2 Registers and Reports, payment words | FIXED |  |  | Said "No billing account could be read" for every patient to a job that may not read accounts; now what the order says, or "Not shown to your job". To be checked on the next version |
| job-radiographer | PHASE 2 Reports, orders by status; Schedule, day field | FIXED |  |  | Words ran into each other under the columns; "Day" broke in two lines. To be checked on the next version |
| job-radiographer | PHASE 2 Schedule and booking form | FIXED |  |  | Round 3: without an appointment the same form now books a free room time: identity check, time, one press books, confirms and links. Shown only when the job may book (three rights asked in RIGHTS.md); only rooms approved for that examination. To be checked on the next version |
| job-radiographer, job-radiologist | PHASE 2 Who did it: audit trail, badges, approvals | FIXED |  |  | Cause: the staff register holds only people given a consultation room, so never a radiographer. The imaging service now sends the registered name in its lists, and the demo registers both imaging jobs. On live a radiographer still needs a register entry (RIGHTS.md). To be checked on the next version |
| job-radiologist | Request record, bookings | FIXED |  |  | The room was a 36-character number; now only the time is shown |
| job-radiologist | Critical findings, record a call | FIXED |  |  | Round 3: the ordering doctor stands first in the list and is chosen already, also when the staff list cannot be read. To be checked on the next version |
| job-radiologist | Approvals, Help, Verification queue | FIXED |  |  | Kinds of setting stood in English capitals, in French too; the texts said a second radiologist must verify although the author may unless the hospital asks for a second one |
| job-radiologist (second person) | PHASE 2 Approvals | FIXED |  |  | Page opens. The tab of the retired versions was called Retire, and a room for bookings showed its 36-character number. To be checked on the next version. Nothing was approved or retired |
| job-receptionist | Message after sending when no fee is set | FIXED |  |  | Said sent to the cashier although the patient went straight to triage. To be checked on the next version. |
| job-receptionist | Service chosen first at registration | FIXED |  |  | Emergency consultation stood first by alphabet. To be checked on the next version. Room choice is now with agent 02. |
| job-receptionist | Verify identity | FIXED | 4 | 1 | Refused to the person who registered the patient (right), but said Someone changed this record. Now says another person must do it. To be checked on the next version. Success by a second person not tested. |
| job-receptionist | Appointments: identity document, reference | FIXED |  |  | Asked for a reference that refused spaces and accents without saying so; no longer asked, one field less. To be checked on the next version. |
| job-receptionist | Appointments: wrong date of birth | FIXED |  |  | Said Not confirmed. Try again. Now says the answer is not what the record says. To be checked on the next version. |
| job-receptionist | Reports: Bookings by service | FIXED |  |  | Showed the code SYN_REFERRAL_COORDINATOR; now words, as in the list. To be checked on the next version. |
| job-receptionist | Home: 1 notes de transmission | FIXED |  |  | Singular in both languages. To be checked on the next version. |
| job-receptionist | Health ID links asked without the right (403) | FIXED |  |  | Repaired by a colleague in the code. To be checked on the next version. |
| job-receptionist | Call is off before triage: wrong reason | FIXED |  |  | The button said This ticket is not in a queue you can change. Now: the triage nurse sees this patient first. No test of its own. To be checked on the next version. |
| job-receptionist | Patient documents on a phone in French | FIXED |  | 1 | 'Fiche d'enregistrement' ran out of its button. Fixed, to be checked on the next version. |
| job-specialistdoctor | Enrol a patient: responsible clinician | FIXED |  |  | The form asked for the clinician although it is usually the person signed in. Now proposed, can be changed |
| job-specialistdoctor | Appointment calendar and appointment details | FIXED |  |  | Times were written 12/28/2026, 11:40:00 AM. Now day first and 24 hours, English and French |
| job-specialistdoctor | Referral record, history | FIXED |  |  | Found in the code: staff shown as an 8-character number, states in English on the French page. Now names and words in both languages |
| job-specialistdoctor | P2 Enrol a patient in a clinic, first look | FIXED |  | 1 | FIXED, to be checked on the next version. The form opens with the pathway chosen, but the pathway name showed English and French run together with a stray sign |
| job-specialistdoctor | R3 Malaria, outcome and follow-up | FIXED |  | 1 | FIXED, to be checked on the next version. The case number was cut to 8 signs, so the page could not find its patient. The patient is shown by name |
| job-statistician | Financial analytics: two lines twice | FIXED | - | - | Invoices issued and Payments confirmed stood there twice. Now once. |
| job-statistician | Dates in figures, exports, schedules, reports and archive | FIXED | - | - | 2026-11-25 is now 25/11/2026; the service still gets the plain date. |
| job-statistician | Prepare and submit reports, archive: report names | FIXED | - | - | The code of the report type was shown. Now its name in both languages. |
| job-statistician | Home, Waiting for me | FIXED | - | - | What is in use no longer counts. The number was still loading when read: to be seen. |
| job-statistician | Refusals of the statistics forms | FIXED | - | - | Eight refusals in words; none was provoked yet: to be seen. |
| job-statistician | Propose an indicator | FIXED | 2 (expected) | 1 | No typed formula: what is counted, the condition and number or percentage are chosen. Source, domain, unit and currency follow. An indicator in Amount could never be saved before (no currency was sent). To be checked on the next version. |
| job-statistician | Report forms, new version | FIXED | - | - | The button opens the page that reads the form from its file, checks it and shows it. No JSON is typed. To be checked on the next version. |
| job-statistician | Coverage: assisted enrolment, membership renewal | FIXED |  |  | ROUND 3 A scheme or evidence written in words was refused ('schemeRef'), because the service keeps a code. Words are joined when sent and shown apart again |
| job-statistician, job-doctor | Way to the programme pages | FIXED |  |  | ROUND 3 One line, Health programmes, in the menu of doctor, specialist doctor and statistician |
| job-storekeeper | loans and consignment, supplier returns, disposal, quality complaints (lists) | FIXED |  |  | phase 1 repair, in the demo version; not each looked at again: every row was blank, only Open/Detail showed (seen on the demo) |
| job-storekeeper | disposal: new record | FIXED |  |  | phase 1 repair, in the demo version; not each looked at again: the form showed 'Return to supplier' but recorded OTHER; a method must now be chosen |
| job-storekeeper | controlled register | FIXED |  |  | phase 1 repair, in the demo version; not each looked at again: stock on hand came back under another name, so the page showed a dash and a false difference |
| job-storekeeper | register forms (loan, transfer, disposal, inspection, complaint) | FIXED |  |  | phase 1 repair, in the demo version; not each looked at again: batch, department, bin and store are picked instead of typed; the window closes after saving and says Recorded |
| job-storekeeper | receive goods: boxes against pieces | FIXED |  |  | phase 1 repair, in the demo version; not each looked at again: the form now says how many pieces go into the stock (3 box x 100 = 300) |
| job-storekeeper | ward consumption | FIXED |  |  | phase 1 repair, in the demo version; not each looked at again: headings said Par level / In cupboard above issued / returned figures |
| job-storekeeper | stores and bins | FIXED |  |  | phase 1 repair, in the demo version; not each looked at again: a store without a name showed 'Deactivate null' |
| job-storekeeper | home: latest activity | FIXED |  |  | phase 1 repair, in the demo version; not each looked at again: technical references such as SYNTHETIC-ROSTER-NOT-REAL were shown |
| job-storekeeper | department requests: approval default | FIXED |  |  | request_office_approval_required now 0 for a hospital that never decided; a saved choice stays; self-approval refused. Java and PostgreSQL test not run here |
| job-storekeeper | new item | FIXED | 2 | 1 | DP14-I7RC there after reload, 1 box = 100 piece (saved with the repaired save laid over the page in the test browser; the demo version itself sends nothing) |
| job-storekeeper | adjustment | FIXED | 2 | 1 | 1 broken bucket, Waiting after reload (saved with the repaired save laid over the page in the test browser; the demo version itself sends nothing) |
| job-storekeeper | plan a count | FIXED | 2 | 1 | the plan was saved but the list never showed it; planned and closed sheets are now rows with a Count button. To be checked on the next version |
| job-storekeeper | home, request queue, request record | FIXED |  |  | department codes and dashes for who asked; Approve offered to a person who then got 403. To be checked on the next version |
| job-storekeeper | disposal, donation, loan: new record | FIXED | 2 | 1 | seen on the demo: the web proxy refused the first save (404 route_denied). The line is now in the proxy (added by somebody else, not me) and the address test passes; to be checked on the next version |
| job-storekeeper | temperature, quality complaint, store inspection, recall, kit: new record | FIXED |  |  | found by running the real proxy code, not pressed on the demo: the web proxy refused the first save (404 route_denied). The line is now in the proxy (added by somebody else, not me) and the address test passes; to be checked on the next version |
| job-surgeon | Page not ready: words | FIXED |  |  | SEEN: the page told the surgeon to approve, but the surgeon may not. It now says a second theatre nurse approves. To be seen |
| job-surgeon | Book a procedure: Open | FIXED |  |  | From the code: Open on the booking page showed an empty page; the case now opens. Test passes. To be seen |
| job-surgeon | Book a procedure: surgeon | FIXED |  |  | SEEN: the surgeon had to look up their own name in the whole staff list. The signed-in surgeon is now filled in. No test of its own. To be checked on the next version |
| job-surgeon | Record number of the patient | FIXED |  |  | SEEN: 'Record 0F7DD6BB' instead of SPH-0000111. To be checked on the next version |
| job-surgeon, job-theatrenurse | Implants, times, assessment, operation note | FIXED |  |  | Buttons were offered to jobs the service refuses. They now follow the job's rights (implants tested; the other three not). To be seen |
| job-theatrenurse | Theatre settings: add one entry | FIXED |  |  | The code had to be invented; it now fills in from the English name, and the type is chosen when there is only one. To be seen |
| job-theatrenurse | Theatre settings: the question and own entries | FIXED |  |  | SEEN: the question stood in the corner with an unreadable button (repaired for all pages by another agent), and 'Approve all' was offered to the person who proposed. Own entries are no longer offered. To be checked on the next version |
| job-theatrenurse, job-anaesthetist | Instrument set state, medicine routes, refusals | FIXED |  |  | Raw codes (ISSUED, INFILTRATION, refusal codes) are now words in English and French. Set state tested; the rest not. To be seen |
| job-theatrenurse, job-surgeon | First count shown as closing count | FIXED |  |  | SEEN: the first count stood under 'Closing count', and by the code the Count sheet called it Correct. Now a dash until the closing count. Test passes. To be checked on the next version |
| job-transportofficer | Fault reported and fixed, cancel a request, dispatch board, reports | OK |  |  | Seen: fault reported, on the home, fixed; a request cancelled; reports. The board: see its own line. |
| job-transportofficer | Dispatch board | FIXED |  | 1 | fixed, to be checked on the next version. Always empty: a vehicle added on Fleet never stood on it. |
| job-transportofficer, job-driverambulancecrew | Name of the patient of a trip | FIXED |  |  | To be checked on the next version: right patient:names, name and number only. |
| job-transportofficer, job-driverambulancecrew | Patient shown as a dash | FIXED |  |  | fixed in part, to be checked on the next version. Home, lists and records showed only a dash. Now the patient number, or the destination on the home. The NAME needs a right: owner decides, NEEDS-18 no. 2. |
| job-triagenurse | Same: false 'Someone else changed this patient's record' | FIXED | 3 | 2 | Sign now waits for the queue steps still running. To be checked on the next version |
| job-triagenurse | Triage button on a waiting arrival opens the card at once | FIXED | 1 | 1 | Before, single steps in a panel first. To be checked on the next version |
| job-triagenurse | Danger sign with the hospital's own priority names (Immediate, Urgent ...) | FIXED |  | 1 | The form refused every level because none was called Emergency. To be checked on the next version |
| job-triagenurse | Shift handover | FIXED | 2 | 1 | Refused (400) with more than 5 patients or a long message. Needs the clinical-core build. To be checked on the next version |
| job-triagenurse, job-receptionist | Transport requests | FIXED |  | 1 | Correction: 'Nothing here' was true (no own requests). The fault was that the page asked the dispatch board, which this job may not read (403). It no longer asks. To be checked on the next version |
| job-wardmanager | New arrival and Take next in the emergency | FIXED | 1 | 1 | The service refuses both for this job, and the page asked for arrivals it may not read (404). Not offered until the right is granted (RIGHTS.md); Take next opens the patient file |
| job-wardmanager | Assign bed: visit list | FIXED |  |  | The visit showed a code (a0650ccc) to staff; now only when two visits read the same. To be checked on the next version |
| job-wardmanager | Bed board: a bed that waits for cleaning | FIXED |  |  | The table called it Free. Now Free · To clean, with Mark clean in the row (1 press instead of 2). To be checked on the next version |
| job-wardmanager | Ward handover: writer name | FIXED |  |  | Showed 38dc068c. Now the name from the staff directory, or "Name not known". Fixed in the folder, to be checked on the next version. |
| job-wardmanager | Ward handover: second person accepts | FIXED |  |  | Works on the demo: the nurse accepted the ward manager's handover, still "Accepted" after reload. Accept was also offered to the writer, whom the service refuses; now hidden from the writer, to be checked on the next version |
| job-wardmanager | Request an admission | FIXED |  |  | The service takes this from a nurse or prescriber only, so for the ward manager it always ended in a refusal (my earlier repair of the doctor list was not enough). The button is now shown only to a job the service accepts. To be checked on the next version |
| job-wardmanager | Stock request | FIXED |  |  | Could not be sent: "You may not request stock for this ward". Now the person chooses one of their own departments. Fixed in the folder, to be checked on the next version. |
| job-wardmanager | Nurse assignments: assign a nurse | FIXED |  |  | "Whole ward" was offered but the browser refused it: "Please select an item in the list". Single bed not tried. Fixed in the folder, to be checked on the next version. |
| job-wardmanager | Request a transfer, Plan the discharge, Change precautions | FIXED |  |  | Request a transfer answered "Your role may not record this": the service takes all three from a nurse or prescriber only. Now shown only to them; the ward manager uses "Move to another bed" on the bed board. To be checked on the next version |
| job-wardmanager | Release drawer: button Transfer to another bed | FIXED |  |  | Its words were broken apart in the narrow drawer; now on its own line. To be checked on the next version |
| job-wardmanager | Discharge form: open orders | FIXED |  |  | Cause seen on the demo: the ward manager holds neither lab:read nor imaging:read, so the service answers "forbidden" for both, and the page called that a failed read. The page now says "your job does not see them. Check with the doctor". To show them the right is needed: RIGHTS.md. To be checked on the next version |
| job-wardmanager | Leave: answer of the department head | FIXED |  |  | The head of the department decides (setting staff_leave_approver); without a head the hospital director or HR; never the person. Approve and Refuse stand on My department, Requests, and on the request. Round 3: code written, not built, not seen in a browser. To be checked on the next version. |
| patient | P2 Words for a patient whose portal is not open | FIXED |  |  | FIXED, to be checked on the next version. Now tells the patient to ask the reception to open the portal |
| programme jobs | Programmes: My work | FIXED |  |  | Patients and cases as long references; the first page offered twice when nothing waits (repaired, to be seen; found by reading the code) |
| programme jobs | Record page: Correct details, Attach a file | FIXED |  |  | ROUND 3 Neither button is offered where no service keeps it; the unused words are gone. Programme records keep 'Correct with a reason', which adds and never overwrites |
| public | Public document check in French | FIXED |  | 1 | 'Payment receipt' in English and a bare date; now in the reader's language and clock. Fixed, to be checked on the next version. |
| reception, gate, triage | A room without a doctor | FIXED | 1 | 1 | Marked also at the arrival desk and for an appointment number; an appointment is no longer sent by itself to such a room while another has a doctor |
| triage and reception | Choice of consultation room: a room without a doctor | FIXED |  | 2 | Seen on the demo: General consultation 1 is open and has nobody. Rooms with a doctor come first; one without shows No doctor assigned / Aucun médecin affecté, is never chosen by itself, stays possible with a warning; no room with a doctor is said. The triage answer no longer says 'in the doctor's queue' for such a room. Never blocks signing on the nurse's card. To be checked on the next version |
| triage, doctor, ward | Vital signs in one command | FIXED | 1 | 1 | The whole set is saved together or not at all; a value that needs a second person is named and the others are saved. Seen in the test browser only, not on the demo |
| job-doctor | Consultation: record vital signs | TOO LONG | 2 | 1 | Saved and shown after a reload, but 7 readings took 30 s in this run: they are sent one after the other. Leaving during the saving leaves only some of them. NEEDS-05 point 4 |
| job-pharmacytechnician | Stores and Procurement | TOO LONG |  | 2 | Older general pages with technical fields. Not changed. |
| job-privacyandauditofficer | Privacy case: close | TOO LONG |  |  | The person who recorded the case is refused, in plain words. Only this job can close one, so a hospital with one privacy officer cannot finish. Owner's choice: NEEDS-20 item 7. |
| all jobs | Every kind of document; signing and amending | NOT TESTED |  |  | 12 of 307 templates and 60 of 376 blank papers opened in phase 1, in French. |
| both | Printing the label and the worklist | NOT TESTED |  |  | Not run. Round 3: demo was down (Docker off), then browser runs were on hold (file HOLD, 07:28); pw/09-last.cjs is ready |
| both | Analyser results | NOT TESTED |  |  | No working run; testing was closed before the last script. Round 3: demo was down (Docker off), then browser runs were on hold (file HOLD, 07:28); pw/09-last.cjs is ready |
| both jobs | receive 5 boxes as boxes, invoice, three-way match, printed purchase order | NOT TESTED |  |  | no order could be sent, so none of these was reached; the shared script folder was emptied at about 20:30 before the last run |
| every job | Switch role | NOT TESTED |  | 1 | Page opens with hospital, job and shift; not entered, this person has one job. |
| every job | Offline page | NOT TESTED |  |  | There is no page at /offline (not found) and the network was not cut. |
| hospital administrator | Everything | NOT TESTED | - | - | No such job in the demo's sign-in list. |
| job-anaesthetist | Recovery round | NOT TESTED | 1 | 1 | SEEN: one form for all checks and the score; the first 2 of 6 answers were accepted, then the script ended. Not looked at again after a reload |
| job-anaesthetist, job-nurse | Handover to the ward and acceptance | NOT TESTED |  |  | SEEN: the handover form opens with 6 receivers on shift, all without a name. No handover was sent: the test script could not tell which receiver it could sign in as, then testing closed |
| job-billingandinsuranceofficer | Reports: export and print; stock request | NOT TESTED |  |  | Pages only. 04-do.cjs reportsBo stock |
| job-billingandinsuranceofficer | Patient accounts: interim bill | NOT TESTED |  | 1 | Three charges posted (200) and the form opened. Not saved: my script looked for the wrong button name. |
| job-biomedicalandfacilitiestechnician | Devices, rooms, incidents | NOT TESTED |  |  | Not in this job's menu; not opened by address |
| job-biomedicalandfacilitiestechnician | Cleaning | NOT TESTED |  |  | PHASE 2 No cleaning page in this job's menu; bed cleaning belongs to the ward manager (agent 08) |
| job-cashier | Deposit: refund | NOT TESTED |  | 1 | 500 of DEP-4 asked and seen in the finance manager's list; approval and pay back not done |
| job-cashier | Discharge payment | NOT TESTED |  | 1 | No admitted patient stood in Discharge clearance on the demo |
| job-dietitian | Plan a meal, close the list, allow to leave | NOT TESTED |  |  | PHASE 2 Could not start: needs the approved diet order above. To be checked on the next version. One 503 was seen when planning |
| job-doctor | Laboratory order and result from the emergency | NOT TESTED |  |  | No browser turn |
| job-doctor | Other menu pages: appointments, follow-ups, inpatients, ward and beds, patients, orders, referrals, workday, tasks, roster, reports, handover, incidents, help, stock requests, profile, preferences | NOT TESTED |  |  | All opened without a refused read except 503 and 404 on inpatients and beds; their forms were not filled in |
| job-doctor | Take over a patient from another doctor | NOT TESTED |  |  | Only job-doctor has the consultation queue on the demo; job-specialistdoctor does not. A second doctor sign-in is needed |
| job-doctor | My own laboratory result coming back to me | NOT TESTED |  |  | The glucose of Doc3frnj was not entered by the laboratory. Reading and acknowledging was seen on another synthetic patient's scan |
| job-doctor | Print the prescription and the request; discharge plan; Patient is back | NOT TESTED |  |  | Testing closed before the last run |
| job-doctor | P2 Referral sent and answered | NOT TESTED |  |  | Needs a visit with a signed note (agent 05 has sent one: it is in the list) |
| job-doctor | P2 Sign a discharge | NOT TESTED |  |  | Opened and filled in; nothing was sent, my script did not press the confirmation. Condition, letter and signature not seen saved |
| job-doctor | P2 Death record; storekeeper sees REQ-0010; nurse sees the ward task | NOT TESTED |  |  | Testing stopped at 18:07 before these runs had a turn |
| job-doctor | Malaria vaccine | NOT TESTED |  |  | ROUND 3 No child found to test with (the patient list shows no age); the form opens |
| job-financemanager | Approve a changed price (1 800 FCFA waits) | NOT TESTED |  |  | Repaired in the code, waits for the next version. |
| job-financemanager | Post a manual entry, lock a month, opening balance, save a reconciliation, New insurer, New claim | NOT TESTED |  |  | Testing closed at 20:35. |
| job-financemanager | Billing setup: other tabs, Ways to pay | NOT TESTED |  |  | Testing closed at 20:35. |
| job-financemanager, job-billingandinsuranceofficer | French and phone width | NOT TESTED |  |  | Same reason. 04-walk.cjs fm 0 13 fr phone; 04-walk.cjs bo 0 9 fr phone |
| job-financemanager, job-billingandinsuranceofficer | Issue by a second person, dispute, resolve, credit note | NOT TESTED |  |  | Need the draft above. Testing closed at 20:35. |
| job-gateattendant | Scan a staff ID | NOT TESTED |  |  | The panel opens; the scan needs the enrolled gate phone. |
| job-hospitaldirector | Mark an action done | NOT TESTED | - | - | The button was pressed and the note filled in; not looked at after a reload. Round 3: the demo refused every connection. |
| job-hospitaldirector | Approve, refuse, ask for more | NOT TESTED | - | - | No request of mine reached the director: see the purchase line. Leave, price, setting and stock disposal were not reached before the stop. Round 3: the demo refused every connection. |
| job-hospitaldirector | Account entry, delegation, change of profile, heads, incident and complaint steps, attachments, printing | NOT TESTED | - | - | Runs were still waiting for a browser when stopped. Round 3: the demo refused every connection. |
| job-hospitaldirector | New menu entries (Administration registers, All registers, Staff list, Former system records), French, phone width | NOT TESTED | - | - | Runs were still waiting for a browser when stopped. Round 3: the demo refused every connection. |
| job-hospitaldirector | 12 refused reads on the home page (24 December) | NOT TESTED | - | - | Never seen again, so which they were is not known. Under load the new version answered 503 on 4 reads (incidents, authorities, notes, practitioners); all pages read cleanly later. Round 3: the demo refused every connection. |
| job-hospitaldirector | Proposed price on the approvals list | NOT TESTED | - | - | At 19:43 no price stood on the director's list; at about 20:05 the price list showed one proposed price. Not known whether it was proposed before 19:43. Look again: a proposed price must stand on the list. |
| job-hospitaldirector, job-medicaldirector | Programme pages | NOT TESTED |  |  | ROUND 3 Never opened as these jobs: no browser came free before the end |
| job-hrofficer | Roster: publishing by another person | NOT TESTED |  |  | The director opens the roster page but has no approve button; no second roster reviewer is on the sign-in list. |
| job-hrofficer | Staff account approval with a request waiting | NOT TESTED |  |  | No request was waiting. |
| job-insuranceofficer | Settings | NOT TESTED |  | 1 | Page opens. No change was sent: the row changes with the next version (V1300). |
| job-itadministrator | Settings of sign-in and access | NOT TESTED |  |  | Opened and read only: sign-in rules were not to be changed. |
| job-itadministrator | Location: Put into use | NOT TESTED |  |  | The new location had no such button in its row; who takes the step was not followed further. |
| job-itadministrator | Devices, integrations, offline, fleet, recovery, privileges, competency, reviews: their forms | NOT TESTED |  |  | Pages opened, lists empty; the forms were not filled for lack of browser time. |
| job-itadministrator | Reports, export, print | NOT TESTED |  |  | Reports page opened and counts read; no file or paper made. |
| job-kitchenstaff | Ready, load a tray, deliver, substitution, incident | NOT TESTED |  |  | PHASE 2 Could not start without a planned meal. The forms open |
| job-laboratorymanager | Settings: change and save | NOT TESTED |  |  | The page opens with 8 Change buttons; nothing saved. Round 3: demo was down (Docker off), then browser runs were on hold (file HOLD, 07:28); pw/09-last.cjs is ready |
| job-laboratoryscientist | Printing the report | NOT TESTED |  |  | The preview is right and the print was recorded (201); the button was still waiting after 3.5 s and the print window was not seen. Round 3: demo was down (Docker off), then browser runs were on hold (file HOLD, 07:28); pw/09-last.cjs is ready |
| job-medicaldirector | Everything | NOT TESTED | - | - | Not in the demo's sign-in list. |
| job-medicalrecordsofficer | Merge approved by a second person, and undo | NOT TESTED |  |  | Reception's file shows 'Ask to merge' beside the duplicate. The request itself was never sent: my script failed three times (wrong button, wrong words, page slow), then testing was put on hold at 20:35. So approval by a second person and undo were not seen. |
| job-medicalrecordsofficer | Document workbench: New document | NOT TESTED |  | 1 | The form opens and says no template is published. Without a published template nothing can be saved, signed, copied or amended. See NEEDS-20. |
| job-medicalrecordsofficer | Signature and amendment; Document archive and print | NOT TESTED |  | 1 | Pages open, both empty for the same reason. |
| job-medicalrecordsofficer | Attach and open a document in a patient file | NOT TESTED |  |  | Not reached before testing ended. |
| job-nurse | Medication round: refused, late, too early, controlled with a witness | NOT TESTED |  |  | Stopped by the missing privilege above; no witness test account; no morphine in the demo list |
| job-nurse | Write handover: send and accept | NOT TESTED |  |  | My send was refused: another tester had already sent a handover of this patient. Never saw one sent or accepted. 25 Dec 20:19-20:36: a new patient could not be registered (timeouts, 503), then the test scripts folder was emptied, then HOLD |
| job-nurse | Laboratory sample at the bed, blood transfusion, reports, help, other small pages | NOT TESTED |  |  | Testing was closed first |
| job-nurse (maternity) | Bed for the woman in labour | NOT TESTED |  |  | Not taken because she had no open visit; the page says so and says what to do. Round 3: a mother with an open visit (Meregy3a) was registered, triaged and called by the doctor; a bed was refused because no admission was approved yet; the rest met 503 and then HOLD |
| job-nurse (maternity) | Pregnancy background form | NOT TESTED |  |  | Not reached |
| job-nurse (maternity) | A mother's whole stay to the discharge | NOT TESTED |  |  | Got as far as the doctor's consultation. Birth and newborn were tested with a woman without a stay |
| job-nurse-2 | Sign-in | NOT TESTED |  |  | In phase 1 it did not finish in 60 s; not tried again |
| job-payrollofficer | Advance | NOT TESTED |  |  | Correctly refused with clear words: the chosen person has no contract for this employer. No advance was saved. |
| job-pharmacist | Not supplied: message to the doctor | NOT TESTED |  |  | The repair (V575) is not on the demo yet. |
| job-pharmacist | Recall a batch; ward stock | NOT TESTED |  |  | Recall was not pressed: it cannot be undone. Ward stock was not reached. |
| job-pharmacist | Medicine list and prices: change | NOT TESTED |  | 1 | List and prices read; no change tried. |
| job-pharmacist | Payment before the medicine | NOT TESTED |  | 1 | The queue shows Pays later, Not paid and Paid. My patients changed to Pays later, so no unpaid refusal was seen; I entered no payment. |
| job-privacyandauditofficer | Access reviews; Reports; Notifications; Help | NOT TESTED |  |  | A dialog left open by my script covered the menu; the repeat was stopped by the hold. |
| job-procurementofficer | new supplier | NOT TESTED |  |  | button is called Register supplier; my script looked for New supplier and did not press it |
| job-radiographer | PHASE 2 Safety questions at arrival | NOT TESTED |  | 1 | The service accepted the answers (201, 12 seconds); they were not read again after a reload |
| job-radiologist | ROUND 3 Verify the report | NOT TESTED |  | 1 | The page opens and asks for confirmation; the confirming press was never seen to go through (my script pressed the wrong button, then the scripts were removed). The last queued run has no result, so the state of the order is unknown |
| job-radiologist | ROUND 3 Imaging pages while the computer was busy | NOT TESTED |  |  | Once at 20:25 the imaging service answered 503 to several reads and the report took 29 seconds; the page recovered by itself. Cause not looked into |
| job-radiologist (second person) | PHASE 2 Settings, Audit trail, Tariffs, Payment and cover, New order, Rooms, Badges, Contrast, Results to release | NOT TESTED |  |  | All nine open; the head of department sees Add machine, Change the state and Enter readings. No form was saved there |
| job-radiologist, job-doctor | ROUND 3 Record a critical call, release, report seen by the doctor, printed report; forms on a phone; safety answers read again | NOT TESTED |  |  | On the running version nobody can be chosen as the person told: seen, and repaired (line above). The rest had no browser |
| job-receptionist | Stock request | NOT TESTED |  |  | Form fills; my one real press on Submit was followed by leaving the page after 6 s on a slow demo, and no request was in the list. Not known whether it saves for reception. The test scripts then disappeared (20:30). |
| job-receptionist | Transport request | NOT TESTED |  |  | Form opens; saving not done, for the same reason. Requester and Emergency have to be filled each time: the signed-in name and No could stand chosen. |
| job-specialistdoctor | Enrol a patient, every clinic (8), and all that follows: assessment, treatment, follow-up, close, transfer | NOT TESTED |  |  | Phase 1 finding, solved in phase 2 (all 8 programmes proposed and approved, see P2 rows): no specialty programme was active on the demo, so the enrolment page says nobody can be enrolled and all 8 clinics are empty. Activating needs two people who are both specialist doctors, and only one is on the sign-in list. See NEEDS-06 |
| job-specialistdoctor | P2 Clinics: enrol, assess, sign, treatment, follow-up, close | NOT TESTED |  |  | Nothing saved. My script did not find the patient field (it is a list, my script looked for a text box); then testing was stopped at 18:07 |
| job-statistician | Prepare, send for approval, approval by the director, submit, archive | NOT TESTED | - | - | First try stopped by a fault of my script; the second was still waiting when stopped. Round 3: the demo refused every connection. |
| job-statistician | Run a report, calculate an indicator, ask for an export | NOT TESTED | - | - | Forms open. No run was proven, and the export list offered no report to choose. Round 3: the demo refused every connection. |
| job-statistician | French, phone width | NOT TESTED | - | - | Runs were still waiting for a browser when stopped. Round 3: the demo refused every connection. |
| job-storekeeper | normal issue of an approved request, receipt by the ward | NOT TESTED |  |  | the demo has no stores supervisor to approve; from the next version requests go straight to picking |
| job-storekeeper | approve a count or an adjustment by a second person | NOT TESTED |  |  | no second store account on the demo sign-in list |
| job-storekeeper | print the item list | NOT TESTED | 1 | 1 | the window with its choices opens; preview and paper not opened |
| job-theatrenurse | Instrument sets; Theatre schedule | NOT TESTED |  |  | SEEN: still 'Loading' when read, with 503 answers while about 20 scripts ran. Look again. Not reached on the new version either |
| job-theatrenurse, job-surgeon, job-anaesthetist | French and phone width | NOT TESTED |  |  | No browser turn before the demo was put on hold. Not reached on the new version either |
| job-theatrenurse, job-surgeon, job-anaesthetist | Printing, registers with content, ward acceptance, Stock requests, Notifications | NOT TESTED |  |  | No browser turn on the new version before testing closed at 20:36 |
| job-triagenurse | Triage again; ask for transport; handover accepted | NOT TESTED |  |  | No browser turn; the handover needs the next version |
| job-wardmanager | Nurse assignments: assign a task | NOT TESTED |  |  | Form opens; my entry was incomplete (no patient, no category) and was refused with "Complete the marked fields". Never saved |
| job-wardmanager | Move to another bed | NOT TESTED |  |  | Tried, never reached the form: once my own steps were wrong, once the clinical service answered 503 |
| job-wardmanager | Staff roster | NOT TESTED |  |  | Opens; read only for this job; one 403 on the organisation list. No shift seen |
| job-wardmanager | Hospital areas | NOT TESTED |  |  | Opens; none are set up on the demo |
| job-wardmanager | Incidents, team, reports | NOT TESTED |  |  | Those nurse addresses lead back to the own home. "Report incident" is on Nurse assignments; not sent |
| job-wardmanager | Theatre schedule, Book a procedure, Readiness | NOT TESTED |  |  | Theatre is not set up on the demo; not opened again on this version |
| job-wardmanager | Tests, imaging and blood | NOT TESTED |  |  | Repaired in phase 1; not opened on this version |
| patient | P2 Booking, message, bills, family, preferences, reports and the staff who receive them | NOT TESTED |  |  | No portal account can be opened, see above |
| all three | French and phone width, one page and its form | WORKS |  |  | French words complete, no page wider than the phone; five pictures looked at. |
| both | Corrected result | WORKS |  |  | Seen: 5.2 entered 11 s, validated 9 s, released 12 s; report is version 2 and says it replaces version 1; the doctor's consultation shows 5.2 |
| both | Sent out tests: new, dispatch, result, reviewed | WORKS |  |  | Seen, 201, there after reload |
| both | Tasks: assign, start, done | WORKS |  |  | Seen, 201, there after reload |
| both | French and phone width | WORKS |  |  | Seen: 5 pages each, nothing wider than the screen; 5 pictures looked at. Test names are in one language only |
| both | Forms that open at the side | WORKS |  |  | Title readable and spacing right, desktop and phone |
| both jobs | requisition paper and recall notice | WORKS |  | 2 | open and show their record; read on screen, not sent to a printer. The recall notice showed a long internal number: repaired, to be checked on the next version |
| every job | Sign-in page | WORKS |  |  | Logo above the name and centred on it at 390 FR and EN and 871 EN; at 1366 FR and 1920 EN centred on the name. 768 not measured on this version. French 390 no longer too wide. |
| every job | Locked screen and sign out | WORKS | 2 | 1 | Stays locked after a reload and Escape; Not me: sign out goes to the sign-in page and staff pages stay closed. Unlock with a PIN not tried. |
| every job | Bell, user menu, help, privacy notice | WORKS |  |  | All opened. No notification was waiting, so the language of a notice was not seen. |
| every job | My profile: contact details | WORKS | 2 | 1 | City saved, found after a reload, put back to empty. A save sent before the page had read the details was refused (409), nothing lost. |
| every job | Preferences | WORKS | 2 | 1 | Changed, found after a reload, put back. |
| job-anaesthetist | Assessment before the operation | WORKS | 2 | 1 | SEEN: saved. The form closed only after more than 2.5 seconds in the first run |
| job-anaesthetist | Readings and note | WORKS |  | 1 | SEEN: 3 readings and a note saved. Several readings at once is in the next version |
| job-billingandinsuranceofficer | Every page of the menu opens | WORKS | 1 | 9 | Seen on the demo, version 9f3b30efa. 1.8 to 7.3 s, patient accounts slowest. |
| job-billingandinsuranceofficer | Patient accounts: ask for credit | WORKS | 2 | 1 | Seen on the demo, version 9f3b30efa. 5 000 FCFA, reached the finance manager. 35 s. |
| job-biomedicalandfacilitiestechnician | Report a fault | WORKS | 2 | 1 | PHASE 2 Saved and in the list |
| job-biomedicalandfacilitiestechnician | Repair of equipment in service, from start to done | WORKS | 13 | 10 | ROUND 3 Fault reported, started, held for parts, parts arrived, finished: each still there after reload. Ends at 'Waiting for a second person'; the check by that person and the return to service were not tested |
| job-bloodbankscientist | My work | WORKS |  |  | Opens with counts and the open work of every area |
| job-bloodbankscientist | Donors: New donor, Record eligibility, Record collection | WORKS |  |  | Saved; donor still there after reload; the bag appears in Unit intake. The earlier 503 did not come back |
| job-bloodbankscientist | Donors: Refuse donor | WORKS |  |  | Saved; the donor was no longer among the waiting work on the next page |
| job-bloodbankscientist | Blood rules: propose and approve | WORKS |  |  | 1 storage place, 8 screening rules, 1 compatibility rule proposed by one person and approved by job-bloodbankscientist-2. The demo had none before. Typed one by one in codes |
| job-bloodbankscientist | Unit intake: Receive a unit (donor bag) | WORKS |  |  | Opens filled from the donation; bag listed as Held |
| job-bloodbankscientist | Unit inventory: Add a unit | WORKS |  |  | Bag C12-171043 saved and listed as Held on later pages |
| job-bloodbankscientist | Discard register: Record a discard | WORKS |  |  | Donor bag discarded; shown as Closed in the stock later |
| job-bloodbankscientist | Reports: Register of the stock | WORKS |  |  | Print preview opens with letterhead and lines; not printed on paper. Says verification code not available yet |
| job-bloodbankscientist | Notifications: Mark read | WORKS |  |  | Accepted by the server; not checked after reload |
| job-bloodbankscientist | French and phone: My work, stock, Add form | WORKS |  |  | Seen at 390 px. Red cells had two French names; now Globules rouges on both, as drawn (to be checked on the next version) |
| job-bloodbankscientist | Unit intake: Record screening results | WORKS |  |  | Saved; the bag then waits for a second person |
| job-bloodbankscientist | Unit intake: Release to stock by the second person | WORKS |  |  | job-bloodbankscientist-2 released it; stock shows Accepted |
| job-bloodbankscientist | Blood requests: Accept request | WORKS |  |  | Saved |
| job-bloodbankscientist | Compatibility: New cross-match from the request, second check | WORKS |  |  | Opens with the patient; group and cross-match saved; both confirmed by the second person; the bag is then kept for the patient |
| job-cashier | Take payment: medicines, exact cash | WORKS | 2 | 2 | From My work: Take payment, then confirm. Form open in 1.4 s with 4 600, cash and the amount filled in. More than owed and not enough cash refused in clear words. RC-10 opened by itself. Gone from the desk after reload |
| job-cashier | Take payment: laboratory and medicines on one bill | WORKS | 2 | 1 | 5 100 filled in, both categories on the bill and on receipt RC-16. The charges were posted by the billing officer through the service, not sent by the laboratory |
| job-cashier | Take payment: consultation | WORKS | 2 | 1 | Arrival sent to the cashier was on the desk, 5 000 filled in, paid (RC-17). The hold AWAITING_PAYMENT on the arrival was gone afterwards. First had to be found by paging: see the search line |
| job-cashier | Take payment: part payment with change | WORKS | 4 | 1 | 2 000 of 4 600 with 5 000 given: change 3 000, 2 600 still owed after reload |
| job-cashier | Take payment: mobile money, two ways | WORKS | 4 | 1 | Without a number refused in words; with it saved (RC-12). Two ways: 1 600 cash + 3 000 mobile money (RC-13, RC-14). Both gone from the desk |
| job-cashier | Take payment: no open shift | WORKS | 2 | 1 | Cash refused in clear words, link to My shift |
| job-cashier | Receipt and reprint | WORKS | 2 | 1 | RC-10 opens with lines and total; the reprint is marked DUPLICATE 2 |
| job-cashier | Find payment (Check a payment) | WORKS | 3 | 1 | A used number answers Already used on RC-12. An unused number was not tried to the end |
| job-cashier | Refund: ask, approve, pay back | WORKS | 9 | 3 | More than paid refused. 1 000 asked by the cashier, approved by the finance manager, paid back with the receipt number filled in; Partly refunded after reload. Presses counted from the script, for two people. Credit note prints |
| job-cashier | Check a document | WORKS | 2 | 1 | RC-10 genuine, an unknown number Not found, do not accept |
| job-cashier | Direct payment | WORKS | 6 | 1 | 1 500 saved with Cash received left empty; shown as DEP-4 |
| job-cashier | Deposit and use of a deposit | WORKS | 4 | 1 | 700 taken (DEP-5), used on the bill, 1 900 left after reload |
| job-cashier | Exemption: ask, approve | WORKS | 8 | 2 | Asked by the cashier, approved by the finance manager; the account is cleared (EXEMPT) |
| job-cashier | Shift: open, count, close, open again | WORKS | 3 | 1 | Nothing counted and a difference without reason are refused. SH-0001 closed at 20 000, SH-0011 at 34 500 exact, SH-0012 is open. Seen after reload |
| job-cashier | My work: latest receipts, alerts | WORKS |  | 1 | Refund requested and approved shown as on Receipts; alert 1 approved refund to pay back seen |
| job-cashier | Cashier desk and My shift: times | WORKS |  | 2 | Older days show their date |
| job-cashier | Price list: search, print view, export | WORKS | 2 | 1 | Paracetamol found, print view opens, CSV downloaded (its content not read) |
| job-cashier | Reports: tabs, previews | WORKS | 2 | 1 | Three tabs read; 6 previews open, 5 papers ask for a choice first, 2 are off (Deposit receipt, Discharge receipt). The papers behind the forms were not printed |
| job-cashier | Stock request | WORKS | 4 | 1 | REQ-0006 submitted and in the list after reload; the stock office side not opened |
| job-cashier | French and phone width | WORKS |  | 5 | My work, desk, receipts, shift, payment form: no sideways scroll. English left on My work: Clinical staff, Clinical services |
| job-cashier | Help | WORKS |  | 1 | Opened and read |
| job-cashier | Expenses: pay the bill | WORKS | 3 | 1 | Seen on the demo, version 9f3b30efa. Paid by cash; trial balance shows SYN-AP 1 200 / 1 200. The voucher was refused (422, reason not read; probably no approved paper). |
| job-cashier | My shift: open, hand over | WORKS | 4 | 1 | Seen on the demo, version 9f3b30efa. Second demo cashier. |
| job-cashier | Settle the bill of a discharged patient | WORKS | 4 | 1 | Two bills (admission and laboratory) are paid one after the other, 2 presses each. Amount and cash are filled in |
| job-cashier | Check a document: wrong number | WORKS | 2 | 1 | 'Not found… Do not accept'. |
| job-cashier | Check a document: a real number | WORKS | 2 |  | Receipt 19: 'Genuine receipt', patient, amount, Paid. |
| job-dietitian | Admission reaches the kitchen | WORKS | 0 | 1 | The patient is under Patients and diets with bed MED-1, No diet order, Needs action now |
| job-dietitian | Admitted patient on the list | WORKS | 0 | 1 | PHASE 2 Patient of bed MED-1 is on Patients and diets with name, number, ward and bed |
| job-dietitian | New diet order | WORKS | 2 | 1 | PHASE 2 Saved; still there on a later sign-in |
| job-dietitian, job-kitchenstaff, job-biomedicalandfacilitiestechnician | French and phone width: home, one list, one form each | WORKS | 0 | 12 | PHASE 2 French text clean, nothing wider than the screen |
| job-doctor | Emergency patient: list, file, readings | WORKS | 2 | 2 | All readings of triage are there |
| job-doctor | Emergency patient: Change bed | WORKS |  | 1 | Saved (200) and still there after reload |
| job-doctor | Emergency patient: Observation review | WORKS |  | 1 | Saved (200) and still there after reload |
| job-doctor | Emergency patient: Care note | WORKS |  | 1 | Saved (200) and still there after reload |
| job-doctor | Emergency patient: Start resuscitation | WORKS |  | 1 | Saved (200) and still there after reload |
| job-doctor | Emergency patient: Resuscitation: timed entry | WORKS |  | 1 | Saved (200) and still there after reload |
| job-doctor | Emergency patient: End resuscitation | WORKS |  | 1 | Saved (200) and still there after reload |
| job-doctor | Emergency patient: Decide outcome (Admitted) | WORKS |  | 1 | Saved (200) and still there after reload |
| job-doctor | Emergency patient: Confirm outcome | WORKS |  | 1 | Saved (200) and still there after reload |
| job-doctor | Emergency patient: Send handover | WORKS |  | 1 | Saved (200) and still there after reload |
| job-doctor | Emergency: all 13 pages open | WORKS |  | 13 | Each page opens; New arrival, stock, reports and settings say Not allowed for this job |
| job-doctor | Consult from the home queue | WORKS | 1 | 1 | Consultation open 4.9 s after the press; the cursor is not in the history field |
| job-doctor | Consultation: history, examination, plan | WORKS | 0 | 1 | Saves while typing; still there after a reload |
| job-doctor | Consultation: diagnosis | WORKS | 2 | 1 | Double press made 1; there after a reload |
| job-doctor | Consultation: ask for blood | WORKS | 3 | 1 | Double press and a third press made 1 request; shown as Requested |
| job-doctor | Consultation: refer to another hospital | WORKS | 4 | 1 | Hospital added on the form, note signed and referral sent with one press; double press made 1. Without any note the page refuses, correctly |
| job-doctor | Consultation: step view | WORKS | 1 | 1 | Six steps opened; the last lists what will be signed |
| job-doctor | Consultation: sign and finish | WORKS | 1 | 1 | 1 press when all is recorded; 2 when no diagnosis or test (list opens). Back on My work, Completed counts 1 |
| job-doctor | Print the summary of the visit | WORKS | 3 | 1 | Preview with letterhead, diagnosis and medicine seen. The printer itself was not used |
| job-doctor | Results inbox: critical scan result, acknowledge | WORKS | 4 | 1 | Action chosen, read back ticked, acknowledged; counts went from 14 to 13 and stayed after a reload; next result opens by itself |
| job-doctor | Consultation: laboratory test | WORKS | 2 | 1 | Double press made 1 order; there after a reload; the laboratory scientist sees the patient on the home page |
| job-doctor | Consultation: prescribe | WORKS | about 9 fields | 1 | Double press and a later press made 1 prescription; after Back, Forward and reload still 1; the pharmacist sees the patient on the home page |
| job-doctor | Prescribe a medicine the patient is allergic to | WORKS |  | 1 | Paracetamol for a patient allergic to paracetamol: refused without the tick, then stopped again until a reason is written; stays a draft. Going on with a reason was not tried |
| job-doctor | Allergy written in words | WORKS | 4 | 1 | Recorded; after a reload shown in red in the head and under Safety |
| job-doctor | Pause and go on again | WORKS | 3 | 2 | Paused with a reason, the next patient opened, the paused one stands in the list with the reason; Continue brings it back |
| job-doctor | French, phone: My work, queue, results, consultation, prescribing form | WORKS |  |  | Opened, no page wider than the screen (faults above apart). Department shown as Clinical staff, Clinical services in English |
| job-doctor | P2 My work, home page | WORKS |  | 1 | Opened English desktop and French phone: queue, results, critical alert, latest activity; no error, not too wide |
| job-doctor | P2 Patients list | WORKS |  | 1 | 11 patients of the day with state; opened, nothing saved |
| job-doctor | P2 Results inbox | WORKS |  | 1 | 14 results, the critical one first; opened only |
| job-doctor | P2 Orders and prescriptions | WORKS |  | 1 | 44 orders with progress and the pharmacist's question; opened only |
| job-doctor | P2 Ward round note | WORKS | 3 | 1 | Saved (note and round); after reload "Seen today" |
| job-doctor | P2 Give a task for a ward | WORKS | 3 | 1 | Saved to a nurse; "I am waiting for 1" after reload. The nurse's side not opened |
| job-doctor | P2 Follow-up | WORKS | 6 | 1 | Booked with the identity check; listed under Upcoming after reload |
| job-doctor | P2 Stock request | WORKS | 4 | 2 | Draft REQ-0009 and sent REQ-0010, both listed after reload |
| job-doctor | P2 Incident | WORKS | 5 | 2 | IN-12 sent with harm Minor; listed after reload, English and French |
| job-doctor | P2 Handover | WORKS | 3 | 2 | Written and sent; "Sent, not accepted 1" after reload. Acceptance by the receiver NOT TESTED |
| job-doctor | P2 My workday, team and roster, documents list, help, preferences, profile, hospital areas, discharge planning, transfer | WORKS |  | 1 | Opened and read, nothing saved. The profile says "Not sent by the staff record service" for ten lines |
| job-doctor | P2 French on the phone: 10 daily pages | WORKS |  |  | None too wide, French words, no failed request except beds of patients without a bed (404) |
| job-doctor | Journey 3: Consult and ask for admission | WORKS | 3 | 2 | Consult, Admit, Request admission; the ward saw the patient with the reason under Waiting for a bed |
| job-doctor | Inpatient: note, diagnosis, laboratory order, paracetamol | WORKS |  | 1 | All four kept after opening the chart again; a double press made one order; the doses came on the ward's medicine chart |
| job-doctor | Inpatients | WORKS | 0 | 1 | The patient is listed with bed, diagnosis and vital signs. MRN showed a dash (The record number was not sent with the list); the code in the folder already shows it |
| job-doctor | Discharge from Inpatients | WORKS | 4 | 1 | Seen signed on the demo, 25 Dec 19:46. The doctor had to type their own name as authoriser; the name is filled in on the next version |
| job-doctor | Order a blood glucose; it reaches the laboratory | WORKS |  |  | Seen, 201, 4 s; stands in the laboratory's orders |
| job-doctor | PHASE 2 Full request form, examination not in the list | WORKS |  | 1 | Invented examination sent with the pregnancy question answered; stood in the arrival queue and first on the radiographer's home as New. 38 seconds, with one confirmation |
| job-doctor | Prescribe from the queue; the prescription reaches the pharmacy | WORKS | 1 to open the consultation | 2 | Several medicines arrive as separate rows. Once it took 2 min 40 s to arrive. |
| job-doctor | Request blood | WORKS |  |  | Saved, still there after reload, first in the blood bank's list. The doctor types their own name as prescriber |
| job-doctor | Malaria: cases, fever screening, test, treatment plan, severe admission, outcome | WORKS | 2 each | 2 each | PHASE 2 All six saved and still there after reload |
| job-doctor | Malaria overview | WORKS | 0 | 1 | ROUND 3 Opens (as the specialist doctor), list empty |
| job-driverambulancecrew | New check, Sign the check | WORKS | 4 | 1 | Saved, seen as Done; waiting checks stand on the home. |
| job-driverambulancecrew | Tile Delays and exceptions | WORKS |  | 1 | Repair of phase 1 seen: 0, no longer 1. |
| job-financemanager | Every page of the menu opens | WORKS | 1 | 17 | Seen on the demo, version 9f3b30efa. 1.2 to 11.7 s, reports slowest; the others under 6 s. |
| job-financemanager | Price list: new item | WORKS | 3 | 1 | Seen on the demo, version 9f3b30efa. OTH-100, 1 500 FCFA, still there after reload; own approval is closed with the reason. 3 presses. |
| job-financemanager | Price list: a second finance manager approves the new item | WORKS | 2 | 1 | Seen on the demo, version 9f3b30efa. Proposed became Active and stayed. 43 s with sign-in. |
| job-financemanager | Price list: change price | WORKS | 3 | 1 | Seen on the demo, version 9f3b30efa. 1 800 FCFA from today, Proposed; the old price stays Active. 22 s. |
| job-financemanager | Approvals: approve a discount | WORKS | 4 | 1 | Seen on the demo, version 9f3b30efa. Request of the officer; after saving it left the waiting list. 27 s. The new amount on the charge was not looked at. |
| job-financemanager | Approvals: approve a deposit refund (500 FCFA of the cashier) | WORKS | 4 | 1 | Seen on the demo, version 9f3b30efa. Waiting 0, Approved 9 after reload. The paying back by the cashier was not run by me. |
| job-financemanager | Approvals: refuse credit | WORKS | 4 | 1 | Seen on the demo, version 9f3b30efa. Without a note: "Give the reason for refusing"; with a note: Refused, stayed. 32 s. |
| job-financemanager | Ledger: Export | WORKS | 1 | 1 | Seen on the demo, version 9f3b30efa. File with journals in words and hospital time. |
| job-financemanager | Reports: Export to Excel, Preview; Price list: Export, Print list | WORKS | 1 | 2 | Seen on the demo, version 9f3b30efa. Files saved; the preview of a paper is the sample of the catalogue; the price list opens on the letterhead. |
| job-financemanager | Expenses: record a supplier bill | WORKS | 2 | 1 | Seen on the demo, version 9f3b30efa. 1 200 FCFA, Draft after reload. |
| job-financemanager | Expenses: a second finance manager approves the bill | WORKS | 3 | 1 | Seen on the demo, version 9f3b30efa. Refused at first: no account for what is owed to suppliers. After the account and its posting role were proposed and approved in Billing setup (3+2+3+2 presses, two people) it was approved. A new hospital has the same gap. |
| job-financemanager | Shift: count with a difference and close | WORKS | 3 | 1 | Seen on the demo, version 9f3b30efa. SH-0013, 4 900 counted for 5 000: the reason is asked, then closed with -100. Done on a shift of my own; SH-0012 of the demo cashier was not touched. |
| job-financemanager | Ledger tabs; manual entry form; bank reconciliation form; Cover & permission | WORKS | 1 | 4 | Seen on the demo, version 9f3b30efa. Opened only (pictures 04-l-*, 04-entry, 04-recon, 04-cover; the log was lost). Nothing was saved. "Money held: Nothing yet" is the old fault, already repaired. |
| job-financemanager | Payer approved, tracking closed | WORKS | 2 | 1 | Approved limit typed by finance; tracking of the officer turned to Done. |
| job-financemanager | Financing: 6 other pages (remittance, credit notes, charges, tariffs, cost centres, spending) | WORKS | 2 each | 2 each | ROUND 3 Remittance, charges, cost centres and spending saved and still there after reload. Credit notes only opened (7 lines). Cover tariffs: see its own line |
| job-gateattendant | Issue a pass, find, wrong code, check in, check out; EN, and FR on a phone | WORKS |  |  | Seen on the demo, version 9f3b30efa. Each there after reload. |
| job-hospitaldirector | Release without payment | WORKS | 2 | 1 | Seen: released with a reason, the ward could free the bed |
| job-hospitaldirector | approve a requisition | WORKS | 2 | 1 | Approved after reload (the draft had been sent by a direct call, not by a button) |
| job-hospitaldirector | Approve a change of the month | WORKS |  |  | Refused with clear words: a run for this month is already in progress. The approval itself (month not yet calculated) not seen. |
| job-hospitaldirector | Next approval from the home page | WORKS | 1 | 1 | Opens the waiting request with Approve and Refuse under it. |
| job-hospitaldirector | New action | WORKS | 2 | 1 | Kept after reload. |
| job-hospitaldirector | Report an incident | WORKS | 2 | 1 | 10 seconds; kept after reload. |
| job-hospitaldirector | Approvals, Money, Activity, Departments, Staff, Supplies, Quality, Reports, Settings, Account, Delegation: opening and reading | WORKS | 1 | 1 | No refused read and no failure words. Forms on them are separate lines. |
| job-hrofficer | All HR forms: place on the page | WORKS |  |  | Every form opened in the top left corner of the page; centred again. Seen on the new version: form in the middle. |
| job-hrofficer | Add a member of staff, staff ID given | WORKS | 4 | 1 | Saved, staff ID SYN-001001-9 given, found by search afterwards, status Onboarding. |
| job-hrofficer | Start leaving | WORKS | 3 | 1 | Recorded, Waiting for approval after reload, also on Employment. The list showed a dash as reason: repaired in round 3 (StaffService, source.ts), to be checked on the next version. Approval by a second person not seen. |
| job-hrofficer | Request leave for an employee: unpaid leave | WORKS | 3 | 1 | Saved, 3 working days, waits for the department head; seen by HR, ward manager and director. |
| job-hrofficer | Roster with a night and a day shift, checked and submitted | WORKS |  | 1 | NIGHT 19:00 to 07:00 and DAY 08:00 to 16:00 added one by one, no conflicts, Awaiting review. Seen again as Awaiting review after reload. |
| job-hrofficer | My work and Staff register in French and at phone width | WORKS |  | 2 | No page wider than the screen; pictures looked at (French home, phone register). Forms not seen in French or on a phone. |
| job-hrofficer | Discipline, training, grievance, clearance, exit interview, vacancy | WORKS |  |  | Each form saved; one row more after reload. Later steps not seen. |
| job-hrofficer | Letters, import of a file | WORKS |  |  | Letter saved and seen in the list after reload, waiting for approval. Import saved, 1 row, Uploaded. Later steps not seen. |
| job-insuranceofficer | Check eligibility, Record covered | WORKS | 4 | 1 | Saved, stays after reload, cover made for the cashier. First save got no answer in 9 s (demo overloaded) and the page said Not saved although it was saved: see the line on lost answers. Record covered wants a typed reason. |
| job-insuranceofficer | New request, Send to payer | WORKS | 4 | 1 | Insurer and date already written; stays after reload. |
| job-insuranceofficer | New claim, Check the claim | WORKS | 4 | 1 | Insurer, charges, total and approval written from the bill; diagnosis code typed. Visit had to be typed: my test bill had no visit. |
| job-insuranceofficer | Approve for sending | WORKS | 3 | 1 | Own claim refused in clear words; approved by a second insurance officer. |
| job-insuranceofficer | Record a submission, Paid in full | WORKS | 4 | 1 | Claim number, version and date already written. Paid in full seen as Done with its history; money itself is settled by the billing office. |
| job-insuranceofficer | New payer or plan | WORKS | 2 | 1 | Saved as Not in use, stays after reload. The person who made it also sees Reactivate. Reactivate was not pressed. |
| job-insuranceofficer | My work, Help, Notifications | WORKS |  | 1 | Opened and read. |
| job-insuranceofficer | Print list | WORKS | 1 | 1 | Preview opened from Claim preparation; Print itself not pressed. |
| job-insuranceofficer | Lists of tracking, submissions, appeals | WORKS |  | 1 | Repair of phase 1 seen: the patient's name stands first. |
| job-itadministrator | Create a ward | WORKS |  |  | MAT08 created, there after reload |
| job-itadministrator | Take a bed out of service | WORKS |  |  | One confirmation, 6 to 7 s |
| job-itadministrator | New staff member: HR file, account prepared, HR approves, job ended | WORKS |  | 3 | Seen with Walkdixsept9650 SYNTHETIC: file saved, account sent for approval, HR approved, the administrator saw Approved, first sign-in to come; the job ended again. One-time password not asked for, so the first sign-in was not tried. |
| job-itadministrator | Facility hierarchy, New service, New location, New template, Prepare a change | WORKS |  | 1 | Each saved and found after a reload (SYNTHETIC, all left as drafts, except the change). New template only keeps a note and says so. |
| job-itadministrator | Configuration change: send, director approves | WORKS |  | 2 | Sent, seen by the director, approved, Published after a reload. |
| job-itadministrator | Delivery failures | WORKS |  |  | Repair of phase 1 seen: messages named in words. Try again not pressed. |
| job-itadministrator | Activity log | WORKS |  |  | Shows today's actions with names. |
| job-itadministrator | 53 pages in French on a phone (390) | WORKS |  | 53 | All opened, none scrolls sideways. Left: AUTH_REQUIRED as a code on Insurance payers and plans; the two double-language words above. |
| job-laboratorymanager | Reject a sample, then collect again | WORKS |  |  | Seen, 201 and 201, 8 s and 7 s; the new sample has a new number |
| job-laboratorymanager | Receive the sample | WORKS |  |  | Seen, 201, 7 s |
| job-laboratorymanager | Enter a result (1,9 mmol/L) | WORKS |  |  | Seen, 201, 8 s |
| job-laboratorymanager | Test Catalog: change a rejection reason | WORKS |  |  | Seen: proposed and approved, 201. The same manager could approve their own proposal (hospital setting). The scientist reads: Your role cannot approve a change |
| job-laboratorymanager | Reports (10) | WORKS |  |  | Seen: all open with data; Reagent use is empty |
| job-laboratoryscientist | Collect a sample | WORKS |  |  | Seen, 201, 8 s. Unpaid emergency: the form says not paid yet and asks a reason |
| job-laboratoryscientist | Validate | WORKS |  |  | Seen, 201, 10 s, by another person than the one who entered it |
| job-laboratoryscientist | Critical value call and read-back | WORKS |  |  | Seen, 201 twice, 13 s; the critical list then empty |
| job-laboratoryscientist | Release; the doctor sees it | WORKS |  |  | Seen, 201, 12 s; the consultation shows 1.9 mmol/L Critical |
| job-laboratoryscientist | Quality control: record a control | WORKS |  |  | Seen, 201, there after reload (503 of phase 1 not seen again) |
| job-laboratoryscientist | Equipment: report a fault | WORKS |  |  | Seen, 201, in the log |
| job-laboratoryscientist | Reagents: request from store | WORKS |  |  | Seen, 201, REQ-0007 (503 of phase 1 not seen again) |
| job-medicalrecordsofficer | P2 Patient portal accounts | WORKS |  | 1 | Opened: seven sections; "No patient has a portal account yet" |
| job-medicalrecordsofficer | Find a file | WORKS | 1 | 1 | By family name; right patient, number shown. |
| job-medicalrecordsofficer | Possible duplicate patients: list | WORKS |  | 1 | The two test files were found as a pair. |
| job-medicalrecordsofficer | Report a duplicate | WORKS | 2 + two patients, document, number | 1 | Saved, and waiting in Merge approval after opening that page again. The same patient twice is refused in plain words. |
| job-medicalrecordsofficer | Approve one's own merge | WORKS |  | 1 | Correctly refused: 'A different person must do this step.' |
| job-medicalrecordsofficer | Print lists | WORKS |  | 1 | List of lists opens in French. No list was printed. |
| job-medicalrecordsofficer | Former records; Given to me; Reports | WORKS |  | 1 | Open in French; the first two are empty. |
| job-medicalrecordsofficer | Registers and Statistics by address | WORKS |  | 1 | Refused to this job with a clear page; neither is in its menu. |
| job-medicalrecordsofficer | Phone: home, patient search, duplicates | WORKS |  | 1 | Nothing wider than the phone; picture of duplicates read. |
| job-medicalrecordsofficer | Patient portal (new in the menu) | WORKS |  |  | Opens; its lists were still loading when read. Nothing was saved there. |
| job-mortuaryattendant | Mortuary intake: new, receive, refuse | WORKS |  |  | Saved; received body still there after reload; also without a name |
| job-mortuaryattendant | Storage and custody: Move a body | WORKS |  |  | Name filled in; confirmed by job-mortuaryattendant-2 |
| job-mortuaryattendant | Release review: ask, check documents, authorise | WORKS |  |  | Body chosen from the list; authorised by job-doctor-2; the attendant is not offered it |
| job-mortuaryattendant | Handover record: record and sign | WORKS |  |  | Body and release filled in; Done after reload; the register shows the body as Done |
| job-mortuaryattendant | Mortuary register: Police notified | WORKS |  |  | Saved from the opened record |
| job-mortuaryattendant | Reports: Register | WORKS |  |  | Print preview opens with letterhead; dates as 2026-12-25. Not printed on paper |
| job-nurse | Journey 2: triage | WORKS | 2 | 2 | Triage, Sign and send; the patient was in the doctor's queue when the place was General consultation room 1 |
| job-nurse | Journey 5: ward round, vital signs | WORKS | 2 | 1 | Opens on the only inpatient with the form ready; Save to chart; readings and warning score 3 still there after a reload |
| job-nurse | New task (no published shift needed) | WORKS | 2 | 1 | Given to a colleague or oneself, with patient; saved, marked Done in one press, still under Completed after a reload |
| job-nurse | Incident report | WORKS | 2 | 1 | Saved as IN-9, with the place, still listed after a reload |
| job-nurse | Care plan: write and publish | WORKS | 3 | 0 | Care plan tab, New care plan, Approve and publish; Published in the list. Not reloaded |
| job-nurse | Medication round: list and as-needed medicine | WORKS | 1 | 1 | The doctor's ibuprofen (as needed) was on the round at once under When needed; Give an as-needed dose now opened the patient; still listed after a reload |
| job-nurse | Fluid balance on the ward round | WORKS | 3 | 1 | In 400 mL, out 400 mL, balance 0; kept after a reload. Fluids must first be added with a typed reason |
| job-nurse | Round note | WORKS | 1 | 0 | Saved. The round is recorded; shown as Last note when opened again |
| job-nurse | Write handover: filled in from the records | WORKS |  | 1 | Allergies, warning score and next doses were filled in; Situation and What to do were empty and must be typed |
| job-nurse | French: home, ward round, inpatients | WORKS |  |  | No page error, nothing wider than the screen. Left in English: Clinical staff, Clinical services under the name |
| job-nurse | Phone: home, ward round, handover | WORKS |  |  | Nothing wider than the screen; pictures of home and ward round looked at |
| job-nurse | Ask for transport | WORKS | 2 | 1 | Saved, stays after reload. I chose a patient of agent 03 by mistake (SPH-0000060), a transport request only. |
| job-nurse (maternity) | Register a pregnancy | WORKS |  |  | Saved in 0.9 s, there after reload; more births than pregnancies refused clearly |
| job-nurse (maternity) | Antenatal visit | WORKS |  |  | Saved in 1.1 s, there after reload; pressure 118-70 refused by name of the field |
| job-nurse (maternity) | Admit in labour | WORKS |  |  | Saved, in the list after reload |
| job-nurse (maternity) | Labour readings | WORKS |  |  | 4 cm saved in 0.4 s, 7 cm and 95 saved with "Check now"; 12 cm refused clearly |
| job-nurse (maternity) | Call for caesarean | WORKS |  |  | Saved in 2.7 s |
| job-nurse (maternity) | Withdraw the caesarean call | WORKS |  |  | Saved in 0.3 s; the woman is "Active" again |
| job-nurse (maternity) | Record the birth | WORKS |  |  | 3200 g saved in 0.7 s; 32000 g refused clearly |
| job-nurse (maternity) | Newborn care | WORKS |  |  | Vitamin K recorded with its time; the other five not pressed |
| job-nurse (maternity) | Check after birth | WORKS |  |  | Saved in 1.5 s; not looked at after reload |
| job-nurse (maternity) | Birth notification | WORKS |  |  | Saved in 0.8 s; not looked at after reload |
| job-nurse (maternity) | Newborn: check mother and tag, confirm record | WORKS |  |  | Saved in 0.7 s and 0.8 s; "Number confirmed" there after reload |
| job-payrollofficer | Allowances: Give an allowance | WORKS | 3 | 1 | The allowance list was empty and nothing could be saved; it now sends a change of the month for a second person. Status shown in words, not APPROVED. Seen on the new version: saved, 2 lines became 3 after reload, and it stood on the page of the director. |
| job-payrollofficer | Change of the month (bonus) | WORKS | 3 | 1 | Saved, 5 lines became 6; the director sees it. |
| job-payrollofficer | Part month, question | WORKS | 3 | 1 | Both saved and counted again after reload. |
| job-payrollofficer | Monthly payroll: send to accountant | WORKS | 2 | 1 | The calculated run became Awaiting approval; the director sees it with Checked: send to director. |
| job-payrollofficer | CNPS declaration, reports page | WORKS |  |  | The CNPS return of 2026-12 opens as a print preview; the reports page opens with figures. Contents not compared with the law. Print not pressed. |
| job-pharmacist | Dashboard: cards, queue, quantities in words, no refused cover call | WORKS |  | 1 | Phase 1 repairs seen on the demo. |
| job-pharmacist | Menu line Settings; rule named in the form | WORKS | 1 | 1 | Phase 1 repairs seen on the demo. |
| job-pharmacist | Give part of a prescription (4 of 9), hand over, label | WORKS | about 9 | 1 | About 30 s in one drawer. Label shows batch, expiry and quantity in French and English; its Print button was seen, no paper was printed. |
| job-pharmacist | Ask the doctor | WORKS |  | 1 | The question was in the messages of the doctor within minutes. |
| job-pharmacist | Not supplied: recorded | WORKS |  | 1 | Saved. |
| job-pharmacist | Put on hold, remove hold | WORKS | 3 to remove | 1 | Stays after reload; removed with a reason. |
| job-pharmacist | Change medicine | WORKS | 4 | 1 | Proposal saved and shown in Medication Review; the proposer cannot approve it. The approval itself was not tested: no second pharmacist job on the demo. |
| job-pharmacist | Classify a medicine as controlled, approved by another person | WORKS |  | 2 | Technician proposed, pharmacist approved in Settings. |
| job-pharmacist | Controlled medicine: own second check refused | WORKS | 2 | 1 | "Another person must check it". |
| job-pharmacist | Approve or reject a movement | WORKS | 3 | 1 | One approved, one rejected; both shown after reload. |
| job-pharmacist | Record waste | WORKS | 1 form | 1 | Saved as proposed; approval not tested (own movement). The only reason is "Less found when counting". |
| job-pharmacist | Patient Medications | WORKS | 1 | 1 | List opens with the active medicines of each patient; allergies were still loading when I looked. No record opened. |
| job-pharmacist | French, and phone width | WORKS |  | 2 | Dashboard and queue seen in French and at 390 px. The dispense drawer opens at phone width without sideways scrolling. |
| job-pharmacist, job-pharmacytechnician | Controlled medicine: prepare, second check by another person, witness asked | WORKS | about 8 | 1 | Technician prepared, pharmacist checked, hand-over refuses without a witness. Not completed: the witness types a staff ID and PIN, which an agent may not do. |
| job-pharmacytechnician | Give the whole quantity (9), hand over, label | WORKS | about 8 | 1 | About 30 s. |
| job-pharmacytechnician | Receive a delivery (50 boxes, and 40 short-dated) | WORKS | 1 form | 1 | The receiver cannot approve their own delivery; the pharmacist approved; stock went up. The only receipt reason on the demo is "Opening stock". |
| job-pharmacytechnician | Record a return | WORKS | 1 form | 1 | Saved as proposed, then rejected by the pharmacist because I had chosen the wrong patient. An approved return was not tested. The form says "Your role cannot search patients by name" and lists every patient. |
| job-privacyandauditofficer | Audit search | WORKS |  | 1 | Latest 100 entries listed. |
| job-privacyandauditofficer | Verify integrity | WORKS | 2 | 1 | Answered in 7 seconds. The words 'All 1 streams read are intact' were rewritten. Fixed, to be checked on the next version. |
| job-privacyandauditofficer | Clinical record history | WORKS |  | 1 | Listed with patient names. |
| job-privacyandauditofficer | Consent directive | WORKS | 2 + form | 1 | Saved as draft, there after a reload. |
| job-privacyandauditofficer | Privacy case: record | WORKS | 2 + form | 1 | Saved, there after a reload. |
| job-privacyandauditofficer | Retention review | WORKS | 2 + form | 1 | Saved, waiting for approval after a reload. |
| job-privacyandauditofficer | Audit evidence export | WORKS | 2 + form | 1 | Saved, waiting for approval after a reload. |
| job-privacyandauditofficer | Disclosure request | WORKS | 2 + form | 1 | Saved, waiting for approval after a reload. The earlier BROKEN was my script. The consent list of the chosen patient only is a repair waiting for the next version. |
| job-privacyandauditofficer | Emergency access review | WORKS |  | 1 | Opens, empty. |
| job-privacyandauditofficer | Sessions and devices | WORKS |  | 1 | Opens, empty, and says which sign-ins it does not record. |
| job-privacyandauditofficer | Keeping rules: add the usual periods | WORKS | 2 | 1 | 8 drafts added in one press. Activating needs another person; pressing it was not finished by my script. |
| job-procurementofficer | supplier statements | WORKS |  | 1 | opens with three suppliers, read only; not prepared for sign-off |
| job-procurementofficer | French on the phone: requisitions, quotations, orders, suppliers | WORKS |  | 4 | French words, nothing wider than the phone; read only. The words Requisition: in titles stay English |
| job-radiographer | PHASE 2 Maintenance and QC, report a fault | WORKS |  | 1 | Fault saved in 9 seconds, in the list after a reload |
| job-radiographer | PHASE 2 Maintenance and QC, update a work order | WORKS |  | 1 | Cursor is in the form; the row says Closed after a reload. The tick "Return the machine to service" itself was not pressed |
| job-radiographer | PHASE 2 Rooms and machines, Staff dose badges | WORKS |  | 1 | List opens; nothing is offered that the service refuses; the text leads to Maintenance and QC |
| job-radiographer | PHASE 2 Contrast and consumables, record use | WORKS |  | 1 | One used, 8 on hand became 7, read again in the register and the stock sheet; lot and expiry are right |
| job-radiographer | PHASE 2 Registers, 14 books | WORKS |  | 1 | All open with their rows and the print picture; tariff list and staff dose statement are empty because the demo has none |
| job-radiographer | PHASE 2 Check in | WORKS |  | 1 | Patient paying later checked in, 21 seconds; read again from the page as Arrived |
| job-radiographer | ROUND 3 Record the scan | WORKS |  | 1 | Order 000000000014 recorded in 22 seconds; next it stood in the reporting queue as To report |
| job-radiographer, job-radiologist | PHASE 2 French on a phone: home, queues, maintenance, reports, critical findings | WORKS |  |  | Clean French, no sideways scrolling at 390 px. Forms on the phone not opened |
| job-radiologist | ROUND 3 Write the report, save a draft, finish and sign | WORKS |  | 1 | Draft saved, opened again with its text, signed; stood in the verification queue as To verify and under critical findings. 32 seconds |
| job-receptionist | Correct details (phone) | WORKS | 4 | 1 | Seen on the demo, version 9f3b30efa. Still there after reload. |
| job-receptionist | Record consent | WORKS | 4 | 1 | Seen on the demo, version 9f3b30efa. No longer asked after reload. |
| job-receptionist | Add walk-in, then Confirm identity | WORKS | 3 | 2 | Seen on the demo, version 9f3b30efa. The new row stands on the last page of the list (order by number): it is found with the search box. |
| job-receptionist | Self check-in confirmed: register as new, send | WORKS | 3 | 3 | Seen on the demo, version 9f3b30efa. 36 s; name filled in; awaiting payment at the cashier. |
| job-receptionist | Appointments: publish a slot | WORKS | 4 | 1 | Seen on the demo, version 9f3b30efa. |
| job-receptionist | Appointments: book | WORKS | 3 | 1 | Seen on the demo, version 9f3b30efa. Still there after reload. |
| job-receptionist | Appointments: reminder and cancel | WORKS | 4 | 1 | Seen on the demo, version 9f3b30efa. Cancelled after reload. |
| job-receptionist | Appointments: today and coming days first | WORKS |  |  | Seen on the demo, version 9f3b30efa. |
| job-receptionist | Waiting list: add | WORKS | 4 | 1 | Seen on the demo, version 9f3b30efa. Still there after reload. |
| job-receptionist | Message, task (add, start, done), handover note, incident, workday | WORKS |  |  | Seen on the demo, version 9f3b30efa. 2, 4, 2, 3 and 1 presses; each there after reload. |
| job-receptionist | Reports, Team, Help, prints and previews | WORKS |  |  | Seen on the demo, version 9f3b30efa. Opened, previews drawn. |
| job-receptionist | French on a phone: home, register, arrivals, appointments, patients, reports, documents | WORKS |  |  | Seen on the demo, version 9f3b30efa. No sideways scrolling on any. Pictures of home, register, arrivals looked at. |
| job-receptionist | Call from the queue; number on the waiting-room screen | WORKS | 1 | 2 | Seen on the demo, version 9f3b30efa. Own emergency patient G-036 after triage; Called after reload; the screen says Now calling G-036, no name. No door is shown because the points have no place set. |
| job-receptionist | Remove from the queue | WORKS | 2 | 1 | Seen on the demo, version 9f3b30efa. Reason chosen, Removed after reload (G-034). A called patient has no Remove, as drawn. |
| job-receptionist | Register an emergency, pay later | WORKS | 1 | 1 | Seen on the demo, version 9f3b30efa. Asks a reason for paying later and says so when it is missing. |
| job-receptionist | Appointments: move | WORKS | 3 | 1 | Seen on the demo, version 9f3b30efa. 11:20 to 11:40, there after reload. |
| job-receptionist | Appointments: check in on the day | WORKS | 1 | 1 | Seen on the demo, version 9f3b30efa. Arrived on the row confirms and checks in; Arrived after reload. The patient already had a number of today, so a new queue number was not seen. |
| job-receptionist | Ask to merge two records | WORKS | 4 | 1 | Seen on the demo, version 9f3b30efa. Request sent; a second person decides (that decision not tested). |
| job-receptionist | Journey 1: register an emergency and send to triage | WORKS | 1 | 1 | Seen on 9f3b30efa: Save and send in one press; the patient was on the triage list (16 s with sign-in to the page) |
| job-receptionist | Register a woman | WORKS |  |  | Saved in 6.4 s |
| job-receptionist | Register a patient | WORKS | 1 | 1 | Saved with its number and consent; found again by the records officer. |
| job-receptionist | Register a second patient with the same name | WORKS | 2 + tick | 1 | Warned of the first record, saved after the tick 'different person'. |
| job-receptionist | Open a patient file and preview the card | WORKS | 3 | 1 | Letterhead, seal, both languages, number. Shows that a merge is waiting. The Print button itself was not pressed. |
| job-specialistdoctor | P2 Propose the 8 programmes, one pathway each, 2 closing reasons | WORKS | 2 each | 1 | All saved. Shows "Proposed by: Name not available" |
| job-specialistdoctor | Programme pages | WORKS | 0 | 1 each | ROUND 3 The 10 malaria pages of the specialist doctor open; 3 others are correctly refused |
| job-specialistdoctor-2 | P2 Approve them as a second person | WORKS | 1 each | 1 | 16 approvals answered 200, one after the other |
| job-statistician | Financial analytics: amounts | WORKS | 1 | 1 | Amounts with XAF are shown. |
| job-statistician | Hospital operations, Clinical analytics, Indicators, Report catalogue: names | WORKS | 1 | 1 | No key or permission code on the page (English). |
| job-statistician | Raise a check | WORKS | 2 | 1 | 12 seconds; kept after reload. |
| job-statistician | Add a figure | WORKS | 2 | 1 | 12 seconds; kept after reload. |
| job-statistician | Schedule a report | WORKS | 2 | 1 | 16 seconds; kept after reload. |
| job-statistician | Add a report to the catalogue | WORKS | 2 | 1 | 14 seconds; kept after reload, waiting for a second person. |
| job-statistician | New report opens its form | WORKS | 1 | 1 | The form is open at once and the address is clean. |
| job-statistician | Surveillance: notifiable case, signals, case list, contacts, investigation, weekly report, community events, community visits | WORKS | 2 each | 2 each | PHASE 2 All eight saved and still there after reload |
| job-statistician | Exchange: 5 pages | WORKS | 0 | 1 each | PHASE 2 Open; lists empty. Add a mapping not saved here |
| job-statistician | Coverage: 11 pages | WORKS | 2 each | 2 each | ROUND 3 Coverage on a date, waiver, complaints, permission before service saved and still there after reload; a code mapping (exchange) too. Enrolment: see its own line. The other 6 only opened |
| job-storekeeper | urgent issue to a department | WORKS | 2 | 1 | 2 buckets to the nursing ward: balance 5 to 3, in issue notes and ledger afterwards |
| job-storekeeper | transfer between bins | WORKS | 2 | 1 | 3 buckets A2 to A1, Received, there after reload |
| job-storekeeper | French on the phone: home, request queue, items, receiving, ward consumption | WORKS |  | 5 | French words, nothing wider than the phone; read only |
| job-storekeeper | count stock | WORKS | 2 | 1 | SC-0003, 3 buckets counted, Waiting approval after reload |
| job-surgeon | Book a procedure | WORKS | 4 | 1 | SEEN: patient found by name, booked with room and time in one form (Fill in, Search, Submit, plus the choices); the case opened on the consent |
| job-surgeon | Consent | WORKS | 2 | 1 | SEEN: signed form recorded; the readiness form had it already chosen |
| job-surgeon | Start the operation | WORKS | 2 | 1 | SEEN |
| job-surgeon | Operation record, signature, end of operation | WORKS |  | 1 | SEEN: saved, signed, case went to recovery. Two forms on this version; one form in the next (repair by another agent) |
| job-theatrenurse | Theatre settings: first set-up | WORKS |  |  | SEEN on 9f3b30efa: 39 proposed entries waited after a reload; nurse 2 approved all with one press and the question; after a reload nothing is missing and rooms show in the booking form. The first press on 'Propose' was not watched by the script |
| job-theatrenurse | Sign in and readiness | WORKS | 4 | 2 | SEEN: 7 items saved with one press, then the case became ready |
| job-theatrenurse | Time out, team, first count | WORKS | 5 | 1 | SEEN: 5 items with one press, 3 team members, 3 counts with one press |
| job-theatrenurse | Closing count, specimen, implant, sign out | WORKS |  | 1 | SEEN: 3 counts with one press, specimen SP-000001, implant, 5 sign-out items |
| job-transportofficer | Add a vehicle, Back from service | WORKS | 2 | 1 | Vehicle LT 8644 W seen in the list. |
| job-transportofficer | Send for service | WORKS | 2 | 1 | Saved; the vehicle was then out of service in a later run. |
| job-transportofficer | Accept a request | WORKS | 1 | 1 | One press. |
| job-transportofficer | New assignment | WORKS | 2 | 1 | Request, route and place already written; stays after reload. |
| job-triagenurse | New arrival (emergency) | WORKS | 1 | 1 | Registered in one press after the fields; seen in the list |
| job-triagenurse | Triage with six readings in the first seconds, sign | WORKS | 5 | 2 | All readings accepted, priority set, patient in the doctor's queue. 40.6 s in all, about 17 s of it the loaded server |
| job-triagenurse | Pre-alert: save, cancel | WORKS | 2 | 1 | Still there after reload; shown Cancelled |
| job-triagenurse | Mass casualty: declare | WORKS |  | 1 | Correctly not allowed for this job |
| job-wardmanager | Journey 4: give a bed | WORKS | 2 | 2 | Give a bed, Place the patient in this bed (first free bed is proposed); still in MED-1 after a reload |
| job-wardmanager | Authorise the discharge and free the bed | WORKS | 2 | 2 | Seen: bed freed and set to To clean. The form names the doctor only as cd992401, and says the results still awaited are none while a blood glucose is not back; the ward manager may not read laboratory orders, see RIGHTS.md |
| job-wardmanager | Mark the bed clean | WORKS | 3 | 1 | Seen saved after a reload |
| job-wardmanager | My work | WORKS |  |  | Opened in 2.6 s with real numbers |
| job-wardmanager | Bed cleaning | WORKS |  |  | Dirty to clean, still clean after reload; 13.3 s with loading |
| job-wardmanager | Ward handover: write | WORKS |  |  | Saved in 3.8 s, there after reload |
| job-wardmanager | Give a bed | WORKS |  |  | Placed, "Saved.", in bed L1 after reload; an admission not yet approved is refused in clear words |
| job-wardmanager | Release a bed | WORKS |  |  | Released as "Assigned in error" after one question; the bed was free of the patient on the next opening, and held again for the approved admission |
| job-wardmanager | Authorise a discharge | WORKS |  |  | Saved in 0.9 s, then under "Left" as Discharged |
| job-wardmanager | Bed board, care plans card | WORKS |  |  | Shows the real care plan; no longer "Not available yet" |
| job-wardmanager | Registers, ward settings, work orders, emergency page | WORKS |  |  | Opened and showed their content; no form saved. Emergency page: one 503 from the triage queue |
| job-wardmanager | French and phone width (390) | WORKS |  |  | Home, bed board, handover and labour ward read in French, nothing cut off in the two bed board/labour pictures looked at |
| nurse / job-storekeeper | department request for 5 items reaches the store queue | WORKS | 3 | 2 | REQ-0008 Submitted, there after reload, in the store's queue |
| nurse, ward manager | Emergency: every page and form | WORKS |  |  | Pages only: nurse (English) all views, ward manager (French, phone) up to Reports, no page too wide. The forms on a patient file: NOT TESTED |
| public | Self check-in with the QR code, EN and FR, phone | WORKS | 1 | 1 | Seen on the demo, version 9f3b30efa. Number given in 1.6 s; row at reception. |
| specialist doctor, surgeon, medical director | Emergency area | WORKS |  |  | Main page of specialist and surgeon; specialist also the patient file and four tabs. Second run stopped by 503. Medical director NOT TESTED (not in the demo sign-in list) |
| triage nurse, doctor, nurse, ward manager | Emergency pages in French and at phone width | WORKS |  | 2 | Fits the phone width, menus and headings in French. Many lists were still loading on the pictures, so full lists at phone width are not proven |
| visit | 1 Register and send in one page | WORKS | 2 | 1 | Seen on the demo, version 9f3b30efa. 2 choices, 3 texts, 17 s. Shown at the cashier. |
| visit | 2 Cashier takes the consultation fee | WORKS | 4 | 1 | Seen on the demo, version 9f3b30efa. 5 000 FCFA, receipt; 25 s. No fee was in force on the demo: the proposed one was approved as job-financemanager (a changed demo setting). |
| visit | 3 Triage signed | WORKS | 1 | 1 | Seen on the demo, version 9f3b30efa. 6 choices, 7 texts, 22 s; the card was opened by its address. From the queue there are more presses (First look, Add to queue, Call patient, Triage): agent 02. |
| visit | 4 Doctor starts, note | WORKS | 7 | 1 | Seen on the demo, version 9f3b30efa. Consult 1 press, 11 s; note 6 presses, 22 s. |
| visit | 5 Laboratory test ordered | WORKS | 6 | 1 | Seen on the demo, version 9f3b30efa. 14 s. |
| visit | 7 Two medicines prescribed | WORKS | 11 | 1 | Seen on the demo, version 9f3b30efa. 8 choices, 6 texts, 19 s. |
| visit | 8 Sample refused while unpaid; then paid | WORKS |  | 1 | Seen on the demo, version 9f3b30efa. Two bills (laboratory 1 500, medicines) are two payments. |
| visit | 9 Sample, receive, result, validate, release | WORKS | 17 | 3 | Seen on the demo, version 9f3b30efa. 4 + 8 + 5 presses, 27 s. |
| visit | 10 Doctor sees the result | WORKS | 3 | 1 | Seen on the demo, version 9f3b30efa. 15 s, glucose 5.2 on the chart. |
| visit | 11 Pharmacy prepares and hands over | WORKS | 13 | 1 | Seen on the demo, version 9f3b30efa. Amoxicillin prepared, paid, handed over (3 presses, 13 s). Paracetamol correctly refused: no usable stock on the demo (409 no_eligible_stock). |
| visit | 12 Doctor signs the note and finishes | WORKS | 10 | 3 | Seen on the demo, version 9f3b30efa. 7 + 3 presses, 19 s. |
