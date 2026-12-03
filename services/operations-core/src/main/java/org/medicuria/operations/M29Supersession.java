package org.medicuria.operations;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M29 atomic supersession. Runs inside the publishing transition's single JDBC transaction:
 * the previous PUBLISHED item for the same key moves to SUPERSEDED (or SERVICE_RETIRED),
 * its publication row is closed with a successor pointer, and BOTH items get audit + outbox rows.
 * A per-key advisory lock serialises concurrent publishes; the caller must name the holder it
 * intends to replace (supersedesRef), so of two racing publishes exactly one wins.
 */
final class M29Supersession {
 private M29Supersession(){}

 /** Serialise every publish/rollback of one key inside the transaction. */
 static void lockKey(JdbcTemplate jdbc,UUID cell,UUID facility,String key){
  jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,0))",
   cell+"|"+facility+"|"+key);
 }

 /**
  * Close the current holder (if any). Returns true when a holder was superseded.
  * @param successor publication id the new row will carry (FK is deferred)
  */
 static boolean supersedeHolder(JdbcTemplate jdbc,UUID cell,UUID facility,String key,
   UUID newItem,Object supersedesRef,UUID successor,UUID actor,boolean rollback){
  var holder=jdbc.queryForList("SELECT publication_id,item_id FROM medicuria_operations.facility_publications "+
   "WHERE cell_id=? AND facility_id=? AND config_key=? AND superseded_at IS NULL FOR UPDATE",
   cell,facility,key);
  if(holder.isEmpty())return false;
  if(rollback||supersedesRef==null)throw new WorkflowViolation("configuration_key_currently_published");
  UUID holderItem=(UUID)holder.getFirst().get("item_id");
  if(!holderItem.toString().equalsIgnoreCase(String.valueOf(supersedesRef))||holderItem.equals(newItem))
   throw new WorkflowViolation("configuration_key_holder_changed");
  var rows=jdbc.queryForList("SELECT status,record_type,version FROM medicuria_operations.items "+
   "WHERE cell_id=? AND facility_id=? AND id=? AND module_id='M29' FOR UPDATE",cell,facility,holderItem);
  if(rows.size()!=1)throw new WorkflowViolation("downstream_state_inconsistent");
  String status=(String)rows.getFirst().get("status");
  String action,to;
  switch(status){
   case "PUBLISHED" -> {action="SUPERSEDE";to="SUPERSEDED";}
   case "SERVICE_PUBLISHED" -> {action="DEPRECATE_SERVICE";to="SERVICE_RETIRED";}
   default -> throw new WorkflowViolation("downstream_state_inconsistent");
  }
  long version=((Number)rows.getFirst().get("version")).longValue()+1;
  if(jdbc.update("UPDATE medicuria_operations.items SET status=?,version=?,last_actor=?,updated_at=clock_timestamp() "+
    "WHERE cell_id=? AND facility_id=? AND id=? AND version=?",to,version,actor,cell,facility,holderItem,version-1)!=1)
   throw new WorkflowViolation("stale_version");
  if(jdbc.update("UPDATE medicuria_operations.facility_publications SET superseded_at=clock_timestamp(),superseded_by=? "+
    "WHERE publication_id=? AND superseded_at IS NULL",successor,holder.getFirst().get("publication_id"))!=1)
   throw new WorkflowViolation("downstream_state_inconsistent");
  UUID event=UUID.randomUUID();
  String command=jdbc.queryForObject("SELECT current_setting('medicuria.command',true)",String.class);
  UUID commandId;
  try{commandId=UUID.fromString(command);}catch(RuntimeException e){throw new WorkflowViolation("command_context_missing");}
  jdbc.update("INSERT INTO medicuria_operations.audit_events "+
   "(event_id,cell_id,facility_id,item_id,module_id,action,from_status,to_status,item_version,actor_id,command_id,field_digest) "+
   "SELECT ?,cell_id,facility_id,id,module_id,?,?,?,version,?,?,encode(sha256(convert_to(fields::text,'UTF8')),'hex') "+
   "FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=?",
   event,action,status,to,actor,commandId,cell,facility,holderItem);
  jdbc.update("INSERT INTO medicuria_operations.outbox "+
   "(event_id,cell_id,facility_id,item_id,module_id,event_type,event_version,payload) VALUES(?,?,?,?,'M29',?,?,?::jsonb)",
   event,cell,facility,holderItem,action,version,
   "{\"itemId\":\""+holderItem+"\",\"module\":\"M29\",\"version\":"+version+",\"state\":\""+to+
   "\",\"supersededBy\":\""+newItem+"\"}");
  return true;
 }
}
