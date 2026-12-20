# Synthetic personas by module

Generated from `init/personas.catalog` by `e2e/persona-table.cjs`. SYNTHETIC identities only; no real staff, patient or clinical value.
The first persona listed for each module is the one `tests/e2e_every_screen.cjs` signs in as. Modules M07-M15, M17-M20 and M36 are dark gated builds (Issue #71); their personas exist so the gate refusal is observed, not bypassed.
M24 and M26 need governed values and stay off without them. "existing" personas take their grants from `init/secrets.sh`.
Every staff account (not patient portal accounts) also holds the HR audience self-service grants staff:self_profile, m24:self_gate_scan, m24:self_workday_read from `init/staff-self-profile.sh`: own record only, no approve or manage permission.

| Module | Persona | Role | Audience | Permissions |
|---|---|---|---|---|
| M01 | `registrar` | registration clerk | existing | see init/secrets.sh |
| M01 | `identityadmin` | M01 identity administrator | existing | see init/secrets.sh |
| M02 | `scheduler` | scheduler | existing | see init/secrets.sh |
| M02 | `waitlistcoordinator` | M02 waitlist coordinator | scheduling | m02:read, m02:read_patient, m02:waitlist, m02:waitlist_accept, m02:offer, m02:cancel, m02:no_show, m02:remind, m02:fulfil |
| M02 | `schedulingsupervisor` | M02 scheduling supervisor | scheduling | m02:read, m02:slot_block, m02:override_request, m02:link |
| M03 | `triagenurse` | triage nurse | existing | see init/secrets.sh |
| M03 | `queuedisplay` | waiting-room display (called numbers and doors, no names) | clinical | clinical roster grant in init/secrets.sh (no patient scope): consultation:display, facility:view |
| M04 | `wardclerk` | ward clerk | existing | see init/secrets.sh |
| M04 | `wardmanager` | ward manager | existing | see init/secrets.sh |
| M04 | `admissionapprover` | admission approver | existing | see init/secrets.sh |
| M05 | `clinician` | clinician | existing | see init/secrets.sh |
| M05 | `credentialrecorder` | M05 credentialing clerk | existing | see init/secrets.sh |
| M05 | `credentialverifier` | M05 credentialing officer | existing | see init/secrets.sh |
| M06 | `clinician` | clinician | existing | see init/secrets.sh |
| M07 | `allergyrecorder` | M07 allergy recorder | existing | see init/secrets.sh |
| M07 | `allergychecker` | M07 reconciliation checker | existing | see init/secrets.sh |
| M08 | `prescriber` | M08 prescriber | existing | see init/secrets.sh |
| M08 | `medauthorizer` | M08 order authorizer | existing | see init/secrets.sh |
| M08 | `medconfigmaker` | M08 M09 configuration maker | existing | see init/secrets.sh |
| M08 | `medconfigchecker` | M08 M09 configuration checker | existing | see init/secrets.sh |
| M09 | `marnurse` | M09 administering nurse | existing | see init/secrets.sh |
| M09 | `marwitness` | M09 dose witness | existing | see init/secrets.sh |
| M10 | `nurseplanner` | M10 nurse planner | existing | see init/secrets.sh |
| M10 | `nursechecker` | M10 nursing checker | existing | see init/secrets.sh |
| M10 | `wardnurse` | ward nurse | existing | see init/secrets.sh |
| M11 | `labordering` | M11 ordering clinician | existing | see init/secrets.sh |
| M11 | `labtech` | M11 laboratory technician | existing | see init/secrets.sh |
| M11 | `labverifier` | M11 result verifier | existing | see init/secrets.sh |
| M11 | `labtechbench` | M11 bench technician without facility access | existing | see init/secrets.sh |
| M11 | `labreceiver` | M11 second laboratory technician (specimen receipt) | clinical | none (session only) |
| M11 | `labconfigmaker` | M11 configuration maker | existing | see init/secrets.sh |
| M11 | `labconfigchecker` | M11 configuration checker | existing | see init/secrets.sh |
| M12 | `imagingorder` | M12 ordering clinician | existing | see init/secrets.sh |
| M12 | `imagingtech` | M12 radiographer | existing | see init/secrets.sh |
| M12 | `imagingreporter` | M12 reporting radiologist | existing | see init/secrets.sh |
| M12 | `imagingverifier` | M12 report verifier | existing | see init/secrets.sh |
| M12 | `imagingconfigmaker` | M12 configuration maker | existing | see init/secrets.sh |
| M12 | `imagingconfigchecker` | M12 configuration checker | existing | see init/secrets.sh |
| M13 | `pharmtech` | M13 pharmacy technician | existing | see init/secrets.sh |
| M13 | `pharmacist` | M13 pharmacist | existing | see init/secrets.sh |
| M13 | `pharmacistdenied` | M13 pharmacist without clinical facility access | existing | see init/secrets.sh |
| M13 | `pharmacychecker` | M13 stock and configuration checker | existing | see init/secrets.sh |
| M14 | `theatrebooker` | M14 theatre booking clerk | operations | m14:read, m14:book, m14:schedule, m14:cancel |
| M14 | `surgeon` | M14 surgeon | existing | m14:read, m14:book, m14:schedule, m14:checklist, m14:readiness, m14:perform, m14:handover, m14:cancel, m14:sign |
| M14 | `anaesthetist` | M14 anaesthetist | operations | m14:read, m14:anaesthesia, m14:intraop, m14:recovery, m14:handover |
| M14 | `theatrenurse` | M14 theatre nurse | operations | m14:read, m14:readiness, m14:checklist, m14:intraop, m14:handover |
| M14 | `wardreceiver` | M14 receiving ward nurse | operations | m14:receive |
| M14 | `theatreconfigmaker` | M14 configuration maker | operations | m14:read, m14:configure |
| M14 | `theatreconfigchecker` | M14 configuration checker | operations | m14:read, m14:configure_approve |
| M14 | `theatreemergencyapprover` | M14 emergency approver | operations | m14:read, m14:emergency_approve |
| M15 | `bloodtech` | M15 blood bank technician | operations | m15:read, m15:intake, m15:reserve, m15:issue, m15:return, m15:custody_receive, m15:discard |
| M15 | `bloodscreenreviewer` | M15 screening and return reviewer | operations | m15:read, m15:screen_review, m15:return_review, m15:audit |
| M15 | `transfusionnurse` | M15 transfusion nurse | operations | m15:read, m15:administer, m15:bedside_verify, m15:monitor |
| M15 | `transfusionphysician` | M15 reaction reviewer | operations | m15:read, m15:reaction_review |
| M16 | `referralclerk` | M16 referral clerk | referrals | m16:read, m16:create, m16:send, m16:withdraw, m16:cancel, m16:link |
| M16 | `referralauthorizer` | M16 referral authorizer | referrals | m16:read, m16:authorize, m16:escalate, m16:transfer |
| M16 | `receivingclinician` | M16 receiving clinician | referrals | m16:read, m16:receiving_review, m16:attend, m16:close, m16:escalation_ack |
| M16 | `referralevidencerequester` | M16 referral evidence requester | referrals | m16:read, m16:evidence_request, m16:evidence_configure |
| M16 | `referralevidenceissuer` | M16 referral evidence issuer | referrals | m16:read, m16:evidence_issue, m16:evidence_configure |
| M17 | `specialtyclinician` | M17 specialty clinician | existing | m17:read, m17:enrol, m17:assess, m17:advance, m17:followup, m17:link, m17:cancel, m17:close |
| M17 | `specialtyconfigmaker` | M17 configuration maker | specialty | m17:read, m17:configure |
| M17 | `specialtyconfigchecker` | M17 configuration checker | specialty | m17:read, m17:approve_config |
| M18 | `portalsupport` | M18 portal support officer | portal | m18:read, m18:account_invite, m18:account_manage, m18:proxy_create, m18:appointment_decide, m18:correction_open, m18:message_reply, m18:access_evaluate, m18:release_request, m18:release_withdraw |
| M18 | `portalverifier` | M18 identity and release verifier | portal | m18:read, m18:account_verify, m18:account_activate, m18:proxy_verify, m18:proxy_activate, m18:proxy_revoke, m18:release_approve, m18:correction_resolve, m18:portal_settings_approve |
| M18 | `portaladmin` | M18 portal configuration admin | portal | m18:read, m18:config_manage, m18:portal_settings, m18:installer_record |
| M18 | `portalactivator` | M18 account activator (third person) | portal | m18:read, m18:account_activate |
| M19 | `cashier` | M19 cashier | existing | m19:read, m19:capture, m19:invoice, m19:issue, m19:post, m19:cashier, m19:print, m19:dispute, m19:refund_request, m19:reverse_charge, m19:config, m19:coverage_request |
| M19 | `billingsupervisor` | M19 billing supervisor | operations | m19:read, m19:shift_approve, m19:discount_approve, m19:refund_approve, m19:reverse_charge, m19:dispute_resolve, m19:coverage_approve, m19:payment_verify |
| M19 | `billingconfigmaker` | M19 configuration maker | operations | m19:read, m19:config |
| M19 | `billingconfigchecker` | M19 configuration checker | operations | m19:read, m19:config_approve |
| M20 | `insuranceclerk` | M20 insurance clerk | insurance | m20:read, m20:coverage, m20:eligibility, m20:auth_request, m20:claim_prepare, m20:claim_validate, m20:claim_submit, m20:appeal, m20:cancel |
| M20 | `claimsadjudicator` | M20 claims adjudicator | insurance | m20:read, m20:adjudicate, m20:settle, m20:appeal_record |
| M20 | `adjudicationchecker` | M20 adjudication checker | insurance | m20:read, m20:adjudicate_confirm |
| M20 | `payeradmin` | M20 payer configuration maker | insurance | m20:read, m20:configure |
| M20 | `payeractivator` | M20 payer activation checker | insurance | m20:read, m20:payer_activate |
| M21 | `procurement` | procurement officer | existing | see init/secrets.sh |
| M21 | `procurementapprover` | M21 procurement approver | existing | m21:read, m21:approve, m21:match |
| M21 | `buyer` | M21 buyer | operations | m21:read, m21:order, m21:receive, m21:match |
| M21 | `supplierqualifier` | M21 supplier qualifier | operations | m21:read, m21:qualify, m21:configure |
| M22 | `storekeeper` | M22 storekeeper | existing | m22:read, m22:receive, m22:issue, m22:transfer, m22:count |
| M22 | `storessupervisor` | M22 stores supervisor | operations | m22:read, m22:approve, m22:release, m22:configure |
| M23 | `biomedtech` | M23 biomedical technician | operations | m23:read, m23:create, m23:maintenance, m23:pm_record, m23:pm_complete, m23:calibrate, m23:commission, m23:return, m23:pm_link |
| M23 | `assetmanager` | M23 asset manager | operations | m23:read, m23:activate, m23:retire, m23:hold_place, m23:hold_release, m23:pm_propose, m23:configure |
| M23 | `maintenanceapprover` | M23 maintenance approver | operations | m23:read, m23:pm_approve, m23:pm_plan_run, m23:audit_read |
| M24 | `hrofficer` | M24 HR officer | existing | m24:staff_read, m24:staff_manage, m24:contract_manage, m24:roster_read, m24:roster_manage, m24:leave_read, m24:leave_request |
| M24 | `hrapprover` | M24 HR approver | existing | m24:staff_read, m24:staff_approve, m24:contract_approve, m24:roster_read, m24:roster_review, m24:leave_read, m24:leave_decide |
| M24 | `rosterplanner` | M24 roster planner | hr | m24:roster_read, m24:roster_manage, m24:shift_authority_read, m24:attendance_capture |
| M24 | `rosterreviewer` | M24 roster reviewer | hr | m24:roster_read, m24:roster_review |
| M24 | `hrrulesmaker` | M24 labour rules maker | hr | m24:staff_read, m24:rules_manage |
| M24 | `hrruleschecker` | M24 labour rules checker | hr | m24:staff_read, m24:rules_approve |
| M24 | `payrollofficer` | M24 payroll officer | hr | m24:payroll_read, m24:comp_read, m24:payroll_prepare, m24:payment_instruct, m24:reconcile |
| M24 | `payrollapprover` | M24 payroll approver | hr | m24:payroll_read, m24:comp_read, m24:payroll_approve, m24:payment_confirm |
| M25 | `dispatcher` | M25 transport dispatcher | existing | m25:read, m25:create, m25:assign |
| M25 | `transportcrew` | M25 transport crew member | operations | m25:read, m25:respond, m25:arrive, m25:handover, m25:complete, m25:telemetry |
| M25 | `transportsupervisor` | M25 transport supervisor | operations | m25:read, m25:resolve, m25:configure |
| M26 | `dietician` | M26 dietician | nutrition | m26:order_read, m26:worklist_read, m26:order_prescribe, m26:order_amend, m26:order_cancel, m26:plan_manage, m26:subst_decide |
| M26 | `nutritionapprover` | M26 nutrition approver | nutrition | m26:order_read, m26:worklist_read, m26:order_approve, m26:order_revoke, m26:plan_release, m26:dispatch_approve, m26:incident_resolve, m26:order_expire |
| M26 | `kitchenstaff` | M26 kitchen staff | nutrition | m26:worklist_read, m26:prep_record, m26:delivery_read, m26:subst_propose, m26:incident_escalate |
| M26 | `deliveryporter` | M26 meal delivery porter | nutrition | m26:delivery_read, m26:delivery_record, m26:ack_record |
| M27 | `mortuaryattendant` | M27 mortuary attendant | operations | m27:read, m27:intake, m27:identify, m27:store, m27:transfer |
| M27 | `mortuaryreviewer` | M27 mortuary reviewer | existing | m27:read, m27:review |
| M27 | `mortuaryhandover` | M27 handover officer | existing | m27:read, m27:handover |
| M27 | `custodyreceiver` | M27 custody receiver and witness | operations | m27:read, m27:custody_receive |
| M27 | `mortalityreference` | M27 mortality reference officer | operations | m27:read, m27:mortality_reference |
| M27 | `mortuaryevidencerequester` | M27 mortuary evidence requester | operations | m27:read, m27:evidence_request, m27:evidence_configure |
| M27 | `mortuaryevidenceissuer` | M27 mortuary evidence issuer | operations | m27:read, m27:evidence_issue, m27:evidence_configure |
| M28 | `analyticsviewer` | M28 report viewer | analytics | m28:read_operations, m28:read_financial, m28:report_read, m28:report_run, m28:export_request |
| M28 | `analyticsengineer` | M28 analytics engineer (maker) | analytics | m28:read_operations, m28:report_read, m28:source_manage, m28:metric_manage, m28:report_manage, m28:schedule_manage, m28:quarantine_manage, m28:policy_manage |
| M28 | `analyticschecker` | M28 analytics checker | analytics | m28:read_operations, m28:report_read, m28:source_verify, m28:metric_approve, m28:report_approve, m28:policy_approve, m28:export_approve, m28:export_download |
| M29 | `orgeditor` | M29 hierarchy editor | operations | m29:read, m29:create, m29:supersede, m29:settings_manage; clinical roster grant in init/secrets.sh (no patient scope): consultation:manage, triage:read, facility:view |
| M29 | `orgreviewer` | M29 hierarchy reviewer | operations | m29:read, m29:review, m29:publish, m29:rollback |
| M30 | `contentauthor` | M30 content author | content | m30:stocklist_manage, m30:package_read, m30:package_author, m30:package_validate, m30:formulary_read, m30:formulary_edit, m30:mapping_propose, m30:terminology_read, m30:terminology_import, m30:activation_read, m30:governance_read, m30:governance_submit |
| M30 | `contentclinicalreviewer` | M30 clinical reviewer | content | m30:package_read, m30:terminology_read, m30:review_clinical, m30:formulary_read, m30:formulary_approve, m30:mapping_approve, m30:approval_revoke, m30:governance_read |
| M30 | `contentpolicyreviewer` | M30 policy reviewer | content | m30:package_read, m30:terminology_read, m30:review_policy, m30:activation_manage, m30:activation_read, m30:package_retire, m30:rollback |
| M31 | `docauthor` | M31 template author | operations | m31:read, m31:create, m31:amend, m31:retire, m31:print, m31:sign |
| M31 | `docapprover` | M31 template approver | operations | m31:read, m31:approve, m31:publish |
| M32 | `privacyintake` | M32 privacy intake officer | privacy | m32:read, m32:case_create, m32:disclosure_request, m32:erasure_request, m32:disclosure_account, m32:hold_manage, m32:retention_manage |
| M32 | `privacyreviewer` | M32 privacy reviewer | privacy | m32:read, m32:case_review, m32:disclosure_review, m32:erasure_review, m32:erasure_fulfil, m32:retention_review |
| M32 | `directivemaker` | M32 directive maker | existing | see init/secrets.sh |
| M32 | `directivechecker` | M32 directive checker | existing | see init/secrets.sh |
| M32 | `directiveactivator` | M32 directive activator | existing | see init/secrets.sh |
| M32 | `privacyevidencerequester` | M32 privacy evidence requester | privacy | m32:read, m32:evidence_request, m32:evidence_configure |
| M32 | `privacyevidenceissuer` | M32 privacy evidence issuer | privacy | m32:read, m32:evidence_issue, m32:evidence_configure |
| M33 | `identityreviewer` | M33 identity and grant reviewer | clinical | none (session only) |
| M34 | `auditclerk` | M34 audit search clerk | audit | m34:read, m34:search, m34:timeline, m34:manifest_read, m34:hold_read, m34:export_request, m34:retention_request, m34:hold_place |
| M34 | `auditreviewer` | M34 audit reviewer | audit | m34:read, m34:search, m34:hold_read, m34:export_review, m34:retention_review, m34:hold_rescind |
| M35 | `integrationengineer` | M35 integration engineer | integration | m35:read, m35:partner_create, m35:api_create, m35:event_type_create, m35:mapping_create, m35:mapping_validate, m35:replay_request, m35:app_request, m35:dead_letter_resolve |
| M35 | `integrationapprover` | M35 integration approver | integration | m35:read, m35:partner_verify, m35:partner_enable, m35:partner_suspend, m35:api_publish, m35:event_type_activate, m35:mapping_approve, m35:app_review, m35:replay_review, m35:message_review, m35:configure |
| M35 | `integrationoperator` | M35 replay operator | integration | m35:read, m35:replay_dispatch |
| M36 | `iomtenrolment` | M36 device enrolment officer | operations | m36:read, m36:enrol, m36:associate, m36:lifecycle, m36:diagnose, m36:map_propose, m36:model_propose, m36:policy_propose |
| M36 | `iomtreviewer` | M36 device reviewer | operations | m36:read, m36:review, m36:verify, m36:map_decide, m36:model_decide, m36:policy_decide, m36:activate, m36:audit |
| M37 | `notificationcomposer` | M37 notification composer | operations | m37:read, m37:create, m37:publish, m37:retry, m37:redrive, m37:escalate |
| M37 | `notificationapprover` | M37 notification approver | operations | m37:read, m37:approve, m37:activate |
| M37 | `notificationrecipient` | M37 notification recipient | operations | m37:read, m37:acknowledge, m37:receipt |
| M37 | `routeproposer` | M37 role route proposer | operations | m37:read, m37:deliver, m37:approve |
| M37 | `routeactivator` | M37 role route activator | operations | m37:read, m37:deliver, m37:activate |
| M38 | `offlineclerk` | M38 offline clerk | offline | m38:sync_read, m38:sync_submit, m38:history_read, m38:conflict_resolve, m38:device_manage |
| M38 | `offlinesupervisor` | M38 transfer supervisor | offline | m38:sync_read, m38:history_read, m38:contract_manage, m38:transfer_propose, m38:transfer_operate, m38:domain_confirm |
| PROGRAMMES | `programmesmaker` | programmes exchange maker | programmes | programmes:connection:read, programmes:policy:read, programmes:mapping:read, programmes:outbox:read, programmes:exceptions:read, programmes:inbox:read, programmes:reconciliation:read, programmes:identity:read, programmes:connection:command, programmes:policy:command, programmes:mapping:command, programmes:exceptions:command, programmes:reconciliation:command, programmes:identity:command, programmes:settings:manage, programmes:surveillance:read, programmes:surveillance:command, programmes:surveillance:signal |
| PROGRAMMES | `programmeschecker` | programmes exchange checker | programmes | programmes:connection:read, programmes:policy:read, programmes:mapping:read, programmes:outbox:read, programmes:exceptions:read, programmes:inbox:read, programmes:reconciliation:read, programmes:identity:read, programmes:connection:approve, programmes:policy:approve, programmes:mapping:approve, programmes:exceptions:approve, programmes:reconciliation:approve, programmes:identity:approve, programmes:surveillance:read, programmes:surveillance:approve |
| PROGRAMMES | `programmesowner` | programmes feedback owner | programmes | programmes:inbox:read, programmes:inbox:surveillance, programmes:inbox:billing, programmes:inbox:policy, programmes:outbox:read |
| PROGRAMMES | `coveragemaker` | coverage desk officer | programmes | programmes:coverage:read, programmes:coverage:command, programmes:identity:read, programmes:inbox:read |
| PROGRAMMES | `coveragechecker` | coverage reviewer | programmes | programmes:coverage:read, programmes:coverage:approve, programmes:inbox:read |
| PROGRAMMES | `financemaker` | hospital finance officer | programmes | programmes:finance:read, programmes:finance:command, programmes:outbox:read, programmes:inbox:read |
| PROGRAMMES | `financechecker` | hospital finance approver | programmes | programmes:finance:read, programmes:finance:approve, programmes:outbox:read, programmes:inbox:read |
| PROGRAMMES | `surveillancemaker` | disease surveillance officer | programmes | programmes:surveillance:read, programmes:surveillance:command, programmes:surveillance:signal, programmes:inbox:read |
| PROGRAMMES | `surveillancechecker` | disease surveillance reviewer | programmes | programmes:surveillance:read, programmes:surveillance:approve, programmes:inbox:read |
| M38 | `offlinechecker` | M38 contract and transfer checker | offline | m38:sync_read, m38:contract_approve, m38:transfer_approve, m38:head_publish |
| M39 | `fleetoperator` | M39 fleet operator | fleet | m39:fleet_read, m39:route_read, m39:cell_operate, m39:route_manage, m39:config_manage, m39:release_manage, m39:rollout_operate, m39:tenant_request, m39:migration_plan, m39:migration_operate, m39:qualify_record, m39:health_report |
| M39 | `fleetapprover` | M39 fleet approver | fleet | m39:fleet_read, m39:route_read, m39:config_approve, m39:release_approve, m39:tenant_approve, m39:migration_approve, m39:qualify_complete |
| M40 | `reliabilityoperator` | M40 reliability operator | reliability | m40:health_read, m40:telemetry_read, m40:backup_read, m40:backup_record, m40:recovery_read, m40:recovery_plan, m40:recovery_operate, m40:recovery_validate, m40:incident_manage, m40:policy_manage, m40:service_manage, m40:posture_evaluate, m40:backup_create, m40:restore_request |
| M40 | `reliabilityapprover` | M40 reliability approver | reliability | m40:health_read, m40:telemetry_read, m40:backup_read, m40:backup_verify, m40:recovery_read, m40:recovery_authorize, m40:incident_verify, m40:reopen_approve, m40:policy_approve, m40:restore_approve |
| SHARED | `registrar` | registration clerk | existing | see init/secrets.sh |
| M28 | `hospitaldirector` | hospital director (facility aggregates only) | analytics | m28:read_operations, m28:read_financial, m28:read_clinical, m28:report_read, m28:report_run, m28:stat_read |
| M28 | `statsubmitter` | statistics report submitter | analytics | m28:report_read, m28:stat_read, m28:stat_submit, m28:stat_reopen, m28:stat_template_manage |
| M24 | `gateattendant` | gate attendance clerk | hr | m24:roster_read, m24:attendance_capture, m24:gate_record, m24:visitor_issue, m24:visitor_read, m24:visitor_block; clinical roster grant in init/secrets.sh (no patient scope): consultation:arrival, facility:view |
| M32 | `privacyclerk` | M32 consent clerk | existing | see init/secrets.sh |
| M28 | `reportdesigner` | M28 report designer | existing | see init/secrets.sh |
| M38 | `contractauthor` | M38 contract author | existing | see init/secrets.sh |
| SHARED | `evidencerequester` | evidence requester | existing | see init/secrets.sh |
| SHARED | `evidenceissuer` | evidence issuer | existing | see init/secrets.sh |
| M14 | `surgeryconfig` | M14 configuration approver | existing | see init/secrets.sh |
| M15 | `bloodbanktech` | M15 blood bank technician | existing | see init/secrets.sh |
| M15 | `bloodbankreview` | M15 blood bank reviewer | existing | see init/secrets.sh |
| M19 | `billingapprover` | M19 billing approver | existing | see init/secrets.sh |
| M36 | `devicetech` | M36 device technician | existing | see init/secrets.sh |
| M36 | `deviceapprover` | M36 device approver | existing | see init/secrets.sh |
| M20 | `claimsofficer` | M20 claims officer | existing | see init/secrets.sh |
| M20 | `claimsreviewer` | M20 adjudication reviewer | existing | see init/secrets.sh |
| M17 | `specialtyconfig` | M17 configuration approver | existing | see init/secrets.sh |
| SHARED | `billing` | billing officer | existing | see init/secrets.sh |
| SHARED | `hrmanager` | HR manager | existing | see init/secrets.sh |
| SHARED | `facilities` | facilities technician | existing | see init/secrets.sh |
| SHARED | `driver` | transport driver | existing | see init/secrets.sh |
| SHARED | `dietitian` | dietitian | existing | see init/secrets.sh |
| SHARED | `mortuary` | mortuary attendant | existing | see init/secrets.sh |
| SHARED | `itadmin` | platform administrator | existing | see init/secrets.sh |
| SHARED | `auditor` | auditor | existing | see init/secrets.sh |
| SHARED | `patient` | patient | existing | see init/secrets.sh |
| M38 | `offlineoperator` | M38 mobile device operator | existing | see init/secrets.sh |
| M38 | `deviceverifier` | M38 independent device verifier | existing | see init/secrets.sh |
| SHARED | `portalpatient` | patient (mobile portal) | existing | see init/secrets.sh |
| M21 | `procurementbuyer` | M21 buyer and goods receiver | existing | see init/secrets.sh |
| M22 | `storesclerk` | M22 stores clerk | existing | see init/secrets.sh |
| M22 | `storesapprover` | M22 stores approver | existing | see init/secrets.sh |
| M23 | `assetofficer` | M23 asset officer | existing | see init/secrets.sh |
| M23 | `assetapprover` | M23 commissioning and retirement approver | existing | see init/secrets.sh |
| M27 | `mortuaryintake` | M27 mortuary intake officer | existing | see init/secrets.sh |
| M27 | `mortuaryauthorizer` | M27 release authorizer | existing | see init/secrets.sh |
| M27 | `mortuarycustody` | M27 custody receiver and witness | existing | see init/secrets.sh |
| M26 | `dietplanner` | M26 diet planner | existing | see init/secrets.sh |
| M26 | `dietchecker` | M26 diet order checker | existing | see init/secrets.sh |
| M26 | `kitchen` | M26 kitchen and delivery | existing | see init/secrets.sh |
| M22 | `storesrequester` | M22 department stock requester | operations | m22:read, m22:create |
| M24 | `occhealth` | M24 occupational health officer | hr | m24:staff_read, m24:leave_read |
| M24 | `payrollaccountant` | M24 payroll accountant | hr | m24:payroll_read, m24:comp_read, m24:reconcile |
| M24 | `payrolldirector` | M24 hospital director (payroll second signature) | hr | m24:payroll_read, m24:comp_read, m24:payroll_approve |
| M24 | `payrollhrmanager` | M24 HR manager (payroll view) | hr | m24:payroll_read, m24:comp_read, m24:staff_read |
| M24 | `payrollstaff` | M24 staff member (own pay and leave) | hr | m24:leave_read, m24:leave_request |
| M28 | `actingdirector` | M28 acting director (facility aggregates only) | analytics | m28:read_operations, m28:read_financial, m28:read_clinical, m28:report_read, m28:report_run, m28:stat_read |
| M28 | `deputydirector` | M28 deputy director (second signature) | analytics | m28:read_operations, m28:read_financial, m28:report_read, m28:report_approve |
| PROGRAMMES | `programmelead` | programme lead | programmes | programmes:inbox:read, programmes:outbox:read, programmes:surveillance:read |
| PROGRAMMES | `communityagent` | community health agent | programmes | programmes:surveillance:read, programmes:surveillance:signal |
| PROGRAMMES | `programmesclinician` | programme clinician (drawing 19, owner 18 Dec: Doctor and Specialist doctor jobs) | programmes | programmes:surveillance:read, programmes:surveillance:signal, programmes:coverage:read, programmes:inbox:read |
| M18 | `portalstaffphone` | M18 staff member (phone app) | operations | m37:read, m37:acknowledge, m37:receipt |
| M18 | `selfcheckin` | M18 self check-in kiosk and public screens (no names) | clinical | none (session only) |
| M10 | `midwife` | midwife | clinical | none (session only) |
| M14 | `recoverynurse` | M14 recovery nurse | operations | m14:read, m14:handover |
| M14 | `sterilisationtech` | M14 sterilisation technician | operations | m14:read, m14:readiness |
| M12 | `imagingreception` | M12 imaging reception clerk | scheduling | m02:read |
| M37 | `staffselfservice` | M37 staff self-service | operations | m37:read, m37:acknowledge, m37:receipt |

This file is generated: do not edit it by hand, `e2e/persona-table.cjs --check` fails when it differs. Change `init/personas.catalog` (or the roster grant in `init/secrets.sh`) and run the script again. Hand-written notes on what a group of personas may do are in [PERSONAS-NOTES.md](PERSONAS-NOTES.md).
