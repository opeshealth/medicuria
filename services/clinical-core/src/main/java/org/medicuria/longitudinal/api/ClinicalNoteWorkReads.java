package org.medicuria.longitudinal.api;

/**
 * M05 public read for other modules: the signed-in clinician's own signed notes and recorded diagnoses in a period
 * ("My reports" totals). Runs on the caller's scoped connection. Binds: tenant, facility, actor, from, to.
 */
public final class ClinicalNoteWorkReads {
 private ClinicalNoteWorkReads(){}
 public static final String CONSULTATIONS_SIGNED="SELECT count(*) FROM note_signature_worklist_index WHERE tenant_id=? AND facility_id=? AND signer_id=? AND signed_at>=? AND signed_at<?";
 /** Open work of one person (a leaver): notes that wait for their signature or co-signature now. Binds: tenant, facility, actor. */
 public static final String NOTES_AWAITING_ACTOR="SELECT count(*) FROM note_signature_worklist_index WHERE tenant_id=? AND facility_id=? AND awaiting_actor=?";
 public static final String TOP_DIAGNOSES="SELECT code_system,code,count(*),max(display) FROM encounter_diagnoses WHERE tenant_id=? AND facility_id=? AND recorded_by=? AND recorded_at>=? AND recorded_at<? AND status<>'ENTERED_IN_ERROR' GROUP BY 1,2 ORDER BY 3 DESC,2 LIMIT 5";
}
