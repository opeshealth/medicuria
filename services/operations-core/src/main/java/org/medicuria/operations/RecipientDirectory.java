package org.medicuria.operations;

import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * M37 authorized-recipient resolution for EXTERNAL channels. A notification may leave the building only for a
 * recipient that this directory positively authorizes; every other outcome refuses (fail closed).
 * Reference grammar: {@code staff:<actor-uuid>} (current hospital workforce roster) or {@code patient:<contact-ref>}
 * (M01 patient contact reference, resolved by {@link PatientContactResolver}). Anything else is unresolved.
 * Called inside the scoped (RLS) transaction. It never returns, logs or stores a contact address.
 */
public interface RecipientDirectory {
 /** @return empty when authorized, otherwise the stable refusal code. */
 Optional<String> refusal(OperationWorkflow.Actor scope,String recipientRef,String channel);

 /** M01 patient contact seam. No M01 contact contract is wired yet, so the default denies everything. */
 interface PatientContactResolver {
  /** True only when M01 confirms the contact reference belongs to this cell/facility and the channel is reachable. */
  boolean isReachable(OperationWorkflow.Actor scope,String contactRef,String channel);
  PatientContactResolver FAIL_CLOSED=(s,r,c)->false;
 }

 RecipientDirectory FAIL_CLOSED=(s,r,c)->Optional.of("recipient_unresolved");

 final class Scoped implements RecipientDirectory {
  private final JdbcTemplate jdbc;private final PatientContactResolver patients;
  public Scoped(JdbcTemplate jdbc,PatientContactResolver patients){this.jdbc=jdbc;this.patients=patients;}
  /** Empty when this person may be contacted on the channel, else the reason they may not. An error while asking counts as a refusal. */
  public Optional<String> refusal(OperationWorkflow.Actor s,String ref,String channel){
   if(ref==null||ref.length()>160)return Optional.of("recipient_unresolved");
   if(ref.startsWith("staff:")){
    UUID id;try{id=UUID.fromString(ref.substring(6));}catch(IllegalArgumentException e){return Optional.of("recipient_unresolved");}
    // Rostered = current, active grant row in THIS cell/facility that has not expired (the shift window is not required to be notified).
    Boolean ok=jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=? "+
     "AND actor_id=? AND active AND valid_until>clock_timestamp())",Boolean.class,s.cell(),s.facility(),id);
    return Boolean.TRUE.equals(ok)?Optional.empty():Optional.of("recipient_not_rostered");
   }
   if(ref.startsWith("patient:")&&ref.length()>8){
    boolean ok;try{ok=patients.isReachable(s,ref.substring(8),channel);}catch(RuntimeException e){ok=false;}
    return ok?Optional.empty():Optional.of("patient_contact_unavailable");
   }
   return Optional.of("recipient_unresolved");
  }
 }
}
