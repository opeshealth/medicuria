# Integrator pack: 13-theatre

Source of truth: `13-theatre.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `13-theatre.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `13-theatre.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: activity, alert-triangle, arrow-back-up, arrow-right, bed, bell, box, calendar, calendar-plus, chart-bar, chart-line, check, checks, checkup-list, circle-check, clipboard-check, door, door-exit, download, droplet, eye, flame, flask, folder, help-circle, history, home, layout-dashboard, list-check, list-details, list-numbers, lock, menu-2, microscope, package, paperclip, player-play, plug, plus, printer, scalpel, search, settings, shield-check, test-pipe, tool, users, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Theatre nurse | My work, Theatre schedule, Readiness, Recovery, Instrument sets, Steriliser cycles, Registers and reports, Stock requests, Anaesthesia chart, Notifications (2), Help |
| Surgeon | My work, Theatre schedule, Book a procedure, Readiness, Recovery, Registers and reports, Theatre settings, Anaesthesia chart, Notifications (1), Help |
| Anaesthetist | My work, Theatre schedule, Readiness, Recovery, Theatre settings, Anaesthesia chart, Notifications (1), Help |
| Recovery nurse | My work, Theatre schedule, Recovery, Anaesthesia chart, Notifications, Help |
| Sterilisation technician | My work, Instrument sets, Steriliser cycles, Sterilisers, Registers and reports, Stock requests, Notifications (1), Help |
| Ward manager | My work, Theatre schedule, Book a procedure, Readiness, Notifications, Help |

## Screens

### My work
- Heading: My work
- Roles: Theatre nurse, Surgeon, Anaesthetist, Recovery nurse, Sterilisation technician, Ward manager
- Sections: Today’s theatre list · Missing before theatre · Cases by room · Cycles · Sets by stage
- Table columns: Time · Patient · Procedure · Room · State · Cycle · Steriliser · Sets
- Buttons: Next case · Theatre list · Recovery · Cases today · Ready · In recovery · Not ready · Open · Book a procedure · Start a cycle · Instrument sets · Sterilisers · To clean · To pack · To sterilise · Sterile and ready
- Status labels: Planned · In recovery · In theatre · Emergency · Booked · Urgent · Ready for theatre · Running · Released

### Theatre schedule
- Heading: Theatre schedule
- Roles: Theatre nurse, Surgeon, Anaesthetist, Recovery nurse, Ward manager
- Sections: Theatre 1 · Theatre 2 · Minor theatre · Week
- Table columns: Time · Patient · Procedure · Room · State · Day · Cases
- Buttons: Print the list · Open · Book a procedure
- Status labels: Planned · In theatre · Emergency · Booked · Urgent · Ready for theatre · In recovery

### Readiness
- Heading: Readiness before theatre
- Roles: Theatre nurse, Surgeon, Anaesthetist, Ward manager
- Table columns: Patient · Procedure · Missing
- Inline fields: Search · Sort As listed By name
- Buttons: All · Booked · Ready for theatre · Open · Export · Print list
- Status labels: Consent · Anaesthesia assessment · Ward readiness check · Sterile set reserved

### Recovery
- Heading: Recovery and handover
- Roles: Theatre nurse, Surgeon, Anaesthetist, Recovery nurse
- Sections: Handed over
- Table columns: Time · Patient · Procedure · Room · State
- Buttons: Open
- Status labels: Planned · In recovery

### Instrument sets
- Heading: Instrument sets
- Roles: Theatre nurse, Sterilisation technician
- Table columns: Set · Pieces · Cycle · Sterile until · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Issued to theatre · Sterile: ready · Used: to clean · Packed: to sterilise · Cleaned: to pack · In steriliser · Open · Export · Print list · New set
- Status labels: Issued to theatre · Sterile: ready · Used: to clean · Packed: to sterilise · Cleaned: to pack · In steriliser

### Steriliser cycles
- Heading: Steriliser cycles
- Roles: Theatre nurse, Sterilisation technician
- Table columns: Cycle · Steriliser · Sets · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Running · Released · Open · Export · Print list · Start a cycle
- Status labels: Running · Released

### Registers and reports
- Heading: Registers and reports
- Roles: Theatre nurse, Surgeon, Sterilisation technician
- Sections: Documents · Procedures · Case states · Cycle results · More registers
- Buttons: Theatre list · Operation register · Sterilisation register · Implant register · Incident register

### Stock requests
- Heading: Stock requests
- Roles: Theatre nurse, Sterilisation technician
- Table columns: Reference · Items · State
- Buttons: New request · Open
- Status labels: Submitted · Cancelled

### Anaesthesia chart
- Heading: Anaesthesia chart
- Roles: Theatre nurse, Surgeon, Anaesthetist, Recovery nurse
- Table columns: Patient record · Times, separated by commas · Pulse · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · New · Open · Export · Print list · New chart · Add a note
- Status labels: New

### Notifications
- Heading: Notifications
- Roles: Theatre nurse, Surgeon, Anaesthetist, Recovery nurse, Sterilisation technician, Ward manager
- Table columns: When · Message · Priority
- Buttons: Settings · Mark all read · Open
- Status labels: Urgent

### Help
- Heading: Help
- Roles: Theatre nurse, Surgeon, Anaesthetist, Recovery nurse, Sterilisation technician, Ward manager
- Sections: Common tasks

### My work › Mireille Njoya
- Heading: Mireille Njoya
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Next action · Booking · Sterile sets · Team · Incidents on this case
- Table columns: Set · Cycle · State
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History · Confirm ready for theatre · Reserve a sterile set · Name the team · Report an incident
- Status labels: Emergency · Booked · Planned · In recovery

### My work › Theatre schedule
- Heading: Theatre schedule
- Roles: Theatre nurse
- Sections: Theatre 1 · Theatre 2 · Minor theatre · Week
- Table columns: Time · Patient · Procedure · Room · State · Day · Cases
- Buttons: Print the list · Open
- Status labels: Planned · In theatre · Emergency · Booked · Urgent · Ready for theatre · In recovery

### My work › Recovery and handover
- Heading: Recovery and handover
- Roles: Theatre nurse
- Sections: Handed over
- Table columns: Time · Patient · Procedure · Room · State
- Buttons: Open
- Status labels: Planned · In recovery

### My work › Readiness before theatre
- Heading: Readiness before theatre
- Roles: Theatre nurse
- Table columns: Patient · Procedure · Missing
- Inline fields: Search · Sort As listed By name
- Buttons: All · Booked · Ready for theatre · Open · Export · Print list
- Status labels: Consent · Anaesthesia assessment · Ward readiness check · Sterile set reserved

### My work › Alain Mvondo
- Heading: Alain Mvondo
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: History
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Planned · In recovery · Emergency · Booked

### Theatre schedule › Jean-Pierre Ekambi
- Heading: Jean-Pierre Ekambi
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: History
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Planned · In theatre

### Readiness › Mireille Njoya
- Heading: Mireille Njoya
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: History
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Emergency · Booked

### Recovery › Alain Mvondo
- Heading: Alain Mvondo
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: History
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Planned · In recovery

### Instrument sets › Major basic set
- Heading: Major basic set
- Roles: Theatre nurse
- Sections: Traceability · Used for · History
- Table columns: Time · Patient · Procedure · Room · State
- Buttons: Instrument sets · Print set label · Open the cycle · Open
- Status labels: Issued to theatre · Planned · In theatre

### Steriliser cycles › Cycle CY-#
- Heading: Cycle CY-0092
- Roles: Theatre nurse
- Sections: Values and indicators · Load · Patients who received a set from this load · History
- Table columns: Set · State now
- Buttons: Cycles · Cycle record · Open
- Status labels: Running · In steriliser

### Stock requests › REQ-#
- Heading: REQ-0440
- Roles: Theatre nurse
- Sections: Items · History
- Table columns: Item · Asked · Received
- Buttons: Stock requests · Cancel · Print
- Status labels: Submitted

### Anaesthesia chart › PP-#
- Heading: PP-004518
- Roles: Theatre nurse
- Sections: Details · Chart over time · Attachments · History (added to, never edited)
- Buttons: Anaesthesia chart · Print · Attach
- Status labels: New

### My work › Mireille Njoya (2)
- Heading: Mireille Njoya
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Consent · Anaesthesia assessment · Tests and blood
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History · Record tests and blood
- Status labels: Emergency · Booked · Planned · In recovery

### My work › Mireille Njoya (3)
- Heading: Mireille Njoya
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Sign in (before anaesthesia) · Time out (before incision) · Sign out (before leaving the room)
- Table columns: Item · State
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History · Run this check
- Status labels: Emergency · Booked · To confirm · Planned · In recovery · Completed · Confirmed

### My work › Mireille Njoya (4)
- Heading: Mireille Njoya
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Anaesthesia record · Times
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Emergency · Booked · Planned · In recovery

### My work › Mireille Njoya (5)
- Heading: Mireille Njoya
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Operation record · Counts · Specimens and implants
- Table columns: Item · Before · Added · After · Result · Kind · Detail · Number
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Emergency · Booked · Not counted · Planned · In recovery

### My work › Mireille Njoya (6)
- Heading: Mireille Njoya
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Recovery observations · Handover (SBAR)
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Emergency · Booked

### My work › Mireille Njoya (7)
- Heading: Mireille Njoya
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Print for this case
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History · Consent form · Anaesthesia assessment · Operative summary
- Status labels: Emergency · Booked · Planned · In recovery

### My work › Alain Mvondo (2)
- Heading: Alain Mvondo
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Recovery observations · Handover (SBAR)
- Table columns: Time · Aldrete · Note · By
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Planned · In recovery

### Theatre schedule › Jean-Pierre Ekambi (2)
- Heading: Jean-Pierre Ekambi
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Next action · Booking · Sterile sets · Team · Incidents on this case
- Table columns: Set · Cycle · State
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History · Leave theatre for recovery · Reserve a sterile set · Trace · Name the team · Report an incident
- Status labels: Planned · In theatre · Issued to theatre

### Theatre schedule › Jean-Pierre Ekambi (3)
- Heading: Jean-Pierre Ekambi
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Consent · Anaesthesia assessment · Tests and blood
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History · Record tests and blood
- Status labels: Planned · In theatre

### Theatre schedule › Jean-Pierre Ekambi (4)
- Heading: Jean-Pierre Ekambi
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Sign in (before anaesthesia) · Time out (before incision) · Sign out (before leaving the room)
- Table columns: Item · State
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History · Run this check
- Status labels: Planned · In theatre · Completed · Confirmed · To confirm

### Theatre schedule › Jean-Pierre Ekambi (5)
- Heading: Jean-Pierre Ekambi
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Anaesthesia record · Times
- Table columns: Time · Kind · Entry · By
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Planned · In theatre

### Theatre schedule › Jean-Pierre Ekambi (6)
- Heading: Jean-Pierre Ekambi
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Operation record · Counts · Specimens and implants
- Table columns: Item · Before · Added · After · Result · Kind · Detail · Number
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History · Count before incision · Closing count · Add specimen · Add implant
- Status labels: Planned · In theatre · Not counted

### Theatre schedule › Jean-Pierre Ekambi (7)
- Heading: Jean-Pierre Ekambi
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Recovery observations · Handover (SBAR)
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Planned · In theatre

### Theatre schedule › Jean-Pierre Ekambi (8)
- Heading: Jean-Pierre Ekambi
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Print for this case
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History · Consent form · Anaesthesia assessment · Anaesthesia record
- Status labels: Planned · In theatre

### Readiness › Theatre schedule
- Heading: Theatre schedule
- Roles: Theatre nurse
- Sections: Theatre 1 · Theatre 2 · Minor theatre · Week
- Table columns: Time · Patient · Procedure · Room · State · Day · Cases
- Buttons: Print the list · Open
- Status labels: Planned · In theatre · Emergency · Booked · Urgent · Ready for theatre · In recovery

### Readiness › Mireille Njoya (2)
- Heading: Mireille Njoya
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Next action · Booking · Sterile sets · Team · Incidents on this case
- Table columns: Set · Cycle · State
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History · Confirm ready for theatre · Reserve a sterile set · Name the team · Report an incident
- Status labels: Emergency · Booked

### Readiness › Mireille Njoya (3)
- Heading: Mireille Njoya
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Consent · Anaesthesia assessment · Tests and blood
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History · Record tests and blood
- Status labels: Emergency · Booked

### Readiness › Mireille Njoya (4)
- Heading: Mireille Njoya
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Sign in (before anaesthesia) · Time out (before incision) · Sign out (before leaving the room)
- Table columns: Item · State
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History · Run this check
- Status labels: Emergency · Booked · To confirm

### Readiness › Mireille Njoya (5)
- Heading: Mireille Njoya
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Anaesthesia record · Times
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Emergency · Booked

### Readiness › Mireille Njoya (6)
- Heading: Mireille Njoya
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Operation record · Counts · Specimens and implants
- Table columns: Item · Before · Added · After · Result · Kind · Detail · Number
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Emergency · Booked · Not counted

### Readiness › Mireille Njoya (7)
- Heading: Mireille Njoya
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Recovery observations · Handover (SBAR)
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Emergency · Booked

### Readiness › Mireille Njoya (8)
- Heading: Mireille Njoya
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Print for this case
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History · Consent form
- Status labels: Emergency · Booked

### Instrument sets › Cycle CY-#
- Heading: Cycle CY-0091
- Roles: Theatre nurse
- Sections: Values and indicators · Load · Patients who received a set from this load · History
- Table columns: Set · State now · Time · Patient · Procedure · Room · State
- Buttons: Cycles · Recall this load · Cycle record · Open
- Status labels: Released · Issued to theatre · Sterile: ready · Planned · In theatre

### Instrument sets › Jean-Pierre Ekambi
- Heading: Jean-Pierre Ekambi
- Roles: Theatre nurse
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: History
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Planned · In theatre

### Steriliser cycles › Delivery set
- Heading: Delivery set
- Roles: Theatre nurse
- Sections: Traceability · Used for · History
- Buttons: Instrument sets · Print set label · Open the cycle
- Status labels: In steriliser

### Theatre schedule › Major basic set
- Heading: Major basic set
- Roles: Theatre nurse
- Sections: Traceability · Used for · History
- Table columns: Time · Patient · Procedure · Room · State
- Buttons: Instrument sets · Print set label · Open the cycle · Open
- Status labels: Issued to theatre · Planned · In theatre

### Instrument sets › Steriliser cycles
- Heading: Steriliser cycles
- Roles: Theatre nurse
- Table columns: Cycle · Steriliser · Sets · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Running · Released · Open · Export · Print list
- Status labels: Running · Released

### Steriliser cycles › Instrument sets
- Heading: Instrument sets
- Roles: Theatre nurse
- Table columns: Set · Pieces · Cycle · Sterile until · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Issued to theatre · Sterile: ready · Used: to clean · Packed: to sterilise · Cleaned: to pack · In steriliser · Open · Export · Print list
- Status labels: Issued to theatre · Sterile: ready · Used: to clean · Packed: to sterilise · Cleaned: to pack · In steriliser

### Book a procedure
- Heading: Book a procedure
- Roles: Surgeon, Ward manager
- Sections: Booking · Booked and not yet done
- Table columns: Time · Patient · Procedure · Room · State
- Buttons: Fill in the booking · Open
- Status labels: Planned · In recovery · In theatre · Emergency · Booked · Urgent · Ready for theatre

### Theatre settings
- Heading: Theatre settings
- Roles: Surgeon, Anaesthetist
- Tabs: Rooms and hours · Procedures · Recovery and consent · Sterilisation · Safety rules
- Sections: Rooms and hours · Safety rules
- Inline fields: Theatre rooms · Lists start at · Time between two cases · Reason
- Buttons: Remove Theatre · Remove Minor theatre · Discard · Send for approval

### My work › Book a procedure
- Heading: Book a procedure
- Roles: Surgeon
- Sections: Booking · Booked and not yet done
- Table columns: Time · Patient · Procedure · Room · State
- Buttons: Fill in the booking · Open
- Status labels: Planned · In recovery · In theatre · Emergency · Booked · Urgent · Ready for theatre

### Theatre schedule › Book a procedure
- Heading: Book a procedure
- Roles: Surgeon
- Sections: Booking · Booked and not yet done
- Table columns: Time · Patient · Procedure · Room · State
- Buttons: Fill in the booking · Open
- Status labels: Planned · In recovery · In theatre · Emergency · Booked · Urgent · Ready for theatre

### Book a procedure › Alain Mvondo
- Heading: Alain Mvondo
- Roles: Surgeon
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: History
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Planned · In recovery

### Theatre settings › Theatre settings
- Heading: Theatre settings
- Roles: Surgeon
- Tabs: Rooms and hours · Procedures · Recovery and consent · Sterilisation · Safety rules
- Sections: Procedures
- Inline fields: Caesarean section · Appendicectomy · Hernia repair · Fracture fixation · Wound debridement · Cataract surgery · Laparotomy · Circumcision · Reason
- Buttons: Discard · Send for approval

### Theatre settings › Theatre settings (2)
- Heading: Theatre settings
- Roles: Surgeon
- Tabs: Rooms and hours · Procedures · Recovery and consent · Sterilisation · Safety rules
- Sections: Sterilisation
- Inline fields: Sterile shelf life · Biological test · Steriliser programmes · Reason
- Buttons: Remove 134 °C wrapped (sample) · Remove 121 °C wrapped (sample) · Discard · Send for approval

### Theatre settings › Theatre settings (3)
- Heading: Theatre settings
- Roles: Surgeon
- Tabs: Rooms and hours · Procedures · Recovery and consent · Sterilisation · Safety rules
- Sections: Safety rules
- Inline fields: Reason
- Buttons: Discard · Send for approval

### Book a procedure › Theatre schedule
- Heading: Theatre schedule
- Roles: Surgeon
- Sections: Theatre 1 · Theatre 2 · Minor theatre · Week
- Table columns: Time · Patient · Procedure · Room · State · Day · Cases
- Buttons: Book a procedure · Print the list · Open
- Status labels: Planned · In theatre · Emergency · Booked · Urgent · Ready for theatre · In recovery

### Book a procedure › Alain Mvondo (2)
- Heading: Alain Mvondo
- Roles: Surgeon
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Next action · Booking · Sterile sets · Team · Incidents on this case
- Table columns: Set · Cycle · State
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History · Name the team · Report an incident
- Status labels: Planned · In recovery

### Book a procedure › Alain Mvondo (3)
- Heading: Alain Mvondo
- Roles: Surgeon
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Consent · Anaesthesia assessment · Tests and blood
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History · Record tests and blood
- Status labels: Planned · In recovery

### Book a procedure › Alain Mvondo (4)
- Heading: Alain Mvondo
- Roles: Surgeon
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Sign in (before anaesthesia) · Time out (before incision) · Sign out (before leaving the room)
- Table columns: Item · State
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Planned · In recovery · Completed · Confirmed

### Book a procedure › Alain Mvondo (5)
- Heading: Alain Mvondo
- Roles: Surgeon
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Anaesthesia record · Times
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Planned · In recovery

### Book a procedure › Alain Mvondo (6)
- Heading: Alain Mvondo
- Roles: Surgeon
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Operation record · Counts · Specimens and implants
- Table columns: Item · Before · Added · After · Result · Kind · Detail · Number
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Planned · In recovery · Not counted

### Book a procedure › Alain Mvondo (7)
- Heading: Alain Mvondo
- Roles: Surgeon
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Recovery observations · Handover (SBAR)
- Table columns: Time · Aldrete · Note · By
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Status labels: Planned · In recovery

### Book a procedure › Alain Mvondo (8)
- Heading: Alain Mvondo
- Roles: Surgeon
- Tabs: Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History
- Sections: Print for this case
- Buttons: Theatre schedule · Summary · Before theatre · WHO checklist · Anaesthesia · Operation record · Recovery · Documents · History · Consent form · Anaesthesia assessment · Operative summary
- Status labels: Planned · In recovery

### Theatre settings › Theatre settings (4)
- Heading: Theatre settings
- Roles: Surgeon
- Tabs: Rooms and hours · Procedures · Recovery and consent · Sterilisation · Safety rules
- Sections: Rooms and hours
- Inline fields: Theatre rooms · Lists start at · Time between two cases · Reason
- Buttons: Remove Theatre · Remove Minor theatre · Discard · Send for approval

### Theatre settings › Theatre settings (5)
- Heading: Theatre settings
- Roles: Surgeon
- Tabs: Rooms and hours · Procedures · Recovery and consent · Sterilisation · Safety rules
- Sections: Recovery and consent
- Inline fields: Recovery score needed to leave · Emergency consent exception confirmed within · Reason
- Buttons: Discard · Send for approval

### Sterilisers
- Heading: Sterilisers
- Roles: Sterilisation technician
- Sections: Machines · History · Biological tests (weekly)
- Table columns: Machine · Daily test · Maintenance due · State · Test · Date · Result · By
- Buttons: Daily test · Take out of service · Record a test
- Status labels: Passed today · In service · Not done · Overdue · Pass

### My work › Steriliser cycles
- Heading: Steriliser cycles
- Roles: Sterilisation technician
- Table columns: Cycle · Steriliser · Sets · State
- Inline fields: Search · Sort As listed By name
- Buttons: Start a cycle · All · Running · Released · Open · Export · Print list
- Status labels: Running · Released

### My work › Instrument sets
- Heading: Instrument sets
- Roles: Sterilisation technician
- Table columns: Set · Pieces · Cycle · Sterile until · State
- Inline fields: Search · Sort As listed By name
- Buttons: New set · All · Issued to theatre · Sterile: ready · Used: to clean · Packed: to sterilise · Cleaned: to pack · In steriliser · Open · Export · Print list
- Status labels: Issued to theatre · Sterile: ready · Used: to clean · Packed: to sterilise · Cleaned: to pack · In steriliser

### My work › Sterilisers
- Heading: Sterilisers
- Roles: Sterilisation technician
- Sections: Machines · History · Biological tests (weekly)
- Table columns: Machine · Daily test · Maintenance due · State · Test · Date · Result · By
- Buttons: Daily test · Take out of service · Record a test
- Status labels: Passed today · In service · Not done · Overdue · Pass

## Forms

### New stock request
Opened from: Stock requests › New request. Submit button: Send

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |
| Surgical gloves 7.5 (box) | number |  |  |
| Sutures, assorted (box) | number |  |  |
| Spinal anaesthesia tray (piece) | number |  |  |
| Sterilisation pouches (pack) | number |  |  |
| Chemical indicator strips (box) | number |  |  |

### Attach a file
Opened from: Anaesthesia chart › Open › Attach. Submit button: Attach

| Field | Type | Required | Choices |
|---|---|---|---|
| File | file | yes |  |

### Tests and blood
Opened from: My work › Next case › Before theatre › Record tests and blood. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Results seen | textarea |  |  |
| Blood reserved | text |  |  |

### Reserve a sterile set
Opened from: My work › Open › Summary › Reserve a sterile set. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Set | select | yes | —; Caesarean set · SET-02; Laparotomy set · SET-03 |

### Team
Opened from: My work › Open › Summary › Name the team. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Scrub nurse | select | yes | —; Sister Ruth Ndi; Nurse Joy Abam; Nurse Carl Ndong; Dr Sandrine Eto |
| Circulating nurse | select | yes | —; Sister Ruth Ndi; Nurse Joy Abam; Nurse Carl Ndong; Dr Sandrine Eto |
| Assistant | select |  | —; Sister Ruth Ndi; Nurse Joy Abam; Nurse Carl Ndong; Dr Sandrine Eto |

### Report an incident
Opened from: My work › Open › Summary › Report an incident. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Kind | select | yes | —; Wrong count; Equipment failure; Burn or pressure injury; Medicine error; Wrong site near miss; Other |
| What happened and what was done | textarea | yes |  |

### Time out (before incision)
Opened from: Theatre schedule › Open › WHO checklist › Run this check. Submit button: Complete check

| Field | Type | Required | Choices |
|---|---|---|---|
| All team members named with their role | checkbox |  |  |
| Patient, site and procedure confirmed aloud | checkbox |  |  |
| Antibiotic given in the last 60 minutes, or not needed | checkbox |  |  |
| Critical steps, duration and blood loss discussed | checkbox |  |  |
| Sterility and equipment confirmed | checkbox |  |  |
| Essential imaging displayed | checkbox |  |  |

### Count before incision
Opened from: Theatre schedule › Open › Operation record › Count before incision. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Counted | number | yes |  |
| Counted | number | yes |  |
| Counted | number | yes |  |

### Closing count
Opened from: Theatre schedule › Open › Operation record › Closing count. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Counted at closing | number | yes |  |
| Added during the operation | number | yes |  |
| Counted at closing | number | yes |  |
| Added during the operation | number | yes |  |
| Counted at closing | number | yes |  |
| Added during the operation | number | yes |  |

### Specimen
Opened from: Theatre schedule › Open › Operation record › Add specimen. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| What and from where | text | yes |  |

### Implant
Opened from: Theatre schedule › Open › Operation record › Add implant. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Implant | text | yes |  |
| Lot or serial number | text | yes |  |

### Recall this load
Opened from: Instrument sets › Open › Open the cycle › Recall this load. Submit button: Recall

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |

### Book a procedure
Opened from: Book a procedure › Fill in the booking. Submit button: Submit booking

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient name | text | yes |  |
| Record number | text | yes |  |
| Sex | select | yes | —; Male; Female |
| Age | number | yes |  |
| Procedure | select | yes | —; Caesarean section; Appendicectomy; Hernia repair; Fracture fixation; Wound debridement; Cataract surgery; Laparotomy; Circumcision |
| Side | select | yes | —; Left; Right; Both; Not applicable |
| Surgeon | select | yes | —; Dr Paul Manga; Dr Sandrine Eto |
| Room | select | yes | —; Theatre 1; Theatre 2; Minor theatre |
| Date | date | yes |  |
| Time | time | yes |  |
| Priority | select | yes | —; Planned; Urgent; Emergency |

### New chart
Opened from: Anaesthesia chart › New chart. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Times, separated by commas | text | yes |  |
| Pulse | text | yes |  |
| Systolic pressure | text | yes |  |
| Oxygen saturation | text | yes |  |
| Drugs and events | textarea |  |  |

### Add a note
Opened from: Anaesthesia chart › Add a note. Submit button: Add a note

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### New set
Opened from: Instrument sets › New set. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Name | text | yes |  |
| Number of pieces | number | yes |  |

### Start a cycle
Opened from: Steriliser cycles › Start a cycle. Submit button: Start

| Field | Type | Required | Choices |
|---|---|---|---|
| Steriliser | select | yes | —; Autoclave 1; Autoclave 2 |
| Programme | select | yes | —; 134 °C wrapped (sample); 121 °C wrapped (sample) |
| Orthopaedic set · SET-05 | checkbox |  |  |

### Daily test
Opened from: Sterilisers › Daily test. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Result | select | yes | —; Pass; Fail |

### Take out of service
Opened from: Sterilisers › Take out of service. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| What was found or repaired | textarea | yes |  |

### Biological test
Opened from: Sterilisers › Record a test. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Steriliser | select | yes | —; Autoclave 1; Autoclave 2 |
| Result | select | yes | —; Pass; Fail |

## Documents, previews and other dialogs

- HÔPITAL PADRE PIO (from Theatre schedule › Print the list): Print, Close

## Items drawn

6 roles, 73 screens, 20 forms, 1 documents and dialogs.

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
- [ ] Theatre schedule
- [ ] Readiness
- [ ] Recovery
- [ ] Instrument sets
- [ ] Steriliser cycles
- [ ] Registers and reports
- [ ] Stock requests
- [ ] Anaesthesia chart
- [ ] Notifications
- [ ] Help
- [ ] My work › Mireille Njoya
- [ ] My work › Theatre schedule
- [ ] My work › Recovery and handover
- [ ] My work › Readiness before theatre
- [ ] My work › Alain Mvondo
- [ ] Theatre schedule › Jean-Pierre Ekambi
- [ ] Readiness › Mireille Njoya
- [ ] Recovery › Alain Mvondo
- [ ] Instrument sets › Major basic set
- [ ] Steriliser cycles › Cycle CY-#
- [ ] Stock requests › REQ-#
- [ ] Anaesthesia chart › PP-#
- [ ] My work › Mireille Njoya (2)
- [ ] My work › Mireille Njoya (3)
- [ ] My work › Mireille Njoya (4)
- [ ] My work › Mireille Njoya (5)
- [ ] My work › Mireille Njoya (6)
- [ ] My work › Mireille Njoya (7)
- [ ] My work › Alain Mvondo (2)
- [ ] Theatre schedule › Jean-Pierre Ekambi (2)
- [ ] Theatre schedule › Jean-Pierre Ekambi (3)
- [ ] Theatre schedule › Jean-Pierre Ekambi (4)
- [ ] Theatre schedule › Jean-Pierre Ekambi (5)
- [ ] Theatre schedule › Jean-Pierre Ekambi (6)
- [ ] Theatre schedule › Jean-Pierre Ekambi (7)
- [ ] Theatre schedule › Jean-Pierre Ekambi (8)
- [ ] Readiness › Theatre schedule
- [ ] Readiness › Mireille Njoya (2)
- [ ] Readiness › Mireille Njoya (3)
- [ ] Readiness › Mireille Njoya (4)
- [ ] Readiness › Mireille Njoya (5)
- [ ] Readiness › Mireille Njoya (6)
- [ ] Readiness › Mireille Njoya (7)
- [ ] Readiness › Mireille Njoya (8)
- [ ] Instrument sets › Cycle CY-#
- [ ] Instrument sets › Jean-Pierre Ekambi
- [ ] Steriliser cycles › Delivery set
- [ ] Theatre schedule › Major basic set
- [ ] Instrument sets › Steriliser cycles
- [ ] Steriliser cycles › Instrument sets
- [ ] Book a procedure
- [ ] Theatre settings
- [ ] My work › Book a procedure
- [ ] Theatre schedule › Book a procedure
- [ ] Book a procedure › Alain Mvondo
- [ ] Theatre settings › Theatre settings
- [ ] Theatre settings › Theatre settings (2)
- [ ] Theatre settings › Theatre settings (3)
- [ ] Book a procedure › Theatre schedule
- [ ] Book a procedure › Alain Mvondo (2)
- [ ] Book a procedure › Alain Mvondo (3)
- [ ] Book a procedure › Alain Mvondo (4)
- [ ] Book a procedure › Alain Mvondo (5)
- [ ] Book a procedure › Alain Mvondo (6)
- [ ] Book a procedure › Alain Mvondo (7)
- [ ] Book a procedure › Alain Mvondo (8)
- [ ] Theatre settings › Theatre settings (4)
- [ ] Theatre settings › Theatre settings (5)
- [ ] Sterilisers
- [ ] My work › Steriliser cycles
- [ ] My work › Instrument sets
- [ ] My work › Sterilisers

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] New stock request
- [ ] Attach a file
- [ ] Tests and blood
- [ ] Reserve a sterile set
- [ ] Team
- [ ] Report an incident
- [ ] Time out (before incision)
- [ ] Count before incision
- [ ] Closing count
- [ ] Specimen
- [ ] Implant
- [ ] Recall this load
- [ ] Book a procedure
- [ ] New chart
- [ ] Add a note
- [ ] New set
- [ ] Start a cycle
- [ ] Daily test
- [ ] Take out of service
- [ ] Biological test

### Documents and dialogs
- [ ] HÔPITAL PADRE PIO

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.
