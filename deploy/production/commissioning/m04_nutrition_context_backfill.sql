-- One-time, re-runnable. Apply as the schema/table owner or a DBA (a role subject to row security would see no rows) after clinical V450.
-- Appends a context event for every CURRENT bed stay that has none yet, so patients admitted before V450 reach M26 through the normal delivery worker.
-- Idempotent: a stay that already has an event is skipped. It writes only to the clinical projection, never to the nutrition database.
INSERT INTO public.m04_nutrition_context_events(tenant_id, facility_id, patient_id, reason, assignment_id, patient_label, ward_code, bed_code, admitted)
SELECT x.tenant_id, x.facility_id, x.patient_id, 'BACKFILL', x.assignment_id,
       COALESCE(NULLIF(left(btrim(d.legal_name),120),''), 'Patient '||left(x.patient_id::text,8)), w.ward_code, b.bed_code, true
  FROM public.bed_assignments x
  JOIN public.ward_beds b ON b.tenant_id=x.tenant_id AND b.facility_id=x.facility_id AND b.bed_id=x.bed_id
  JOIN public.ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id
  LEFT JOIN LATERAL (SELECT legal_name FROM public.patient_registration_demographics d
                      WHERE d.tenant_id=x.tenant_id AND d.patient_id=x.patient_id ORDER BY d.recorded_at DESC LIMIT 1) d ON true
 WHERE x.released_at IS NULL
   AND NOT EXISTS (SELECT FROM public.m04_nutrition_context_events e
                    WHERE e.tenant_id=x.tenant_id AND e.facility_id=x.facility_id AND e.assignment_id=x.assignment_id);

-- The diet already written on a current stay (V1320): one event where the newest one of the stay does not carry it. A second run adds nothing.
INSERT INTO public.m04_nutrition_context_events(tenant_id, facility_id, patient_id, reason, assignment_id, patient_label, ward_code, bed_code, admitted, ward_diet, ward_diet_at)
SELECT e.tenant_id, e.facility_id, e.patient_id, 'WARD_DIET', e.assignment_id, e.patient_label, e.ward_code, e.bed_code, true, btrim(s.diet), s.recorded_at
  FROM public.bed_assignments x
  JOIN LATERAL (SELECT * FROM public.m04_nutrition_context_events n WHERE n.tenant_id=x.tenant_id AND n.facility_id=x.facility_id AND n.patient_id=x.patient_id
                 ORDER BY n.context_version DESC LIMIT 1) e ON e.assignment_id=x.assignment_id AND e.admitted
  JOIN LATERAL (SELECT d.diet, d.recorded_at FROM public.adt_stay_details d WHERE d.tenant_id=x.tenant_id AND d.facility_id=x.facility_id
                 AND d.encounter_id=x.encounter_id AND d.patient_id=x.patient_id ORDER BY d.revision DESC LIMIT 1) s ON btrim(s.diet)<>''
 WHERE x.released_at IS NULL AND e.ward_diet IS DISTINCT FROM btrim(s.diet);
