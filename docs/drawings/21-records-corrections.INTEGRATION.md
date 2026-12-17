# Integrator pack: 21-records-corrections

Source of truth: `21-records-corrections.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `21-records-corrections.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `21-records-corrections.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: alert-triangle, archive, arrow-back-up, arrow-right, arrows-exchange, bell, calendar-time, chart-bar, check, checks, circle-check, clock, download, eye, eye-check, file-text, folder, git-merge, help-circle, home, hourglass, lock, menu-2, paperclip, pencil, pill-off, player-play, plus, printer, refresh, search, settings, signature, users, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Medical records officer | My work, Possible duplicate patients, Merge approval and history, Document workbench, Signature and amendment, Document archive and print, Reports, Notifications (3), Help |
| Doctor | My work, Signature and amendment, Allergy status correction, Medication reassessment, Document workbench, Reports, Notifications (1), Help |
| Nurse | My work, Observations to verify, Observation correction, Administration correction, Allergy status correction, Reports, Notifications, Help |
| Appointments clerk | My work, Doctor and room availability, Waiting list and moves, Possible duplicate patients, Reports, Notifications (1), Help |
| Storekeeper | My work, Stock transfer between stores, Return to store or supplier, Reports, Notifications, Help |
| Administrator | My work, Merge approval and history, Doctor and room availability, Document archive and print, Reports, Settings, Notifications (1), Help |

## Screens

### My work
- Heading: My work
- Roles: Medical records officer, Doctor, Nurse, Appointments clerk, Storekeeper, Administrator
- Sections: Work waiting · Waiting by area · Latest activity
- Table columns: What · Where · State
- Buttons: Next item · Possible duplicate patients · Merge approval and history · Waiting for me · Document workbench · Open · Signature and amendment · Allergy status correction · Medication reassessment · Observations to verify · Observation correction · Administration correction · Doctor and room availability · Waiting list and moves · Stock transfer between stores · Return to store or supplier · Document archive and print
- Status labels: New · Waiting for a second person · Open · Active

### Possible duplicate patients
- Heading: Possible duplicate patients
- Roles: Medical records officer, Appointments clerk
- Table columns: First record · Second record · What matches · State
- Inline fields: Search · Sort As listed By name
- Buttons: Report a duplicate · All · New · Open · Same person: propose merge · Export · Print list
- Status labels: New

### Merge approval and history
- Heading: Merge approval and history
- Roles: Medical records officer, Administrator
- Table columns: Record kept · Record merged into it · Fields chosen · State
- Inline fields: Search · Sort As listed By name
- Buttons: Propose a merge · All · Waiting for a second person · Open · Approve the merge · Export · Print list
- Status labels: Waiting for a second person

### Document workbench
- Heading: Document workbench
- Roles: Medical records officer, Doctor
- Table columns: Patient record · Template · Content · State
- Inline fields: Search · Sort As listed By name
- Buttons: New document · All · New · Open · Ready to sign · Export · Print list
- Status labels: New

### Signature and amendment
- Heading: Signature and amendment
- Roles: Medical records officer, Doctor
- Table columns: Document · Signer · Amendment text · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Waiting for a second person · Open · Export · Print list · Sign
- Status labels: Waiting for a second person

### Document archive and print
- Heading: Document archive and print
- Roles: Medical records officer, Administrator
- Table columns: Document · Patient record · Version · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Done · Open · Print a copy · Export · Print list
- Status labels: Done

### Reports
- Heading: Reports
- Roles: Medical records officer, Doctor, Nurse, Appointments clerk, Storekeeper, Administrator
- Sections: Possible duplicate patients · Merge approval and history · Document workbench · Signature and amendment · Document archive and print · Allergy status correction · Medication reassessment · Observations to verify · Observation correction · Administration correction · Doctor and room availability · Waiting list and moves · Stock transfer between stores · Return to store or supplier
- Buttons: Register

### Notifications
- Heading: Notifications
- Roles: Medical records officer, Doctor, Nurse, Appointments clerk, Storekeeper, Administrator
- Table columns: When · Message · Priority
- Buttons: Settings · Mark all read · Open
- Status labels: Urgent · New

### Help
- Heading: Help
- Roles: Medical records officer, Doctor, Nurse, Appointments clerk, Storekeeper, Administrator
- Sections: Common tasks

### My work › PP-#
- Heading: PP-000954
- Roles: Medical records officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Possible duplicate patients · Same person: propose merge · Different people · Correct details · Print · Attach
- Status labels: New

### My work › Possible duplicate patients
- Heading: Possible duplicate patients
- Roles: Medical records officer
- Table columns: First record · Second record · What matches · State
- Inline fields: Search · Sort As listed By name
- Buttons: Report a duplicate · All · New · Open · Same person: propose merge · Export · Print list
- Status labels: New

### My work › Merge approval and history
- Heading: Merge approval and history
- Roles: Medical records officer
- Table columns: Record kept · Record merged into it · Fields chosen · State
- Inline fields: Search · Sort As listed By name
- Buttons: Propose a merge · All · Waiting for a second person · Open · Approve the merge · Export · Print list
- Status labels: Waiting for a second person

### My work › Document workbench
- Heading: Document workbench
- Roles: Medical records officer
- Table columns: Patient record · Template · Content · State
- Inline fields: Search · Sort As listed By name
- Buttons: New document · All · New · Open · Ready to sign · Export · Print list
- Status labels: New

### Possible duplicate patients › PP-#
- Heading: PP-000954
- Roles: Medical records officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Possible duplicate patients · Same person: propose merge · Different people · Correct details · Print · Attach
- Status labels: New

### Merge approval and history › PP-#
- Heading: PP-000954
- Roles: Medical records officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Merge approval and history · Approve the merge · Refuse · Correct details · Print · Attach
- Status labels: Waiting for a second person

### Document workbench › PP-#
- Heading: PP-001877
- Roles: Medical records officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Document workbench · Ready to sign · Discard · Correct details · Print · Attach
- Status labels: New

### Signature and amendment › DOC-#
- Heading: DOC-0003
- Roles: Medical records officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Signature and amendment · Print · Attach
- Status labels: Waiting for a second person

### Document archive and print › DOC-#
- Heading: DOC-0003
- Roles: Medical records officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Document archive and print · Print a copy · Release to patient · Print · Attach
- Status labels: Done

### Allergy status correction
- Heading: Allergy status correction
- Roles: Doctor, Nurse
- Table columns: Patient record · Allergy · New status · State
- Inline fields: Search · Sort As listed By name
- Buttons: Ask to correct · All · Waiting for a second person · Open · Confirm the correction · Export · Print list
- Status labels: Waiting for a second person

### Medication reassessment
- Heading: Medication reassessment
- Roles: Doctor
- Table columns: Patient record · Medicine · Started · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Open · Continue · Export · Print list
- Status labels: Open

### My work › Signature and amendment
- Heading: Signature and amendment
- Roles: Doctor
- Table columns: Document · Signer · Amendment text · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Waiting for a second person · Open · Sign · Export · Print list
- Status labels: Waiting for a second person

### My work › Allergy status correction
- Heading: Allergy status correction
- Roles: Doctor
- Table columns: Patient record · Allergy · New status · State
- Inline fields: Search · Sort As listed By name
- Buttons: Ask to correct · All · Waiting for a second person · Open · Confirm the correction · Export · Print list
- Status labels: Waiting for a second person

### My work › Medication reassessment
- Heading: Medication reassessment
- Roles: Doctor
- Table columns: Patient record · Medicine · Started · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Open · Continue · Export · Print list
- Status labels: Open

### Allergy status correction › PP-#
- Heading: PP-001877
- Roles: Doctor
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Allergy status correction · Confirm the correction · Refuse · Correct details · Print · Attach
- Status labels: Waiting for a second person

### Medication reassessment › PP-#
- Heading: PP-001877
- Roles: Doctor
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Medication reassessment · Continue · Change dose or route · Stop · Print · Attach
- Status labels: Open

### Observations to verify
- Heading: Observations to verify
- Roles: Nurse
- Table columns: Patient record · Reading · Value · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · New · Open · Verify · Export · Print list
- Status labels: New

### Observation correction
- Heading: Observation correction
- Roles: Nurse
- Table columns: Patient record · Reading · Wrong value · State
- Inline fields: Search · Sort As listed By name
- Buttons: Correct a reading · All · Waiting for a second person · Open · Confirm the correction · Export · Print list
- Status labels: Waiting for a second person

### Administration correction
- Heading: Administration correction
- Roles: Nurse
- Table columns: Patient record · Medicine and time · What was recorded · State
- Inline fields: Search · Sort As listed By name
- Buttons: Correct an entry · All · Waiting for a second person · Open · Countersign · Export · Print list
- Status labels: Waiting for a second person

### My work › Observations to verify
- Heading: Observations to verify
- Roles: Nurse
- Table columns: Patient record · Reading · Value · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · New · Open · Verify · Export · Print list
- Status labels: New

### My work › Observation correction
- Heading: Observation correction
- Roles: Nurse
- Table columns: Patient record · Reading · Wrong value · State
- Inline fields: Search · Sort As listed By name
- Buttons: Correct a reading · All · Waiting for a second person · Open · Confirm the correction · Export · Print list
- Status labels: Waiting for a second person

### My work › Administration correction
- Heading: Administration correction
- Roles: Nurse
- Table columns: Patient record · Medicine and time · What was recorded · State
- Inline fields: Search · Sort As listed By name
- Buttons: Correct an entry · All · Waiting for a second person · Open · Countersign · Export · Print list
- Status labels: Waiting for a second person

### Observations to verify › PP-#
- Heading: PP-001877
- Roles: Nurse
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Observations to verify · Verify · Reject · Measure again · Print · Attach
- Status labels: New

### Observation correction › PP-#
- Heading: PP-000954
- Roles: Nurse
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Observation correction · Confirm the correction · Refuse · Correct details · Print · Attach
- Status labels: Waiting for a second person

### Administration correction › PP-#
- Heading: PP-001877
- Roles: Nurse
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Administration correction · Countersign · Refuse · Correct details · Print · Attach
- Status labels: Waiting for a second person

### Doctor and room availability
- Heading: Doctor and room availability
- Roles: Appointments clerk, Administrator
- Table columns: Doctor or room · Day · From · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a slot · All · Active · Open · Stop bookings · Export · Print list
- Status labels: Active

### Waiting list and moves
- Heading: Waiting list and moves
- Roles: Appointments clerk
- Table columns: Patient record · Service · Priority · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add to the list · All · New · Open · Give a slot · Export · Print list
- Status labels: New

### My work › Doctor and room availability
- Heading: Doctor and room availability
- Roles: Appointments clerk
- Table columns: Doctor or room · Day · From · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a slot · All · Active · Open · Stop bookings · Export · Print list
- Status labels: Active

### My work › Waiting list and moves
- Heading: Waiting list and moves
- Roles: Appointments clerk
- Table columns: Patient record · Service · Priority · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add to the list · All · New · Open · Give a slot · Export · Print list
- Status labels: New

### Doctor and room availability › Dr Carine Ewane
- Heading: Dr Carine Ewane
- Roles: Appointments clerk
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Doctor and room availability · Stop bookings · Correct details · Print · Attach
- Status labels: Active

### Waiting list and moves › PP-#
- Heading: PP-004518
- Roles: Appointments clerk
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Waiting list and moves · Give a slot · Remove · Correct details · Print · Attach
- Status labels: New

### Stock transfer between stores
- Heading: Stock transfer between stores
- Roles: Storekeeper
- Table columns: From store · To store · Items and quantities · State
- Inline fields: Search · Sort As listed By name
- Buttons: New transfer · All · New · Open · Send · Export · Print list
- Status labels: New

### Return to store or supplier
- Heading: Return to store or supplier
- Roles: Storekeeper
- Table columns: Returned by · To · Items and quantities · State
- Inline fields: Search · Sort As listed By name
- Buttons: New return · All · Waiting for a second person · Open · Accept into stock · Export · Print list
- Status labels: Waiting for a second person

### My work › Stock transfer between stores
- Heading: Stock transfer between stores
- Roles: Storekeeper
- Table columns: From store · To store · Items and quantities · State
- Inline fields: Search · Sort As listed By name
- Buttons: New transfer · All · New · Open · Send · Export · Print list
- Status labels: New

### My work › Return to store or supplier
- Heading: Return to store or supplier
- Roles: Storekeeper
- Table columns: Returned by · To · Items and quantities · State
- Inline fields: Search · Sort As listed By name
- Buttons: New return · All · Waiting for a second person · Open · Accept into stock · Export · Print list
- Status labels: Waiting for a second person

### Stock transfer between stores › Main store
- Heading: Main store
- Roles: Storekeeper
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Stock transfer between stores · Send · Correct details · Print · Attach
- Status labels: New

### Return to store or supplier › Medicine ward
- Heading: Medicine ward
- Roles: Storekeeper
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Return to store or supplier · Accept into stock · Accept to quarantine · Refuse · Correct details · Print · Attach
- Status labels: Waiting for a second person

### Settings
- Heading: Settings
- Roles: Administrator
- Tabs: Records
- Sections: Records
- Inline fields: Device readings must be verified · Reason
- Buttons: Discard · Send for approval

### My work › Document archive and print
- Heading: Document archive and print
- Roles: Administrator
- Table columns: Document · Patient record · Version · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Done · Open · Print a copy · Export · Print list
- Status labels: Done

## Forms

### Report a duplicate
Opened from: Possible duplicate patients › Report a duplicate. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| First record | text | yes |  |
| Second record | text | yes |  |
| What matches | textarea | yes |  |
| What differs | textarea |  |  |

### Same person: propose merge
Opened from: Possible duplicate patients › Same person: propose merge. Submit button: Same person: propose merge

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Propose a merge
Opened from: Merge approval and history › Propose a merge. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Record kept | text | yes |  |
| Record merged into it | text | yes |  |
| Fields chosen | textarea | yes |  |

### Approve the merge
Opened from: Merge approval and history › Approve the merge. Submit button: Approve the merge

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### New document
Opened from: Document workbench › New document. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Template | select | yes | —; Medical certificate; Referral letter; Attendance slip |
| Content | textarea | yes |  |
| Language | select | yes | —; Français; English |

### Print a copy
Opened from: Document archive and print › Print a copy. Submit button: Print a copy

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Different people
Opened from: My work › Next item › Different people. Submit button: Different people

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Correct details
Opened from: My work › Next item › Correct details. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| First record | text | yes |  |
| Second record | text | yes |  |
| What matches | textarea | yes |  |
| What differs | textarea |  |  |
| Reason for the correction | textarea | yes |  |

### Attach a file
Opened from: My work › Next item › Attach. Submit button: Attach

| Field | Type | Required | Choices |
|---|---|---|---|
| File | file | yes |  |

### Refuse
Opened from: Merge approval and history › Open › Refuse. Submit button: Refuse

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Discard
Opened from: Document workbench › Open › Discard. Submit button: Discard

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Release to patient
Opened from: Document archive and print › Open › Release to patient. Submit button: Release to patient

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Sign
Opened from: Signature and amendment › Sign. Submit button: Sign

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Ask to correct
Opened from: Allergy status correction › Ask to correct. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Allergy | text | yes |  |
| New status | select | yes | —; Entered in error; Disproved; Resolved |
| Why | textarea | yes |  |

### Confirm the correction
Opened from: Allergy status correction › Confirm the correction. Submit button: Confirm the correction

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Continue
Opened from: Medication reassessment › Continue. Submit button: Continue

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Change dose or route
Opened from: Medication reassessment › Open › Change dose or route. Submit button: Change dose or route

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Stop
Opened from: Medication reassessment › Open › Stop. Submit button: Stop

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Verify
Opened from: Observations to verify › Verify. Submit button: Verify

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Correct a reading
Opened from: Observation correction › Correct a reading. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Reading | text | yes |  |
| Wrong value | text | yes |  |
| Right value | text | yes |  |
| Why | textarea | yes |  |

### Correct an entry
Opened from: Administration correction › Correct an entry. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Medicine and time | text | yes |  |
| What was recorded | textarea | yes |  |
| What happened | textarea | yes |  |

### Countersign
Opened from: Administration correction › Countersign. Submit button: Countersign

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Reject
Opened from: Observations to verify › Open › Reject. Submit button: Reject

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Measure again
Opened from: Observations to verify › Open › Measure again. Submit button: Measure again

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Add a slot
Opened from: Doctor and room availability › Add a slot. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Doctor or room | text | yes |  |
| Day | select | yes | —; Monday; Tuesday; Wednesday; Thursday; Friday; Saturday |
| From | time | yes |  |
| To | time | yes |  |
| Places | number | yes |  |
| Away from | date |  |  |
| Away until | date |  |  |

### Stop bookings
Opened from: Doctor and room availability › Stop bookings. Submit button: Stop bookings

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Add to the list
Opened from: Waiting list and moves › Add to the list. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Service | text | yes |  |
| Priority | select | yes | —; Routine; Soon; Urgent |
| Preferred day | date |  |  |

### Give a slot
Opened from: Waiting list and moves › Give a slot. Submit button: Give a slot

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Remove
Opened from: Waiting list and moves › Open › Remove. Submit button: Remove

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### New transfer
Opened from: Stock transfer between stores › New transfer. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| From store | text | yes |  |
| To store | text | yes |  |
| Items and quantities | textarea | yes |  |
| Batch | text |  |  |

### Send
Opened from: Stock transfer between stores › Send. Submit button: Send

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### New return
Opened from: Return to store or supplier › New return. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Returned by | text | yes |  |
| To | text | yes |  |
| Items and quantities | textarea | yes |  |
| Reason | select | yes | —; Unused; Damaged; Recalled; Near expiry |

### Accept into stock
Opened from: Return to store or supplier › Accept into stock. Submit button: Accept into stock

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Accept to quarantine
Opened from: Return to store or supplier › Open › Accept to quarantine. Submit button: Accept to quarantine

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

## Documents, previews and other dialogs

- HÔPITAL PADRE PIO (from Possible duplicate patients › Print list): Print, Close
- Ready to sign (from Document workbench › Ready to sign): Close, Ready to sign

## Items drawn

6 roles, 48 screens, 34 forms, 2 documents and dialogs.

## Build checklist

Tick each only after seeing it work in the new application.

### Once
- [ ] Theme copied; tokens, buttons, tables and spacing look the same side by side
- [ ] Sidebar, top bar, phone bar and search behave as drawn
- [ ] Each role sees only its own menu; the server refuses the rest
- [ ] English and French everywhere
- [ ] Phone width 375px with no sideways scroll
- [ ] Loading, offline, signed out and not allowed states
- [ ] Keyboard use, focus, contrast (WCAG 2.2 AA)
- [ ] Audit record with every change

### Screens
- [ ] My work
- [ ] Possible duplicate patients
- [ ] Merge approval and history
- [ ] Document workbench
- [ ] Signature and amendment
- [ ] Document archive and print
- [ ] Reports
- [ ] Notifications
- [ ] Help
- [ ] My work › PP-#
- [ ] My work › Possible duplicate patients
- [ ] My work › Merge approval and history
- [ ] My work › Document workbench
- [ ] Possible duplicate patients › PP-#
- [ ] Merge approval and history › PP-#
- [ ] Document workbench › PP-#
- [ ] Signature and amendment › DOC-#
- [ ] Document archive and print › DOC-#
- [ ] Allergy status correction
- [ ] Medication reassessment
- [ ] My work › Signature and amendment
- [ ] My work › Allergy status correction
- [ ] My work › Medication reassessment
- [ ] Allergy status correction › PP-#
- [ ] Medication reassessment › PP-#
- [ ] Observations to verify
- [ ] Observation correction
- [ ] Administration correction
- [ ] My work › Observations to verify
- [ ] My work › Observation correction
- [ ] My work › Administration correction
- [ ] Observations to verify › PP-#
- [ ] Observation correction › PP-#
- [ ] Administration correction › PP-#
- [ ] Doctor and room availability
- [ ] Waiting list and moves
- [ ] My work › Doctor and room availability
- [ ] My work › Waiting list and moves
- [ ] Doctor and room availability › Dr Carine Ewane
- [ ] Waiting list and moves › PP-#
- [ ] Stock transfer between stores
- [ ] Return to store or supplier
- [ ] My work › Stock transfer between stores
- [ ] My work › Return to store or supplier
- [ ] Stock transfer between stores › Main store
- [ ] Return to store or supplier › Medicine ward
- [ ] Settings
- [ ] My work › Document archive and print

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] Report a duplicate
- [ ] Same person: propose merge
- [ ] Propose a merge
- [ ] Approve the merge
- [ ] New document
- [ ] Print a copy
- [ ] Different people
- [ ] Correct details
- [ ] Attach a file
- [ ] Refuse
- [ ] Discard
- [ ] Release to patient
- [ ] Sign
- [ ] Ask to correct
- [ ] Confirm the correction
- [ ] Continue
- [ ] Change dose or route
- [ ] Stop
- [ ] Verify
- [ ] Correct a reading
- [ ] Correct an entry
- [ ] Countersign
- [ ] Reject
- [ ] Measure again
- [ ] Add a slot
- [ ] Stop bookings
- [ ] Add to the list
- [ ] Give a slot
- [ ] Remove
- [ ] New transfer
- [ ] Send
- [ ] New return
- [ ] Accept into stock
- [ ] Accept to quarantine

### Documents and dialogs
- [ ] HÔPITAL PADRE PIO
- [ ] Ready to sign

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.
