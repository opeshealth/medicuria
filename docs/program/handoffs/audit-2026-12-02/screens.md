# Screen-by-screen browser observations

The canonical register supplies each screen name and primary action. Each row reports the actual English and French entry state on the desktop demo. A primary action in the register is an obligation to test. The two browser sweeps measured both 320px and 1440px after opening each route. Each listed persona used the scoped synthetic session selected by the runner. Shared bootstrap surfaces may be unsigned.

A service outage means the page issued an API request that returned 5xx. A permission denial needs an entitlement review for that action. A rendered page can be empty, read-only or awaiting a later request. A text warning names the scanner result. See the confirmed EN and FR heading miss in the [typography reproduction](ui-reproductions.md). The axe column lists rules needing manual checks in a separate English 1440px run. A separate, longer-observed English axe visit reported an outage on 54 screens. Rows marked “axe visit: outage” record that additional observation. Detailed endpoint, width and timestamp observations are in the [machine-readable evidence](evidence.json).

## SHARED

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| G-S01 Sign in · Authenticate | unsigned | Rendered | Rendered | — |
| G-S02 MFA and account recovery · Verify challenge | unsigned | Rendered | Rendered | — |
| G-S03 Facility role and shift selection · Enter selected workspace | registrar | Rendered | Rendered | — |
| G-S04 Role home and task hub · Open assigned task | registrar | Rendered | Rendered | — |
| G-S05 Global patient search · Open verified patient context | registrar | Rendered | Rendered | — |
| G-S06 Personal settings and accessibility · Save preferences | registrar | Rendered | Rendered | — |
| G-S07 Session lock and reauthentication · Resume session | registrar | Rendered | Rendered | — |
| G-S08 Access denied and access request · Request authorized review | registrar | Rendered | Rendered | — |
| G-S09 Emergency access request · Activate policy-approved access | registrar | Rendered | Rendered | — |
| G-S10 Connectivity and service interruption · Open available local workflow | registrar | Rendered | Rendered | — |
| G-S11 Help and support · Open support request | registrar | Rendered | Rendered | — |
| G-S12 Not found or retired feature · Return to permitted workspace | registrar | Rendered | Rendered | — |

## M01

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M01-S01 Patient search · Open selected patient | registrar | Rendered | Rendered | — |
| M01-S02 New patient registration · Register patient | registrar | Rendered | Rendered | — |
| M01-S03 Patient identity profile · Request demographic correction | registrar | Rendered | Rendered | — |
| M01-S04 Demographic correction · Submit correction | registrar | Rendered | Rendered | — |
| M01-S05 Duplicate identity review · Propose merge | registrar | Rendered | Rendered | — |
| M01-S06 Merge approval and lineage · Approve reviewed merge | registrar | Permission denial | Permission denial | EN 403 permission_denied, 404 not_found<br>FR 403 permission_denied, 404 not_found |

## M02

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M02-S01 Appointment calendar · Select available slot | scheduler | Rendered | Rendered | — |
| M02-S02 Appointment booking · Book appointment | scheduler | Rendered | Rendered | — |
| M02-S03 Appointment detail · Confirm arrival | scheduler | Rendered | Rendered | — |
| M02-S04 Waitlist and rescheduling · Offer replacement slot | scheduler | Permission denial | Permission denial | EN 403 service_access_denied<br>FR 403 service_access_denied |
| M02-S05 Resource availability · Publish availability | scheduler | Rendered | Rendered | — |

## M03

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M03-S01 Triage queue · Start assessment | triagenurse | Rendered | Rendered | — |
| M03-S02 Emergency intake · Open emergency encounter | triagenurse | Rendered | Rendered | — |
| M03-S03 Triage assessment · Submit triage assessment | triagenurse | Rendered | Rendered | — |
| M03-S04 Triage reassessment · Record reassessment | triagenurse | Rendered | Rendered | — |
| M03-S05 Queue assignment and handover · Assign and request handover | triagenurse | Rendered | Rendered | — |

## M04

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M04-S01 Encounter worklist · Open encounter | wardclerk | Rendered | Rendered | — |
| M04-S02 Encounter overview · Open clinical workspace | wardclerk | Rendered | Rendered | — |
| M04-S03 Admission assessment · Request admission | wardclerk | Rendered | Rendered | — |
| M04-S04 Bed board · Reserve eligible bed | wardclerk | Rendered | Rendered | — |
| M04-S05 Transfer coordination · Confirm accepted transfer | wardclerk | Rendered | Rendered | — |
| M04-S06 Discharge planning · Submit discharge plan | wardclerk | Rendered | Rendered | Manual color-contrast |
| M04-S07 Discharge authorization · Authorize discharge | wardclerk | Rendered | Rendered | — |

## M05

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M05-S01 Clinical workspace · Start clinical note | clinician | Rendered | Rendered | — |
| M05-S02 Note editor · Save draft | clinician | Rendered | Rendered | — |
| M05-S03 Diagnosis and problem list · Add diagnosis | clinician | Rendered | Rendered | — |
| M05-S04 Note signing review · Sign note | clinician | Rendered | Rendered | — |
| M05-S05 Signed note and amendments · Create linked amendment | clinician | Rendered | Rendered | — |

## M06

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M06-S01 Observation capture · Record observation | clinician | Rendered | Rendered | — |
| M06-S02 Observation verification queue · Review measurement | clinician | Rendered | Rendered | — |
| M06-S03 Observation verification · Verify observation | clinician | Rendered | Rendered | — |
| M06-S04 Longitudinal measurements · Inspect selected measurement | clinician | Rendered | Rendered | — |
| M06-S05 Observation correction · Submit correction | clinician | Rendered | Rendered | — |

## M07

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M07-S01 Allergy summary · Start reconciliation | allergyrecorder | Rendered | Rendered | — |
| M07-S02 Allergy entry · Record allergy | allergyrecorder | Rendered | Rendered | — |
| M07-S03 Allergy reconciliation · Confirm reconciliation | allergyrecorder | Rendered | Rendered | — |
| M07-S04 Allergy detail and history · Request status correction | allergyrecorder | Rendered | Rendered | — |
| M07-S05 Allergy status correction · Submit correction | allergyrecorder | Rendered | Rendered | Manual color-contrast |

## M08

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M08-S01 Medication worklist · Open medication order | prescriber | Rendered | Rendered | — |
| M08-S02 Medication reconciliation · Confirm reconciliation | prescriber | Rendered | Rendered | — |
| M08-S03 Prescription editor · Request safety assessment | prescriber | Rendered | Rendered | — |
| M08-S04 Medication safety review · Authorize reviewed order | prescriber | Rendered | Rendered | — |
| M08-S05 Medication order detail · Request order change | prescriber | Rendered | Rendered | — |
| M08-S06 Medication hold and cancellation · Submit hold or cancellation | prescriber | Rendered | Rendered | — |
| M08-S07 Medication reassessment queue · Reassess affected order | prescriber | Rendered | Rendered | — |

## M09

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M09-S01 Medication administration record · Open due dose | marnurse | Rendered | Rendered | — |
| M09-S02 Bedside dose verification · Confirm required checks | marnurse | Rendered | Rendered | — |
| M09-S03 Administration recording · Record administration | marnurse | Rendered | Rendered | — |
| M09-S04 Omitted refused or held dose · Record non-administration | marnurse | Rendered | Rendered | — |
| M09-S05 Administration correction · Submit linked correction | marnurse | Rendered | Rendered | Manual color-contrast |

## M10

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M10-S01 Ward nursing worklist · Open care plan | nurseplanner | Rendered | Rendered | — |
| M10-S02 Nursing care plan · Publish care plan | nurseplanner | Rendered | Rendered | Manual color-contrast |
| M10-S03 Nursing task execution · Record task outcome | nurseplanner | Rendered | Rendered | — |
| M10-S04 Shift handover · Submit handover | nurseplanner | Rendered | Rendered | Manual color-contrast |
| M10-S05 Care plan review · Approve revised plan | nurseplanner | Rendered | Rendered | — |

## M11

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M11-S01 Laboratory orders · Open laboratory request | labordering | Rendered | Rendered | — |
| M11-S02 Laboratory request · Submit laboratory request | labordering | Rendered | Rendered | — |
| M11-S03 Specimen collection · Confirm collection and print label | labordering | Rendered | Rendered | — |
| M11-S04 Specimen receipt and rejection · Record receipt decision | labordering | Rendered | Rendered | — |
| M11-S05 Laboratory bench worklist · Open result entry | labordering | Rendered | Rendered | — |
| M11-S06 Result entry · Submit for verification | labordering | Rendered | Rendered | — |
| M11-S07 Result verification and release · Verify and release report | labordering | Rendered | Rendered | — |
| M11-S08 Critical result acknowledgement · Record clinical acknowledgement | labordering | Rendered | Rendered | — |
| M11-S09 Laboratory report and amendment · Create report amendment | labordering | Rendered | Rendered | — |

## M12

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M12-S01 Imaging requests · Open imaging request | imagingorder | Rendered | Rendered | — |
| M12-S02 Imaging request and screening · Submit imaging request | imagingorder | Rendered | Rendered | Manual color-contrast |
| M12-S03 Imaging schedule · Book examination | imagingorder | Rendered | Rendered | — |
| M12-S04 Acquisition worklist · Confirm acquisition outcome | imagingorder | Rendered | Rendered | — |
| M12-S05 Study viewer launch · Open authorized PACS viewer | imagingorder | Rendered | Rendered | — |
| M12-S06 Radiology report editor · Submit report for verification | imagingorder | Rendered | Rendered | — |
| M12-S07 Radiology verification and amendment · Verify report | imagingorder | Rendered | Rendered | — |

## M13

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M13-S01 Dispensing queue · Open dispensing workbench | pharmtech | Rendered | Service outage | FR 503 pharmacy_upstream_unavailable |
| M13-S02 Dispensing workbench · Reserve selected stock | pharmtech | Rendered | Rendered | — |
| M13-S03 Clinical release review · Consume release authorization | pharmtech | Rendered | Rendered | — |
| M13-S04 Dispensing handover · Confirm physical handover | pharmtech | Rendered | Rendered | — |
| M13-S05 Dispensing exceptions · Submit reconciled outcome | pharmtech | Service outage | Rendered | EN 503 pharmacy_upstream_unavailable<br>FR 503 pharmacy_upstream_unavailable<br>axe visit: outage |
| M13-S06 Medication stock and expiry · Open batch record | pharmtech | Service outage | Service outage | EN 503 pharmacy_upstream_unavailable<br>FR 503 pharmacy_upstream_unavailable<br>axe visit: outage |
| M13-S07 Medication receipt return and adjustment · Submit stock movement | pharmtech | Service outage | Service outage | EN 503 pharmacy_upstream_unavailable<br>FR 503 pharmacy_upstream_unavailable |

## M14

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M14-S01 Theatre schedule · Open theatre case | theatrebooker | Rendered | Rendered | — |
| M14-S02 Surgical booking · Submit booking | theatrebooker | Rendered | Rendered | Manual color-contrast |
| M14-S03 Preoperative readiness · Confirm readiness review | theatrebooker | Rendered | Rendered | — |
| M14-S04 Anesthesia assessment and record · Record anesthesia entry | theatrebooker | Rendered | Rendered | — |
| M14-S05 Intraoperative record · Record operative outcome | theatrebooker | Rendered | Rendered | — |
| M14-S06 Recovery and handover · Complete recovery handover | theatrebooker | Rendered | Rendered | — |

## M15

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M15-S01 Blood unit inventory · Open blood unit | bloodtech | Rendered | Rendered | — |
| M15-S02 Blood unit intake and screening · Submit screening review | bloodtech | Rendered | Rendered | Manual color-contrast |
| M15-S03 Compatibility and reservation · Reserve compatible unit | bloodtech | Rendered | Rendered | — |
| M15-S04 Blood unit issue and return · Record unit movement | bloodtech | Rendered | Rendered | — |
| M15-S05 Bedside transfusion verification · Confirm transfusion checks | bloodtech | Rendered | Rendered | — |
| M15-S06 Transfusion monitoring and reaction · Record transfusion outcome | bloodtech | Rendered | Rendered | — |

## M16

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M16-S01 Referral worklist · Open referral | referralclerk | Rendered | Rendered | — |
| M16-S02 Referral preparation · Send authorized referral | referralclerk | Service outage | Service outage | EN 503 referrals_upstream_unavailable<br>FR 503 referrals_upstream_unavailable |
| M16-S03 Referral acceptance review · Record receiving decision | referralclerk | Service outage | Service outage | EN 503 referrals_upstream_unavailable<br>FR 503 referrals_upstream_unavailable |
| M16-S04 Transition handover · Confirm handover | referralclerk | Rendered | Rendered | EN 503<br>FR 503 |
| M16-S05 Referral follow-up and closure · Close reviewed referral | referralclerk | Rendered | Rendered | — |

## M17

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M17-S01 Specialty service worklist · Open specialty episode | specialtyclinician | Rendered | Rendered | — |
| M17-S02 Specialty episode enrolment · Enrol patient | specialtyclinician | Rendered | Rendered | — |
| M17-S03 Specialty longitudinal overview · Open specialty assessment | specialtyclinician | Rendered | Rendered | — |
| M17-S04 Specialty outcome and closure · Close specialty episode | specialtyclinician | Rendered | Rendered | — |
| M17-P01-S01 Obstetrics and gynecology assessment · Save specialty assessment | specialtyclinician | Service outage | Rendered | EN 503 specialty_upstream_unavailable<br>axe visit: outage |
| M17-P01-S02 Obstetrics and gynecology treatment record · Submit reviewed specialty record | specialtyclinician | Rendered | Rendered | — |
| M17-P01-S03 Obstetrics and gynecology follow-up · Record specialty follow-up | specialtyclinician | Rendered | Rendered | axe visit: outage |
| M17-P02-S01 Pediatrics and neonatology assessment · Save specialty assessment | specialtyclinician | Rendered | Rendered | axe visit: outage |
| M17-P02-S02 Pediatrics and neonatology treatment record · Submit reviewed specialty record | specialtyclinician | Rendered | Rendered | axe visit: outage |
| M17-P02-S03 Pediatrics and neonatology follow-up · Record specialty follow-up | specialtyclinician | Service outage | Rendered | EN 503 specialty_upstream_unavailable<br>axe visit: outage |
| M17-P03-S01 Cardiology assessment · Save specialty assessment | specialtyclinician | Service outage | Rendered | EN 503 specialty_upstream_unavailable<br>axe visit: outage |
| M17-P03-S02 Cardiology treatment record · Submit reviewed specialty record | specialtyclinician | Rendered | Rendered | axe visit: outage |
| M17-P03-S03 Cardiology follow-up · Record specialty follow-up | specialtyclinician | Rendered | Rendered | EN 503 |
| M17-P04-S01 Dentistry assessment · Save specialty assessment | specialtyclinician | Rendered | Service outage | FR 503, 503 specialty_upstream_unavailable<br>axe visit: outage |
| M17-P04-S02 Dentistry treatment record · Submit reviewed specialty record | specialtyclinician | Rendered | Rendered | axe visit: outage |
| M17-P04-S03 Dentistry follow-up · Record specialty follow-up | specialtyclinician | Service outage | Rendered | EN 503 specialty_upstream_unavailable<br>axe visit: outage |
| M17-P05-S01 Dermatology assessment · Save specialty assessment | specialtyclinician | Rendered | Rendered | — |
| M17-P05-S02 Dermatology treatment record · Submit reviewed specialty record | specialtyclinician | Service outage | Service outage | EN 503 specialty_upstream_unavailable<br>FR 503 specialty_upstream_unavailable<br>axe visit: outage |
| M17-P05-S03 Dermatology follow-up · Record specialty follow-up | specialtyclinician | Rendered | Rendered | axe visit: outage |
| M17-P06-S01 Endocrinology and chronic disease assessment · Save specialty assessment | specialtyclinician | Rendered | Rendered | FR 503<br>axe visit: outage |
| M17-P06-S02 Endocrinology and chronic disease treatment record · Submit reviewed specialty record | specialtyclinician | Rendered | Service outage | EN 503<br>FR 503 specialty_upstream_unavailable<br>axe visit: outage |
| M17-P06-S03 Endocrinology and chronic disease follow-up · Record specialty follow-up | specialtyclinician | Rendered | Rendered | — |
| M17-P07-S01 Oncology assessment · Save specialty assessment | specialtyclinician | Rendered | Rendered | FR 503, 503 specialty_upstream_unavailable<br>axe visit: outage |
| M17-P07-S02 Oncology treatment record · Submit reviewed specialty record | specialtyclinician | Rendered | Service outage | FR 503 specialty_upstream_unavailable<br>axe visit: outage |
| M17-P07-S03 Oncology follow-up · Record specialty follow-up | specialtyclinician | Rendered | Rendered | axe visit: outage |
| M17-P08-S01 Rehabilitation assessment · Save specialty assessment | specialtyclinician | Rendered | Rendered | FR 503 specialty_upstream_unavailable |
| M17-P08-S02 Rehabilitation treatment record · Submit reviewed specialty record | specialtyclinician | Rendered | Rendered | axe visit: outage |
| M17-P08-S03 Rehabilitation follow-up · Record specialty follow-up | specialtyclinician | Rendered | Rendered | axe visit: outage |

## M18

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M18-S01 Patient home · Open next care task | patient-normal-signin | Service outage | Rendered | EN 503 portal_upstream_unavailable |
| M18-S02 My health record · Open released document | patient-normal-signin | Rendered | Service outage | FR 503 portal_upstream_unavailable<br>axe visit: outage |
| M18-S03 Patient appointment booking · Request appointment | patient-normal-signin | Rendered | Rendered | — |
| M18-S04 Patient appointment detail · Check in when eligible | patient-normal-signin | Rendered | Rendered | FR 503<br>axe visit: outage |
| M18-S05 Patient messages · Open secure conversation | patient-normal-signin | Rendered | Rendered | EN 503 |
| M18-S06 Patient message composer · Send message | patient-normal-signin | Rendered | Rendered | Manual color-contrast |
| M18-S07 Proxy access management · Request or revoke proxy grant | portalsupport | Rendered | Service outage | FR 503 portal_upstream_unavailable |
| M18-S08 Patient bills and payments · Start payment | patient-normal-signin | Rendered | Service outage | EN 503<br>FR 503 portal_upstream_unavailable<br>axe visit: outage |
| M18-S09 Patient preferences and correction requests · Submit preference or correction | patient-normal-signin | Service outage | Service outage | EN 503 portal_upstream_unavailable<br>FR 503 portal_upstream_unavailable<br>axe visit: outage |

## M19

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M19-S01 Billing account · Review draft invoice | cashier | Rendered | Rendered | Manual duplicate-id-aria |
| M19-S02 Charge capture · Post charge | cashier | Rendered | Rendered | Manual duplicate-id-aria |
| M19-S03 Invoice review and issue · Issue invoice | cashier | Rendered | Rendered | Manual duplicate-id-aria |
| M19-S04 Cashier payment · Submit payment | cashier | Rendered | Rendered | Manual aria-valid-attr-value |
| M19-S05 Payment receipt · Print receipt | cashier | Rendered | Rendered | — |
| M19-S06 Refund and reversal · Submit authorized reversal | cashier | Rendered | Rendered | Manual duplicate-id-aria |
| M19-S07 Cashier shift reconciliation · Close reconciled shift | cashier | Rendered | Rendered | — |

## M20

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M20-S01 Payer eligibility review · Record eligibility decision | insuranceclerk | Rendered | Service outage | FR 503 insurance_upstream_unavailable |
| M20-S02 Payer authorization request · Submit authorization request | insuranceclerk | Rendered | Service outage | FR 503 insurance_upstream_unavailable |
| M20-S03 Authorization tracking · Open authorization | insuranceclerk | Rendered | Service outage | EN 503<br>FR 503 insurance_upstream_unavailable |
| M20-S04 Claim preparation · Validate claim | insuranceclerk | Rendered | Service outage | EN 503<br>FR 503 insurance_upstream_unavailable<br>axe visit: outage |
| M20-S05 Claim submission and adjudication · Record adjudication | insuranceclerk | Rendered | Rendered | EN 503<br>FR 503 |
| M20-S06 Claim appeal and settlement · Submit appeal or reconciliation | insuranceclerk | Rendered | Service outage | EN 503<br>FR 503 insurance_upstream_unavailable<br>axe visit: outage |

## M21

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M21-S01 Procurement requisitions · Open requisition | procurement | Rendered | Rendered | FR below 20px |
| M21-S02 Requisition editor · Submit requisition | procurement | Rendered | Rendered | FR below 20px |
| M21-S03 Purchase approval · Approve requisition | procurement | Rendered | Rendered | FR below 20px |
| M21-S04 Purchase order · Issue purchase order | procurement | Rendered | Rendered | FR below 20px |
| M21-S05 Goods receipt and invoice matching · Record matched receipt | procurement | Rendered | Rendered | FR below 20px |
| M21-S06 Supplier directory and qualification · Update supplier qualification | procurement | Rendered | Rendered | FR below 20px |

## M22

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M22-S01 Stores inventory · Open stock item | storekeeper | Rendered | Rendered | FR below 20px |
| M22-S02 Stores receipt · Receive goods | storekeeper | Rendered | Rendered | FR below 20px |
| M22-S03 Stock request and issue · Issue approved stock | storekeeper | Rendered | Rendered | FR below 20px |
| M22-S04 Stock transfer and return · Record movement | storekeeper | Rendered | Rendered | FR below 20px |
| M22-S05 Stock count and adjustment · Approve adjustment | storekeeper | Rendered | Rendered | FR below 20px |

## M23

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M23-S01 Asset register · Open asset | biomedtech | Rendered | Rendered | FR below 20px |
| M23-S02 Asset detail and commissioning · Record commissioning decision | biomedtech | Rendered | Rendered | FR below 20px |
| M23-S03 Maintenance work orders · Open work order | biomedtech | Service outage | Rendered | EN 503 operations_unavailable<br>FR below 20px |
| M23-S04 Maintenance execution · Submit maintenance record | biomedtech | Rendered | Rendered | FR below 20px |
| M23-S05 Asset return to service or retirement · Approve asset disposition | biomedtech | Rendered | Rendered | FR below 20px |

## M24

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M24-S01 Staff directory · Open staff profile | hrofficer | Rendered | Rendered | — |
| M24-S02 Employment record · Save employment change | hrofficer | Rendered | Rendered | — |
| M24-S03 Staff roster · Publish reviewed roster | hrofficer | Rendered | Rendered | — |
| M24-S04 Attendance and leave review · Approve attendance | hrofficer | Rendered | Rendered | — |
| M24-S05 Payroll preparation · Submit payroll batch | hrofficer | Rendered | Rendered | EN 503<br>Manual color-contrast<br>axe visit: outage |
| M24-S06 Payroll approval and payment reconciliation · Approve payroll release | hrofficer | Rendered | Rendered | FR 503<br>axe visit: outage |

## M25

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M25-S01 Transport dispatch board · Assign transport | dispatcher | Rendered | Rendered | Manual th-has-data-cells |
| M25-S02 Transport request · Submit transport request | dispatcher | Rendered | Rendered | — |
| M25-S03 Dispatch assignment · Dispatch assigned vehicle | dispatcher | Rendered | Rendered | Manual th-has-data-cells |
| M25-S04 Transport execution and handover · Complete handover | dispatcher | Rendered | Rendered | — |
| M25-S05 Transport history and exceptions · Record exception resolution | dispatcher | Rendered | Rendered | — |

## M26

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M26-S01 Dietary patient worklist · Open dietary order | dietician | Rendered | Rendered | FR 503 |
| M26-S02 Dietary order · Submit dietary order | dietician | Rendered | Rendered | Manual color-contrast<br>axe visit: outage |
| M26-S03 Meal production plan · Release production plan | dietician | Rendered | Rendered | axe visit: outage |
| M26-S04 Meal delivery and acknowledgement · Record delivery outcome | dietician | Rendered | Rendered | — |

## M27

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M27-S01 Mortuary register · Open custody record | mortuaryattendant | Permission denial | Permission denial | EN 403 capability_denied<br>FR 403 capability_denied |
| M27-S02 Mortuary intake · Record intake | mortuaryattendant | Rendered | Rendered | — |
| M27-S03 Storage and custody transfer · Record custody transfer | mortuaryattendant | Rendered | Rendered | — |
| M27-S04 Decedent release review · Authorize release | mortuaryattendant | Rendered | Rendered | — |
| M27-S05 Decedent handover record · Confirm release | mortuaryattendant | Rendered | Service outage | FR 503 operations_unavailable |

## M28

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M28-S01 Hospital operations dashboard · Open operational worklist | analyticsviewer | Rendered | Rendered | — |
| M28-S02 Clinical service analytics · Inspect measure breakdown | analyticsviewer | Rendered | Rendered | axe visit: outage |
| M28-S03 Financial analytics · Inspect financial breakdown | analyticsviewer | Rendered | Rendered | — |
| M28-S04 Report catalogue and execution · Run authorized report | analyticsviewer | Rendered | Rendered | EN 503<br>Manual color-contrast<br>axe visit: outage |
| M28-S05 Report export and history · Download authorized export | analyticsviewer | Rendered | Rendered | FR 503 |

## M29

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M29-S01 Facility hierarchy · Open configuration node | orgeditor | Rendered | Rendered | — |
| M29-S02 Location and service editor · Submit configuration draft | orgeditor | Rendered | Rendered | FR below 20px |
| M29-S03 Service catalogue · Open service configuration | orgeditor | Rendered | Rendered | FR below 20px |
| M29-S04 Configuration impact and publication · Publish reviewed configuration | orgeditor | Rendered | Rendered | — |

## M30

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M30-S01 Terminology browser · Inspect concept | contentauthor | Rendered | Service outage | FR 503 content_unavailable<br>axe visit: outage |
| M30-S02 Formulary editor · Submit formulary change | contentauthor | Service outage | Rendered | EN 503 content_unavailable<br>Manual color-contrast<br>axe visit: outage |
| M30-S03 Clinical rule package workbench · Open validation results | contentauthor | Service outage | Rendered | EN 503 content_unavailable<br>Manual color-contrast<br>axe visit: outage |
| M30-S04 Content validation and approval · Approve content package | contentauthor | Rendered | Service outage | FR 503 content_unavailable<br>axe visit: outage |
| M30-S05 Content activation and rollback · Activate approved package | contentauthor | Service outage | Service outage | EN 503 content_unavailable<br>FR 503 content_unavailable<br>axe visit: outage |

## M31

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M31-S01 Template catalogue · Open template | docauthor | Rendered | Rendered | FR below 20px |
| M31-S02 Template editor · Save template draft | docauthor | Rendered | Rendered | — |
| M31-S03 Template preview and approval · Approve template version | docauthor | Rendered | Rendered | — |
| M31-S04 Document workbench · Save document draft | docauthor | Rendered | Rendered | FR below 20px |
| M31-S05 Document signature and amendment · Sign reviewed document | docauthor | Rendered | Rendered | FR below 20px |
| M31-S06 Document archive and print · Print authorized document | docauthor | Rendered | Rendered | FR below 20px |

## M32

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M32-S01 Consent and privacy overview · Open directive | privacyintake | Rendered | Rendered | — |
| M32-S02 Consent directive capture · Submit directive | privacyintake | Rendered | Rendered | — |
| M32-S03 Consent verification and revocation · Record directive decision | privacyintake | Rendered | Rendered | — |
| M32-S04 Disclosure request review · Authorize scoped disclosure | privacyintake | Rendered | Rendered | — |
| M32-S05 Privacy requests and incidents · Open privacy case | privacyintake | Rendered | Rendered | — |

## M33

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M33-S01 Workforce accounts · Open workforce account | identityreviewer | Rendered | Service outage | FR 503 m33_not_configured<br>axe visit: outage |
| M33-S02 Account onboarding and verification · Activate verified account | identityreviewer | Service outage | Service outage | EN 503 m33_not_configured<br>FR 503 m33_not_configured<br>axe visit: outage |
| M33-S03 Role and permission policy · Submit policy change | identityreviewer | Service outage | Service outage | EN 503 grant_admin_not_configured<br>FR 503 grant_admin_not_configured<br>axe visit: outage |
| M33-S04 Clinical privilege review · Approve scoped privilege | identityreviewer | Service outage | Service outage | EN 503 m33_not_configured<br>FR 503 m33_not_configured<br>axe visit: outage |
| M33-S05 Access reviews and revocation · Revoke selected access | identityreviewer | Service outage | Service outage | EN 503 grant_admin_not_configured<br>FR 503 grant_admin_not_configured<br>axe visit: outage |
| M33-S06 Sessions and authentication security · Revoke session | identityreviewer | Service outage | Service outage | EN 503 m33_not_configured<br>FR 503 m33_not_configured<br>axe visit: outage |
| M33-S07 Emergency access review · Record emergency access review | identityreviewer | Service outage | Service outage | EN 503 m33_not_configured<br>FR 503 m33_not_configured<br>axe visit: outage |

## M34

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M34-S01 Audit search · Search authorized evidence | auditclerk | Rendered | Rendered | — |
| M34-S02 Audit event detail · Inspect related events | auditclerk | Rendered | Rendered | axe visit: outage |
| M34-S03 Clinical provenance timeline · Open original revision | auditclerk | Rendered | Rendered | EN 503<br>FR 503<br>axe visit: outage |
| M34-S04 Audit evidence export · Create controlled evidence export | auditclerk | Rendered | Rendered | — |
| M34-S05 Retention hold and disposal review · Approve eligible retention action | auditclerk | Rendered | Rendered | axe visit: outage |

## M35

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M35-S01 Partner integration directory · Open partner integration | integrationengineer | Rendered | Rendered | — |
| M35-S02 Developer API catalogue · Open endpoint documentation | integrationengineer | Rendered | Rendered | — |
| M35-S03 Developer application and credentials · Request scoped credentials | integrationengineer | Rendered | Rendered | — |
| M35-S04 Integration message monitor · Open message trace | integrationengineer | Rendered | Rendered | — |
| M35-S05 Mapping and contract validation · Approve mapping version | integrationengineer | Rendered | Rendered | — |
| M35-S06 Quarantine and replay review · Authorize controlled replay | integrationengineer | Rendered | Rendered | Manual th-has-data-cells |

## M36

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M36-S01 Device and gateway fleet · Open device | iomtenrolment | Rendered | Rendered | — |
| M36-S02 Device enrolment and mapping · Submit device enrolment | iomtenrolment | Rendered | Rendered | — |
| M36-S03 Patient device association · Confirm association | iomtenrolment | Rendered | Rendered | — |
| M36-S04 Device data review and quarantine · Release validated observation | iomtenrolment | Rendered | Rendered | — |
| M36-S05 Gateway diagnostics · Run authorized diagnostic | iomtenrolment | Rendered | Rendered | — |

## M37

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M37-S01 Notification inbox · Open notification | notificationcomposer | Permission denial | Permission denial | EN 403 capability_denied<br>FR 403 capability_denied |
| M37-S02 Notification detail and acknowledgement · Acknowledge responsibility | notificationcomposer | Permission denial | Permission denial | EN 403 capability_denied<br>FR 403 capability_denied |
| M37-S03 Communication template and routing · Submit routing change | notificationcomposer | Permission denial | Rendered | EN 403 capability_denied<br>Manual color-contrast |
| M37-S04 Delivery failures and escalation · Resolve delivery failure | notificationcomposer | Permission denial | Rendered | EN 403 capability_denied |

## M38

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M38-S01 Offline synchronization status · Inspect pending changes | offlineclerk | Rendered | Rendered | — |
| M38-S02 Pending changes queue · Open pending change | offlineclerk | Rendered | Rendered | — |
| M38-S03 Synchronization conflict review · Submit reviewed resolution | offlineclerk | Rendered | Rendered | — |
| M38-S04 Ownership transfer review · Authorize qualified transfer | offlineclerk | Rendered | Rendered | — |
| M38-S05 Reconciliation history · Inspect reconciled record | offlineclerk | Rendered | Rendered | — |

## M39

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M39-S01 Tenant and cell fleet · Open cell | fleetoperator | Rendered | Rendered | — |
| M39-S02 Tenant provisioning · Submit provisioning plan | fleetoperator | Rendered | Rendered | — |
| M39-S03 Cell qualification · Approve cell activation | fleetoperator | Rendered | Rendered | — |
| M39-S04 Fleet release rollout · Start approved staged release | fleetoperator | Rendered | Rendered | — |
| M39-S05 Cell migration and routing · Advance permitted migration step | fleetoperator | Rendered | Rendered | — |

## M40

| Screen and intended action | Persona | English | French | Additional observations |
| --- | --- | --- | --- | --- |
| M40-S01 Service health and capacity · Open incident investigation | reliabilityoperator | Service outage | Service outage | EN 503 reliability_unavailable<br>FR 503 reliability_unavailable<br>axe visit: outage |
| M40-S02 Incident workspace · Record incident action | reliabilityoperator | Service outage | Service outage | EN 503 reliability_unavailable<br>FR 503 reliability_unavailable<br>axe visit: outage |
| M40-S03 Backup catalogue and verification · Open backup set | reliabilityoperator | Service outage | Service outage | EN 503 reliability_unavailable<br>FR 503 reliability_unavailable<br>axe visit: outage |
| M40-S04 Recovery plan and execution · Advance verified recovery step | reliabilityoperator | Service outage | Rendered | EN 503 reliability_unavailable<br>axe visit: outage |
| M40-S05 Recovery validation and reopening · Authorize scoped reopening | reliabilityoperator | Service outage | Service outage | EN 503 reliability_unavailable<br>FR 503 reliability_unavailable<br>axe visit: outage |
| M40-S06 Operational telemetry explorer · Inspect failure trace | reliabilityoperator | Service outage | Service outage | EN 503 reliability_unavailable<br>FR 503 reliability_unavailable<br>axe visit: outage |
