package org.medicuria.operations.billing;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.api.FacilitySettingValues;
import org.medicuria.operations.api.SystemMessages;
import org.medicuria.operations.domain.OperationWorkflow;
import tools.jackson.databind.json.JsonMapper;

/**
 * M19 persistence kernel: strict PostgreSQL cell/facility scope (restricted non-owner runtime role, FORCE RLS), command
 * idempotency, audit + outbox in the SAME transaction as the state change, gap-free numbering and the balanced ledger writer.
 */
@Component
public class BillingCore {
 /** One command: who, and the client-supplied idempotency key. */
 public record Cmd(OperationWorkflow.Actor actor,UUID id){
  public Cmd{Objects.requireNonNull(actor);if(id==null)throw BillingException.bad("idempotency_key_required");}
 }
 public record Line(String account,long debit,long credit){}
 final JdbcTemplate jdbc;
 private final JsonMapper json;
 private final TransactionTemplate tx,nested;
 /** M37's staff messages; looked up when one is sent, because M37 itself is built after billing. Null where no M37 runs (a unit test). */
 private ObjectProvider<SystemMessages> messages;
 private final String expectedRole;
 /** Refuses to start with any database role other than the restricted runtime role, so row-level security can never be bypassed by configuration. */
 public BillingCore(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,
  @Value("${medicuria.ops.db-runtime-role}") String expectedRole){
  this.jdbc=jdbc;this.json=json;this.tx=new TransactionTemplate(manager);
  this.nested=new TransactionTemplate(manager);this.nested.setPropagationBehavior(TransactionDefinition.PROPAGATION_NESTED);
  if(!"medicuria_operations_runtime".equals(expectedRole))
   throw new IllegalStateException("operations_db_role_must_be_least_privileged");
  this.expectedRole=expectedRole;
 }
 JdbcTemplate jdbc(){return jdbc;}
 @Autowired void messages(ObjectProvider<SystemMessages> messages){this.messages=messages;}
 Optional<SystemMessages> messages(){return messages==null?Optional.empty():Optional.ofNullable(messages.getIfAvailable());}
 /** Runs a step that may fail without undoing the rest of the caller's transaction (a savepoint). */
 void nested(Runnable step){nested.executeWithoutResult(t->step.run());}

 /**
  * Runs {@code operation} in one transaction bound to the caller's cell and facility (row-level security reads both). A call inside another
  * scoped call joins the same transaction. Refuses when the connection does not use the restricted runtime role.
  */
 public <T> T scoped(OperationWorkflow.Actor actor,Supplier<T> operation){
  return Objects.requireNonNull(tx.execute(t->{
   // One round trip: the role check and the transaction-local scope together (they were 4 separate queries per transaction).
   java.util.Map<String,Object> gate=jdbc.queryForMap("SELECT (SELECT rolcanlogin AND NOT rolinherit AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication FROM pg_roles WHERE rolname=current_user) AS safe,current_user::text AS principal,"+
    "set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)",actor.cell().toString(),actor.facility().toString());
   Boolean safe=(Boolean)gate.get("safe");String principal=(String)gate.get("principal");
   if(!expectedRole.equals(principal)||!Boolean.TRUE.equals(safe))
    throw new org.medicuria.operations.domain.WorkflowViolation("database_role_denied");
   return operation.get();
  }));
 }

 String encode(Object o){return json.writeValueAsString(o);}
 @SuppressWarnings("unchecked") Map<String,Object> decode(String s){return json.readValue(s,Map.class);}
 static String sha(String text){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));}
  catch(NoSuchAlgorithmException e){throw new IllegalStateException("sha256_unavailable");}
 }
 /** Stable request fingerprint: operation name + sorted parameters. */
 static String fingerprint(String op,Object...kv){
  Map<String,Object> m=new TreeMap<>();
  for(int i=0;i+1<kv.length;i+=2)m.put(String.valueOf(kv[i]),kv[i+1]==null?"":String.valueOf(kv[i+1]));
  return sha(op+"|"+m);
 }

 /**
  * Idempotent command: first execution runs {@code body} and stores its result; a replay with the same key and request
  * returns the stored result without executing again; the same key with a different request is rejected.
  */
 public Map<String,Object> command(Cmd c,String requestHash,Supplier<Map<String,Object>> body){
  return scoped(c.actor(),()->{
   OperationWorkflow.Actor a=c.actor();
   jdbc.update("INSERT INTO medicuria_operations.m19_commands(cell_id,facility_id,actor_id,command_id,request_hash) VALUES(?,?,?,?,?) "+
    "ON CONFLICT(cell_id,facility_id,actor_id,command_id) DO NOTHING",a.cell(),a.facility(),a.actor(),c.id(),requestHash);
   Map<String,Object> row=jdbc.queryForMap("SELECT request_hash,result::text AS result FROM medicuria_operations.m19_commands "+
    "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",a.cell(),a.facility(),a.actor(),c.id());
   if(!requestHash.equals(row.get("request_hash").toString().trim()))throw BillingException.conflict("idempotency_collision");
   if(row.get("result")!=null)return decode((String)row.get("result"));
   Map<String,Object> result=decode(encode(body.get()));   // first run returns exactly what a replay will return
   jdbc.update("UPDATE medicuria_operations.m19_commands SET result=?::jsonb WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    encode(result),a.cell(),a.facility(),a.actor(),c.id());
   return result;
  });
 }

 /** Audit row (always) and outbox row (when {@code eventType} is non-null), same transaction as the caller's state change. */
 void event(Cmd c,String entityType,UUID entityId,String action,String from,String to,String eventType,Map<String,Object> payload){
  UUID id=UUID.randomUUID();OperationWorkflow.Actor a=c.actor();
  Map<String,Object> p=new TreeMap<>(payload==null?Map.of():payload);
  jdbc.update("INSERT INTO medicuria_operations.m19_audit_events(event_id,cell_id,facility_id,entity_type,entity_id,action,from_status,to_status,"+
   "actor_id,command_id,detail_digest) VALUES(?,?,?,?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),entityType,entityId,action,from,to,a.actor(),c.id(),sha(encode(p)));
  if(eventType!=null){
   p.put("entityId",entityId.toString());p.put("action",action);
   jdbc.update("INSERT INTO medicuria_operations.m19_outbox(event_id,cell_id,facility_id,entity_type,entity_id,event_type,payload) VALUES(?,?,?,?,?,?,?::jsonb)",
    id,a.cell(),a.facility(),entityType,entityId,eventType,encode(p));
  }
 }

 /**
  * Refuses the person who took the first step, unless the hospital's setting lets one person do both (0). True when one person now does both: the caller
  * then writes {@link #decidedAlone}. PostgreSQL reads the same setting and stamps it on the row (V1740). Call inside the scoped transaction.
  */
 boolean alone(OperationWorkflow.Actor a,String setting,Object firstPerson,String refusal){
  if(!a.actor().equals(firstPerson))return false;
  if(!oneMay(a,setting))throw BillingException.denied(refusal);
  return true;
 }
 /** Does the hospital let one person take both steps of this M19 decision? */
 boolean oneMay(OperationWorkflow.Actor a,String setting){return FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M19",setting)==0;}
 /** A second audit row, in the transaction of the decision, says that one person took both steps. It is for the audit only: no other service is told. */
 void decidedAlone(Cmd c,String entityType,UUID id,String status,String step){
  event(c,entityType,id,"DECIDED_WITHOUT_SECOND_PERSON",status,status,null,Map.of("step",step));
 }
 /** {@code ownDecisionAllowed} of a list of requests, read from the setting for the row of this alias. */
 static String own(String row,String setting){
  return "(medicuria_operations.hospital_setting("+row+".cell_id,"+row+".facility_id,'M19','"+setting+"',1)=0) AS \"ownDecisionAllowed\",";
 }

 /** May the person who asked for a cancellation decide it too? The bill of a counter sale has its own second person beside the one of every invoice (V1900). */
 static String cancelAlone(String row){
  return "medicuria_operations.hospital_setting("+row+".cell_id,"+row+".facility_id,'M19','invoice_cancellation_needs_second_person',1)=0 AND NOT(medicuria_operations.hospital_setting("+row+".cell_id,"+row+".facility_id,'M19','"+CounterSaleService.CANCEL_SECOND+"',0)=1 "+
   "AND EXISTS(SELECT 1 FROM medicuria_operations.m19_accounts cs WHERE cs.cell_id="+row+".cell_id AND cs.facility_id="+row+".facility_id AND cs.account_id="+row+".account_id AND cs.account_kind='COUNTER_SALE'))";
 }
 /** The customer of a pharmacy counter sale on account {@code alias}: both null for a patient's bill, whose name is the patient's (V1900). */
 static String customer(String alias){return alias+".account_kind AS \"accountKind\","+alias+".customer_name AS \"customerName\","+alias+".customer_phone AS \"customerPhone\",";}
 /** The same for a row that only names the reference of its account. */
 static String kindOf(String reference){return "CASE WHEN EXISTS(SELECT 1 FROM medicuria_operations.m19_accounts ck WHERE ck.account_kind='COUNTER_SALE' AND ck.patient_ref="+reference+") THEN 'COUNTER_SALE' ELSE 'PATIENT' END AS \"accountKind\",";}

 /** Who opened a bill (V1392). Call inside the transaction of the read: without the line the bill is not shown. The bill of a counter sale has no patient (V1900). */
 void opened(OperationWorkflow.Actor a,String what,UUID record,Object patient){
  jdbc.update("INSERT INTO medicuria_operations.m19_bill_reads(cell_id,facility_id,opened,record_id,patient_ref,actor_id) "+
   "SELECT ?,?,?,?,CASE WHEN NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_accounts k WHERE k.cell_id=p.cell AND k.facility_id=p.facility AND k.patient_ref=p.patient AND k.account_kind='COUNTER_SALE') THEN p.patient END,? "+
   "FROM (SELECT ?::uuid AS patient,?::uuid AS cell,?::uuid AS facility) p",
   a.cell(),a.facility(),what,record,a.actor(),patient==null?null:patient.toString(),a.cell(),a.facility());
 }

 /** Next gap-free number of a series (receipt, credit note, ...). The counter row stays locked until commit, and a rollback gives the number back. */
 long nextNumber(OperationWorkflow.Actor a,String kind){
  return jdbc.queryForObject("INSERT INTO medicuria_operations.m19_counters(cell_id,facility_id,kind,last_value) VALUES(?,?,?,1) "+
   "ON CONFLICT(cell_id,facility_id,kind) DO UPDATE SET last_value=medicuria_operations.m19_counters.last_value+1 RETURNING last_value",
   Long.class,a.cell(),a.facility(),kind);
 }

 /** Active ledger account configured for a logical role, else fail closed. */
 String systemAccount(OperationWorkflow.Actor a,String role){
  List<String> r=jdbc.queryForList("SELECT s.account_code FROM medicuria_operations.m19_system_accounts s "+
   "JOIN medicuria_operations.m19_ledger_accounts l ON l.cell_id=s.cell_id AND l.facility_id=s.facility_id AND l.code=s.account_code "+
   "WHERE s.cell_id=? AND s.facility_id=? AND s.role=? AND s.status='ACTIVE' AND l.status='ACTIVE'",String.class,a.cell(),a.facility(),role);
  if(r.isEmpty())throw BillingException.notConfigured("posting_account_not_configured:"+role);
  return r.getFirst();
 }

 /**
  * Refuses a mobile money, card or bank transaction number that is already on another payment or deposit of the same tender (V1320). The database
  * trigger refuses it as well; asking first gives the cashier a plain answer before anything is recorded. Call inside the scoped transaction.
  */
 void transactionNumberFree(OperationWorkflow.Actor a,String tender,String externalRef){
  if(externalRef!=null&&Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_operations.m19_transaction_number_used(?,?,?,?)",Boolean.class,a.cell(),a.facility(),tender,externalRef)))
   throw BillingException.conflict("external_ref_reused");
 }

 /** Writes one balanced journal (checked again by deferred database triggers). */
 UUID post(OperationWorkflow.Actor a,String kind,String sourceType,UUID sourceId,String currency,UUID reverses,List<Line> lines){return post(a,kind,sourceType,sourceId,currency,reverses,lines,null);}
 /** As above, standing in the books at an earlier moment: only for an entry written by hand (V1970). Without {@code at} it stands now. */
 UUID post(OperationWorkflow.Actor a,String kind,String sourceType,UUID sourceId,String currency,UUID reverses,List<Line> lines,java.time.Instant at){
  long d=0,cr=0;
  for(Line l:lines){d+=l.debit();cr+=l.credit();}
  if(lines.size()<2||d!=cr||d<=0)throw BillingException.conflict("journal_unbalanced");
  UUID id=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.m19_journals(cell_id,facility_id,journal_id,kind,source_type,source_id,currency,reverses_journal_id,posted_by,posted_at) "+
   "VALUES(?,?,?,?,?,?,?,?,?,COALESCE(?::timestamptz,now()))",a.cell(),a.facility(),id,kind,sourceType,sourceId,currency,reverses,a.actor(),at==null?null:at.toString());
  int n=1;
  for(Line l:lines)jdbc.update("INSERT INTO medicuria_operations.m19_journal_lines(cell_id,facility_id,journal_id,line_no,account_code,debit_minor,credit_minor) VALUES(?,?,?,?,?,?,?)",
   a.cell(),a.facility(),id,n++,l.account(),l.debit(),l.credit());
  return id;
 }
}
