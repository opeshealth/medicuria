-- Loads hospital-operations references and lab LOINC candidates from the staged master catalogue
-- (schema medicuria_cm_ref_20261206) after V009. Insert-only, idempotent. Contains LOINC content:
-- LOINC is copyright Regenstrief Institute, Inc., available at no cost under http://loinc.org/license.
BEGIN;
INSERT INTO medicuria_content.national_operations_reference(ref_code,release_label,ref_kind,label_en,label_fr,category,source_label,organisation,detail,review_note,source_url)
SELECT 'OPS-'||substr(md5('FEE|'||snapshot_row_id),1,16),'CM-2026-12-06','FEE_LABEL',left(coalesce(label_en,source_label),500),left(label_fr,500),left(category,200),left(source_label,500),
  left(organisation,300),left(concat_ws(' · ',nullif(evidence_scope,''),nullif(source_unit_or_frequency,'')),1000),left(review_note,1000),left(source_url,500)
FROM medicuria_cm_ref_20261206.hospital_billing_reference WHERE coalesce(label_en,source_label) IS NOT NULL
UNION ALL
SELECT 'OPS-'||substr(md5('SVC|'||snapshot_row_id),1,16),'CM-2026-12-06','SERVICE',left(coalesce(service_en,source_label),500),left(service_fr,500),left(entry_kind,200),left(source_label,500),
  left(organisation,300),NULL,NULL,left(source_url,500)
FROM medicuria_cm_ref_20261206.hospital_services WHERE coalesce(service_en,source_label) IS NOT NULL
UNION ALL
SELECT 'OPS-'||substr(md5('TTL|'||snapshot_row_id),1,16),'CM-2026-12-06','STAFF_TITLE',left(coalesce(title_en,source_label),500),left(title_fr,500),left(title_kind,200),left(source_label,500),
  left(organisation,300),left(concat_ws(' · ',CASE WHEN nullif(citp_rev4_source_code,'') IS NOT NULL THEN 'ISCO-08 '||citp_rev4_source_code END,CASE WHEN nullif(mepc_group,'') IS NOT NULL THEN 'NCM '||mepc_group END),1000),NULL,left(source_url,500)
FROM medicuria_cm_ref_20261206.staff_titles WHERE coalesce(title_en,source_label) IS NOT NULL
UNION ALL
SELECT 'OPS-'||substr(md5('HKY|'||snapshot_row_id),1,16),'CM-2026-12-06','HISTORICAL_KEY',left(concat_ws(' — ',service_en,practitioner_en),500),left(concat_ws(' — ',service_fr,practitioner_fr),500),
  left(historical_letter_key,200),NULL,NULL,left(concat_ws(' · ',nullif(source_date,''),nullif(source_scope,'')),1000),left(current_applicability,1000),left(source_url,500)
FROM medicuria_cm_ref_20261206.historical_consultation_keys WHERE coalesce(service_en,practitioner_en) IS NOT NULL
ON CONFLICT (ref_code) DO NOTHING;

INSERT INTO medicuria_content.national_lab_loinc_candidate(candidate_id,lab_ref_code,loinc_code,loinc_version,loinc_display_en,mapping_scope,example_units,selection_criteria,mapping_status,loinc_url)
SELECT 'LC-'||c.snapshot_row_id,r.ref_code,c.candidate_loinc_code,c.loinc_version,left(c.loinc_display_en,500),left(c.mapping_scope,60),left(c.loinc_example_ucum_units,120),
  left(c.selection_criteria,1000),c.mapping_status,left(c.loinc_url,300)
FROM medicuria_cm_ref_20261206.loinc_candidates c
JOIN LATERAL (SELECT ref_code FROM medicuria_content.national_lab_reference x WHERE c.source_record_id = ANY(x.source_record_ids) ORDER BY ref_code LIMIT 1) r ON true
ON CONFLICT (candidate_id) DO NOTHING;
COMMIT;
