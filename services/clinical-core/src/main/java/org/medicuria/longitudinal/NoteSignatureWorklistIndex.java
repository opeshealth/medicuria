package org.medicuria.longitudinal;

import java.sql.*;
import java.time.Instant;
import org.medicuria.longitudinal.ClinicalCaseCore.Note;
import org.medicuria.longitudinal.ClinicalCaseCore.State;

/**
 * Write side of the M05 "awaiting my signature" worklist: one row per note, in the same transaction as the case row, so the index cannot disagree with a committed
 * case. A READY note waits for its author to sign; a SIGNED note that requires a co-signature waits for its reviewer until co-signed. Identifiers only.
 */
final class NoteSignatureWorklistIndex {
 private NoteSignatureWorklistIndex(){}
 private static final String SQL="INSERT INTO note_signature_worklist_index (tenant_id,facility_id,patient_id,encounter_id,note_id,awaiting_actor,kind,revision,updated_at) VALUES (?,?,?,?,?,?,?,?,?) "+
  "ON CONFLICT (tenant_id,facility_id,note_id) DO UPDATE SET awaiting_actor=EXCLUDED.awaiting_actor,kind=EXCLUDED.kind,revision=EXCLUDED.revision,updated_at=EXCLUDED.updated_at "+
  "WHERE note_signature_worklist_index.revision<EXCLUDED.revision AND (note_signature_worklist_index.awaiting_actor IS DISTINCT FROM EXCLUDED.awaiting_actor OR note_signature_worklist_index.kind IS DISTINCT FROM EXCLUDED.kind)";

 /** Who must sign next, and how; null when nobody. */
 static String kind(Note n){
  if(n.status==Note.Status.READY)return "SIGN";
  if(n.status==Note.Status.SIGNED&&n.requiresCosign&&n.cosigner==null&&n.reviewer!=null)return "COSIGN";
  return null;
 }
 static java.util.UUID awaiting(Note n){String k=kind(n);return k==null?null:k.equals("SIGN")?n.author:n.reviewer;}

 static void write(Connection db,State state,Instant at)throws SQLException{
  if(state.notes.isEmpty())return;
  try(PreparedStatement p=db.prepareStatement(SQL)){
   p.setQueryTimeout(10);
   for(Note n:state.notes.values()){
    p.setObject(1,state.scope.tenant());p.setObject(2,state.scope.facility());p.setObject(3,state.scope.patient());p.setObject(4,state.scope.encounter());
    p.setObject(5,n.id);p.setObject(6,awaiting(n));p.setString(7,kind(n));p.setLong(8,state.revision);p.setTimestamp(9,Timestamp.from(at));
    p.addBatch();
   }
   p.executeBatch();
  }
 }
}
