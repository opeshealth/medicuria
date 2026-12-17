# Integrator pack: 10-emergency

Source of truth: `10-emergency.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `10-emergency.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `10-emergency.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: alert-triangle, ambulance, arrow-back-up, arrow-up-circle, arrows-exchange, bed, bed-off, bell, chart-bar, check, checks, circle-check, clipboard-heart, door-exit, download, eye, folder, heartbeat, help-circle, history, home, id, layout-dashboard, link, lock, lock-open, menu-2, message-plus, package, paperclip, pencil, pill, player-play, plus, printer, refresh, scan, search, settings, shield-check, urgent, user-plus, users, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Emergency reception | My work, New arrival, Emergency patients, Mass casualty, Notifications (1), Help |
| Triage nurse | My work, New arrival, Emergency patients, Shift handover, Mass casualty, Notifications (2), Help |
| Emergency nurse | My work, Emergency patients, Resuscitation, Observation beds, Leaving the department, Shift handover, Mass casualty, Stock requests, Notifications (2), Help |
| Emergency doctor | My work, Emergency patients, Resuscitation, Observation beds, Leaving the department, Shift handover, Mass casualty, Notifications (3), Help |
| Charge nurse | My work, New arrival, Emergency patients, Resuscitation, Observation beds, Leaving the department, Shift handover, Mass casualty, Stock requests, Reports and registers, Emergency settings, Notifications (4), Help |
| Medical director | My work, Emergency patients, Leaving the department, Mass casualty, Reports and registers, Emergency settings, Notifications (1), Help |

## Screens

### My work
- Heading: My work
- Roles: Emergency reception, Triage nurse, Emergency nurse, Emergency doctor, Charge nurse, Medical director
- Sections: Patients in the department · Latest activity · Needs attention · By priority · To triage · Waiting for a doctor · Outcomes to confirm
- Table columns: Patient · Priority · Waiting
- Buttons: Take next · New arrival · Resume · In the department · Waiting for triage · Open · Find patient · In resuscitation · Observation beds used 1 /
- Status labels: P1 · Sample: immediate · P2 · Sample: very urgent · Not triaged · P3 · Sample: urgent · P4 · Sample: standard

### New arrival
- Heading: New arrival
- Roles: Emergency reception, Triage nurse, Charge nurse
- Sections: Ambulance on the way
- Table columns: Expected · What · From
- Inline fields: Already registered? Choose the record — Paul Ateba · PP-0033 · Arrival mode * — Walk-in Ambulance Referral Transfer Appoint · Name (leave empty if unknown) · Sex (leave empty until examined) — Male Female · Estimated age (years) · Presenting concern · Accompanying person
- Buttons: Register arrival · Record pre-alert · Has arrived

### Emergency patients
- Heading: Emergency patients
- Roles: Emergency reception, Triage nurse, Emergency nurse, Emergency doctor, Charge nurse, Medical director
- Table columns: Patient · Priority · Waiting · Concern · Where
- Inline fields: Search · Arrival All Walk-in Ambulance Referral Transfer Appointment · Sort Most urgent Longest wait Name
- Buttons: New arrival · All · Waiting for triage · Waiting for doctor · In treatment · In observation · Leaving: to confirm · Open · Export · Print list
- Status labels: P1 · Sample: immediate · In treatment · P2 · Sample: very urgent · Leaving: to confirm · In observation · Over target · Waiting for doctor · Not triaged · Waiting for triage · P3 · Sample: urgent · P4 · Sample: standard

### Mass casualty
- Heading: Mass casualty
- Roles: Emergency reception, Triage nurse, Emergency nurse, Emergency doctor, Charge nurse, Medical director
- Sections: Status history
- Buttons: Casualty list · Incident report · Declare incident alert · Declare mass casualty

### Notifications
- Heading: Notifications
- Roles: Emergency reception, Triage nurse, Emergency nurse, Emergency doctor, Charge nurse, Medical director
- Table columns: When · Message · Priority
- Buttons: Settings · Mark all read · Open
- Status labels: New · Urgent

### Help
- Heading: Help
- Roles: Emergency reception, Triage nurse, Emergency nurse, Emergency doctor, Charge nurse, Medical director
- Sections: Common tasks

### My work › Unknown patient PROV-#
- Heading: Unknown patient PROV-0007
- Roles: Emergency reception
- Tabs: Summary · Arrival and identity · Documents
- Sections: Next action · Summary
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Documents
- Status labels: P1 · Sample: immediate · In treatment

### My work › New arrival
- Heading: New arrival
- Roles: Emergency reception
- Sections: Ambulance on the way
- Inline fields: Already registered? Choose the record — Paul Ateba · PP-0033 · Arrival mode * — Walk-in Ambulance Referral Transfer Appoint · Name (leave empty if unknown) · Sex (leave empty until examined) — Male Female · Estimated age (years) · Presenting concern · Accompanying person
- Buttons: Register arrival · Record pre-alert

### Emergency patients › New arrival
- Heading: New arrival
- Roles: Emergency reception
- Sections: Ambulance on the way
- Inline fields: Already registered? Choose the record — Paul Ateba · PP-0033 · Arrival mode * — Walk-in Ambulance Referral Transfer Appoint · Name (leave empty if unknown) · Sex (leave empty until examined) — Male Female · Estimated age (years) · Presenting concern · Accompanying person
- Buttons: Register arrival · Record pre-alert

### Emergency patients › Unknown patient PROV-#
- Heading: Unknown patient PROV-0007
- Roles: Emergency reception
- Tabs: Summary · Arrival and identity · Documents
- Sections: Next action · Summary
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Documents
- Status labels: P1 · Sample: immediate · In treatment

### My work › Emergency patients
- Heading: Emergency patients
- Roles: Emergency reception, Emergency nurse
- Table columns: Patient · Priority · Waiting · Concern · Where
- Inline fields: Search · Arrival All Walk-in Ambulance Referral Transfer Appointment · Sort Most urgent Longest wait Name
- Buttons: New arrival · All · Waiting for triage · Waiting for doctor · In treatment · In observation · Leaving: to confirm · Open · Export · Print list
- Status labels: P1 · Sample: immediate · In treatment · P2 · Sample: very urgent · Leaving: to confirm · In observation · Over target · Waiting for doctor · Not triaged · Waiting for triage · P3 · Sample: urgent · P4 · Sample: standard

### My work › Unknown patient PROV-# (2)
- Heading: Unknown patient PROV-0007
- Roles: Emergency reception
- Tabs: Summary · Arrival and identity · Documents
- Sections: Identity · More details · Restricted earlier record
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Documents · Edit · Link to existing record
- Status labels: P1 · Sample: immediate · In treatment

### My work › Unknown patient PROV-# (3)
- Heading: Unknown patient PROV-0007
- Roles: Emergency reception
- Tabs: Summary · Arrival and identity · Documents
- Sections: Print for this patient · Attached files
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Documents · Arrival slip · Attach file
- Status labels: P1 · Sample: immediate · In treatment

### Shift handover
- Heading: Shift handover
- Roles: Triage nurse, Emergency nurse, Emergency doctor, Charge nurse
- Table columns: Reference · From · Patients · Status
- Buttons: Write handover · Open
- Status labels: Waiting · Accepted

### Shift handover › Shift handover H-#
- Heading: Shift handover H-12
- Roles: Triage nurse
- Sections: Message · Patients
- Table columns: Patient · Where
- Buttons: Shift handover · Print · Accept handover · Open

### Shift handover › Solange Abena
- Heading: Solange Abena
- Roles: Triage nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Next action · Summary · Latest readings · Open orders
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Reassess · Second opinion on priority · Escalate
- Status labels: P2 · Sample: very urgent · In observation

### Shift handover › Emergency patients
- Heading: Emergency patients
- Roles: Triage nurse
- Table columns: Patient · Priority · Waiting · Concern · Where
- Inline fields: Search · Arrival All Walk-in Ambulance Referral Transfer Appointment · Sort Most urgent Longest wait Name
- Buttons: New arrival · All · Waiting for triage · Waiting for doctor · In treatment · In observation · Leaving: to confirm · Open · Export · Print list
- Status labels: P1 · Sample: immediate · In treatment · P2 · Sample: very urgent · Leaving: to confirm · In observation · Over target · Waiting for doctor · Not triaged · Waiting for triage · P3 · Sample: urgent · P4 · Sample: standard

### Shift handover › Solange Abena (2)
- Heading: Solange Abena
- Roles: Triage nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Identity · More details · Restricted earlier record
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Edit
- Status labels: P2 · Sample: very urgent · In observation

### Shift handover › Solange Abena (3)
- Heading: Solange Abena
- Roles: Triage nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Assessments
- Table columns: Time · Priority · Complaint and readings · Responsiveness · By
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Reassess
- Status labels: P2 · Sample: very urgent · In observation · P2

### Shift handover › Solange Abena (4)
- Heading: Solange Abena
- Roles: Triage nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Orders · Care notes
- Table columns: Kind · Order · By · Result or dose given
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Status labels: P2 · Sample: very urgent · In observation · Waiting

### Shift handover › Solange Abena (5)
- Heading: Solange Abena
- Roles: Triage nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Resuscitation
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Status labels: P2 · Sample: very urgent · In observation

### Shift handover › Solange Abena (6)
- Heading: Solange Abena
- Roles: Triage nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Observation
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Status labels: P2 · Sample: very urgent · In observation · Overdue

### Shift handover › Solange Abena (7)
- Heading: Solange Abena
- Roles: Triage nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: More documents · Print for this patient · Attached files
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Wristband · Laboratory, imaging and medicine requests · Emergency record · Triage sheet · Arrival slip · Attach file
- Status labels: P2 · Sample: very urgent · In observation

### Shift handover › Solange Abena (8)
- Heading: Solange Abena
- Roles: Triage nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Timeline
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Status labels: P2 · Sample: very urgent · In observation

### Resuscitation
- Heading: Resuscitation
- Roles: Emergency nurse, Emergency doctor, Charge nurse
- Table columns: Patient · Priority · Waiting · Concern · Resuscitation
- Inline fields: Search · Arrival All Walk-in Ambulance Referral Transfer Appointment · Sort Most urgent Longest wait Name
- Buttons: Open · Export · Print list
- Status labels: P1 · Sample: immediate · Running

### Observation beds
- Heading: Observation beds
- Roles: Emergency nurse, Emergency doctor, Charge nurse
- Buttons: OBS-2 · Solange Abena Review 13:08 · OVERDUE Repeat observat

### Leaving the department
- Heading: Leaving the department
- Roles: Emergency nurse, Emergency doctor, Charge nurse, Medical director
- Table columns: Patient · Priority · Waiting · Concern · Outcome
- Inline fields: Search · Arrival All Walk-in Ambulance Referral Transfer Appointment · Sort Most urgent Longest wait Name
- Buttons: All · Leaving: to confirm · Open · Export · Print list
- Status labels: P2 · Sample: very urgent · To confirm · P3 · Sample: urgent

### Stock requests
- Heading: Stock requests
- Roles: Emergency nurse, Charge nurse
- Table columns: Reference · Items · Priority · Status
- Buttons: New request · Open
- Status labels: Sent · Issued

### My work › Resuscitation
- Heading: Resuscitation
- Roles: Emergency nurse
- Table columns: Patient · Priority · Waiting · Concern · Resuscitation
- Inline fields: Search · Arrival All Walk-in Ambulance Referral Transfer Appointment · Sort Most urgent Longest wait Name
- Buttons: Open · Export · Print list
- Status labels: P1 · Sample: immediate · Running

### My work › Observation beds
- Heading: Observation beds
- Roles: Emergency nurse
- Buttons: OBS-2 · Solange Abena Review 13:08 · OVERDUE Repeat observat

### Resuscitation › Unknown patient PROV-#
- Heading: Unknown patient PROV-0007
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Next action · Summary · Latest readings · Open orders
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Reassess · Escalate
- Status labels: P1 · Sample: immediate · In treatment

### Observation beds › Solange Abena
- Heading: Solange Abena
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Next action · Summary · Latest readings · Open orders
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Reassess · Start resuscitation · Change bed · Back to treatment · Escalate
- Status labels: P2 · Sample: very urgent · In observation

### Leaving the department › Rosine Kamga
- Heading: Rosine Kamga
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Next action · Summary · Latest readings · Open orders
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Reassess · Escalate
- Status labels: P2 · Sample: very urgent · Leaving: to confirm

### Stock requests › REQ-#
- Heading: REQ-0431
- Roles: Emergency nurse
- Sections: Items · History
- Table columns: Item · Unit · Asked · Issued · Received
- Buttons: Stock requests · Cancel request · Print requisition
- Status labels: Sent

### Resuscitation › Emergency patients
- Heading: Emergency patients
- Roles: Emergency nurse
- Table columns: Patient · Priority · Waiting · Concern · Where
- Inline fields: Search · Arrival All Walk-in Ambulance Referral Transfer Appointment · Sort Most urgent Longest wait Name
- Buttons: All · Waiting for triage · Waiting for doctor · In treatment · In observation · Leaving: to confirm · Open · Export · Print list
- Status labels: P1 · Sample: immediate · In treatment · P2 · Sample: very urgent · Leaving: to confirm · In observation · Over target · Waiting for doctor · Not triaged · Waiting for triage · P3 · Sample: urgent · P4 · Sample: standard

### Resuscitation › Unknown patient PROV-# (2)
- Heading: Unknown patient PROV-0007
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Identity · More details · Restricted earlier record
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Edit · Link to existing record · Emergency access
- Status labels: P1 · Sample: immediate · In treatment

### Resuscitation › Unknown patient PROV-# (3)
- Heading: Unknown patient PROV-0007
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Assessments
- Table columns: Time · Priority · Complaint and readings · Responsiveness · By
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Reassess
- Status labels: P1 · Sample: immediate · In treatment · P1

### Resuscitation › Unknown patient PROV-# (4)
- Heading: Unknown patient PROV-0007
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Orders · Care notes
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Add note
- Status labels: P1 · Sample: immediate · In treatment

### Resuscitation › Unknown patient PROV-# (5)
- Heading: Unknown patient PROV-0007
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Resuscitation record
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Add timed entry · End resuscitation
- Status labels: P1 · Sample: immediate · In treatment

### Resuscitation › Unknown patient PROV-# (6)
- Heading: Unknown patient PROV-0007
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Observation
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Status labels: P1 · Sample: immediate · In treatment

### Resuscitation › Unknown patient PROV-# (7)
- Heading: Unknown patient PROV-0007
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: More documents · Print for this patient · Attached files
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Wristband · Emergency record · Triage sheet · Arrival slip · Attach file
- Status labels: P1 · Sample: immediate · In treatment

### Resuscitation › Unknown patient PROV-# (8)
- Heading: Unknown patient PROV-0007
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Timeline
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Status labels: P1 · Sample: immediate · In treatment

### Observation beds › Emergency patients
- Heading: Emergency patients
- Roles: Emergency nurse
- Table columns: Patient · Priority · Waiting · Concern · Where
- Inline fields: Search · Arrival All Walk-in Ambulance Referral Transfer Appointment · Sort Most urgent Longest wait Name
- Buttons: All · Waiting for triage · Waiting for doctor · In treatment · In observation · Leaving: to confirm · Open · Export · Print list
- Status labels: P1 · Sample: immediate · In treatment · P2 · Sample: very urgent · Leaving: to confirm · In observation · Over target · Waiting for doctor · Not triaged · Waiting for triage · P3 · Sample: urgent · P4 · Sample: standard

### Observation beds › Solange Abena (2)
- Heading: Solange Abena
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Identity · More details · Restricted earlier record
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Edit · Emergency access
- Status labels: P2 · Sample: very urgent · In observation

### Observation beds › Solange Abena (3)
- Heading: Solange Abena
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Assessments
- Table columns: Time · Priority · Complaint and readings · Responsiveness · By
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Reassess
- Status labels: P2 · Sample: very urgent · In observation · P2

### Observation beds › Solange Abena (4)
- Heading: Solange Abena
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Orders · Care notes
- Table columns: Kind · Order · By · Result or dose given
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Record done · Add note
- Status labels: P2 · Sample: very urgent · In observation · Waiting

### Observation beds › Solange Abena (5)
- Heading: Solange Abena
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Resuscitation
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Status labels: P2 · Sample: very urgent · In observation

### Observation beds › Solange Abena (6)
- Heading: Solange Abena
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Observation
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Record review
- Status labels: P2 · Sample: very urgent · In observation · Overdue

### Observation beds › Solange Abena (7)
- Heading: Solange Abena
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: More documents · Print for this patient · Attached files
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Wristband · Laboratory, imaging and medicine requests · Emergency record · Triage sheet · Arrival slip · Attach file
- Status labels: P2 · Sample: very urgent · In observation

### Observation beds › Solange Abena (8)
- Heading: Solange Abena
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Timeline
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Status labels: P2 · Sample: very urgent · In observation

### Leaving the department › Emergency patients
- Heading: Emergency patients
- Roles: Emergency nurse
- Table columns: Patient · Priority · Waiting · Concern · Where
- Inline fields: Search · Arrival All Walk-in Ambulance Referral Transfer Appointment · Sort Most urgent Longest wait Name
- Buttons: All · Waiting for triage · Waiting for doctor · In treatment · In observation · Leaving: to confirm · Open · Export · Print list
- Status labels: P1 · Sample: immediate · In treatment · P2 · Sample: very urgent · Leaving: to confirm · In observation · Over target · Waiting for doctor · Not triaged · Waiting for triage · P3 · Sample: urgent · P4 · Sample: standard

### Leaving the department › Rosine Kamga (2)
- Heading: Rosine Kamga
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Identity · More details · Restricted earlier record
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Edit · Emergency access
- Status labels: P2 · Sample: very urgent · Leaving: to confirm

### Leaving the department › Rosine Kamga (3)
- Heading: Rosine Kamga
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Assessments
- Table columns: Time · Priority · Complaint and readings · Responsiveness · By
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Reassess
- Status labels: P2 · Sample: very urgent · Leaving: to confirm · P2

### Leaving the department › Rosine Kamga (4)
- Heading: Rosine Kamga
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Orders · Care notes
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Add note
- Status labels: P2 · Sample: very urgent · Leaving: to confirm

### Leaving the department › Rosine Kamga (5)
- Heading: Rosine Kamga
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Resuscitation
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Status labels: P2 · Sample: very urgent · Leaving: to confirm

### Leaving the department › Rosine Kamga (6)
- Heading: Rosine Kamga
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Observation
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Status labels: P2 · Sample: very urgent · Leaving: to confirm

### Leaving the department › Rosine Kamga (7)
- Heading: Rosine Kamga
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: More documents · Print for this patient · Attached files
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Wristband · Emergency record · Triage sheet · Arrival slip · Attach file
- Status labels: P2 · Sample: very urgent · Leaving: to confirm

### Leaving the department › Rosine Kamga (8)
- Heading: Rosine Kamga
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Timeline
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Status labels: P2 · Sample: very urgent · Leaving: to confirm

### Resuscitation › Unknown patient PROV-# (9)
- Heading: Unknown patient PROV-0007
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Outcome · Handover to the receiving team
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Reassess · Escalate
- Status labels: P1 · Sample: immediate · In treatment

### Observation beds › Solange Abena (9)
- Heading: Solange Abena
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Outcome · Handover to the receiving team
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Reassess · Start resuscitation · Change bed · Back to treatment · Escalate
- Status labels: P2 · Sample: very urgent · In observation

### Leaving the department › Rosine Kamga (9)
- Heading: Rosine Kamga
- Roles: Emergency nurse
- Tabs: Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline
- Sections: Outcome · Handover to the receiving team
- Buttons: Emergency patients · Print record · Summary · Arrival and identity · Triage and vitals · Orders and treatment · Resuscitation · Observation · Outcome and handover · Documents · Timeline · Reassess · Escalate
- Status labels: P2 · Sample: very urgent · Leaving: to confirm · Waiting · Not accepted

### Reports and registers
- Heading: Reports and registers
- Roles: Charge nurse, Medical director
- Sections: Documents to preview and print · Arrivals by mode · By priority · By stage · Outcomes · Waiting beyond target now · By sex · Emergency access used
- Buttons: Emergency register · Deaths register · Casualty list · Export register

### Emergency settings
- Heading: Emergency settings
- Roles: Charge nurse, Medical director
- Tabs: Priority levels · Observation beds · Arrival and outcome · Safety rules
- Sections: Priority levels · Safety rules
- Inline fields: P1 · Sample: immediate · P2 · Sample: very urgent · P3 · Sample: urgent · P4 · Sample: standard · Reason
- Buttons: Discard · Send for approval

### Emergency settings › Emergency settings
- Heading: Emergency settings
- Roles: Charge nurse
- Tabs: Priority levels · Observation beds · Arrival and outcome · Safety rules
- Sections: Observation beds
- Inline fields: Beds · Reason
- Buttons: Remove OBS- · Discard · Send for approval

### Emergency settings › Emergency settings (2)
- Heading: Emergency settings
- Roles: Charge nurse
- Tabs: Priority levels · Observation beds · Arrival and outcome · Safety rules
- Sections: Arrival and outcome
- Inline fields: Common concerns · A second person confirms an outcome · Reason
- Buttons: Remove Chest pain · Remove Shortness of breath · Remove Trauma / injury · Remove Fever · Remove Altered mental status · Remove Severe abdominal pain · Discard · Send for approval

### Emergency settings › Emergency settings (3)
- Heading: Emergency settings
- Roles: Charge nurse
- Tabs: Priority levels · Observation beds · Arrival and outcome · Safety rules
- Sections: Safety rules
- Inline fields: Reason
- Buttons: Discard · Send for approval

### Emergency settings › Emergency settings (4)
- Heading: Emergency settings
- Roles: Charge nurse
- Tabs: Priority levels · Observation beds · Arrival and outcome · Safety rules
- Sections: Priority levels
- Inline fields: P1 · Sample: immediate · P2 · Sample: very urgent · P3 · Sample: urgent · P4 · Sample: standard · Reason
- Buttons: Discard · Send for approval

## Forms

### Ambulance pre-alert
Opened from: New arrival › Record pre-alert. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| What is coming | textarea | yes |  |
| From | text | yes |  |
| Minutes to arrival | number | yes |  |

### Identity and contacts
Opened from: My work › Take next › Arrival and identity › Edit. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Name | text |  |  |
| Sex | select |  | —; Male; Female |
| Age | number |  |  |
| Telephone | text |  |  |
| Next of kin | text |  |  |
| Allergies | text |  |  |

### Link to an existing record
Opened from: My work › Take next › Arrival and identity › Link to existing record. Submit button: Link

| Field | Type | Required | Choices |
|---|---|---|---|
| Existing record found by search | select | yes | —; Paul Ateba · PP-003311 · 1984; Berthe Nkolo · PP-005120 · 1961 |
| How identity was checked | textarea | yes |  |

### Attach file
Opened from: My work › Take next › Documents › Attach file. Submit button: Attach

| Field | Type | Required | Choices |
|---|---|---|---|
| File | file | yes |  |

### Write handover
Opened from: Shift handover › Write handover. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Message for the next shift | textarea | yes |  |

### Reassessment
Opened from: Shift handover › Open › Open › Reassess. Submit button: Save assessment

| Field | Type | Required | Choices |
|---|---|---|---|
| Complaint | textarea | yes |  |
| Danger signs seen | textarea |  |  |
| Responsiveness | select | yes | —; Alert; Responds to voice; Responds to pain; Unresponsive |
| Systolic pressure (mmHg) | number |  |  |
| Diastolic pressure (mmHg) | number |  |  |
| Heart rate (/min) | number |  |  |
| Breathing rate (/min) | number |  |  |
| Temperature (°C) | number |  |  |
| Oxygen saturation (%) | number |  |  |
| Pain (0 to 10) | number |  |  |
| Blood glucose (mmol/L) | number |  |  |
| Weight (kg) | number |  |  |
| Priority (decided by you) | select | yes | —; P1 · Sample: immediate; P2 · Sample: very urgent; P3 · Sample: urgent; P4 · Sample: standard |
| Why the priority changed | textarea |  |  |

### Second opinion on priority
Opened from: Shift handover › Open › Open › Second opinion on priority. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Your priority | select | yes | —; P1 · Sample: immediate; P2 · Sample: very urgent; P3 · Sample: urgent; P4 · Sample: standard |
| Reason | textarea | yes |  |

### Escalate
Opened from: Shift handover › Open › Open › Escalate. Submit button: Send

| Field | Type | Required | Choices |
|---|---|---|---|
| To | select | yes | —; Emergency doctor; Charge nurse |
| What worries you | textarea | yes |  |

### New stock request
Opened from: Stock requests › New request. Submit button: Send

| Field | Type | Required | Choices |
|---|---|---|---|
| Priority | select | yes | —; Routine; Urgent; Emergency |
| Reason | textarea | yes |  |
| Sterile gloves, size 7.5 (box) | number |  |  |
| IV giving set (pack of 25) | number |  |  |
| Suture kit (kit) | number |  |  |
| Oxygen mask, adult (piece) | number |  |  |
| Dressing pack (pack of 10) | number |  |  |

### Start resuscitation
Opened from: Observation beds › OBS-2 · Solange Abena Review 13:08 · OVERDUE Repeat observations and review › Start resuscitation. Submit button: Start

| Field | Type | Required | Choices |
|---|---|---|---|
| Team leader | select | yes | —; Dr Samuel Fotso |

### Change bed
Opened from: Observation beds › OBS-2 · Solange Abena Review 13:08 · OVERDUE Repeat observations and review › Change bed. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| New bed | select | yes | —; OBS-1; OBS-3; OBS-4; OBS-5; OBS-6 |

### Back to treatment
Opened from: Observation beds › OBS-2 · Solange Abena Review 13:08 · OVERDUE Repeat observations and review › Back to treatment. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Why | textarea | yes |  |

### Cancel request
Opened from: Stock requests › Open › Cancel request. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |

### Emergency access
Opened from: Resuscitation › Open › Arrival and identity › Emergency access. Submit button: Open record

| Field | Type | Required | Choices |
|---|---|---|---|
| Why you need the earlier record now | textarea | yes |  |

### Care note
Opened from: Resuscitation › Open › Orders and treatment › Add note. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Note | textarea | yes |  |

### Timed entry
Opened from: Resuscitation › Open › Resuscitation › Add timed entry. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Kind | select | yes | —; Airway; Breathing; Circulation; Medicine given; Reading; Other |
| What was done | textarea | yes |  |

### End resuscitation
Opened from: Resuscitation › Open › Resuscitation › End resuscitation. Submit button: End

| Field | Type | Required | Choices |
|---|---|---|---|
| Result | select | yes | —; Stabilised; Transferred to theatre or intensive care; Died |

### Record dose given
Opened from: Observation beds › OBS-2 · Solange Abena Review 13:08 · OVERDUE Repeat observations and review › Orders and treatment › Record done. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Dose, route and reaction | textarea | yes |  |

### Observation review
Opened from: Observation beds › OBS-2 · Solange Abena Review 13:08 · OVERDUE Repeat observations and review › Observation › Record review. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Findings | textarea | yes |  |
| Next review in (minutes) | number | yes |  |

### Declare incident alert
Opened from: Mass casualty › Declare incident alert. Submit button: Declare

| Field | Type | Required | Choices |
|---|---|---|---|
| What happened | text | yes |  |
| Where | text | yes |  |
| Casualties expected | number |  |  |

### Declare mass casualty
Opened from: Mass casualty › Declare mass casualty. Submit button: Declare

| Field | Type | Required | Choices |
|---|---|---|---|
| What happened | text | yes |  |
| Where | text | yes |  |
| Casualties expected | number |  |  |

## Documents, previews and other dialogs

- HÔPITAL PADRE PIO (from Emergency patients › Print list): Print, Close

## Items drawn

6 roles, 67 screens, 21 forms, 1 documents and dialogs.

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
- [ ] New arrival
- [ ] Emergency patients
- [ ] Mass casualty
- [ ] Notifications
- [ ] Help
- [ ] My work › Unknown patient PROV-#
- [ ] My work › New arrival
- [ ] Emergency patients › New arrival
- [ ] Emergency patients › Unknown patient PROV-#
- [ ] My work › Emergency patients
- [ ] My work › Unknown patient PROV-# (2)
- [ ] My work › Unknown patient PROV-# (3)
- [ ] Shift handover
- [ ] Shift handover › Shift handover H-#
- [ ] Shift handover › Solange Abena
- [ ] Shift handover › Emergency patients
- [ ] Shift handover › Solange Abena (2)
- [ ] Shift handover › Solange Abena (3)
- [ ] Shift handover › Solange Abena (4)
- [ ] Shift handover › Solange Abena (5)
- [ ] Shift handover › Solange Abena (6)
- [ ] Shift handover › Solange Abena (7)
- [ ] Shift handover › Solange Abena (8)
- [ ] Resuscitation
- [ ] Observation beds
- [ ] Leaving the department
- [ ] Stock requests
- [ ] My work › Resuscitation
- [ ] My work › Observation beds
- [ ] Resuscitation › Unknown patient PROV-#
- [ ] Observation beds › Solange Abena
- [ ] Leaving the department › Rosine Kamga
- [ ] Stock requests › REQ-#
- [ ] Resuscitation › Emergency patients
- [ ] Resuscitation › Unknown patient PROV-# (2)
- [ ] Resuscitation › Unknown patient PROV-# (3)
- [ ] Resuscitation › Unknown patient PROV-# (4)
- [ ] Resuscitation › Unknown patient PROV-# (5)
- [ ] Resuscitation › Unknown patient PROV-# (6)
- [ ] Resuscitation › Unknown patient PROV-# (7)
- [ ] Resuscitation › Unknown patient PROV-# (8)
- [ ] Observation beds › Emergency patients
- [ ] Observation beds › Solange Abena (2)
- [ ] Observation beds › Solange Abena (3)
- [ ] Observation beds › Solange Abena (4)
- [ ] Observation beds › Solange Abena (5)
- [ ] Observation beds › Solange Abena (6)
- [ ] Observation beds › Solange Abena (7)
- [ ] Observation beds › Solange Abena (8)
- [ ] Leaving the department › Emergency patients
- [ ] Leaving the department › Rosine Kamga (2)
- [ ] Leaving the department › Rosine Kamga (3)
- [ ] Leaving the department › Rosine Kamga (4)
- [ ] Leaving the department › Rosine Kamga (5)
- [ ] Leaving the department › Rosine Kamga (6)
- [ ] Leaving the department › Rosine Kamga (7)
- [ ] Leaving the department › Rosine Kamga (8)
- [ ] Resuscitation › Unknown patient PROV-# (9)
- [ ] Observation beds › Solange Abena (9)
- [ ] Leaving the department › Rosine Kamga (9)
- [ ] Reports and registers
- [ ] Emergency settings
- [ ] Emergency settings › Emergency settings
- [ ] Emergency settings › Emergency settings (2)
- [ ] Emergency settings › Emergency settings (3)
- [ ] Emergency settings › Emergency settings (4)

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] Ambulance pre-alert
- [ ] Identity and contacts
- [ ] Link to an existing record
- [ ] Attach file
- [ ] Write handover
- [ ] Reassessment
- [ ] Second opinion on priority
- [ ] Escalate
- [ ] New stock request
- [ ] Start resuscitation
- [ ] Change bed
- [ ] Back to treatment
- [ ] Cancel request
- [ ] Emergency access
- [ ] Care note
- [ ] Timed entry
- [ ] End resuscitation
- [ ] Record dose given
- [ ] Observation review
- [ ] Declare incident alert
- [ ] Declare mass casualty

### Documents and dialogs
- [ ] HÔPITAL PADRE PIO

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.
