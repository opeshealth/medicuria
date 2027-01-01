package org.medicuria.facility.api;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.UUID;
import org.medicuria.security.TrustedAccessContext;

/**
 * The bed of a woman who is admitted in labour (launch test MA7). The maternity register (M10) asks for it in the transaction that starts the labour,
 * on its own connection, after her visit was admitted to this bed in that same transaction: the labour, the stay and its audit record are saved
 * together or not at all. It is the ordinary placement: the bed is locked, must be in service, free, clean where the hospital asks for it and not
 * held for another visit; the ward right, the consent rule and the death mark are checked as for every admission; the row, the bed.assigned event
 * and the audit record are the same, so the bed board, the ward list and the bed days of billing see her like any other inpatient.
 * Only the question to the visit is left out, because the visit's answer is being written in this very transaction.
 */
public interface LabourBed {
 /** The placement was refused, with the code of the bed work (bed_occupied, bed_not_clean, bed_reserved, ward_privilege_required and so on). */
 final class Refused extends RuntimeException {
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 /** Whether the patient holds a bed now. */
 boolean inBed(Connection c,TrustedAccessContext a,UUID patient)throws SQLException;
 /** Gives the bed; answers the assignment. Throws {@link Refused} before anything is written. */
 UUID take(Connection c,TrustedAccessContext a,UUID command,UUID bed,UUID encounter,UUID patient,Instant now)throws SQLException;
}
