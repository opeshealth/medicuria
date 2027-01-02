# The goal: the hospital works with Medicuria

The one goal, order of work and timeline. Brought up to date on 2 January 2027. The state of each feature is in [the tracker](spec/TRACKER.md). What the hospital itself still has to enter or decide is in the owner's private list, because this folder is public.

## 1. What we make

Medicuria is a **hospital information system**. It runs on the hospital's own server, in English and French. One installation serves one hospital. It is not a service on the internet that many hospitals share.

It follows the patient: reception, cashier, triage, doctor, laboratory, imaging, pharmacy, ward, discharge. Around that work are money, stock, staff, and the settings of the hospital.

## 2. The goal, in one sentence

A patient who walks in is registered, pays, is seen, and leaves with a printed receipt, entered by the hospital's own staff in Medicuria, with paper ready beside them.

**That is reception, cashier, triage and doctor first.** Day one was planned for 30 December 2026 and did not take place. The owner names the new day when section 5 is done.

## 3. What counts

| Word | Meaning |
|---|---|
| **Complete** | Level ACCEPTED in the tracker: a member of the hospital's staff did it alone. Nothing less is called complete, finished or done |
| **Ready for staff** | Level SEEN and on live: used by hand in English and French, a wrong job refused, after the automatic tests passed |
| **Bug** | It does something other than its "accepted when" line, its page or its paper says |
| **Gap** | A step a person needs is missing, or is there and not connected |
| **Broken journey** | Every page works, but the patient, the sample, the medicine, the paper or the money does not reach the next person |
| **Stops the work** | Wrong patient, dose, result or money; a lost record; somebody sees what they may not; or a desk of the first days stands still |
| **Not ours** | Nobody asked for it. It is not built |

A level is worked out by the program from the files, the tests and the proof. It falls back by itself when the code changes afterwards. A page that opens, a green check or a sentence of an agent proves nothing.

## 4. What comes first

1. What **stops the work**, on live.
2. The first days: reception, cashier, triage, doctor, and what they cannot work without: sign-in, settings, printing, alerts, backup.
3. **The hospital's own data**, complete and with its real dates.
4. Laboratory, then pharmacy, then wards, then imaging. The next place opens when the one before has worked for a full day.
5. Insurance, human resources, stock and the offices; theatre and blood bank when their people, lists and rules are in the system.
6. Everything marked "later" in the tracker.

Within one place: bug before gap, gap before improvement. A new idea waits until the place it belongs to is ready.

## 5. Timeline

Days of work for the program, from 2 January 2027. Each step starts when the one before is seen to work. A date that moves is changed here the same day, with the reason.

| | Step | Aim | It is done when |
|---|---|---|---|
| 1 | Tracker, rules and check in force; old documents corrected | 2 January | `python tools/tracker.py verify` passes and every page belongs to a feature |
| 2 | The repairs already written are checked and go to the demo, then to live | 4 January | The nine desks were walked by hand, one patient from the door to the receipt |
| 3 | **Hospital mode**: the installation declares itself as what it is, a hospital with real patients, authorised by the hospital with name of the job and day | 5 January: written on 2 January and switched off; still to rehearse on a copy, there and back. Switched on only with the hospital's own authorisation | It starts without any test declaration, and refuses demo sign-in and test accounts |
| 4 | The hospital's records of the former system on live, after step 3 | 5 January, moves with step 3 | Counts and sums agree with the former system, and the report says what was not imported and why |
| 5 | Watching: errors, slowness, server down; load of a full day tried on the demo | 5 January | A made-up fault reached the person who must know, and the figures are written down |
| 6 | The bad day: power cut, a server lost, going back a version, backup restored on another machine | 6 January | Each was done once, and the record of the day was still complete |
| 7 | One person of each place does the work of section 6 on the demo | The hospital's day | Every line of section 6 has its tick |
| 8 | **Day one** | The owner names it | Section 6 on the real system |
| 9 | The next places, in the order of section 4 | One full day each | Their features are ACCEPTED |
| 10 | One software in two forms, Simple and Enterprise, chosen at installation ([decision](architecture/decisions/ADR-simple-and-enterprise-2027-01-02.md)) | After step 4. It never delays day one | The present version is saved as Medicuria Enterprise; Simple passed the same tests, and its memory and speed are written down |

## 6. Done by staff, on the real system

- [ ] Signed in with the staff number and PIN on a computer of the hospital
- [ ] Registered a patient at reception and sent them to a consultation point
- [ ] Taken a payment and printed the receipt on the hospital's printer
- [ ] Taken the vital signs and sent the patient to the doctor
- [ ] Opened the patient as the doctor, written the note, and prescribed
- [ ] Seen that prescription at the pharmacy
- [ ] Closed the cashier's day, and the cash in the drawer agreed with the system
- [ ] Made the evening backup, and somebody looked that it is there

## 7. Before the first patient

| | What | Who | Stops day one? |
|---|---|---|---|
| 1 | The newest version runs, sign-in works, a backup was made | Developer | Yes |
| 2 | Each person who works on day one has an approved account and the right job | Human resources | Yes |
| 3 | First passwords are handed over in person, and each person has signed in once | Human resources | Yes |
| 4 | At least one consultation point is open | Reception | Yes |
| 5 | Currency, ways to pay, the billing accounts, the prices of the consultations, receipt and invoice papers are approved | Finance | Yes |
| 6 | The receipt prints on the real printer, with the right name and seal | Cashier | Yes |
| 7 | Computers and network work at the four places | IT | Yes |
| 8 | Paper sheets lie ready at each place | Head of each department | Yes |
| 9 | The priority levels of triage are in force | Medical director | Yes |
| 10 | Danger limits for vital signs are in force. **Until then no alarm comes by itself, and the nurse calls the doctor** | Medical director | No, with the telephone rule |
| 11 | The list of medicines and the prescribing rules are in force. Until then the doctor prescribes on paper | Pharmacist, medical director | Before the doctor prescribes in the system |
| 12 | Prices and normal ranges of laboratory tests | Finance, laboratory | Before the laboratory opens |
| 13 | Each medicine has its rule for giving it out | Pharmacist | Before the pharmacy opens |

Only the person named may do a step. An agent never enters an approval, a price, a normal range or a danger limit, and never signs in as a member of staff.

**The way back.** Paper first: every place can go on without the system. Then the version before, as written in [operations](spec/09-operations.md). The data of the day stays.

## 8. What went wrong until now, and the rule that follows

| What went wrong | The rule |
|---|---|
| We said "finished" when a page was only written | The tracker says the level, and only staff make it complete |
| Old and new code stood side by side; work was overwritten, deleted or left behind | One feature, one version. The tracker names its files, and the check fails when one is gone. New code takes the place of the old in the same change |
| Work began without knowing what it was for | `/plan` first: which feature, what exists, how we will know |
| Promised hours were not kept | Give a time only for a step that is running, and change it here when it moves |
| Several lists, handovers and specifications said different things | One goal (this page), one tracker, one specification (`docs/spec`). Replace a page, never add a second |
| Each page worked alone, but the patient did not reach the next desk | Test the journey from the first person to the last |
| Checks in the program stopped staff | A rule is a setting, and its default lets work go on. The few fixed rules are in [AGENTS.md](../AGENTS.md) |
| A slow page said "not allowed" | A page says the truth: slow, empty, or refused |

Nothing on this page is a clinical, legal or production approval. The decision to treat patients with the system belongs to the hospital.
