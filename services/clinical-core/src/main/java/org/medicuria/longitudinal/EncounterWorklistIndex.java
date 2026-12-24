package org.medicuria.longitudinal;

import java.sql.*;
import java.time.Instant;
import org.medicuria.longitudinal.ClinicalCaseCore.State;

/**
 * Write side of the M04-S01 worklist index: one row per encounter, kept in the same transaction as the case row, so the index cannot disagree with a committed
 * case. It stores identifiers, the closed {@link ClinicalCaseCore.Stage} value and timestamps only. Everything else in {@link State} stays encrypted, and this
 * class must not gain a parameter that carries free text. V492 adds the responsible clinician and the care team: identifiers only.
 */
final class EncounterWorklistIndex {
 private EncounterWorklistIndex(){}
 private static final String SQL="INSERT INTO encounter_worklist_index (tenant_id,facility_id,patient_id,encounter_id,stage,revision,started_at,updated_at,admission_awaiting_approval,transfer_awaiting_acceptance,responsible_clinician,care_team,proposed_bed_id,transfer_accepted_ward_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) "+
  "ON CONFLICT (tenant_id,facility_id,encounter_id) DO UPDATE SET stage=EXCLUDED.stage,revision=EXCLUDED.revision,started_at=EXCLUDED.started_at,updated_at=EXCLUDED.updated_at,"+
  "admission_awaiting_approval=EXCLUDED.admission_awaiting_approval,transfer_awaiting_acceptance=EXCLUDED.transfer_awaiting_acceptance,"+
  "responsible_clinician=EXCLUDED.responsible_clinician,care_team=EXCLUDED.care_team,proposed_bed_id=EXCLUDED.proposed_bed_id,transfer_accepted_ward_id=EXCLUDED.transfer_accepted_ward_id "+
  "WHERE encounter_worklist_index.revision<EXCLUDED.revision";

 /** An admission requested and not yet approved by a second person, on a visit in progress. */
 static boolean admissionAwaitingApproval(State s){return s.stage==ClinicalCaseCore.Stage.ACTIVE&&s.admissionRequested&&!s.admissionApproved;}
 /** A transfer requested and not yet accepted, on a visit in progress. */
 static boolean transferAwaitingAcceptance(State s){return s.stage==ClinicalCaseCore.Stage.ACTIVE&&s.transferRequested&&!s.transferAccepted;}

 /** Called by the store in the transaction of the case. An older revision never replaces a newer one. */
 static void write(Connection db,State state,Instant at)throws SQLException{
  try(PreparedStatement p=db.prepareStatement(SQL)){
   p.setQueryTimeout(10);
   p.setObject(1,state.scope.tenant());p.setObject(2,state.scope.facility());p.setObject(3,state.scope.patient());p.setObject(4,state.scope.encounter());
   p.setString(5,state.stage.name());p.setLong(6,state.revision);
   p.setTimestamp(7,state.startedAt==null?null:Timestamp.from(state.startedAt));p.setTimestamp(8,Timestamp.from(at));
   p.setBoolean(9,admissionAwaitingApproval(state));p.setBoolean(10,transferAwaitingAcceptance(state));
   // V492: who the visit is assigned to (identifiers only), for the clinician's own "My patients" list.
   if(state.responsible==null)p.setNull(11,Types.OTHER);else p.setObject(11,state.responsible);
   p.setArray(12,db.createArrayOf("uuid",state.careTeam.stream().sorted().limit(64).toArray()));
   // V1176: the bed proposed on this visit (identifier only), so the bed board can say who a free bed is held for.
   if(state.bedReservation==null)p.setNull(13,Types.OTHER);else p.setObject(13,state.bedReservation);
   // V1182: the receiving ward of an accepted transfer whose bed move is still due (identifier only); NULL once the move is recorded.
   boolean moveDue=state.stage==ClinicalCaseCore.Stage.ACTIVE&&state.transferRequested&&state.transferAccepted;
   if(moveDue&&state.transferDestination!=null)p.setObject(14,state.transferDestination);else p.setNull(14,Types.OTHER);
   p.executeUpdate();
  }
 }
}
