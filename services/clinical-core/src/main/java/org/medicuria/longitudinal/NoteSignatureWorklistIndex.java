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
 private static final String SQL="INSERT INTO note_signature_worklist_index (tenant_id,facility_id,patient_id,encounter_id,note_id,awaiting_actor,kind,revision,updated_at,status,signer_id,signed_at,second_review_required,author_id,first_written_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) "+
  "ON CONFLICT (tenant_id,facility_id,note_id) DO UPDATE SET awaiting_actor=EXCLUDED.awaiting_actor,kind=EXCLUDED.kind,revision=EXCLUDED.revision,updated_at=EXCLUDED.updated_at,status=EXCLUDED.status,signer_id=EXCLUDED.signer_id,signed_at=EXCLUDED.signed_at,second_review_required=EXCLUDED.second_review_required,author_id=COALESCE(note_signature_worklist_index.author_id,EXCLUDED.author_id) "+
  "WHERE note_signature_worklist_index.revision<EXCLUDED.revision AND (note_signature_worklist_index.awaiting_actor IS DISTINCT FROM EXCLUDED.awaiting_actor OR note_signature_worklist_index.kind IS DISTINCT FROM EXCLUDED.kind OR note_signature_worklist_index.status IS DISTINCT FROM EXCLUDED.status OR note_signature_worklist_index.signer_id IS DISTINCT FROM EXCLUDED.signer_id OR note_signature_worklist_index.signed_at IS DISTINCT FROM EXCLUDED.signed_at OR note_signature_worklist_index.second_review_required IS DISTINCT FROM EXCLUDED.second_review_required OR note_signature_worklist_index.author_id IS NULL)";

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
    // V513 mirror of the note's own stamp and signature facts (identifiers and times only, as the rest of this index).
    p.setString(10,n.status.name());if(n.signer==null)p.setNull(11,Types.OTHER);else p.setObject(11,n.signer);
    if(n.signedAt==null)p.setNull(12,Types.TIMESTAMP);else p.setTimestamp(12,Timestamp.from(n.signedAt));
    p.setBoolean(13,n.secondReviewRequired);
    // V1177: who wrote the note and when it was first kept, for the writer's own document list. A row that exists keeps its first time.
    // The document number is not sent: the database gives it to a new row (V1177 trigger).
    p.setObject(14,n.author);p.setTimestamp(15,Timestamp.from(at));
    p.addBatch();
   }
   p.executeBatch();
  }
 }
}
