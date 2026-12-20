package org.medicuria.doseadministration.api;

import java.sql.*;
import java.time.Instant;
import java.util.*;

/**
 * M09 public read for the nurse's report to the doctor (M10): what one dose record says. Runs on the caller's scoped connection (FORCE RLS
 * applies) and also filters tenant and facility explicitly. Read only; it decides nothing about the dose.
 */
public final class DoseReportReads {
 private DoseReportReads(){}
 /** The M09 event of a dose that was not given: the aggregate type and event type on the clinical outbox. The aggregate id is the dose. */
 public static final String AGGREGATE="medication_dose",NOT_GIVEN_EVENT="MedicationDoseNotAdministered";
 /** outcome: ADMINISTERED, OMITTED, REFUSED or HELD. reasonCode and details (the nurse's own words) are null for a given dose. */
 public record DoseFacts(UUID doseId,UUID patientId,UUID orderId,String medication,String outcome,String reasonCode,String details,UUID recordedBy,Instant recordedAt){}

 public static Optional<DoseFacts> find(Connection c,UUID tenant,UUID facility,UUID dose)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT dose_id,patient_id,order_id,medication_display,outcome,reason_code,details_text,actor_id,recorded_at FROM medication_dose_records WHERE tenant_id=? AND facility_id=? AND dose_id=?")){
   p.setQueryTimeout(5);p.setObject(1,tenant);p.setObject(2,facility);p.setObject(3,dose);
   try(ResultSet r=p.executeQuery()){
    return r.next()?Optional.of(new DoseFacts(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4),r.getString(5),r.getString(6),r.getString(7),r.getObject(8,UUID.class),r.getTimestamp(9).toInstant())):Optional.empty();
   }
  }
 }
}
