package org.medicuria.medication;

import java.sql.*;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Transaction, refusal-audit, idempotency and outbox helpers shared by the M08 services. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * Every command goes through guarded(): right, patient scope, patient lock, replay, work, then finish(). A new M08 command must follow the same order.
 */
abstract class MedicationSupport {
 final BedOccupancyJdbc.Connections connections;final ModuleGate gate;
 MedicationSupport(BedOccupancyJdbc.Connections connections,ModuleGate gate){this.connections=Objects.requireNonNull(connections);this.gate=Objects.requireNonNull(gate);}

 /** Test seam. */
 public java.util.function.LongSupplier ticks=System::nanoTime;
 interface Work<T>{T run(Connection c) throws SQLException;}
 record OrderHead(UUID orderId,UUID patientId,UUID encounterId,UUID prescriberId,int version,String status,UUID authorizedBy,Long assessedPost){}

 /** Runs work in one transaction. Any refusal or error rolls back everything; a database error becomes a refusal code. */
 final <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new SafetyRefused("unavailable");
   try{T out=work.run(c);c.commit();return out;}
   catch(SafetyRefused r){try{c.rollback();}catch(SQLException ignored){}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}throw new SafetyRefused(SafetySql.map(e));}
   catch(RuntimeException e){try{c.rollback();}catch(SQLException ignored){}throw e;}
  }catch(SQLException e){throw new SafetyRefused("unavailable");}
 }
 /** Architecture s7: a lock-budget miss or serialization conflict is retried as a whole transaction at most twice. A refusal rolls back and is audited in an independent transaction (R03). */
 final <T> T guarded(TrustedAccessContext a,UUID patient,String op,UUID command,String auth,String capability,Work<T> w){return guarded(a,patient,op,command,auth,capability,()->null,(e,f)->w);}
 /** early reads the peers outside the transaction, again for each attempt. What it answered must still be fresh immediately before the commit, or the attempt is rolled back and repeated. */
 final <E,T> T guarded(TrustedAccessContext a,UUID patient,String op,UUID command,String auth,String capability,java.util.function.Supplier<E> early,java.util.function.BiFunction<E,EvidenceFreshness,Work<T>> work){
  try{
   if(capability!=null)need(a,capability);   // null: the service's own step after a person's permitted command (MedicationJdbc.recheckOthers), never a route
   scope(a,patient,command);
   for(int attempt=0;;attempt++){
    EvidenceFreshness fresh=EvidenceFreshness.start(ticks);
    Work<T> w=work.apply(early.get(),fresh);
    try{return tx(c->{T out=w.run(c);fresh.require();return out;});}
    catch(SafetyRefused r){if(attempt>=2||!EvidenceFreshness.retryable(r.code()))throw r;}
   }
  }catch(SafetyRefused r){SafetyAudit.recordRefusal(connections,a,patient,MedicationModel.MODULE,op,command,auth,r.code());throw r;}
 }
 /** Every command is limited to the session's patients, before any lock. An actor may still replay its OWN committed command after the patient left its list: replay() then returns the stored result or refuses, and never writes. */
 private void scope(TrustedAccessContext a,UUID patient,UUID command){
  if(patient==null||MedicationModel.inScope(a,patient))return;
  if(command==null||!tx(c->SafetySql.one(c,"SELECT 1 FROM medication_commands WHERE tenant_id=? AND facility_id=? AND command_id=? AND actor_id=?",r->1,a.tenantId(),a.facilityId(),command,a.actorId()).isPresent()))throw new SafetyRefused("not_found");
 }
 static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new SafetyRefused("permission_denied");}

 static final String HEAD="SELECT order_id,patient_id,encounter_id,prescriber_id,current_version,status,authorized_by,assessed_post_revision FROM medication_orders WHERE tenant_id=? AND order_id=?";
 static OrderHead head(ResultSet r) throws SQLException {
  long post=r.getLong(8);Long assessed=r.wasNull()?null:post;
  return new OrderHead(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getObject(4,UUID.class),r.getInt(5),r.getString(6),r.getObject(7,UUID.class),assessed);
 }
 /** Safety row first, then the order (architecture 22.2): the caller has already taken the safety lock. */
 static OrderHead lockOrder(Connection c,TrustedAccessContext a,UUID order) throws SQLException {
  return SafetySql.one(c,HEAD+" FOR UPDATE",MedicationSupport::head,a.tenantId(),order).orElseThrow(()->new SafetyRefused("not_found"));
 }
 /** Patient of an order, read before the lock only to know which safety row to lock. */
 final UUID patientOf(TrustedAccessContext a,UUID order){
  return tx(c->SafetySql.one(c,"SELECT patient_id FROM medication_orders WHERE tenant_id=? AND order_id=?",r->r.getObject(1,UUID.class),a.tenantId(),order).orElseThrow(()->new SafetyRefused("not_found")));
 }
 static long currentRevision(Connection c,TrustedAccessContext a,UUID patient) throws SQLException {
  return SafetySql.one(c,"SELECT safety_revision FROM patient_safety_state WHERE tenant_id=? AND patient_id=?",r->r.getLong(1),a.tenantId(),patient).orElseThrow(()->new SafetyRefused("not_found"));
 }

 /** The stored answer of a command that was already done, or empty. The same command id with other content is refused, so a retry never writes twice. */
 @SuppressWarnings("unchecked")
 static Optional<Map<String,Object>> replay(Connection c,TrustedAccessContext a,UUID command,String operation,String hash) throws SQLException {
  var row=SafetySql.one(c,"SELECT operation,request_hash,result::text FROM medication_commands WHERE tenant_id=? AND facility_id=? AND command_id=?",r->new String[]{r.getString(1),r.getString(2),r.getString(3)},a.tenantId(),a.facilityId(),command);
  if(row.isEmpty())return Optional.empty();
  if(!row.get()[0].equals(operation)||!row.get()[1].equals(hash))throw new SafetyRefused("command_id_reused");
  Map<String,Object> out=new LinkedHashMap<>((Map<String,Object>)SafetyJson.parse(row.get()[2].getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  out.put("replay",true);
  return Optional.of(out);
 }
 /** Last step of every command: stores its answer for a retry and writes the audit record, in the same transaction as the change. */
 static Map<String,Object> finish(Connection c,TrustedAccessContext a,UUID command,String operation,String hash,String auth,UUID patient,Map<String,Object> result) throws SQLException {
  SafetySql.exec(c,"INSERT INTO medication_commands (tenant_id,facility_id,command_id,operation,request_hash,result,actor_id,authorization_ref) VALUES (?,?,?,?,?,?::jsonb,?,?)",a.tenantId(),a.facilityId(),command,operation,hash,SafetyJson.render(result),a.actorId(),auth);
  SafetyAudit.record(c,a,patient,MedicationModel.MODULE,operation,command,auth,"OK",null);
  Map<String,Object> out=new LinkedHashMap<>(result);out.put("replay",false);
  return out;
 }
 /** Outbox event of the change, in the same transaction. */
 static void event(Connection c,TrustedAccessContext a,String aggregateType,UUID aggregate,long revision,String type,UUID command,Map<String,Object> payload) throws SQLException {
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),aggregateType,aggregate,revision,type,command,SafetyJson.render(payload));
 }
 static Map<String,Object> map(Object... kv){Map<String,Object> m=new LinkedHashMap<>();for(int i=0;i+1<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);return m;}
 static String str(UUID id){return id==null?null:id.toString();}
}
