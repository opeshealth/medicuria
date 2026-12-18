# Integrator pack: 19-health-programmes

Source of truth: `19-health-programmes.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `19-health-programmes.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `19-health-programmes.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: activity, alert-octagon, ambulance, arrow-back-up, arrow-right, arrows-exchange, arrows-join, bell, bell-ringing, building-bank, calculator, calendar-event, cash-banknote, chart-bar, chart-pie, check, checklist, checks, circle-check, clock, clock-dollar, door-enter, download, eye, file-certificate, file-invoice, file-text, flag, folder, git-merge, heart, heart-handshake, help-circle, home, id-badge, layout-dashboard, link, list, lock, menu-2, message, message-report, messages, microscope, package, paperclip, pencil, pill, player-play, plug, plus, printer, receipt-refund, refresh, report, scale, search, send, settings, shield-check, sitemap, tags, temperature, test-pipe, truck-delivery, user-plus, users, users-group, vaccine, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Clinician | My work, Malaria overview, Fever screening, Malaria test and result, Malaria case register, Case classification, Treatment and care plan, Severe case admission, Outcome and follow-up, Malaria prevention in pregnancy, Malaria vaccine, Reports, Notifications (3), Help |
| Surveillance officer | My work, Disease surveillance, Case signals, Notifiable case, Case list, Notifiable laboratory results, Investigation and assignment, Contacts and exposure, Outcome, death and referral link, Weekly and zero reporting, Facility malaria report, District feedback, Test and medicine stock, Malaria case register, Case classification, Reports, Notifications, Help |
| Community agent | My work, Community and event surveillance, Community interventions, Community visits, Contacts and exposure, Case signals, Reports, Notifications, Help |
| Coverage officer | My work, Coverage dashboard, Health ID and coverage lookup, Assisted enrolment, Coverage on service date, Benefit estimate, Pre-authorisation and reservation, Check-in coverage exceptions, Covered services used, Waiver and social support, Membership and renewal, Coverage complaints and appeals, Use and access report, Reports, Notifications, Help |
| Finance officer | My work, Charges, invoices and claims, Payer and revenue dashboard, Receivables and ageing, Remittance matching, Credit notes and recoveries, Cost centres and service costing, Financing and spending report, Reports, Notifications, Help |
| Programme lead | My work, Malaria overview, Disease surveillance, Facility malaria report, Weekly and zero reporting, District feedback, Coverage dashboard, Use and access report, Cost centres and service costing, Financing and spending report, Waiver and social support, Reports, Settings, Notifications (1), Help |
| Hospital director | My work, Malaria overview, Disease surveillance, Coverage dashboard, Waiver and social support, Receivables and ageing, National exchange connection, Data sharing and consent, Code and national mappings, Outgoing messages and receipts, Exchange errors, National feedback and policy updates, Exchange reconciliation and ownership, Patient linkage and merge review, Reports, Settings, Notifications (1), Help |

## Screens

### My work
- Heading: My work
- Roles: Clinician, Surveillance officer, Community agent, Coverage officer, Finance officer, Programme lead, Hospital director
- Sections: Work waiting · Waiting by area · Latest activity
- Table columns: What · Where · State
- Buttons: Next item · Malaria overview · Fever screening · Waiting for me · Malaria test and result · Open · Disease surveillance · Case signals · Notifiable case · Community and event surveillance · Community interventions · Community visits · Coverage dashboard · Health ID and coverage lookup · Assisted enrolment · Charges, invoices and claims · Payer and revenue dashboard · Receivables and ageing · Facility malaria report
- Status labels: New · Open · Needs action now · Waiting for a second person · Active · Sent · Held

### Malaria overview
- Heading: Malaria overview
- Roles: Clinician, Programme lead, Hospital director
- Table columns: Ward or unit · Fever cases · Tested · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Open · Export · Print list · Close the period
- Status labels: Open

### Fever screening
- Heading: Fever screening
- Roles: Clinician
- Table columns: Patient record · Temperature (°C) · Days of fever · State
- Inline fields: Search · Sort As listed By name
- Buttons: New screening · All · New · Open · Sign · Export · Print list
- Status labels: New

### Malaria test and result
- Heading: Malaria test and result
- Roles: Clinician
- Table columns: Patient record · Test · Result · State
- Inline fields: Search · Sort As listed By name
- Buttons: Order a test · All · New · Open · Record result · Export · Print list
- Status labels: New

### Malaria case register
- Heading: Malaria case register
- Roles: Clinician, Surveillance officer
- Table columns: Patient record · Episode start · Confirmed by · State
- Inline fields: Search · Sort As listed By name
- Buttons: Open a case · All · Open · Close the episode · Export · Print list
- Status labels: Open

### Case classification
- Heading: Case classification
- Roles: Clinician, Surveillance officer
- Table columns: Case · Classification · Reason · State
- Inline fields: Search · Sort As listed By name
- Buttons: Classify · All · New · Open · Send to verify · Export · Print list
- Status labels: New

### Treatment and care plan
- Heading: Treatment and care plan
- Roles: Clinician
- Table columns: Case · Weight (kg) · Medicine and dose · State
- Inline fields: Search · Sort As listed By name
- Buttons: New plan · All · New · Open · Sign · Export · Print list
- Status labels: New

### Severe case admission
- Heading: Severe case admission
- Roles: Clinician
- Table columns: Case · Danger signs · Admit or transfer · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record · All · New · Open · Confirm · Export · Print list
- Status labels: New

### Outcome and follow-up
- Heading: Outcome and follow-up
- Roles: Clinician
- Table columns: Case · Outcome · Date · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record outcome · All · New · Open · Sign · Export · Print list
- Status labels: New

### Malaria prevention in pregnancy
- Heading: Malaria prevention in pregnancy
- Roles: Clinician
- Table columns: Patient record · Dose number · Weeks of pregnancy · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record dose · All · New · Open · Sign · Export · Print list
- Status labels: New

### Malaria vaccine
- Heading: Malaria vaccine
- Roles: Clinician
- Table columns: Patient record · Dose · Lot · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record a vaccination · All · New · Open · Sign · Export · Print list
- Status labels: New

### Reports
- Heading: Reports
- Roles: Clinician, Surveillance officer, Community agent, Coverage officer, Finance officer, Programme lead, Hospital director
- Sections: Malaria overview · Fever screening · Malaria test and result · Malaria case register · Case classification · Treatment and care plan · Severe case admission · Outcome and follow-up · Malaria prevention in pregnancy · Malaria vaccine · Disease surveillance · Case signals · Notifiable case · Case list · Notifiable laboratory results · Investigation and assignment · Contacts and exposure · Outcome, death and referral link · Weekly and zero reporting · Facility malaria report · District feedback · Test and medicine stock · Community and event surveillance · Community interventions · Community visits · Coverage dashboard · Health ID and coverage lookup · Assisted enrolment · Coverage on service date · Benefit estimate · Pre-authorisation and reservation · Check-in coverage exceptions · Covered services used · Waiver and social support · Membership and renewal · Coverage complaints and appeals · Use and access report · Charges, invoices and claims · Payer and revenue dashboard · Receivables and ageing · Remittance matching · Credit notes and recoveries · Cost centres and service costing · Financing and spending report · National exchange connection · Data sharing and consent · Code and national mappings · Outgoing messages and receipts · Exchange errors · National feedback and policy updates · Exchange reconciliation and ownership · Patient linkage and merge review
- Buttons: Register

### Notifications
- Heading: Notifications
- Roles: Clinician, Surveillance officer, Community agent, Coverage officer, Finance officer, Programme lead, Hospital director
- Table columns: When · Message · Priority
- Buttons: Settings · Mark all read · Open
- Status labels: Urgent · New

### Help
- Heading: Help
- Roles: Clinician, Surveillance officer, Community agent, Coverage officer, Finance officer, Programme lead, Hospital director
- Sections: Common tasks

### My work › PP-#
- Heading: PP-002190
- Roles: Clinician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Fever screening · Sign · Correct details · Print · Attach
- Status labels: New

### My work › Malaria overview
- Heading: Malaria overview
- Roles: Clinician
- Table columns: Ward or unit · Fever cases · Tested · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Open · Export · Print list
- Status labels: Open

### My work › Fever screening
- Heading: Fever screening
- Roles: Clinician
- Table columns: Patient record · Temperature (°C) · Days of fever · State
- Inline fields: Search · Sort As listed By name
- Buttons: New screening · All · New · Open · Sign · Export · Print list
- Status labels: New

### My work › Malaria test and result
- Heading: Malaria test and result
- Roles: Clinician
- Table columns: Patient record · Test · Result · State
- Inline fields: Search · Sort As listed By name
- Buttons: Order a test · All · New · Open · Record result · Export · Print list
- Status labels: New

### Malaria overview › Medicine
- Heading: Medicine
- Roles: Clinician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Malaria overview · Print · Attach
- Status labels: Open

### Fever screening › PP-#
- Heading: PP-002190
- Roles: Clinician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Fever screening · Sign · Correct details · Print · Attach
- Status labels: New

### Malaria test and result › PP-#
- Heading: PP-002190
- Roles: Clinician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Malaria test and result · Record result · Correct details · Print · Attach
- Status labels: New

### Malaria case register › PP-#
- Heading: PP-002190
- Roles: Clinician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Malaria case register · Close the episode · Correct details · Print · Attach
- Status labels: Open

### Case classification › MAL-#
- Heading: MAL-0001
- Roles: Clinician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Case classification · Send to verify · Correct details · Print · Attach
- Status labels: New

### Treatment and care plan › MAL-#
- Heading: MAL-0001
- Roles: Clinician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Treatment and care plan · Sign · Correct details · Print · Attach
- Status labels: New

### Severe case admission › MAL-#
- Heading: MAL-0001
- Roles: Clinician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Severe case admission · Confirm · Correct details · Print · Attach
- Status labels: New

### Outcome and follow-up › MAL-#
- Heading: MAL-0001
- Roles: Clinician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Outcome and follow-up · Sign · Correct details · Print · Attach
- Status labels: New

### Malaria prevention in pregnancy › PP-#
- Heading: PP-003980
- Roles: Clinician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Malaria prevention in pregnancy · Sign · Correct details · Print · Attach
- Status labels: New

### Malaria vaccine › PP-#
- Heading: PP-002190
- Roles: Clinician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Malaria vaccine · Sign · Correct details · Print · Attach
- Status labels: New

### Disease surveillance
- Heading: Disease surveillance
- Roles: Surveillance officer, Programme lead, Hospital director
- Table columns: Disease · This week · Threshold · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Accepted · Needs action now · Open · Start investigation · Export · Print list
- Status labels: Accepted · Needs action now

### Case signals
- Heading: Case signals
- Roles: Surveillance officer, Community agent
- Table columns: Source · Signal · Patient record · State
- Inline fields: Search · Sort As listed By name
- Buttons: Report a signal · All · New · Open · Make a case · Export · Print list
- Status labels: New

### Notifiable case
- Heading: Notifiable case
- Roles: Surveillance officer
- Table columns: Disease · Patient record · Onset · State
- Inline fields: Search · Sort As listed By name
- Buttons: New notification · All · New · Open · Verify · Export · Print list
- Status labels: New

### Case list
- Heading: Case list
- Roles: Surveillance officer
- Table columns: Disease · Case · Classification · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a case · All · Open · Correct · Export · Print list
- Status labels: Open

### Notifiable laboratory results
- Heading: Notifiable laboratory results
- Roles: Surveillance officer
- Table columns: Patient record · Test · Result · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · New · Open · Review and notify · Export · Print list
- Status labels: New

### Investigation and assignment
- Heading: Investigation and assignment
- Roles: Surveillance officer
- Table columns: Case or event · Investigator · Due · State
- Inline fields: Search · Sort As listed By name
- Buttons: Assign · All · New · Open · Start · Export · Print list
- Status labels: New

### Contacts and exposure
- Heading: Contacts and exposure
- Roles: Surveillance officer, Community agent
- Table columns: Case · Contact · Relationship · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a contact · All · Open · Record a follow-up · Export · Print list
- Status labels: Open

### Outcome, death and referral link
- Heading: Outcome, death and referral link
- Roles: Surveillance officer
- Table columns: Case · Outcome · Referral or death record · State
- Inline fields: Search · Sort As listed By name
- Buttons: Link · All · New · Open · Sign · Export · Print list
- Status labels: New

### Weekly and zero reporting
- Heading: Weekly and zero reporting
- Roles: Surveillance officer, Programme lead
- Table columns: Week · Cases · Deaths · State
- Inline fields: Search · Sort As listed By name
- Buttons: New week · All · New · Needs action now · Open · Verify · Missing: send now · Export · Print list
- Status labels: New · Needs action now

### Facility malaria report
- Heading: Facility malaria report
- Roles: Surveillance officer, Programme lead
- Table columns: Month · Suspected · Tested · State
- Inline fields: Search · Sort As listed By name
- Buttons: New report · All · New · Open · Verify · Export · Print list
- Status labels: New

### District feedback
- Heading: District feedback
- Roles: Surveillance officer, Programme lead
- Table columns: From · Comment · Corrective action · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Open · Record action · Export · Print list
- Status labels: Open

### Test and medicine stock
- Heading: Test and medicine stock
- Roles: Surveillance officer
- Table columns: Item · On hand · Days left · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Accepted · Needs action now · Open · Ask the stock office · Export · Print list
- Status labels: Accepted · Needs action now

### My work › Disease surveillance
- Heading: Disease surveillance
- Roles: Surveillance officer
- Table columns: Disease · This week · Threshold · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Accepted · Needs action now · Open · Start investigation · Export · Print list
- Status labels: Accepted · Needs action now

### My work › Case signals
- Heading: Case signals
- Roles: Surveillance officer
- Table columns: Source · Signal · Patient record · State
- Inline fields: Search · Sort As listed By name
- Buttons: Report a signal · All · New · Open · Make a case · Export · Print list
- Status labels: New

### My work › Notifiable case
- Heading: Notifiable case
- Roles: Surveillance officer
- Table columns: Disease · Patient record · Onset · State
- Inline fields: Search · Sort As listed By name
- Buttons: New notification · All · New · Open · Verify · Export · Print list
- Status labels: New

### Disease surveillance › Cholera
- Heading: Cholera
- Roles: Surveillance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Disease surveillance · Print · Attach
- Status labels: Accepted

### Case signals › Automatic
- Heading: Automatic
- Roles: Surveillance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Case signals · Make a case · Dismiss with reason · Correct details · Print · Attach
- Status labels: New

### Notifiable case › Measles
- Heading: Measles
- Roles: Surveillance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Notifiable case · Verify · Correct details · Print · Attach
- Status labels: New

### Case list › Measles
- Heading: Measles
- Roles: Surveillance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Case list · Correct · Close · Correct details · Print · Attach
- Status labels: Open

### Notifiable laboratory results › PP-#
- Heading: PP-002190
- Roles: Surveillance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Notifiable laboratory results · Review and notify · Not notifiable · Print · Attach
- Status labels: New

### Investigation and assignment › MAL-#
- Heading: MAL-0001
- Roles: Surveillance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Investigation and assignment · Start · Correct details · Print · Attach
- Status labels: New

### Contacts and exposure › NOT-#
- Heading: NOT-0001
- Roles: Surveillance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Contacts and exposure · Record a follow-up · Became ill · Finished · Correct details · Print · Attach
- Status labels: Open

### Outcome, death and referral link › NOT-#
- Heading: NOT-0001
- Roles: Surveillance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Outcome, death and referral link · Sign · Correct details · Print · Attach
- Status labels: New

### Weekly and zero reporting › #W#
- Heading: 2026-W50
- Roles: Surveillance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Weekly and zero reporting · Verify · Correct details · Print · Attach · Missing: send now
- Status labels: New · Needs action now

### Facility malaria report › November #
- Heading: November 2026
- Roles: Surveillance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Facility malaria report · Verify · Correct details · Print · Attach
- Status labels: New

### District feedback › District
- Heading: District
- Roles: Surveillance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: District feedback · Record action · Print · Attach
- Status labels: Open

### Test and medicine stock › Rapid tests
- Heading: Rapid tests
- Roles: Surveillance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Test and medicine stock · Ask the stock office · Print · Attach
- Status labels: Accepted

### Community and event surveillance
- Heading: Community and event surveillance
- Roles: Community agent
- Table columns: Area · Event · People affected · State
- Inline fields: Search · Sort As listed By name
- Buttons: Report an event · All · New · Open · Send to verify · Export · Print list
- Status labels: New

### Community interventions
- Heading: Community interventions
- Roles: Community agent
- Table columns: Area · Intervention · Planned · State
- Inline fields: Search · Sort As listed By name
- Buttons: Plan an intervention · All · New · Open · Record results · Export · Print list
- Status labels: New

### Community visits
- Heading: Community visits
- Roles: Community agent
- Table columns: Area · Visit date · Findings · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record a visit · All · New · Open · Sign · Export · Print list
- Status labels: New

### My work › Community and event surveillance
- Heading: Community and event surveillance
- Roles: Community agent
- Table columns: Area · Event · People affected · State
- Inline fields: Search · Sort As listed By name
- Buttons: Report an event · All · New · Open · Send to verify · Export · Print list
- Status labels: New

### My work › Community interventions
- Heading: Community interventions
- Roles: Community agent
- Table columns: Area · Intervention · Planned · State
- Inline fields: Search · Sort As listed By name
- Buttons: Plan an intervention · All · New · Open · Record results · Export · Print list
- Status labels: New

### My work › Community visits
- Heading: Community visits
- Roles: Community agent
- Table columns: Area · Visit date · Findings · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record a visit · All · New · Open · Sign · Export · Print list
- Status labels: New

### Community and event surveillance › Bonanjo
- Heading: Bonanjo
- Roles: Community agent
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Community and event surveillance · Send to verify · Correct details · Print · Attach
- Status labels: New

### Community interventions › Bonanjo
- Heading: Bonanjo
- Roles: Community agent
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Community interventions · Record results · Correct details · Print · Attach
- Status labels: New

### Community visits › Bonanjo
- Heading: Bonanjo
- Roles: Community agent
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Community visits · Sign · Correct details · Print · Attach
- Status labels: New

### Coverage dashboard
- Heading: Coverage dashboard
- Roles: Coverage officer, Programme lead, Hospital director
- Table columns: Measure · Value · Period · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Export · Print list
- Status labels: Active

### Health ID and coverage lookup
- Heading: Health ID and coverage lookup
- Roles: Coverage officer
- Table columns: Health ID · Patient record · Coverage found · State
- Inline fields: Search · Sort As listed By name
- Buttons: Look up · All · New · Open · Link to the record · Export · Print list
- Status labels: New

### Assisted enrolment
- Heading: Assisted enrolment
- Roles: Coverage officer
- Table columns: Patient record · Scheme · Evidence · State
- Inline fields: Search · Sort As listed By name
- Buttons: Enrol · All · New · Open · Send · Export · Print list
- Status labels: New

### Coverage on service date
- Heading: Coverage on service date
- Roles: Coverage officer
- Table columns: Patient record · Service · Date · State
- Inline fields: Search · Sort As listed By name
- Buttons: Check · All · New · Open · Confirm · Export · Print list
- Status labels: New

### Benefit estimate
- Heading: Benefit estimate
- Roles: Coverage officer
- Table columns: Patient record · Services · Total (XAF) · State
- Inline fields: Search · Sort As listed By name
- Buttons: New estimate · All · New · Open · Patient accepts · Export · Print list
- Status labels: New

### Pre-authorisation and reservation
- Heading: Pre-authorisation and reservation
- Roles: Coverage officer
- Table columns: Patient record · Entitlement · Amount (XAF) · State
- Inline fields: Search · Sort As listed By name
- Buttons: New reservation · All · New · Open · Send · Export · Print list
- Status labels: New

### Check-in coverage exceptions
- Heading: Check-in coverage exceptions
- Roles: Coverage officer
- Table columns: Patient record · Problem · Decision · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record · All · Open · Resolve · Export · Print list
- Status labels: Open

### Covered services used
- Heading: Covered services used
- Roles: Coverage officer
- Table columns: Patient record · Service · Amount (XAF) · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record · All · New · Open · Confirm · Export · Print list
- Status labels: New

### Waiver and social support
- Heading: Waiver and social support
- Roles: Coverage officer, Programme lead, Hospital director
- Table columns: Patient record · Kind · Amount (XAF) · State
- Inline fields: Search · Sort As listed By name
- Buttons: Request · All · Waiting for a second person · Open · Export · Print list · Approve
- Status labels: Waiting for a second person

### Membership and renewal
- Heading: Membership and renewal
- Roles: Coverage officer
- Table columns: Patient record · Scheme · Contribution (XAF) · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record · All · Needs action now · Open · Record renewal · Export · Print list
- Status labels: Needs action now

### Coverage complaints and appeals
- Heading: Coverage complaints and appeals
- Roles: Coverage officer
- Table columns: Patient record · Complaint · Answer by · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record · All · Open · Investigate · Export · Print list
- Status labels: Open

### Use and access report
- Heading: Use and access report
- Roles: Coverage officer, Programme lead
- Table columns: Period · Beneficiaries served · Refused · State
- Inline fields: Search · Sort As listed By name
- Buttons: New report · All · New · Open · Verify · Export · Print list
- Status labels: New

### My work › Coverage dashboard
- Heading: Coverage dashboard
- Roles: Coverage officer
- Table columns: Measure · Value · Period · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Export · Print list
- Status labels: Active

### My work › Health ID and coverage lookup
- Heading: Health ID and coverage lookup
- Roles: Coverage officer
- Table columns: Health ID · Patient record · Coverage found · State
- Inline fields: Search · Sort As listed By name
- Buttons: Look up · All · New · Open · Link to the record · Export · Print list
- Status labels: New

### My work › Assisted enrolment
- Heading: Assisted enrolment
- Roles: Coverage officer
- Table columns: Patient record · Scheme · Evidence · State
- Inline fields: Search · Sort As listed By name
- Buttons: Enrol · All · New · Open · Send · Export · Print list
- Status labels: New

### Coverage dashboard › Patients covered
- Heading: Patients covered
- Roles: Coverage officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Coverage dashboard · Print · Attach
- Status labels: Active

### Health ID and coverage lookup › OHN-#
- Heading: OHN-000-221
- Roles: Coverage officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Health ID and coverage lookup · Link to the record · No match · Correct details · Print · Attach
- Status labels: New

### Assisted enrolment › PP-#
- Heading: PP-000954
- Roles: Coverage officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Assisted enrolment · Send · Correct details · Print · Attach
- Status labels: New

### Coverage on service date › PP-#
- Heading: PP-001877
- Roles: Coverage officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Coverage on service date · Confirm · Correct details · Print · Attach
- Status labels: New

### Benefit estimate › PP-#
- Heading: PP-001877
- Roles: Coverage officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Benefit estimate · Patient accepts · Patient declines · Correct details · Print · Attach
- Status labels: New

### Pre-authorisation and reservation › PP-#
- Heading: PP-004518
- Roles: Coverage officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Pre-authorisation and reservation · Send · Correct details · Print · Attach
- Status labels: New

### Check-in coverage exceptions › PP-#
- Heading: PP-000300
- Roles: Coverage officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Check-in coverage exceptions · Resolve · Correct details · Print · Attach
- Status labels: Open

### Covered services used › PP-#
- Heading: PP-001877
- Roles: Coverage officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Covered services used · Confirm · Correct details · Print · Attach
- Status labels: New

### Waiver and social support › PP-#
- Heading: PP-000300
- Roles: Coverage officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Waiver and social support · Correct details · Print · Attach
- Status labels: Waiting for a second person

### Membership and renewal › PP-#
- Heading: PP-000954
- Roles: Coverage officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Membership and renewal · Record renewal · Correct details · Print · Attach
- Status labels: Needs action now

### Coverage complaints and appeals › PP-#
- Heading: PP-001877
- Roles: Coverage officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Coverage complaints and appeals · Investigate · Correct details · Print · Attach
- Status labels: Open

### Use and access report › November #
- Heading: November 2026
- Roles: Coverage officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Use and access report · Verify · Correct details · Print · Attach
- Status labels: New

### Charges, invoices and claims
- Heading: Charges, invoices and claims
- Roles: Finance officer
- Table columns: Patient record · Service · Amount (XAF) · State
- Inline fields: Search · Sort As listed By name
- Buttons: Capture a charge · All · New · Open · Invoice · Export · Print list
- Status labels: New

### Payer and revenue dashboard
- Heading: Payer and revenue dashboard
- Roles: Finance officer
- Table columns: Payer · Billed (XAF) · Received (XAF) · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Export · Print list
- Status labels: Active

### Receivables and ageing
- Heading: Receivables and ageing
- Roles: Finance officer, Hospital director
- Table columns: Payer · Invoice · Amount (XAF) · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Open · Chase · Export · Print list
- Status labels: Open

### Remittance matching
- Heading: Remittance matching
- Roles: Finance officer
- Table columns: Payer · Received (XAF) · Matched invoice · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record a payment · All · New · Open · Match · Export · Print list
- Status labels: New

### Credit notes and recoveries
- Heading: Credit notes and recoveries
- Roles: Finance officer
- Table columns: Invoice · Kind · Amount (XAF) · State
- Inline fields: Search · Sort As listed By name
- Buttons: New note · All · Waiting for a second person · Open · Approve · Export · Print list
- Status labels: Waiting for a second person

### Cost centres and service costing
- Heading: Cost centres and service costing
- Roles: Finance officer, Programme lead
- Table columns: Cost centre · Cost (XAF) · Services · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a centre · All · Active · Open · Update · Export · Print list
- Status labels: Active

### Financing and spending report
- Heading: Financing and spending report
- Roles: Finance officer, Programme lead
- Table columns: Month · Income (XAF) · Spending (XAF) · State
- Inline fields: Search · Sort As listed By name
- Buttons: New report · All · New · Open · Verify · Export · Print list
- Status labels: New

### My work › Charges, invoices and claims
- Heading: Charges, invoices and claims
- Roles: Finance officer
- Table columns: Patient record · Service · Amount (XAF) · State
- Inline fields: Search · Sort As listed By name
- Buttons: Capture a charge · All · New · Open · Invoice · Export · Print list
- Status labels: New

### My work › Payer and revenue dashboard
- Heading: Payer and revenue dashboard
- Roles: Finance officer
- Table columns: Payer · Billed (XAF) · Received (XAF) · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Export · Print list
- Status labels: Active

### My work › Receivables and ageing
- Heading: Receivables and ageing
- Roles: Finance officer
- Table columns: Payer · Invoice · Amount (XAF) · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Open · Chase · Export · Print list
- Status labels: Open

### Charges, invoices and claims › PP-#
- Heading: PP-001877
- Roles: Finance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Charges, invoices and claims · Invoice · Correct details · Print · Attach
- Status labels: New

### Payer and revenue dashboard › CNPS
- Heading: CNPS
- Roles: Finance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Payer and revenue dashboard · Print · Attach
- Status labels: Active

### Receivables and ageing › CNPS
- Heading: CNPS
- Roles: Finance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Receivables and ageing · Chase · Settled · Ask write-off · Print · Attach
- Status labels: Open

### Remittance matching › CNPS
- Heading: CNPS
- Roles: Finance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Remittance matching · Match · Correct details · Print · Attach
- Status labels: New

### Credit notes and recoveries › CLM-#
- Heading: CLM-0001
- Roles: Finance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Credit notes and recoveries · Approve · Refuse · Correct details · Print · Attach
- Status labels: Waiting for a second person

### Cost centres and service costing › Maternity
- Heading: Maternity
- Roles: Finance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Cost centres and service costing · Update · Correct details · Print · Attach
- Status labels: Active

### Financing and spending report › November #
- Heading: November 2026
- Roles: Finance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Financing and spending report · Verify · Correct details · Print · Attach
- Status labels: New

### Settings
- Heading: Settings
- Roles: Programme lead, Hospital director
- Tabs: Surveillance · Coverage
- Sections: Surveillance · Coverage
- Inline fields: Weekly report due · Require a zero report · Reason
- Buttons: Discard · Send for approval

### My work › Facility malaria report
- Heading: Facility malaria report
- Roles: Programme lead
- Table columns: Month · Suspected · Tested · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · New · Open · Export · Print list
- Status labels: New

### National exchange connection
- Heading: National exchange connection
- Roles: Hospital director
- Table columns: Facility code · Environment · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Open · Test · Export · Print list
- Status labels: Open

### Data sharing and consent
- Heading: Data sharing and consent
- Roles: Hospital director
- Table columns: Policy · Data shared · Consent needed · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Suspend · Export · Print list
- Status labels: Active

### Code and national mappings
- Heading: Code and national mappings
- Roles: Hospital director
- Table columns: Local item · National code · Version · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a mapping · All · Active · Open · Change · Export · Print list
- Status labels: Active

### Outgoing messages and receipts
- Heading: Outgoing messages and receipts
- Roles: Hospital director
- Table columns: Message · Destination · Attempts · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Sent · Needs action now · Open · Receipt recorded · Send again · Export · Print list
- Status labels: Sent · Needs action now

### Exchange errors
- Heading: Exchange errors
- Roles: Hospital director
- Table columns: Message · Error · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Held · Open · Fix and resend · Export · Print list
- Status labels: Held

### National feedback and policy updates
- Heading: National feedback and policy updates
- Roles: Hospital director
- Table columns: From · Decision · Applies from · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · New · Open · Acknowledge · Export · Print list
- Status labels: New

### Exchange reconciliation and ownership
- Heading: Exchange reconciliation and ownership
- Roles: Hospital director
- Table columns: Period · Sent · Acknowledged · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Open · Explain the difference · Export · Print list
- Status labels: Open

### Patient linkage and merge review
- Heading: Patient linkage and merge review
- Roles: Hospital director
- Table columns: Record A · Record B · Matching facts · State
- Inline fields: Search · Sort As listed By name
- Buttons: Propose · All · Waiting for a second person · Open · Same person: link · Export · Print list
- Status labels: Waiting for a second person

### National exchange connection › PPH-DLA
- Heading: PPH-DLA
- Roles: Hospital director
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: National exchange connection · Test · Print · Attach
- Status labels: Open

### Data sharing and consent › Disease reports
- Heading: Disease reports
- Roles: Hospital director
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Data sharing and consent · Suspend · Print · Attach
- Status labels: Active

### Code and national mappings › Malaria confirmed
- Heading: Malaria confirmed
- Roles: Hospital director
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Code and national mappings · Change · Correct details · Print · Attach
- Status labels: Active

### Outgoing messages and receipts › Weekly report W#
- Heading: Weekly report W50
- Roles: Hospital director
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Outgoing messages and receipts · Receipt recorded · Print · Attach · Send again
- Status labels: Sent · Needs action now

### Exchange errors › OBX-#
- Heading: OBX-0002
- Roles: Hospital director
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Exchange errors · Fix and resend · Abandon · Print · Attach
- Status labels: Held

### National feedback and policy updates › Ministry
- Heading: Ministry
- Roles: Hospital director
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: National feedback and policy updates · Acknowledge · Print · Attach
- Status labels: New

### Exchange reconciliation and ownership › November #
- Heading: November 2026
- Roles: Hospital director
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Exchange reconciliation and ownership · Explain the difference · Close · Print · Attach
- Status labels: Open

### Patient linkage and merge review › PP-#
- Heading: PP-000954
- Roles: Hospital director
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Patient linkage and merge review · Same person: link · Different people · Correct details · Print · Attach
- Status labels: Waiting for a second person

## Forms

### New screening
Opened from: Fever screening › New screening. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Temperature (°C) | number | yes |  |
| Days of fever | number | yes |  |
| Danger signs | textarea |  |  |
| Risk | select | yes | —; Low; High |

### Sign
Opened from: Fever screening › Sign. Submit button: Sign

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Order a test
Opened from: Malaria test and result › Order a test. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Test | select | yes | —; Rapid test; Microscopy |
| Result | select | yes | —; Awaited; Positive; Negative; Invalid |

### Record result
Opened from: Malaria test and result › Record result. Submit button: Record result

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Open a case
Opened from: Malaria case register › Open a case. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Episode start | date | yes |  |
| Confirmed by | text | yes |  |
| Species | text |  |  |
| Severity | select | yes | —; Uncomplicated; Severe |

### Close the episode
Opened from: Malaria case register › Close the episode. Submit button: Close the episode

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Classify
Opened from: Case classification › Classify. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Case | text | yes |  |
| Classification | select | yes | —; Suspected; Confirmed; Ruled out |
| Reason | textarea | yes |  |

### Send to verify
Opened from: Case classification › Send to verify. Submit button: Send to verify

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### New plan
Opened from: Treatment and care plan › New plan. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Case | text | yes |  |
| Weight (kg) | number | yes |  |
| Medicine and dose | textarea | yes |  |
| Follow-up | date | yes |  |

### Record
Opened from: Severe case admission › Record. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Case | text | yes |  |
| Danger signs | textarea | yes |  |
| Admit or transfer | select | yes | —; Admit; Transfer |
| Destination | text | yes |  |

### Confirm
Opened from: Severe case admission › Confirm. Submit button: Confirm

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Record outcome
Opened from: Outcome and follow-up › Record outcome. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Case | text | yes |  |
| Outcome | select | yes | —; Cured; Referred; Lost; Died |
| Date | date | yes |  |
| Note | textarea |  |  |

### Record dose
Opened from: Malaria prevention in pregnancy › Record dose. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Dose number | number | yes |  |
| Weeks of pregnancy | number | yes |  |
| Net given | select | yes | —; Yes; No |

### Record a vaccination
Opened from: Malaria vaccine › Record a vaccination. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Dose | number | yes |  |
| Lot | text | yes |  |
| Date | date | yes |  |
| Next dose | date |  |  |
| Reaction | textarea |  |  |

### Correct details
Opened from: My work › Next item › Correct details. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Temperature (°C) | number | yes |  |
| Days of fever | number | yes |  |
| Danger signs | textarea |  |  |
| Risk | select | yes | —; Low; High |
| Reason for the correction | textarea | yes |  |

### Attach a file
Opened from: My work › Next item › Attach. Submit button: Attach

| Field | Type | Required | Choices |
|---|---|---|---|
| File | file | yes |  |

### Start investigation
Opened from: Disease surveillance › Start investigation. Submit button: Start investigation

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Report a signal
Opened from: Case signals › Report a signal. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Source | select | yes | —; Automatic; Manual |
| Signal | text | yes |  |
| Patient record | text |  |  |
| When | date | yes |  |

### Make a case
Opened from: Case signals › Make a case. Submit button: Make a case

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### New notification
Opened from: Notifiable case › New notification. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Disease | text | yes |  |
| Patient record | text | yes |  |
| Onset | date | yes |  |
| Classification | select | yes | —; Suspected; Confirmed |
| Details | textarea | yes |  |

### Verify
Opened from: Notifiable case › Verify. Submit button: Verify

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Add a case
Opened from: Case list › Add a case. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Disease | text | yes |  |
| Case | text | yes |  |
| Classification | text | yes |  |
| Correction | textarea |  |  |

### Correct
Opened from: Case list › Correct. Submit button: Correct

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Review and notify
Opened from: Notifiable laboratory results › Review and notify. Submit button: Review and notify

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Assign
Opened from: Investigation and assignment › Assign. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Case or event | text | yes |  |
| Investigator | text | yes |  |
| Due | date | yes |  |
| Findings | textarea |  |  |

### Add a contact
Opened from: Contacts and exposure › Add a contact. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Case | text | yes |  |
| Contact | text | yes |  |
| Relationship | text | yes |  |
| Last exposure | date | yes |  |
| Follow until | date | yes |  |

### Record a follow-up
Opened from: Contacts and exposure › Record a follow-up. Submit button: Record a follow-up

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Link
Opened from: Outcome, death and referral link › Link. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Case | text | yes |  |
| Outcome | text | yes |  |
| Referral or death record | text |  |  |

### New week
Opened from: Weekly and zero reporting › New week. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Week | text | yes |  |
| Cases | number | yes |  |
| Deaths | number | yes |  |
| Zero report | select | yes | —; No; Yes |

### Missing: send now
Opened from: Weekly and zero reporting › Missing: send now. Submit button: Missing: send now

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### New report
Opened from: Facility malaria report › New report. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Month | text | yes |  |
| Suspected | number | yes |  |
| Tested | number | yes |  |
| Confirmed | number | yes |  |
| Deaths | number | yes |  |

### Record action
Opened from: District feedback › Record action. Submit button: Record action

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Ask the stock office
Opened from: Test and medicine stock › Ask the stock office. Submit button: Ask the stock office

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Dismiss with reason
Opened from: Case signals › Open › Dismiss with reason. Submit button: Dismiss with reason

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Close
Opened from: Case list › Open › Close. Submit button: Close

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Not notifiable
Opened from: Notifiable laboratory results › Open › Not notifiable. Submit button: Not notifiable

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Became ill
Opened from: Contacts and exposure › Open › Became ill. Submit button: Became ill

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Finished
Opened from: Contacts and exposure › Open › Finished. Submit button: Finished

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Report an event
Opened from: Community and event surveillance › Report an event. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Area | text | yes |  |
| Event | textarea | yes |  |
| People affected | number | yes |  |

### Plan an intervention
Opened from: Community interventions › Plan an intervention. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Area | text | yes |  |
| Intervention | text | yes |  |
| Planned | number | yes |  |
| Reached | number |  |  |

### Record results
Opened from: Community interventions › Record results. Submit button: Record results

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Record a visit
Opened from: Community visits › Record a visit. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Area | text | yes |  |
| Visit date | date | yes |  |
| Findings | textarea | yes |  |

### Look up
Opened from: Health ID and coverage lookup › Look up. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Health ID | text | yes |  |
| Patient record | text | yes |  |
| Coverage found | select | yes | —; Yes; No |

### Link to the record
Opened from: Health ID and coverage lookup › Link to the record. Submit button: Link to the record

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Enrol
Opened from: Assisted enrolment › Enrol. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Scheme | text | yes |  |
| Evidence | textarea | yes |  |

### Send
Opened from: Assisted enrolment › Send. Submit button: Send

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Check
Opened from: Coverage on service date › Check. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Service | text | yes |  |
| Date | date | yes |  |
| Result | select | yes | —; Covered; Not covered; Unknown |

### New estimate
Opened from: Benefit estimate › New estimate. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Services | textarea | yes |  |
| Total (XAF) | number | yes |  |
| Paid by scheme (XAF) | number | yes |  |
| Patient pays (XAF) | number | yes |  |
| Explained to patient | select | yes | —; Yes; No |

### Patient accepts
Opened from: Benefit estimate › Patient accepts. Submit button: Patient accepts

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### New reservation
Opened from: Pre-authorisation and reservation › New reservation. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Entitlement | text | yes |  |
| Amount (XAF) | number | yes |  |
| Until | date | yes |  |

### Resolve
Opened from: Check-in coverage exceptions › Resolve. Submit button: Resolve

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Request
Opened from: Waiver and social support › Request. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Kind | select | yes | —; Waiver; Subsidy |
| Amount (XAF) | number | yes |  |
| Reason | textarea | yes |  |

### Record renewal
Opened from: Membership and renewal › Record renewal. Submit button: Record renewal

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Investigate
Opened from: Coverage complaints and appeals › Investigate. Submit button: Investigate

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### No match
Opened from: Health ID and coverage lookup › Open › No match. Submit button: No match

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Patient declines
Opened from: Benefit estimate › Open › Patient declines. Submit button: Patient declines

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Capture a charge
Opened from: Charges, invoices and claims › Capture a charge. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Service | text | yes |  |
| Amount (XAF) | number | yes |  |
| Scheme share (XAF) | number | yes |  |

### Invoice
Opened from: Charges, invoices and claims › Invoice. Submit button: Invoice

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Chase
Opened from: Receivables and ageing › Chase. Submit button: Chase

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Record a payment
Opened from: Remittance matching › Record a payment. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Payer | text | yes |  |
| Received (XAF) | number | yes |  |
| Matched invoice | text | yes |  |
| Difference (XAF) | number | yes |  |

### Match
Opened from: Remittance matching › Match. Submit button: Match

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### New note
Opened from: Credit notes and recoveries › New note. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Invoice | text | yes |  |
| Kind | select | yes | —; Credit note; Refund; Recovery |
| Amount (XAF) | number | yes |  |
| Reason | textarea | yes |  |

### Approve
Opened from: Credit notes and recoveries › Approve. Submit button: Approve

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Add a centre
Opened from: Cost centres and service costing › Add a centre. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Cost centre | text | yes |  |
| Cost (XAF) | number | yes |  |
| Services | number | yes |  |

### Update
Opened from: Cost centres and service costing › Update. Submit button: Update

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Settled
Opened from: Receivables and ageing › Open › Settled. Submit button: Settled

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Ask write-off
Opened from: Receivables and ageing › Open › Ask write-off. Submit button: Ask write-off

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Refuse
Opened from: Credit notes and recoveries › Open › Refuse. Submit button: Refuse

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Close the period
Opened from: Malaria overview › Close the period. Submit button: Close the period

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Test
Opened from: National exchange connection › Test. Submit button: Test

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Suspend
Opened from: Data sharing and consent › Suspend. Submit button: Suspend

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Add a mapping
Opened from: Code and national mappings › Add a mapping. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Local item | text | yes |  |
| National code | text | yes |  |
| Version | text | yes |  |

### Change
Opened from: Code and national mappings › Change. Submit button: Change

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Receipt recorded
Opened from: Outgoing messages and receipts › Receipt recorded. Submit button: Receipt recorded

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Send again
Opened from: Outgoing messages and receipts › Send again. Submit button: Send again

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Fix and resend
Opened from: Exchange errors › Fix and resend. Submit button: Fix and resend

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Acknowledge
Opened from: National feedback and policy updates › Acknowledge. Submit button: Acknowledge

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Explain the difference
Opened from: Exchange reconciliation and ownership › Explain the difference. Submit button: Explain the difference

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Propose
Opened from: Patient linkage and merge review › Propose. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Record A | text | yes |  |
| Record B | text | yes |  |
| Matching facts | textarea | yes |  |

### Same person: link
Opened from: Patient linkage and merge review › Same person: link. Submit button: Same person: link

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Abandon
Opened from: Exchange errors › Open › Abandon. Submit button: Abandon

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Different people
Opened from: Patient linkage and merge review › Open › Different people. Submit button: Different people

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

## Documents, previews and other dialogs

- HÔPITAL PADRE PIO (from Malaria overview › Print list): Print, Close
- Start (from Investigation and assignment › Start): Close, Start

## Items drawn

7 roles, 126 screens, 82 forms, 2 documents and dialogs.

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
- [ ] Malaria overview
- [ ] Fever screening
- [ ] Malaria test and result
- [ ] Malaria case register
- [ ] Case classification
- [ ] Treatment and care plan
- [ ] Severe case admission
- [ ] Outcome and follow-up
- [ ] Malaria prevention in pregnancy
- [ ] Malaria vaccine
- [ ] Reports
- [ ] Notifications
- [ ] Help
- [ ] My work › PP-#
- [ ] My work › Malaria overview
- [ ] My work › Fever screening
- [ ] My work › Malaria test and result
- [ ] Malaria overview › Medicine
- [ ] Fever screening › PP-#
- [ ] Malaria test and result › PP-#
- [ ] Malaria case register › PP-#
- [ ] Case classification › MAL-#
- [ ] Treatment and care plan › MAL-#
- [ ] Severe case admission › MAL-#
- [ ] Outcome and follow-up › MAL-#
- [ ] Malaria prevention in pregnancy › PP-#
- [ ] Malaria vaccine › PP-#
- [ ] Disease surveillance
- [ ] Case signals
- [ ] Notifiable case
- [ ] Case list
- [ ] Notifiable laboratory results
- [ ] Investigation and assignment
- [ ] Contacts and exposure
- [ ] Outcome, death and referral link
- [ ] Weekly and zero reporting
- [ ] Facility malaria report
- [ ] District feedback
- [ ] Test and medicine stock
- [ ] My work › Disease surveillance
- [ ] My work › Case signals
- [ ] My work › Notifiable case
- [ ] Disease surveillance › Cholera
- [ ] Case signals › Automatic
- [ ] Notifiable case › Measles
- [ ] Case list › Measles
- [ ] Notifiable laboratory results › PP-#
- [ ] Investigation and assignment › MAL-#
- [ ] Contacts and exposure › NOT-#
- [ ] Outcome, death and referral link › NOT-#
- [ ] Weekly and zero reporting › #W#
- [ ] Facility malaria report › November #
- [ ] District feedback › District
- [ ] Test and medicine stock › Rapid tests
- [ ] Community and event surveillance
- [ ] Community interventions
- [ ] Community visits
- [ ] My work › Community and event surveillance
- [ ] My work › Community interventions
- [ ] My work › Community visits
- [ ] Community and event surveillance › Bonanjo
- [ ] Community interventions › Bonanjo
- [ ] Community visits › Bonanjo
- [ ] Coverage dashboard
- [ ] Health ID and coverage lookup
- [ ] Assisted enrolment
- [ ] Coverage on service date
- [ ] Benefit estimate
- [ ] Pre-authorisation and reservation
- [ ] Check-in coverage exceptions
- [ ] Covered services used
- [ ] Waiver and social support
- [ ] Membership and renewal
- [ ] Coverage complaints and appeals
- [ ] Use and access report
- [ ] My work › Coverage dashboard
- [ ] My work › Health ID and coverage lookup
- [ ] My work › Assisted enrolment
- [ ] Coverage dashboard › Patients covered
- [ ] Health ID and coverage lookup › OHN-#
- [ ] Assisted enrolment › PP-#
- [ ] Coverage on service date › PP-#
- [ ] Benefit estimate › PP-#
- [ ] Pre-authorisation and reservation › PP-#
- [ ] Check-in coverage exceptions › PP-#
- [ ] Covered services used › PP-#
- [ ] Waiver and social support › PP-#
- [ ] Membership and renewal › PP-#
- [ ] Coverage complaints and appeals › PP-#
- [ ] Use and access report › November #
- [ ] Charges, invoices and claims
- [ ] Payer and revenue dashboard
- [ ] Receivables and ageing
- [ ] Remittance matching
- [ ] Credit notes and recoveries
- [ ] Cost centres and service costing
- [ ] Financing and spending report
- [ ] My work › Charges, invoices and claims
- [ ] My work › Payer and revenue dashboard
- [ ] My work › Receivables and ageing
- [ ] Charges, invoices and claims › PP-#
- [ ] Payer and revenue dashboard › CNPS
- [ ] Receivables and ageing › CNPS
- [ ] Remittance matching › CNPS
- [ ] Credit notes and recoveries › CLM-#
- [ ] Cost centres and service costing › Maternity
- [ ] Financing and spending report › November #
- [ ] Settings
- [ ] My work › Facility malaria report
- [ ] National exchange connection
- [ ] Data sharing and consent
- [ ] Code and national mappings
- [ ] Outgoing messages and receipts
- [ ] Exchange errors
- [ ] National feedback and policy updates
- [ ] Exchange reconciliation and ownership
- [ ] Patient linkage and merge review
- [ ] National exchange connection › PPH-DLA
- [ ] Data sharing and consent › Disease reports
- [ ] Code and national mappings › Malaria confirmed
- [ ] Outgoing messages and receipts › Weekly report W#
- [ ] Exchange errors › OBX-#
- [ ] National feedback and policy updates › Ministry
- [ ] Exchange reconciliation and ownership › November #
- [ ] Patient linkage and merge review › PP-#

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] New screening
- [ ] Sign
- [ ] Order a test
- [ ] Record result
- [ ] Open a case
- [ ] Close the episode
- [ ] Classify
- [ ] Send to verify
- [ ] New plan
- [ ] Record
- [ ] Confirm
- [ ] Record outcome
- [ ] Record dose
- [ ] Record a vaccination
- [ ] Correct details
- [ ] Attach a file
- [ ] Start investigation
- [ ] Report a signal
- [ ] Make a case
- [ ] New notification
- [ ] Verify
- [ ] Add a case
- [ ] Correct
- [ ] Review and notify
- [ ] Assign
- [ ] Add a contact
- [ ] Record a follow-up
- [ ] Link
- [ ] New week
- [ ] Missing: send now
- [ ] New report
- [ ] Record action
- [ ] Ask the stock office
- [ ] Dismiss with reason
- [ ] Close
- [ ] Not notifiable
- [ ] Became ill
- [ ] Finished
- [ ] Report an event
- [ ] Plan an intervention
- [ ] Record results
- [ ] Record a visit
- [ ] Look up
- [ ] Link to the record
- [ ] Enrol
- [ ] Send
- [ ] Check
- [ ] New estimate
- [ ] Patient accepts
- [ ] New reservation
- [ ] Resolve
- [ ] Request
- [ ] Record renewal
- [ ] Investigate
- [ ] No match
- [ ] Patient declines
- [ ] Capture a charge
- [ ] Invoice
- [ ] Chase
- [ ] Record a payment
- [ ] Match
- [ ] New note
- [ ] Approve
- [ ] Add a centre
- [ ] Update
- [ ] Settled
- [ ] Ask write-off
- [ ] Refuse
- [ ] Close the period
- [ ] Test
- [ ] Suspend
- [ ] Add a mapping
- [ ] Change
- [ ] Receipt recorded
- [ ] Send again
- [ ] Fix and resend
- [ ] Acknowledge
- [ ] Explain the difference
- [ ] Propose
- [ ] Same person: link
- [ ] Abandon
- [ ] Different people

### Documents and dialogs
- [ ] HÔPITAL PADRE PIO
- [ ] Start

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.

## Added 17/12 (gaps found against the app's actions)
- [ ] Cover tariffs (finance, coverage, director): propose, approve by another person, retire.
