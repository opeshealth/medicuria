# Reception (drawing 4) certification report — DRAFT

**Status: nothing is certified yet.** No journey below has been tested in a signed-in browser. The parity tracker `registers/drawing-parity/4-reception.json` was re-checked by reading code only (20 Dec 2026, main 207f8352e); every item carries `"browserTested": false`. A code reading, a CI run or a rendered page is not clinical, legal or production approval.

## Tracker after code verification

| | Before | After |
|---|---|---|
| BUILT_WIRED | 654 | 1015 |
| BUILT_UNWIRED | 205 | 149 |
| MISSING | 316 | 11 |
| Duplicates (`duplicateOf`) | — | 268 |
| Drawing defects (Stock requests / Help copies of Arrivals) | — | 19 |
| Distinct items (no duplicates, no defects) | — | 888: 858 wired, 30 unwired, 0 missing |
| Browser-tested | 0 | 0 |

## Known open gaps (from audits A and B, to fix before certifying)

1. Every reception print is client-side: write an M31 print record (operations-core DocumentPrintApi); registration form needs a server print path.
2. PrintPreview lacks the drawn "FR + EN" bilingual option.
3. Tasks: wire nursing `accept`/`perform` (Doing/Done), use `/my-tasks`; no `reopen` command exists.
4. Messages "Sent": no `GET /api/v1/operations/connectors/M37/sent`.
5. Incidents: no `PRIVACY_BREACH` category (mapped to OTHER).
6. Check-in point Block, Floor and Department lists are hardcoded (ReceptionWorkflows.tsx:46, 422-423): make them facility settings.
7. Registration default language `fr` hardcoded (ReceptionPages.tsx:521); emergency "consent not possible now" records no follow-up.
8. ConsentCell reads 100 directives and filters in the browser: needs `GET /api/v1/privacy/directives?subjectRef=`.
9. Appointment panel Where/Reason/Reminders show "—"; slots Doctor column not joined to staff resources; appointment slip only for today's rows.
10. Stock: Save draft / Confirm receipt disabled (no M22 DRAFT or receive state). The drawn Stock requests screen is a copy of Arrivals (drawing defect).

## Journeys and test checklist

Fill each cell with PASS, FAIL (with note) or N/A after browser testing, with the commit tested.

### 1. Registration (Register patient)

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 2. Patient search (Patients)

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 3. Confirm identity

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 4. Visits (arrival to visit, walk-in, payment hand-off)

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 5. Appointments: calendar, booking, waiting list, clinic slots

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 6. Today's queue

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 7. Check-in points (wizard, poster, door card)

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 8. Waiting-room screen (and per-point display)

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 9. Patient phone (self check-in)

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 10. Patient documents and prints

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 11. Messages

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 12. My workday

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 13. Tasks

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 14. Handover

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 15. Incidents

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 16. Team & roster

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 17. Reports

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 18. Help

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 19. Stock requests

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

## Sign-off

| Role | Name | Date | Commit |
|---|---|---|---|
| Tester | | | |
| Owner | | | |

## Owner decisions still open (not decided by agents)

| # | Question | Built for now (changeable) |
|---|---|---|
| 1 | Who may reopen a performed nursing task? | The nurse who recorded the outcome, or a supervisor holding `nursing_task:cancel`. Awaiting the owner. |
| 2 | What should the drawing's "Stock requests" screen in Reception be? The drawn screen is a copy of Arrivals. | The real M22 department stock request page is shown, with draft and receipt being added. Awaiting the owner. |
| 3 | Time zone on live: confirm the hospital time zone setting for app.medicuria.com. | Default Africa/Douala. Awaiting the owner. |
| 4 | French wording: where the drawing's French is wrong (gender/grammar, e.g. severity levels, "Parti dans"), use the drawing's words or the corrected French? | Corrected French kept for those few labels. Awaiting the owner. |
