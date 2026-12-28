package org.medicuria.longitudinal.api;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.UUID;
import org.medicuria.security.TrustedAccessContext;

/**
 * The visit of a woman who is admitted in labour (launch test MA7). The maternity register (M10) asks for it in the transaction that starts the labour,
 * on its own connection, so that the visit, the labour and the bed are saved together or not at all. M10 has checked the right of the person
 * (maternity:write) and that the pregnancy is open; the visit keeps every step in its own history like any other step, under the name of that person.
 *
 * Her visit in progress is continued when it was touched within the hospital's hours for continuing a visit (m03.consultation.visitReuseHours);
 * otherwise a new visit is opened, checked in and started. Nothing is asked of the cashier here: she pays when she leaves, like every inpatient.
 * The admission is then requested with the reason given. It is approved at once and the bed is proposed, unless the hospital asks for a second
 * person on admissions (rule encounter.admission_second_person): then the request waits for whoever may approve it, as before.
 */
@FunctionalInterface public interface LabourVisit {
 /** {@code approved}: the admission is approved and this bed is the one proposed on the visit, so the bed may be given now. */
 record Admission(UUID encounterId,boolean approved){}
 /** The visit could not be opened or admitted, with its code; the caller undoes its whole step. */
 final class Refused extends RuntimeException {
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 Admission admit(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID bed,String reason,Instant now)throws SQLException;
}
