package org.medicuria.portal;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Who may see a patient's record in the portal, from what the portal itself holds: the patient, through the account staff verified and activated for
 * them; a relative, only while the patient's own newest FAMILY_SHARING answer is "yes". No answer counts as no, and a withdrawal ends the access with
 * the next request, because nothing is remembered between requests. The grant itself, its scope and its end date are checked by the caller.
 * Runs inside the caller's transaction, so row-level security limits it to the caller's hospital.
 */
final class RecordedConsent implements PatientPorts.ConsentPort {
 private final JdbcTemplate jdbc;
 RecordedConsent(JdbcTemplate jdbc){this.jdbc=jdbc;}
 @Override public boolean permits(UUID cell,UUID facility,UUID subject,UUID actingAccount,String scope){
  Long own=jdbc.queryForObject("SELECT count(*) FROM medicuria_portal.accounts WHERE cell_id=? AND facility_id=? AND id=? AND subject_ref=? "+
   "AND status='ACTIVE' AND verified_by IS NOT NULL AND activated_by IS NOT NULL",Long.class,cell,facility,actingAccount,subject);
  if(own!=null&&own==1)return true;
  var newest=jdbc.queryForList("SELECT given FROM medicuria_portal.consent_choices WHERE cell_id=? AND facility_id=? AND subject_ref=? "+
   "AND consent_code='FAMILY_SHARING' ORDER BY created_at DESC,id DESC LIMIT 1",Boolean.class,cell,facility,subject);
  return !newest.isEmpty()&&Boolean.TRUE.equals(newest.getFirst());
 }
}
