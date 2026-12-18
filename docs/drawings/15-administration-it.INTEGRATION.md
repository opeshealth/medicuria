# Integrator pack: 15-administration-it

Source of truth: `15-administration-it.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `15-administration-it.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `15-administration-it.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: activity, alert-circle, alert-triangle, archive, arrow-back-up, arrows-exchange, arrows-join, ban, bell, book, brain, building-bridge, building-hospital, certificate, chart-bar, chart-line, check, checklist, checks, checkup-list, circle-check, clock, cloud-upload, copy, database, database-off, device-heart-monitor, device-mobile-off, devices, door-exit, download, eye, file-export, file-text, flag, git-merge, heartbeat, help-circle, history, home, id-badge, key, lifebuoy, link, list-details, lock, logout, mail-exclamation, map-pin, menu-2, message-2, paperclip, pencil, phone, pill, player-play, plug-connected, plus, printer, refresh, repeat, rocket, search, send, server, settings, share, shield-check, shield-lock, signature, square-plus, test-pipe, timeline, transfer, trash, truck, unlink, urgent, user-check, users, vocabulary, wifi-off, world, writing, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| System administrator | My work, Staff accounts, Onboarding and verification, Roles and permissions, Clinical privileges, Access reviews, Sessions and devices signed in, Emergency access review, Access requests, Facility hierarchy, Locations, Service catalogue, Configuration changes, Forms and document templates, Reports, Settings, Notifications (3), Help |
| Security and privacy officer | My work, Audit search, Clinical record history, Audit evidence exports, Retention, holds and disposal, Consent directives, Disclosure requests, Privacy requests and incidents, Emergency access review, Access reviews, Sessions and devices signed in, Reports, Notifications, Help |
| Clinical content lead | My work, Terminology, Formulary, Clinical rule packages, Content validation, Forms and document templates, Message templates and routing, Reports, Notifications, Help |
| IT engineer | My work, Devices and gateways, Device enrolment and mapping, Patient and device links, Device data held back, Partner integrations, Developer applications, Message monitor, Mapping and contract checks, Held messages and replay, Offline and pending changes, Sync conflicts, Ownership transfer and history, Service interruptions, Service health, IT incidents, Backups, Recovery, Delivery failures, Sites and cells, New hospital set-up, Version rollout, Reports, Notifications, Help |
| Hospital director | My work, Configuration changes, Access reviews, Audit evidence exports, Retention, holds and disposal, Recovery, IT incidents, Reports, Settings, Notifications, Help |

## Screens

### My work
- Heading: My work
- Roles: System administrator, Security and privacy officer, Clinical content lead, IT engineer, Hospital director
- Sections: Work waiting · Waiting by area · Latest activity
- Table columns: What · Where · State
- Buttons: Next item · Staff accounts · Onboarding and verification · Waiting for me · Roles and permissions · Open · Audit search · Clinical record history · Audit evidence exports · Terminology · Formulary · Clinical rule packages · Devices and gateways · Device enrolment and mapping · Patient and device links · Configuration changes · Access reviews
- Status labels: Waiting for approval · Suspended · Open · Checked · Draft · Failed · Held · Waiting to send

### Staff accounts
- Heading: Staff accounts
- Roles: System administrator
- Table columns: Name · Staff ID · Job · State
- Inline fields: Search · Sort As listed By name
- Buttons: New account · All · Active · Waiting for approval · Suspended · Open · Suspend · Approve · Reactivate · Export · Print list
- Status labels: Active · Waiting for approval · Suspended

### Onboarding and verification
- Heading: Onboarding and verification
- Roles: System administrator
- Table columns: Name · Identity document · Employment reference · State
- Inline fields: Search · Sort As listed By name
- Buttons: Start onboarding · All · Open · Record identity check · Export · Print list
- Status labels: Open

### Roles and permissions
- Heading: Roles and permissions
- Roles: System administrator
- Table columns: Role · Allowed actions · Scope · State
- Inline fields: Search · Sort As listed By name
- Buttons: New role · All · Active · Open · Propose a change · Export · Print list
- Status labels: Active

### Clinical privileges
- Heading: Clinical privileges
- Roles: System administrator
- Table columns: Clinician · Authorized procedures · Credential and number · State
- Inline fields: Search · Sort As listed By name
- Buttons: New privilege · All · Active · Waiting for approval · Open · Renew · Approve · Export · Print list
- Status labels: Active · Waiting for approval

### Access reviews
- Heading: Access reviews
- Roles: System administrator, Security and privacy officer, Hospital director
- Table columns: Person · Access held · Last used · State
- Inline fields: Search · Sort As listed By name
- Buttons: Start a review · All · Open · Keep the access · Export · Print list
- Status labels: Open

### Sessions and devices signed in
- Heading: Sessions and devices signed in
- Roles: System administrator, Security and privacy officer
- Table columns: Person · Device · Sign-in method · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · End this session · Export · Print list
- Status labels: Active

### Emergency access review
- Heading: Emergency access review
- Roles: System administrator, Security and privacy officer
- Table columns: Who · Patient · Reason given · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Open · Export · Print list · Justified
- Status labels: Open

### Access requests
- Heading: Access requests
- Roles: System administrator
- Table columns: Person · Access wanted · Why · State
- Inline fields: Search · Sort As listed By name
- Buttons: Request access · All · Waiting for approval · Open · Approve · Export · Print list
- Status labels: Waiting for approval

### Facility hierarchy
- Heading: Facility hierarchy
- Roles: System administrator
- Table columns: Name · Kind · Belongs to · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add · All · Active · Open · Close · Export · Print list
- Status labels: Active

### Locations
- Heading: Locations
- Roles: System administrator
- Table columns: Code · Name · Department · State
- Inline fields: Search · Sort As listed By name
- Buttons: New location · All · Active · Open · Stop using · Export · Print list
- Status labels: Active

### Service catalogue
- Heading: Service catalogue
- Roles: System administrator
- Table columns: Service · Department · Who can deliver it · State
- Inline fields: Search · Sort As listed By name
- Buttons: New service · All · Active · Open · Export · Print list
- Status labels: Active

### Configuration changes
- Heading: Configuration changes
- Roles: System administrator, Hospital director
- Table columns: Changed values · Workflows affected · Takes effect · State
- Inline fields: Search · Sort As listed By name
- Buttons: Prepare a change · All · Waiting for approval · Open · Approve · Export · Print list
- Status labels: Waiting for approval

### Forms and document templates
- Heading: Forms and document templates
- Roles: System administrator, Clinical content lead
- Table columns: Template · Area · Languages · State
- Inline fields: Search · Sort As listed By name
- Buttons: New template · All · Published · Open · New version · Export · Print list
- Status labels: Published

### Reports
- Heading: Reports
- Roles: System administrator, Security and privacy officer, Clinical content lead, IT engineer, Hospital director
- Sections: Staff accounts · Onboarding and verification · Roles and permissions · Clinical privileges · Access reviews · Sessions and devices signed in · Emergency access review · Access requests · Facility hierarchy · Locations · Service catalogue · Configuration changes · Forms and document templates · Audit search · Clinical record history · Audit evidence exports · Retention, holds and disposal · Consent directives · Disclosure requests · Privacy requests and incidents · Terminology · Formulary · Clinical rule packages · Content validation · Message templates and routing · Devices and gateways · Device enrolment and mapping · Patient and device links · Device data held back · Partner integrations · Developer applications · Message monitor · Mapping and contract checks · Held messages and replay · Offline and pending changes · Sync conflicts · Ownership transfer and history · Service interruptions · Service health · IT incidents · Backups · Recovery · Delivery failures · Sites and cells · New hospital set-up · Version rollout
- Buttons: Register

### Settings
- Heading: Settings
- Roles: System administrator, Hospital director
- Tabs: Sign-in and sessions · Access · Backup and offline · Language and time
- Sections: Sign-in and sessions · Language and time
- Inline fields: Lock the screen after · Wrong PINs before the account waits · PIN length · Second sign-in step · Reason · Default language · Time zone
- Buttons: Discard · Send for approval

### Notifications
- Heading: Notifications
- Roles: System administrator, Security and privacy officer, Clinical content lead, IT engineer, Hospital director
- Table columns: When · Message · Priority
- Buttons: Settings · Mark all read · Open
- Status labels: Urgent · New

### Help
- Heading: Help
- Roles: System administrator, Security and privacy officer, Clinical content lead, IT engineer, Hospital director
- Sections: Common tasks

### My work › Yves Kamdem
- Heading: Yves Kamdem
- Roles: System administrator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Staff accounts · Approve · Refuse · Correct details · Print · Attach
- Status labels: Waiting for approval

### My work › Staff accounts
- Heading: Staff accounts
- Roles: System administrator
- Table columns: Name · Staff ID · Job · State
- Inline fields: Search · Sort As listed By name
- Buttons: New account · All · Active · Waiting for approval · Suspended · Open · Suspend · Approve · Reactivate · Export · Print list
- Status labels: Active · Waiting for approval · Suspended

### My work › Onboarding and verification
- Heading: Onboarding and verification
- Roles: System administrator
- Table columns: Name · Identity document · Employment reference · State
- Inline fields: Search · Sort As listed By name
- Buttons: Start onboarding · All · Open · Record identity check · Export · Print list
- Status labels: Open

### My work › Roles and permissions
- Heading: Roles and permissions
- Roles: System administrator
- Table columns: Role · Allowed actions · Scope · State
- Inline fields: Search · Sort As listed By name
- Buttons: New role · All · Active · Open · Propose a change · Export · Print list
- Status labels: Active

### Staff accounts › Alice Tabi
- Heading: Alice Tabi
- Roles: System administrator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Staff accounts · Suspend · Reset PIN · Change job or department · Close account · Correct details · Print · Attach · Approve · Refuse · Reactivate
- Status labels: Active · Waiting for approval · Suspended

### Onboarding and verification › Yves Kamdem
- Heading: Yves Kamdem
- Roles: System administrator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Onboarding and verification · Record identity check · Refuse · Correct details · Print · Attach
- Status labels: Open

### Roles and permissions › Nurse
- Heading: Nurse
- Roles: System administrator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Roles and permissions · Propose a change · Retire · Correct details · Print · Attach
- Status labels: Active

### Clinical privileges › Dr Paul Manga
- Heading: Dr Paul Manga
- Roles: System administrator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Clinical privileges · Renew · Withdraw · Correct details · Print · Attach · Approve · Refuse
- Status labels: Active · Waiting for approval

### Access reviews › Marc Ondoa
- Heading: Marc Ondoa
- Roles: System administrator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Access reviews · Keep the access · Remove the access · Correct details · Print · Attach
- Status labels: Open

### Sessions and devices signed in › Alice Tabi
- Heading: Alice Tabi
- Roles: System administrator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Sessions and devices signed in · End this session · Device lost: block it · Print · Attach
- Status labels: Active

### Emergency access review › Dr Paul Manga
- Heading: Dr Paul Manga
- Roles: System administrator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Emergency access review · Print · Attach
- Status labels: Open

### Access requests › Alice Tabi
- Heading: Alice Tabi
- Roles: System administrator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Access requests · Approve · Refuse · Correct details · Print · Attach
- Status labels: Waiting for approval

### Facility hierarchy › Padre Pio Hospital
- Heading: Padre Pio Hospital
- Roles: System administrator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Facility hierarchy · Close · Correct details · Print · Attach
- Status labels: Active

### Locations › MED-W
- Heading: MED-W
- Roles: System administrator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Locations · Stop using · Correct details · Print · Attach
- Status labels: Active

### Service catalogue › General consultation
- Heading: General consultation
- Roles: System administrator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Service catalogue · Correct details · Print · Attach
- Status labels: Active

### Configuration changes › Cashier shift length #h → #h
- Heading: Cashier shift length 8 h → 12 h
- Roles: System administrator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Configuration changes · Approve · Refuse · Correct details · Print · Attach
- Status labels: Waiting for approval

### Forms and document templates › Discharge summary
- Heading: Discharge summary
- Roles: System administrator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Forms and document templates · New version · Withdraw · Correct details · Print · Attach
- Status labels: Published

### Audit search
- Heading: Audit search
- Roles: Security and privacy officer
- Table columns: Actor · Action · Patient or record · Outcome · State
- Inline fields: Search · Sort As listed By name
- Buttons: Verify integrity · All · Checked · Open · Flag for follow-up · Export · Print list
- Status labels: Checked

### Clinical record history
- Heading: Clinical record history
- Roles: Security and privacy officer
- Table columns: Record · Version · Signed by · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Checked · Open · Export · Print list
- Status labels: Checked

### Retention, holds and disposal
- Heading: Retention, holds and disposal
- Roles: Security and privacy officer, Hospital director
- Table columns: Records · Policy · Legal hold · State
- Inline fields: Search · Sort As listed By name
- Buttons: New review · All · Open · Put a hold · Export · Print list
- Status labels: Open

### Consent directives
- Heading: Consent directives
- Roles: Security and privacy officer
- Table columns: Patient · Purpose · What it covers · State
- Inline fields: Search · Sort As listed By name
- Buttons: Capture consent · All · Active · Open · Verify before use · Export · Print list
- Status labels: Active

### Disclosure requests
- Heading: Disclosure requests
- Roles: Security and privacy officer
- Table columns: Requester · Patient · Records asked · State
- Inline fields: Search · Sort As listed By name
- Buttons: New request · All · Waiting for approval · Open · Approve · Export · Print list
- Status labels: Waiting for approval

### Privacy requests and incidents
- Heading: Privacy requests and incidents
- Roles: Security and privacy officer
- Table columns: Kind · From · Details · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record one · All · Open · Record what was done · Export · Print list
- Status labels: Open

### My work › Audit search
- Heading: Audit search
- Roles: Security and privacy officer
- Table columns: Actor · Action · Patient or record · Outcome · State
- Inline fields: Search · Sort As listed By name
- Buttons: Verify integrity · All · Checked · Open · Flag for follow-up · Export · Print list
- Status labels: Checked

### My work › Clinical record history
- Heading: Clinical record history
- Roles: Security and privacy officer
- Table columns: Record · Version · Signed by · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Checked · Open · Export · Print list
- Status labels: Checked

### Audit search › Alice Tabi
- Heading: Alice Tabi
- Roles: Security and privacy officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Audit search · Flag for follow-up · Print · Attach
- Status labels: Checked

### Clinical record history › Consultation PP-#
- Heading: Consultation PP-001877
- Roles: Security and privacy officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Clinical record history · Print · Attach
- Status labels: Checked

### Retention, holds and disposal › Cashier receipts #
- Heading: Cashier receipts 2015
- Roles: Security and privacy officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Retention, holds and disposal · Put a hold · Propose disposal · Correct details · Print · Attach
- Status labels: Open

### Consent directives › PP-#
- Heading: PP-001877
- Roles: Security and privacy officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Consent directives · Verify before use · Withdrawal asked · Correct details · Print · Attach
- Status labels: Active

### Disclosure requests › CNPS
- Heading: CNPS
- Roles: Security and privacy officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Disclosure requests · Approve · Refuse · Correct details · Print · Attach
- Status labels: Waiting for approval

### Privacy requests and incidents › Correction request
- Heading: Correction request
- Roles: Security and privacy officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Privacy requests and incidents · Record what was done · Correct details · Print · Attach
- Status labels: Open

### Terminology
- Heading: Terminology
- Roles: Clinical content lead
- Table columns: System · Code · Display · Version · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a local term · All · Active · Open · Retire · Export · Print list
- Status labels: Active

### Formulary
- Heading: Formulary
- Roles: Clinical content lead
- Table columns: Product · Formulation · Permitted routes · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a product · All · Published · Open · New version · Export · Print list
- Status labels: Published

### Clinical rule packages
- Heading: Clinical rule packages
- Roles: Clinical content lead
- Table columns: Package · Version · Rules inside · State
- Inline fields: Search · Sort As listed By name
- Buttons: New package · All · Draft · Open · Send for validation · Export · Print list
- Status labels: Draft

### Content validation
- Heading: Content validation
- Roles: Clinical content lead
- Table columns: Package · Test cases · Failures open · State
- Inline fields: Search · Sort As listed By name
- Buttons: New validation · All · Open · Record a test run · Export · Print list
- Status labels: Open

### Message templates and routing
- Heading: Message templates and routing
- Roles: Clinical content lead
- Table columns: Purpose · Message in French · Message in English · State
- Inline fields: Search · Sort As listed By name
- Buttons: New message · All · Active · Open · Change wording · Export · Print list
- Status labels: Active

### My work › Terminology
- Heading: Terminology
- Roles: Clinical content lead
- Table columns: System · Code · Display · Version · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a local term · All · Active · Open · Retire · Export · Print list
- Status labels: Active

### My work › Formulary
- Heading: Formulary
- Roles: Clinical content lead
- Table columns: Product · Formulation · Permitted routes · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a product · All · Published · Open · New version · Export · Print list
- Status labels: Published

### My work › Clinical rule packages
- Heading: Clinical rule packages
- Roles: Clinical content lead
- Table columns: Package · Version · Rules inside · State
- Inline fields: Search · Sort As listed By name
- Buttons: New package · All · Draft · Open · Send for validation · Export · Print list
- Status labels: Draft

### Terminology › ICD-#
- Heading: ICD-10
- Roles: Clinical content lead
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Terminology · Retire · Correct details · Print · Attach
- Status labels: Active

### Formulary › Paracetamol
- Heading: Paracetamol
- Roles: Clinical content lead
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Formulary · New version · Stop (status only, never deleted) · Correct details · Print · Attach
- Status labels: Published

### Clinical rule packages › Allergy and interaction checks
- Heading: Allergy and interaction checks
- Roles: Clinical content lead
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Clinical rule packages · Send for validation · Correct details · Print · Attach
- Status labels: Draft

### Content validation › Allergy and interaction checks
- Heading: Allergy and interaction checks
- Roles: Clinical content lead
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Content validation · Record a test run · Clinical sign-off · Correct details · Print · Attach
- Status labels: Open

### Message templates and routing › Critical result
- Heading: Critical result
- Roles: Clinical content lead
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Message templates and routing · Change wording · Stop · Correct details · Print · Attach
- Status labels: Active

### Devices and gateways
- Heading: Devices and gateways
- Roles: IT engineer
- Table columns: Device · Location · Firmware · Last seen · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Failed · Open · Take out of use · Export · Print list
- Status labels: Active · Failed

### Device enrolment and mapping
- Heading: Device enrolment and mapping
- Roles: IT engineer
- Table columns: Serial number · Approved model · Protocol · State
- Inline fields: Search · Sort As listed By name
- Buttons: Enrol a device · All · Waiting for approval · Open · Approve · Export · Print list
- Status labels: Waiting for approval

### Patient and device links
- Heading: Patient and device links
- Roles: IT engineer
- Table columns: Patient record number · Device · Location · State
- Inline fields: Search · Sort As listed By name
- Buttons: Link a device · All · Active · Open · End the link · Export · Print list
- Status labels: Active

### Device data held back
- Heading: Device data held back
- Roles: IT engineer
- Table columns: Raw reference · Value and unit · Clock quality · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Held · Open · Correct and release · Export · Print list
- Status labels: Held

### Partner integrations
- Heading: Partner integrations
- Roles: IT engineer
- Table columns: Partner · Contract · Scopes · State
- Inline fields: Search · Sort As listed By name
- Buttons: New partner · All · Active · Open · Suspend · Export · Print list
- Status labels: Active

### Developer applications
- Heading: Developer applications
- Roles: IT engineer
- Table columns: Application · Environment · Scopes wanted · State
- Inline fields: Search · Sort As listed By name
- Buttons: Register an application · View API catalogue · All · Active · Open · Renew secret · Export · Print list
- Status labels: Active

### Message monitor
- Heading: Message monitor
- Roles: IT engineer
- Table columns: Correlation ID · From · To · Contract · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Failed · Done · Open · Send again (no duplicate) · Export · Print list
- Status labels: Failed · Done

### Mapping and contract checks
- Heading: Mapping and contract checks
- Roles: IT engineer
- Table columns: Mapping · Source to target fields · Code mapping · State
- Inline fields: Search · Sort As listed By name
- Buttons: New mapping · All · Draft · Open · Run the test cases · Export · Print list
- Status labels: Draft

### Held messages and replay
- Heading: Held messages and replay
- Roles: IT engineer
- Table columns: Original event · Failure · Effect already made · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Held · Open · Propose a replay · Export · Print list
- Status labels: Held

### Offline and pending changes
- Heading: Offline and pending changes
- Roles: IT engineer
- Table columns: Record · Action · Entered at · Retry key · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Waiting to send · Open · Send now · Export · Print list
- Status labels: Waiting to send

### Sync conflicts
- Heading: Sync conflicts
- Roles: IT engineer
- Table columns: Record · Local version · Main version · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Open · Resolve · Export · Print list
- Status labels: Open

### Ownership transfer and history
- Heading: Ownership transfer and history
- Roles: IT engineer
- Table columns: From site · To site · Reason · State
- Inline fields: Search · Sort As listed By name
- Buttons: New transfer · All · Draft · Open · Freeze the source · Export · Print list
- Status labels: Draft

### Service interruptions
- Heading: Service interruptions
- Roles: IT engineer
- Table columns: Affected services · Still works locally · Downtime procedure · State
- Inline fields: Search · Sort As listed By name
- Buttons: Declare an interruption · All · Closed · Open · Export · Print list
- Status labels: Closed

### Service health
- Heading: Service health
- Roles: IT engineer
- Table columns: Service · Response time (ms) · Backlog · Capacity used (%) · State
- Inline fields: Search · Sort As listed By name
- Buttons: Explore logs and traces · All · Active · Failed · Open · Open an incident · Export · Print list
- Status labels: Active · Failed

### IT incidents
- Heading: IT incidents
- Roles: IT engineer, Hospital director
- Table columns: Incident · Impact · Owner · State
- Inline fields: Search · Sort As listed By name
- Buttons: Declare · All · Open · Add to the timeline · Export · Print list
- Status labels: Open

### Backups
- Heading: Backups
- Roles: IT engineer
- Table columns: Backup time · Contents · Size · Encrypted · State
- Inline fields: Search · Sort As listed By name
- Buttons: Back up now · All · Done · Failed · Open · Record a restore test · Export · Print list
- Status labels: Done · Failed

### Recovery
- Heading: Recovery
- Roles: IT engineer, Hospital director
- Table columns: Restore to · Why · What is restored · State
- Inline fields: Search · Sort As listed By name
- Buttons: New recovery plan · All · Draft · Open · Ask for approval · Export · Print list
- Status labels: Draft

### Delivery failures
- Heading: Delivery failures
- Roles: IT engineer
- Table columns: Message · Recipient · Attempts · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Failed · Open · Try again · Export · Print list
- Status labels: Failed

### Sites and cells
- Heading: Sites and cells
- Roles: IT engineer
- Table columns: Hospital · Placement · Version · Capacity · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Record qualification · Export · Print list
- Status labels: Active

### New hospital set-up
- Heading: New hospital set-up
- Roles: IT engineer
- Table columns: Hospital name · City · Time zone · State
- Inline fields: Search · Sort As listed By name
- Buttons: Set up a hospital · All · Draft · Open · Send for approval · Export · Print list
- Status labels: Draft

### Version rollout
- Heading: Version rollout
- Roles: IT engineer
- Table columns: Version · First sites · Database changes compatible · State
- Inline fields: Search · Sort As listed By name
- Buttons: New rollout · All · Draft · Open · Start with first sites · Export · Print list
- Status labels: Draft

### My work › Devices and gateways
- Heading: Devices and gateways
- Roles: IT engineer
- Table columns: Device · Location · Firmware · Last seen · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Failed · Open · Take out of use · Export · Print list
- Status labels: Active · Failed

### My work › Device enrolment and mapping
- Heading: Device enrolment and mapping
- Roles: IT engineer
- Table columns: Serial number · Approved model · Protocol · State
- Inline fields: Search · Sort As listed By name
- Buttons: Enrol a device · All · Waiting for approval · Open · Approve · Export · Print list
- Status labels: Waiting for approval

### My work › Patient and device links
- Heading: Patient and device links
- Roles: IT engineer
- Table columns: Patient record number · Device · Location · State
- Inline fields: Search · Sort As listed By name
- Buttons: Link a device · All · Active · Open · End the link · Export · Print list
- Status labels: Active

### Devices and gateways › Vital signs monitor VS-#
- Heading: Vital signs monitor VS-01
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Devices and gateways · Take out of use · Run diagnostics · Print · Attach
- Status labels: Active

### Device enrolment and mapping › SN-#
- Heading: SN-88121
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Device enrolment and mapping · Approve · Refuse · Correct details · Print · Attach
- Status labels: Waiting for approval

### Patient and device links › PP-#
- Heading: PP-001877
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Patient and device links · End the link · Correct details · Print · Attach
- Status labels: Active

### Device data held back › RAW-#
- Heading: RAW-5512
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Device data held back · Correct and release · Reject (kept in the log) · Print · Attach
- Status labels: Held

### Partner integrations › OHN
- Heading: OHN
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Partner integrations · Suspend · Correct details · Print · Attach
- Status labels: Active

### Developer applications › Lab analyser bridge
- Heading: Lab analyser bridge
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Developer applications · Renew secret · Revoke · Correct details · Print · Attach
- Status labels: Active

### Message monitor › c-#
- Heading: c-9912
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Message monitor · Send again (no duplicate) · Put aside · Print · Attach
- Status labels: Failed · Done

### Mapping and contract checks › Lab result to OHN
- Heading: Lab result to OHN
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Mapping and contract checks · Run the test cases · Correct details · Print · Attach
- Status labels: Draft

### Held messages and replay › result.verified #
- Heading: result.verified 9912
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Held messages and replay · Propose a replay · Abandon · Print · Attach
- Status labels: Held

### Offline and pending changes › PP-#observations
- Heading: PP-001877 observations
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Offline and pending changes · Send now · Discard with a reason · Print · Attach
- Status labels: Waiting to send

### Sync conflicts › PP-#contact
- Heading: PP-000954 contact
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Sync conflicts · Resolve · Print · Attach
- Status labels: Open

### Ownership transfer and history › Ward server A
- Heading: Ward server A
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Ownership transfer and history · Freeze the source · Correct details · Print · Attach
- Status labels: Draft

### Service interruptions › Internet link
- Heading: Internet link
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Service interruptions · Correct details · Print · Attach
- Status labels: Closed

### Service health › Clinical
- Heading: Clinical
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Service health · Print · Attach
- Status labels: Active

### IT incidents › Slow operations service
- Heading: Slow operations service
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: IT incidents · Add to the timeline · Service recovered · Correct details · Print · Attach
- Status labels: Open

### Backups › #
- Heading: 16/12 02:00
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Backups · Record a restore test · Print · Attach
- Status labels: Done · Failed

### Recovery › #
- Heading: 16/12 02:00
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Recovery · Ask for approval · Correct details · Print · Attach
- Status labels: Draft

### Delivery failures › Appointment reminder
- Heading: Appointment reminder
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Delivery failures · Try again · Told another way · Print · Attach
- Status labels: Failed

### Sites and cells › Padre Pio Hospital
- Heading: Padre Pio Hospital
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Sites and cells · Record qualification · Plan a migration · Print · Attach
- Status labels: Active

### New hospital set-up › New clinic
- Heading: New clinic
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: New hospital set-up · Send for approval · Correct details · Print · Attach
- Status labels: Draft

### Version rollout › #
- Heading: 2027.01
- Roles: IT engineer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Version rollout · Start with first sites · Correct details · Print · Attach
- Status labels: Draft

### My work › Configuration changes
- Heading: Configuration changes
- Roles: Hospital director
- Table columns: Changed values · Workflows affected · Takes effect · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Waiting for approval · Open · Approve · Export · Print list
- Status labels: Waiting for approval

### My work › Access reviews
- Heading: Access reviews
- Roles: Hospital director
- Table columns: Person · Access held · Last used · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Open · Keep the access · Export · Print list
- Status labels: Open

## Forms

### New account
Opened from: Staff accounts › New account. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Name | text | yes |  |
| Staff ID | text | yes |  |
| Job | select | yes | —; Doctor; Nurse; Midwife; Receptionist; Cashier; Pharmacist; Laboratory technician; Storekeeper; HR officer; Director; Administrator |
| Department | select | yes | —; Emergency; Medicine; Surgery; Maternity; Pharmacy; Laboratory; Finance; Administration; IT |
| Telephone | tel |  |  |
| Access ends | date |  |  |

### Suspend
Opened from: Staff accounts › Suspend. Submit button: Suspend

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Approve
Opened from: Staff accounts › Approve. Submit button: Approve

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked the evidence | checkbox |  |  |

### Reactivate
Opened from: Staff accounts › Reactivate. Submit button: Reactivate

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Start onboarding
Opened from: Onboarding and verification › Start onboarding. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Name | text | yes |  |
| Identity document | select | yes | —; National identity card; Passport |
| Employment reference | text | yes |  |
| Verifier | text | yes |  |

### Record identity check
Opened from: Onboarding and verification › Record identity check. Submit button: Record identity check

| Field | Type | Required | Choices |
|---|---|---|---|
| Document number seen | text | yes |  |

### New role
Opened from: Roles and permissions › New role. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Role | text | yes |  |
| Allowed actions | textarea | yes |  |
| Scope | select | yes | —; Own patients; Department; Whole hospital |
| Restrictions | textarea |  |  |

### Propose a change
Opened from: Roles and permissions › Propose a change. Submit button: Propose a change

| Field | Type | Required | Choices |
|---|---|---|---|
| What changes | textarea | yes |  |
| Reason or note | textarea | yes |  |

### New privilege
Opened from: Clinical privileges › New privilege. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Clinician | text | yes |  |
| Authorized procedures | textarea | yes |  |
| Credential and number | text | yes |  |
| From | date | yes |  |
| Until | date | yes |  |

### Renew
Opened from: Clinical privileges › Renew. Submit button: Renew

| Field | Type | Required | Choices |
|---|---|---|---|
| New end date | date | yes |  |

### Start a review
Opened from: Access reviews › Start a review. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Person | text | yes |  |
| Access held | text | yes |  |
| Last used | date |  |  |
| Review by | date | yes |  |

### Keep the access
Opened from: Access reviews › Keep the access. Submit button: Keep the access

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### End this session
Opened from: Sessions and devices signed in › End this session. Submit button: End this session

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Request access
Opened from: Access requests › Request access. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Person | text | yes |  |
| Access wanted | text | yes |  |
| Why | textarea | yes |  |
| For how many days | number | yes |  |

### Add
Opened from: Facility hierarchy › Add. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Name | text | yes |  |
| Kind | select | yes | —; Organisation; Site; Department |
| Belongs to | text |  |  |
| Person in charge | text | yes |  |

### Close
Opened from: Facility hierarchy › Close. Submit button: Close

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### New location
Opened from: Locations › New location. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Code | text | yes |  |
| Name | text | yes |  |
| Department | select | yes | —; Emergency; Medicine; Surgery; Maternity; Pharmacy; Laboratory; Finance; Administration; IT |
| Service type | select | yes | —; Ward; Consulting room; Counter; Theatre; Store |
| Available from | date | yes |  |

### Stop using
Opened from: Locations › Stop using. Submit button: Stop using

| Field | Type | Required | Choices |
|---|---|---|---|
| Last day | date | yes |  |
| Reason or note | textarea | yes |  |

### New service
Opened from: Service catalogue › New service. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Service | text | yes |  |
| Department | select | yes | —; Emergency; Medicine; Surgery; Maternity; Pharmacy; Laboratory; Finance; Administration; IT |
| Who can deliver it | text | yes |  |
| Fee (XAF) | number | yes |  |

### Prepare a change
Opened from: Configuration changes › Prepare a change. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Changed values | textarea | yes |  |
| Workflows affected | textarea | yes |  |
| Takes effect | date | yes |  |
| How to go back | textarea | yes |  |

### New template
Opened from: Forms and document templates › New template. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Template | text | yes |  |
| Area | text | yes |  |
| Languages | select | yes | —; French and English; French; English |
| Sections and fields | textarea | yes |  |
| Checks on fields | textarea |  |  |
| Kept for (years) | number | yes |  |

### New version
Opened from: Forms and document templates › New version. Submit button: New version

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Refuse
Opened from: My work › Next item › Refuse. Submit button: Refuse

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Correct details
Opened from: My work › Next item › Correct details. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Name | text | yes |  |
| Staff ID | text | yes |  |
| Job | select | yes | —; Doctor; Nurse; Midwife; Receptionist; Cashier; Pharmacist; Laboratory technician; Storekeeper; HR officer; Director; Administrator |
| Department | select | yes | —; Emergency; Medicine; Surgery; Maternity; Pharmacy; Laboratory; Finance; Administration; IT |
| Telephone | tel |  |  |
| Access ends | date |  |  |
| Reason for the correction | textarea | yes |  |

### Attach a file
Opened from: My work › Next item › Attach. Submit button: Attach

| Field | Type | Required | Choices |
|---|---|---|---|
| File | file | yes |  |

### Change job or department
Opened from: Staff accounts › Open › Change job or department. Submit button: Change job or department

| Field | Type | Required | Choices |
|---|---|---|---|
| New job | select | yes | —; Doctor; Nurse; Midwife; Receptionist; Cashier; Pharmacist; Laboratory technician; Storekeeper; HR officer; Director; Administrator |
| New department | select | yes | —; Emergency; Medicine; Surgery; Maternity; Pharmacy; Laboratory; Finance; Administration; IT |
| Reason or note | textarea | yes |  |

### Close account
Opened from: Staff accounts › Open › Close account. Submit button: Close account

| Field | Type | Required | Choices |
|---|---|---|---|
| Open sessions end now | checkbox |  |  |
| Reason or note | textarea | yes |  |

### Retire
Opened from: Roles and permissions › Open › Retire. Submit button: Retire

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Withdraw
Opened from: Clinical privileges › Open › Withdraw. Submit button: Withdraw

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Remove the access
Opened from: Access reviews › Open › Remove the access. Submit button: Remove the access

| Field | Type | Required | Choices |
|---|---|---|---|
| Takes effect | date | yes |  |
| Reason or note | textarea | yes |  |

### Device lost: block it
Opened from: Sessions and devices signed in › Open › Device lost: block it. Submit button: Device lost: block it

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Flag for follow-up
Opened from: Audit search › Flag for follow-up. Submit button: Flag for follow-up

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### New review
Opened from: Retention, holds and disposal › New review. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Records | text | yes |  |
| Policy | text | yes |  |
| Legal hold | select | yes | —; None; Held |
| How many | number | yes |  |

### Put a hold
Opened from: Retention, holds and disposal › Put a hold. Submit button: Put a hold

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Capture consent
Opened from: Consent directives › Capture consent. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient | text | yes |  |
| Purpose | select | yes | —; Care; Insurance; Research; Family information |
| What it covers | textarea | yes |  |
| Recipient | text | yes |  |
| Proxy | text |  |  |
| Until | date |  |  |
| Interpreter used | checkbox |  |  |

### Verify before use
Opened from: Consent directives › Verify before use. Submit button: Verify before use

| Field | Type | Required | Choices |
|---|---|---|---|
| Requested use | text | yes |  |

### New request
Opened from: Disclosure requests › New request. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Requester | text | yes |  |
| Patient | text | yes |  |
| Records asked | textarea | yes |  |
| Authority | text | yes |  |
| Redactions | textarea |  |  |
| Access ends | date | yes |  |

### Record one
Opened from: Privacy requests and incidents › Record one. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Kind | select | yes | —; Access request; Correction request; Complaint; Incident |
| From | text | yes |  |
| Details | textarea | yes |  |
| Answer by | date | yes |  |
| Owner | text | yes |  |

### Record what was done
Opened from: Privacy requests and incidents › Record what was done. Submit button: Record what was done

| Field | Type | Required | Choices |
|---|---|---|---|
| Action taken | textarea | yes |  |

### Justified
Opened from: Emergency access review › Justified. Submit button: Justified

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Propose disposal
Opened from: Retention, holds and disposal › Open › Propose disposal. Submit button: Propose disposal

| Field | Type | Required | Choices |
|---|---|---|---|
| No hold applies | checkbox |  |  |

### Withdrawal asked
Opened from: Consent directives › Open › Withdrawal asked. Submit button: Withdrawal asked

| Field | Type | Required | Choices |
|---|---|---|---|
| Consequences explained | textarea | yes |  |

### Add a local term
Opened from: Terminology › Add a local term. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| System | select | yes | —; ICD-10; LOINC; Local |
| Code | text | yes |  |
| Display | text | yes |  |
| Version | text | yes |  |
| Synonyms | text |  |  |
| Mapped to | text |  |  |

### Add a product
Opened from: Formulary › Add a product. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Product | text | yes |  |
| Formulation | text | yes |  |
| Permitted routes | text | yes |  |
| Restrictions | text |  |  |
| Version | text | yes |  |

### New package
Opened from: Clinical rule packages › New package. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Package | text | yes |  |
| Version | text | yes |  |
| Rules inside | textarea | yes |  |
| Source | text | yes |  |
| Depends on | text |  |  |

### New validation
Opened from: Content validation › New validation. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Package | text | yes |  |
| Test cases | number | yes |  |
| Failures open | number | yes |  |

### Record a test run
Opened from: Content validation › Record a test run. Submit button: Record a test run

| Field | Type | Required | Choices |
|---|---|---|---|
| Failures left | number | yes |  |

### New message
Opened from: Message templates and routing › New message. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Purpose | text | yes |  |
| Message in French | textarea | yes |  |
| Message in English | textarea | yes |  |
| Channel | select | yes | —; In the app; SMS; Email |
| Recipients | text | yes |  |
| Escalate after (minutes) | number |  |  |

### Change wording
Opened from: Message templates and routing › Change wording. Submit button: Change wording

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Stop (status only, never deleted)
Opened from: Formulary › Open › Stop (status only, never deleted). Submit button: Stop (status only, never deleted)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Clinical sign-off
Opened from: Content validation › Open › Clinical sign-off. Submit button: Clinical sign-off

| Field | Type | Required | Choices |
|---|---|---|---|
| No failure is left open | checkbox |  |  |

### Stop
Opened from: Message templates and routing › Open › Stop. Submit button: Stop

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Take out of use
Opened from: Devices and gateways › Take out of use. Submit button: Take out of use

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Enrol a device
Opened from: Device enrolment and mapping › Enrol a device. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Serial number | text | yes |  |
| Approved model | text | yes |  |
| Protocol | select | yes | —; HL7 v2; ASTM; DICOM; Serial |
| Field mapping and units | textarea | yes |  |

### Link a device
Opened from: Patient and device links › Link a device. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record number | text | yes |  |
| Device | text | yes |  |
| Location | text | yes |  |
| Start | time | yes |  |

### End the link
Opened from: Patient and device links › End the link. Submit button: End the link

| Field | Type | Required | Choices |
|---|---|---|---|
| End | time | yes |  |
| Reason or note | textarea | yes |  |

### Correct and release
Opened from: Device data held back › Correct and release. Submit button: Correct and release

| Field | Type | Required | Choices |
|---|---|---|---|
| Corrected value and unit | text | yes |  |
| Patient | text | yes |  |
| I have checked the evidence | checkbox |  |  |

### New partner
Opened from: Partner integrations › New partner. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Partner | text | yes |  |
| Contract | text | yes |  |
| Scopes | text | yes |  |
| Environment | select | yes | —; Test; Production |
| Owner | text | yes |  |

### Register an application
Opened from: Developer applications › Register an application. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Application | text | yes |  |
| Environment | select | yes | —; Test; Production |
| Scopes wanted | text | yes |  |
| Callback domain | text | yes |  |
| Credential expires | date | yes |  |

### Renew secret
Opened from: Developer applications › Renew secret. Submit button: Renew secret

| Field | Type | Required | Choices |
|---|---|---|---|
| The old secret stops after the change | checkbox |  |  |

### New mapping
Opened from: Mapping and contract checks › New mapping. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Mapping | text | yes |  |
| Source to target fields | textarea | yes |  |
| Code mapping | textarea |  |  |
| Version | text | yes |  |

### Run the test cases
Opened from: Mapping and contract checks › Run the test cases. Submit button: Run the test cases

| Field | Type | Required | Choices |
|---|---|---|---|
| Cases passed | number | yes |  |
| Cases failed | number | yes |  |

### Propose a replay
Opened from: Held messages and replay › Propose a replay. Submit button: Propose a replay

| Field | Type | Required | Choices |
|---|---|---|---|
| Replay scope | textarea | yes |  |

### Resolve
Opened from: Sync conflicts › Resolve. Submit button: Resolve

| Field | Type | Required | Choices |
|---|---|---|---|
| Keep | select | yes | —; Local version; Main version; Both, merged by hand |
| Reason or note | textarea | yes |  |

### New transfer
Opened from: Ownership transfer and history › New transfer. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| From site | text | yes |  |
| To site | text | yes |  |
| Reason | textarea | yes |  |

### Declare an interruption
Opened from: Service interruptions › Declare an interruption. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Affected services | text | yes |  |
| Still works locally | textarea | yes |  |
| Downtime procedure | textarea | yes |  |
| Since | time | yes |  |

### Explore logs and traces
Opened from: Service health › Explore logs and traces. Submit button: Confirm

| Field | Type | Required | Choices |
|---|---|---|---|
| Correlation ID | text |  |  |

### Open an incident
Opened from: Service health › Open an incident. Submit button: Open an incident

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Declare
Opened from: IT incidents › Declare. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Incident | text | yes |  |
| Impact | textarea | yes |  |
| Owner | text | yes |  |
| Severity | select | yes | —; Low; High; Critical |

### Add to the timeline
Opened from: IT incidents › Add to the timeline. Submit button: Add to the timeline

| Field | Type | Required | Choices |
|---|---|---|---|
| Action or communication | textarea | yes |  |

### Record a restore test
Opened from: Backups › Record a restore test. Submit button: Record a restore test

| Field | Type | Required | Choices |
|---|---|---|---|
| Result | select | yes | —; Passed; Failed |

### New recovery plan
Opened from: Recovery › New recovery plan. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Restore to | text | yes |  |
| Why | textarea | yes |  |
| What is restored | text | yes |  |

### Record qualification
Opened from: Sites and cells › Record qualification. Submit button: Record qualification

| Field | Type | Required | Choices |
|---|---|---|---|
| Isolation, backup and test evidence | textarea | yes |  |

### Set up a hospital
Opened from: New hospital set-up › Set up a hospital. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Hospital name | text | yes |  |
| City | text | yes |  |
| Time zone | select | yes | —; Africa/Douala; Africa/Lagos; Africa/Abidjan |
| First language | select | yes | —; French; English |
| Currency | select | yes | —; XAF; XOF; NGN |
| Seal file name | text |  |  |
| Services to switch on | textarea | yes |  |
| First administrator | text | yes |  |
| Data must stay in | text | yes |  |

### New rollout
Opened from: Version rollout › New rollout. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Version | text | yes |  |
| First sites | text | yes |  |
| Database changes compatible | checkbox |  |  |
| Health gates | textarea | yes |  |

### Start with first sites
Opened from: Version rollout › Start with first sites. Submit button: Start with first sites

| Field | Type | Required | Choices |
|---|---|---|---|
| A backup was taken | checkbox |  |  |

### Run diagnostics
Opened from: Devices and gateways › Open › Run diagnostics. Submit button: Run diagnostics

| Field | Type | Required | Choices |
|---|---|---|---|
| Queued messages | number | yes |  |
| Clock difference (seconds) | number | yes |  |
| Last error | text |  |  |

### Reject (kept in the log)
Opened from: Device data held back › Open › Reject (kept in the log). Submit button: Reject (kept in the log)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Revoke
Opened from: Developer applications › Open › Revoke. Submit button: Revoke

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Put aside
Opened from: Message monitor › Open › Put aside. Submit button: Put aside

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Abandon
Opened from: Held messages and replay › Open › Abandon. Submit button: Abandon

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Discard with a reason
Opened from: Offline and pending changes › Open › Discard with a reason. Submit button: Discard with a reason

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Service recovered
Opened from: IT incidents › Open › Service recovered. Submit button: Service recovered

| Field | Type | Required | Choices |
|---|---|---|---|
| Recovery criteria are met | checkbox |  |  |

### Told another way
Opened from: Delivery failures › Open › Told another way. Submit button: Told another way

| Field | Type | Required | Choices |
|---|---|---|---|
| How | text | yes |  |

### Plan a migration
Opened from: Sites and cells › Open › Plan a migration. Submit button: Plan a migration

| Field | Type | Required | Choices |
|---|---|---|---|
| To | text | yes |  |
| Reason or note | textarea | yes |  |

## Documents, previews and other dialogs

- HÔPITAL PADRE PIO (from Staff accounts › Print list): Print, Close
- Verify integrity (from Audit search › Verify integrity): Close, Confirm
- Send for validation (from Clinical rule packages › Send for validation): Close, Send for validation
- View API catalogue (from Developer applications › View API catalogue): Close, Confirm
- Send again (no duplicate) (from Message monitor › Send again (no duplicate)): Close, Send again (no duplicate)
- Send now (from Offline and pending changes › Send now): Close, Send now
- Freeze the source (from Ownership transfer and history › Freeze the source): Close, Freeze the source
- Back up now (from Backups › Back up now): Close, Confirm
- Ask for approval (from Recovery › Ask for approval): Close, Ask for approval
- Try again (from Delivery failures › Try again): Close, Try again
- Send for approval (from New hospital set-up › Send for approval): Close, Send for approval

## Items drawn

5 roles, 109 screens, 85 forms, 11 documents and dialogs.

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
- [ ] Staff accounts
- [ ] Onboarding and verification
- [ ] Roles and permissions
- [ ] Clinical privileges
- [ ] Access reviews
- [ ] Sessions and devices signed in
- [ ] Emergency access review
- [ ] Access requests
- [ ] Facility hierarchy
- [ ] Locations
- [ ] Service catalogue
- [ ] Configuration changes
- [ ] Forms and document templates
- [ ] Reports
- [ ] Settings
- [ ] Notifications
- [ ] Help
- [ ] My work › Yves Kamdem
- [ ] My work › Staff accounts
- [ ] My work › Onboarding and verification
- [ ] My work › Roles and permissions
- [ ] Staff accounts › Alice Tabi
- [ ] Onboarding and verification › Yves Kamdem
- [ ] Roles and permissions › Nurse
- [ ] Clinical privileges › Dr Paul Manga
- [ ] Access reviews › Marc Ondoa
- [ ] Sessions and devices signed in › Alice Tabi
- [ ] Emergency access review › Dr Paul Manga
- [ ] Access requests › Alice Tabi
- [ ] Facility hierarchy › Padre Pio Hospital
- [ ] Locations › MED-W
- [ ] Service catalogue › General consultation
- [ ] Configuration changes › Cashier shift length #h → #h
- [ ] Forms and document templates › Discharge summary
- [ ] Audit search
- [ ] Clinical record history
- [ ] Retention, holds and disposal
- [ ] Consent directives
- [ ] Disclosure requests
- [ ] Privacy requests and incidents
- [ ] My work › Audit search
- [ ] My work › Clinical record history
- [ ] Audit search › Alice Tabi
- [ ] Clinical record history › Consultation PP-#
- [ ] Retention, holds and disposal › Cashier receipts #
- [ ] Consent directives › PP-#
- [ ] Disclosure requests › CNPS
- [ ] Privacy requests and incidents › Correction request
- [ ] Terminology
- [ ] Formulary
- [ ] Clinical rule packages
- [ ] Content validation
- [ ] Message templates and routing
- [ ] My work › Terminology
- [ ] My work › Formulary
- [ ] My work › Clinical rule packages
- [ ] Terminology › ICD-#
- [ ] Formulary › Paracetamol
- [ ] Clinical rule packages › Allergy and interaction checks
- [ ] Content validation › Allergy and interaction checks
- [ ] Message templates and routing › Critical result
- [ ] Devices and gateways
- [ ] Device enrolment and mapping
- [ ] Patient and device links
- [ ] Device data held back
- [ ] Partner integrations
- [ ] Developer applications
- [ ] Message monitor
- [ ] Mapping and contract checks
- [ ] Held messages and replay
- [ ] Offline and pending changes
- [ ] Sync conflicts
- [ ] Ownership transfer and history
- [ ] Service interruptions
- [ ] Service health
- [ ] IT incidents
- [ ] Backups
- [ ] Recovery
- [ ] Delivery failures
- [ ] Sites and cells
- [ ] New hospital set-up
- [ ] Version rollout
- [ ] My work › Devices and gateways
- [ ] My work › Device enrolment and mapping
- [ ] My work › Patient and device links
- [ ] Devices and gateways › Vital signs monitor VS-#
- [ ] Device enrolment and mapping › SN-#
- [ ] Patient and device links › PP-#
- [ ] Device data held back › RAW-#
- [ ] Partner integrations › OHN
- [ ] Developer applications › Lab analyser bridge
- [ ] Message monitor › c-#
- [ ] Mapping and contract checks › Lab result to OHN
- [ ] Held messages and replay › result.verified #
- [ ] Offline and pending changes › PP-#observations
- [ ] Sync conflicts › PP-#contact
- [ ] Ownership transfer and history › Ward server A
- [ ] Service interruptions › Internet link
- [ ] Service health › Clinical
- [ ] IT incidents › Slow operations service
- [ ] Backups › #
- [ ] Recovery › #
- [ ] Delivery failures › Appointment reminder
- [ ] Sites and cells › Padre Pio Hospital
- [ ] New hospital set-up › New clinic
- [ ] Version rollout › #
- [ ] My work › Configuration changes
- [ ] My work › Access reviews

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] New account
- [ ] Suspend
- [ ] Approve
- [ ] Reactivate
- [ ] Start onboarding
- [ ] Record identity check
- [ ] New role
- [ ] Propose a change
- [ ] New privilege
- [ ] Renew
- [ ] Start a review
- [ ] Keep the access
- [ ] End this session
- [ ] Request access
- [ ] Add
- [ ] Close
- [ ] New location
- [ ] Stop using
- [ ] New service
- [ ] Prepare a change
- [ ] New template
- [ ] New version
- [ ] Refuse
- [ ] Correct details
- [ ] Attach a file
- [ ] Change job or department
- [ ] Close account
- [ ] Retire
- [ ] Withdraw
- [ ] Remove the access
- [ ] Device lost: block it
- [ ] Flag for follow-up
- [ ] New review
- [ ] Put a hold
- [ ] Capture consent
- [ ] Verify before use
- [ ] New request
- [ ] Record one
- [ ] Record what was done
- [ ] Justified
- [ ] Propose disposal
- [ ] Withdrawal asked
- [ ] Add a local term
- [ ] Add a product
- [ ] New package
- [ ] New validation
- [ ] Record a test run
- [ ] New message
- [ ] Change wording
- [ ] Stop (status only, never deleted)
- [ ] Clinical sign-off
- [ ] Stop
- [ ] Take out of use
- [ ] Enrol a device
- [ ] Link a device
- [ ] End the link
- [ ] Correct and release
- [ ] New partner
- [ ] Register an application
- [ ] Renew secret
- [ ] New mapping
- [ ] Run the test cases
- [ ] Propose a replay
- [ ] Resolve
- [ ] New transfer
- [ ] Declare an interruption
- [ ] Explore logs and traces
- [ ] Open an incident
- [ ] Declare
- [ ] Add to the timeline
- [ ] Record a restore test
- [ ] New recovery plan
- [ ] Record qualification
- [ ] Set up a hospital
- [ ] New rollout
- [ ] Start with first sites
- [ ] Run diagnostics
- [ ] Reject (kept in the log)
- [ ] Revoke
- [ ] Put aside
- [ ] Abandon
- [ ] Discard with a reason
- [ ] Service recovered
- [ ] Told another way
- [ ] Plan a migration

### Documents and dialogs
- [ ] HÔPITAL PADRE PIO
- [ ] Verify integrity
- [ ] Send for validation
- [ ] View API catalogue
- [ ] Send again (no duplicate)
- [ ] Send now
- [ ] Freeze the source
- [ ] Back up now
- [ ] Ask for approval
- [ ] Try again
- [ ] Send for approval

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.

## Added 17/12 (gaps found against the app's actions)
- [ ] Data erasure requests (security officer, director, admin): record, approve by another person, carry out.
- [ ] Module competency (admin, content lead, director): add, confirm by another person, withdraw.
