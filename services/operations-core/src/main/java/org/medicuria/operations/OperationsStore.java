package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Strict PostgreSQL cell/facility boundary. Prepared arguments only, a single
 * physical JDBC transaction for scope, state, idempotency, audit and outbox.
 * Runtime DB role must be a separate non-owner, non-BYPASSRLS principal.
 * Live API remains DENIED by WorkforceAdmission until trusted grant evidence.
 */
@Service
public final class OperationsStore {
 private final JdbcTemplate jdbc;
 private final JsonMapper json;
 private final TransactionTemplate tx;
 private final String expectedRole;
 public OperationsStore(JdbcTemplate jdbc, JsonMapper json, PlatformTransactionManager manager,
  @Value("${medicuria.ops.db-runtime-role}") String expectedRole) {
  this.jdbc=jdbc;this.json=json;this.tx=new TransactionTemplate(manager);
  if(!"medicuria_operations_runtime".equals(expectedRole))
   throw new IllegalStateException("operations_db_role_must_be_least_privileged");
  this.expectedRole=expectedRole;
 }
 /** The hospital's own calendar day (V1327): the facility time zone goes with each transaction and hospital_today() reads it. Empty while no zone is known. */
 private java.util.function.BiFunction<UUID,UUID,Optional<java.time.ZoneId>> zones=(cell,facility)->Optional.empty();
 @org.springframework.beans.factory.annotation.Autowired
 public void installZone(@Value("${medicuria.ops.facility-zone:}") String facilityZone){
  zones=FacilityZones.operations(facilityZone)::read;
 }
 /** Today in the hospital's time zone. Call inside {@link #scoped}. */
 java.time.LocalDate hospitalToday(){
  return java.time.LocalDate.parse(jdbc.queryForObject("SELECT medicuria_operations.hospital_today()::text",String.class));
 }
 <T> T scoped(OperationWorkflow.Actor actor,Supplier<T> operation) {
  // Read before the transaction starts: the answer may come from another service.
  String zone=zones.apply(actor.cell(),actor.facility()).map(java.time.ZoneId::getId).orElse("");
  return Objects.requireNonNull(tx.execute(t ->{
   // One round trip: the role check and the transaction-local scope together (they were 4 separate queries per transaction).
   java.util.Map<String,Object> gate=jdbc.queryForMap("SELECT (SELECT rolcanlogin AND NOT rolinherit AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication FROM pg_roles WHERE rolname = current_user) AS safe,current_user::text AS principal,"+
    "set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true),set_config('medicuria.zone',?,true)",actor.cell().toString(),actor.facility().toString(),zone);
   Boolean safe=(Boolean)gate.get("safe");String principal=(String)gate.get("principal");
   if(!expectedRole.equals(principal)||!Boolean.TRUE.equals(safe))
    throw new WorkflowViolation("database_role_denied");
   return operation.get();
  }));
 }
 String encode(Object obj){return json.writeValueAsString(obj);}
 String sha(String text){
  try{
   byte[] digest=MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
   return HexFormat.of().formatHex(digest);
  }catch(NoSuchAlgorithmException e){throw new IllegalStateException("sha256_unavailable");}
 }
 String fingerprint(String kind,String module,UUID item,long ver,String action,Map<String,Object>fields){
  if(fields==null)throw new WorkflowViolation("invalid_fields");
  return sha(kind+"|"+module+"|"+(item==null?"create":item)+"|"+ver+"|"+action+
   "|"+encode(new TreeMap<>(fields)));
 }
 Map<String,Object> decode(String fields){
  @SuppressWarnings("unchecked")
  Map<String,Object> decoded=json.readValue(fields,Map.class);
  return decoded;
 }
 private OperationWorkflow.Item fromRow(ResultSet rs)throws SQLException{
  return new OperationWorkflow.Item(
   rs.getObject("id",UUID.class),rs.getObject("cell_id",UUID.class),
   rs.getObject("facility_id",UUID.class),
   rs.getString("module_id"),rs.getString("record_type"),rs.getString("status"),
   rs.getLong("version"),rs.getObject("created_by",UUID.class),
   rs.getObject("last_actor",UUID.class),decode(rs.getString("fields")));
 }
 private List<OperationWorkflow.Item> queryItems(String sql,Object...args){
  return jdbc.query(sql,(rs,row)->fromRow(rs),args);
 }
 OperationWorkflow.Item getLocked(String module,UUID id,boolean forUpdate){
  String sql="SELECT * FROM medicuria_operations.items WHERE module_id=? AND id=?"+
    (forUpdate?" FOR UPDATE":"");
  List<OperationWorkflow.Item> found=queryItems(sql,module,id);
  if(found.size()!=1)throw new WorkflowViolation("not_found");
  return found.getFirst();
 }
 /** Returns previously-completed aggregate ID only if replay hash matches. */
 UUID beginCommand(OperationWorkflow.Actor actor,UUID commandId,String requestHash){
  if(commandId==null||requestHash==null)throw new WorkflowViolation("idempotency_key_required");
  jdbc.update("INSERT INTO medicuria_operations.command_idempotency " +
   "(cell_id,facility_id,actor_id,command_id,request_hash) VALUES (?,?,?,?,?) " +
   "ON CONFLICT (cell_id,facility_id,actor_id,command_id) DO NOTHING",
   actor.cell(),actor.facility(),actor.actor(),commandId,requestHash);
  Map<String,Object> row=jdbc.queryForMap(
   "SELECT request_hash,item_id,result_version FROM medicuria_operations.command_idempotency " +
   "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",
   actor.cell(),actor.facility(),actor.actor(),commandId);
  if(!requestHash.equals(row.get("request_hash")))throw new WorkflowViolation("idempotency_collision");
  if(row.get("item_id")!=null){
   if(row.get("result_version")==null)throw new WorkflowViolation("idempotency_collision");
   return (UUID)row.get("item_id");
  }
  return null;
 }
 void completeCommand(OperationWorkflow.Actor actor,UUID command,OperationWorkflow.Item item){
  if(jdbc.update("UPDATE medicuria_operations.command_idempotency SET item_id=?, result_version=? " +
   "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? AND result_version IS NULL",
   item.id(),item.version(),actor.cell(),actor.facility(),actor.actor(),command)!=1)
   throw new WorkflowViolation("idempotency_collision");
 }
 void recordChange(OperationWorkflow.Actor actor,UUID command,OperationWorkflow.Item item,
                           String action,String before){
  UUID id=UUID.randomUUID();
  String fieldsDigest=sha(encode(new TreeMap<>(item.fields())));
  jdbc.update("INSERT INTO medicuria_operations.audit_events " +
   "(event_id,cell_id,facility_id,item_id,module_id,action,from_status,to_status," +
   "item_version,actor_id,command_id,field_digest) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
   id,actor.cell(),actor.facility(),item.id(),item.module(),action,before,item.status(),
   item.version(),actor.actor(),command,fieldsDigest);
  String payload=encode(Map.of("itemId",item.id().toString(),"module",item.module(),
   "version",item.version(),"state",item.status()));
  jdbc.update("INSERT INTO medicuria_operations.outbox " +
   "(event_id,cell_id,facility_id,item_id,module_id,event_type,event_version,payload) " +
   "VALUES (?,?,?,?,?,?,?,?::jsonb)",
   id,actor.cell(),actor.facility(),item.id(),item.module(),action,item.version(),payload);
 }
 public OperationWorkflow.Item create(OperationWorkflow.Actor actor,String module,OperationsApi.NewItem req){
  ModuleCatalog.require(module);
  return insert(actor,module,req,OperationWorkflow.create(module,req.recordType(),UUID.randomUUID(),actor,req.fields()),false);
 }
 /**
  * As create, for a form that creates a record and moves it on in one transaction: a retry after a lost reply answers the record as it is now,
  * where create refuses a record that has moved on (idempotency_result_superseded). The same command with other content stays refused.
  */
 OperationWorkflow.Item createOrCurrent(OperationWorkflow.Actor actor,String module,OperationsApi.NewItem req){
  ModuleCatalog.require(module);
  return insert(actor,module,req,OperationWorkflow.create(module,req.recordType(),UUID.randomUUID(),actor,req.fields()),true);
 }
 /** A record another module creates through this module's api package (OperationWorkflow.createForModule); no user permission is added. */
 OperationWorkflow.Item createForModule(OperationWorkflow.Actor onBehalfOf,String module,OperationsApi.NewItem req){
  ModuleCatalog.require(module);
  return insert(onBehalfOf,module,req,OperationWorkflow.createForModule(module,req.recordType(),UUID.randomUUID(),onBehalfOf,req.fields()),false);
 }
 private OperationWorkflow.Item insert(OperationWorkflow.Actor actor,String module,OperationsApi.NewItem req,OperationWorkflow.Item draft,boolean currentOnReplay){
  String fingerprint=fingerprint("CREATE",module,null,0,req.recordType(),req.fields());
  return scoped(actor,()->{
   UUID previous=beginCommand(actor,req.commandId(),fingerprint);
   if(previous!=null)return currentOnReplay?getLocked(module,previous,false):getVersionedReplay(module,previous,1);
   jdbc.update("INSERT INTO medicuria_operations.items " +
    "(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) " +
    "VALUES (?,?,?,?,?,?,?,?,?,?::jsonb)",
    draft.id(),draft.cell(),draft.facility(),draft.module(),draft.recordType(),
    draft.status(),draft.version(),draft.createdBy(),draft.lastActor(),encode(draft.fields()));
   OperationsDomainEffects.onCreate(jdbc,draft);
   recordChange(actor,req.commandId(),draft,"CREATE",null);
   completeCommand(actor,req.commandId(),draft);
   return draft;
  });
 }
 OperationWorkflow.Item getVersionedReplay(String module,UUID itemId,long version){
  OperationWorkflow.Item item=getLocked(module,itemId,false);
  if(item.version()!=version)throw new WorkflowViolation("idempotency_result_superseded");
  return item;
 }
 /**
  * A patient or staff API request cannot create an evidence claim.
  * Only an independent evidence issuer/migration role may INSERT rows.
  * Proof is bound to aggregate version AND action to prevent reuse after changes.
  */
 private OperationWorkflow.TrustedEvidence authoritativeEvidence(OperationWorkflow.Actor actor,
                            OperationWorkflow.Item current,ModuleCatalog.Step step,
                            Map<String,Object> incoming){
  if(step.evidence().isEmpty())return OperationWorkflow.TrustedEvidence.none();
  String referenceField=switch(step.evidence()){
   case "verified_signature" -> "signatureRef";
   case "document_lineage" -> "previousRef";
   case "biomed_inspection" -> "inspectionRef";
   case "transport_handover" -> "handoverRef";
   case "delivery_receipt" -> "deliveryRef";
   case "purchase_receipt" -> "receiptRef";
   case "invoice_matched" -> "invoiceRef";
   case "supplier_qualified" -> "qualificationRef";
   case "vehicle_driver_qualified" -> current.recordType().equals("VEHICLE")?"inspectionRef":"vehicleRef";
   default -> null;
  };
  Object reference=referenceField==null?null:
   incoming.containsKey(referenceField)?incoming.get(referenceField):
   current.fields().get(referenceField);
  if(referenceField!=null&&(!(reference instanceof String value)||value.isBlank()))
   throw new WorkflowViolation("trusted_evidence_reference_required");
  if(RecordsOfficeProof.confirmedByTheActor(jdbc,current,step.action())||M29Approvals.impactConfirmedByTheActor(jdbc,current,step.action()))return new OperationWorkflow.TrustedEvidence(Set.of(step.evidence()));
  // a native signature (V181) is its own evidence: stored by this signer for exactly this version and digest, verified before it was stored
  if("verified_signature".equals(step.evidence())&&String.valueOf(reference).startsWith(NATIVE_SIGNATURE)){
   Long stored=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m31_signatures s WHERE s.cell_id=? AND s.facility_id=? AND s.subject_type='M31_DOCUMENT' "+
    "AND s.subject_id=? AND s.subject_version=? AND s.signature_role='AUTHOR' AND s.content_digest=? AND s.signer_id=? AND ?||s.signature_id=? "+
    "AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m31_signature_revocations r WHERE r.signature_id=s.signature_id)",Long.class,actor.cell(),actor.facility(),
    current.id(),current.version()+1,incoming.get("contentDigest"),actor.actor(),NATIVE_SIGNATURE,reference);
   if(stored==null||stored<1)throw new WorkflowViolation("trusted_evidence_required");
   return new OperationWorkflow.TrustedEvidence(Set.of(step.evidence()));
  }
  if("verified_signature".equals(step.evidence())&&"M31".equals(current.module())&&!signingSettings(actor).externalProvider())throw new WorkflowViolation("signature_provider_disabled");
  Long count=jdbc.queryForObject(
   "SELECT count(*) FROM medicuria_operations.external_evidence " +
   "WHERE cell_id=? AND facility_id=? AND item_id=? AND for_action=? AND expected_version=? " +
   "AND evidence_kind=? AND (?::text IS NULL OR external_ref=?) " +
   "AND approver_id <> ? AND revoked_at IS NULL " +
   "AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",
   Long.class,actor.cell(),actor.facility(),current.id(),step.action(),current.version(),
   step.evidence(),reference,reference,current.createdBy());
  if(count==null||count<1)throw new WorkflowViolation("trusted_evidence_required");
  return new OperationWorkflow.TrustedEvidence(Set.of(step.evidence()));
 }
 /** Whether the hospital lets the person who wrote a template or a keeping period also decide it (V1671; the database reads the same setting). */
 static boolean ownDecisionAllowed(JdbcTemplate jdbc,OperationWorkflow.Actor a,String module,String type){
  if("M23".equals(module)&&"WORK_ORDER".equals(type))return FacilitySettings.number(jdbc,a.cell(),a.facility(),"M23",MaintenanceGuards.REPAIR_PEOPLE)==0;
  if(!"M31".equals(module))return false;
  String key=switch(type){case "TEMPLATE"->"template_needs_second_person";case "RETENTION_CODE"->"retention_needs_second_person";default->null;};
  return key!=null&&FacilitySettings.number(jdbc,a.cell(),a.facility(),"M31",key)==0;
 }
 public OperationWorkflow.Item transition(OperationWorkflow.Actor actor,String module,
                                          UUID id,OperationsApi.TransitionItem req){
  ModuleCatalog.require(module);
  String hash=fingerprint("TRANSITION",module,id,req.expectedVersion(),req.action(),req.fields());
  return scoped(actor,()->{
   UUID previous=beginCommand(actor,req.commandId(),hash);
   if(previous!=null)return getVersionedReplay(module,previous,req.expectedVersion()+1);
   // transaction-local command context for side-effect audit rows (M29 atomic supersession)
   jdbc.queryForObject("SELECT set_config('medicuria.command',?,true)",String.class,String.valueOf(req.commandId()));
   OperationWorkflow.Item before=getLocked(module,id,true);
   ModuleCatalog.Step required=ModuleCatalog.require(module).transition(before.status(),req.action());
   // The match of a supplier's invoice (V1741, V1794): may the person who asked for the purchase or recorded the invoice take it?
   boolean ownMatch="M21".equals(module)&&"MATCH".equals(req.action())&&SecondPerson.oneMay(jdbc,actor,"M21",SecondPerson.INVOICE);
   // A purchase request (V1730): may the person who asked decide it too?
   boolean ownRequest=ProcurementDecisions.decides(module,req.action())&&"REQUISITION".equals(before.recordType())&&SecondPerson.oneMay(jdbc,actor,"M21",SecondPerson.APPROVAL);
   boolean own=ownMatch||ownRequest||ownDecisionAllowed(jdbc,actor,before.module(),before.recordType());
   OperationWorkflow.authorize(before,required,actor,own);
   OperationWorkflow.TrustedEvidence admitted=authoritativeEvidence(actor,before,required,req.fields());
   var change=OperationWorkflow.advance(before,req.action(),req.expectedVersion(),actor,
    admitted,req.fields(),own);
   var next=change.item();
   int changed;
   try{
    changed=jdbc.update("UPDATE medicuria_operations.items SET status=?,version=?,last_actor=?," +
     "fields=?::jsonb,updated_at=clock_timestamp() WHERE id=? AND module_id=? AND version=?",
     next.status(),next.version(),next.lastActor(),encode(next.fields()),id,module,before.version());
   }catch(org.springframework.dao.DataIntegrityViolationException e){
    // V022 database backstop fired before the service-level guard: keep the stable problem codes.
    String m=String.valueOf(e.getMessage());
    if(m.contains("m21_conflict_of_interest"))throw new WorkflowViolation("conflict_of_interest_declared");
    if(m.contains("records_office_proof_missing")||m.contains("m29_impact_proof_missing"))throw new WorkflowViolation("trusted_evidence_required");
    if(m.contains("m21_maker_checker")||m.contains("m29_maker_checker")||m.contains("m31_maker_checker"))throw new WorkflowViolation("maker_checker_denied");
    throw e;
   }
   if(changed!=1)throw new WorkflowViolation("stale_version");
   OperationsDomainEffects.onTransition(jdbc,before,next,change.step().action());
   recordChange(actor,req.commandId(),next,change.step().action(),before.status());
   // Allowed by the hospital (V1671): the audit says that the person who wrote it also decided it.
   if(own&&"M31".equals(module)&&required.makerChecker()&&actor.actor().equals(before.createdBy()))SecondPerson.audit(jdbc,actor,module,id,
    ("TEMPLATE".equals(before.recordType())?"DOCUMENT_TEMPLATE":"KEEPING_PERIOD")+"_DECIDED_WITHOUT_SECOND_PERSON",req.commandId(),id+"|"+next.version());
   if(ownRequest&&actor.actor().equals(before.createdBy()))SecondPerson.audit(jdbc,actor,"M21",id,"PURCHASE_REQUEST_DECIDED_WITHOUT_SECOND_PERSON",req.commandId(),id+"|"+next.version());
   if(ownMatch&&(actor.actor().equals(before.createdBy())||ProcurementGuards.ownInvoice(jdbc,next)))SecondPerson.audit(jdbc,actor,"M21",id,"INVOICE_MATCHED_WITHOUT_SECOND_PERSON",req.commandId(),id+"|"+next.version());
   completeCommand(actor,req.commandId(),next);
   return next;
  });
 }
 public record TemplateDefinition(UUID itemId,long definitionVersion,Object definition,String contentDigest,
  String fieldSchemaDigest,String renderVersion,String storageRef){}
 private static String templateStorageRef(UUID item,long version){return "m31-template-definition:"+item+":"+version;}
 /** Stores a designer definition as a new immutable row; the digests and storage reference are derived here. */
 public OperationWorkflow.Item saveTemplateDefinition(OperationWorkflow.Actor actor,UUID id,long expected,UUID command,Map<String,Object> definition){
  actor.require("m31:create");
  var parsed=org.medicuria.operations.domain.M31TemplateDefinitions.parse(definition,this::encode);
  String hash=fingerprint("TEMPLATE_DEFINITION","M31",id,expected,"SAVE_DEFINITION",Map.of("contentDigest",parsed.contentDigest()));
  return scoped(actor,()->{
   UUID previous=beginCommand(actor,command,hash);
   if(previous!=null)return getVersionedReplay("M31",previous,expected+1);
   OperationWorkflow.Item before=getLocked("M31",id,true);
   if(!"TEMPLATE".equals(before.recordType()))throw new WorkflowViolation("record_type_denied");
   if(!"DRAFT".equals(before.status()))throw new WorkflowViolation("template_not_draft");
   if(before.version()!=expected)throw new WorkflowViolation("stale_version");
   long version=expected+1;
   Map<String,Object> fields=new LinkedHashMap<>(before.fields());
   fields.put("schemaVersion",parsed.schemaVersion());
   fields.put("contentDigest",parsed.contentDigest());
   fields.put("fieldSchemaDigest",parsed.fieldSchemaDigest());
   fields.put("renderVersion",org.medicuria.operations.domain.M31TemplateDefinitions.RENDER_VERSION);
   fields.put("storageRef",templateStorageRef(id,version));
   jdbc.update("INSERT INTO medicuria_operations.template_definitions(cell_id,facility_id,item_id,definition_version,definition,"+
    "content_digest,field_schema_digest,render_version,created_by) VALUES(?,?,?,?,?::jsonb,?,?,?,?)",
    actor.cell(),actor.facility(),id,version,encode(parsed.definition()),parsed.contentDigest(),parsed.fieldSchemaDigest(),
    org.medicuria.operations.domain.M31TemplateDefinitions.RENDER_VERSION,actor.actor());
   if(jdbc.update("UPDATE medicuria_operations.items SET version=?,last_actor=?,fields=?::jsonb,updated_at=clock_timestamp() "+
    "WHERE id=? AND module_id='M31' AND version=?",version,actor.actor(),encode(fields),id,expected)!=1)
    throw new WorkflowViolation("stale_version");
   OperationWorkflow.Item next=getLocked("M31",id,false);
   recordChange(actor,command,next,"SAVE_DEFINITION",before.status());
   completeCommand(actor,command,next);
   return next;
  });
 }
 public TemplateDefinition templateDefinition(OperationWorkflow.Actor actor,UUID id){
  actor.require("m31:read");
  return scoped(actor,()->{
   var rows=jdbc.queryForList("SELECT definition_version,definition::text body,content_digest,field_schema_digest,render_version "+
    "FROM medicuria_operations.template_definitions WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY definition_version DESC LIMIT 1",
    actor.cell(),actor.facility(),id);
   if(rows.isEmpty())throw new WorkflowViolation("not_found");
   var row=rows.getFirst();
   long version=((Number)row.get("definition_version")).longValue();
   return new TemplateDefinition(id,version,json.readValue((String)row.get("body"),Object.class),(String)row.get("content_digest"),
    (String)row.get("field_schema_digest"),(String)row.get("render_version"),templateStorageRef(id,version));
  });
 }
 /** The newest version a second person approved. Read in the caller's transaction, so an approval applies to the next command without a restart. */
 SigningSettings signingSettings(OperationWorkflow.Actor a){
  var rows=jdbc.queryForList("SELECT s.settings::text FROM medicuria_operations.m31_signing_settings s JOIN medicuria_operations.m31_signing_settings_decisions d "+
   "USING(cell_id,facility_id,settings_version) WHERE s.cell_id=? AND s.facility_id=? AND d.approved ORDER BY s.settings_version DESC LIMIT 1",String.class,a.cell(),a.facility());
  return rows.isEmpty()?SigningSettings.DEFAULT:signingSettings(rows.getFirst());
 }
 SigningSettings signingSettings(String body){return json.convertValue(decode(body),SigningSettings.class);}
 /** Print settings at an instant (null: now). */
 SigningSettings.Print printSettings(OperationWorkflow.Actor a,java.sql.Timestamp at){
  var rows=jdbc.queryForList("SELECT branding::text body,reopen_minutes FROM medicuria_operations.m31_print_settings WHERE cell_id=? AND facility_id=? AND (?::timestamptz IS NULL OR changed_at<=?) "+
   "ORDER BY settings_version DESC LIMIT 1",a.cell(),a.facility(),at,at);
  return rows.isEmpty()?SigningSettings.Print.DEFAULT:new SigningSettings.Print(json.convertValue(decode((String)rows.getFirst().get("body")),SigningSettings.Branding.class),(Integer)rows.getFirst().get("reopen_minutes"));
 }
 static final String SIGNING_REVIEW="REVIEW_FOR_SIGNATURE",NATIVE_SIGNATURE="native:";
 /** The exact stored bytes a document is signed with. The digest is recomputed; missing or different bytes cannot be signed. */
 Map<String,Object> signableRendition(OperationWorkflow.Actor actor,OperationWorkflow.Item item){
  if(!Set.of("DOCUMENT_DRAFT","DOCUMENT_AMENDED").contains(item.status()))throw new WorkflowViolation("document_not_signable");
  if(!(item.fields().get("contentDigest") instanceof String digest)||!digest.matches("[a-f0-9]{64}"))
   throw new WorkflowViolation("invalid_document_digest");
  var rows=jdbc.queryForList("SELECT body_html,content_digest,language FROM medicuria_operations.document_renditions WHERE cell_id=? AND "+
   "facility_id=? AND item_id=? AND content_digest=? AND language=? ORDER BY item_version DESC LIMIT 1",
   actor.cell(),actor.facility(),item.id(),digest,item.fields().get("language"));
  if(rows.isEmpty()||!digest.equals(sha((String)rows.getFirst().get("body_html"))))
   throw new WorkflowViolation("document_rendition_not_stored");
  return rows.getFirst();
 }
 /** The person signing must have been handed this very version; any later change to the document needs a new review. */
 void requireReviewed(OperationWorkflow.Actor actor,OperationWorkflow.Item item){
  if(!reviewed(actor,item))throw new WorkflowViolation("document_not_reviewed");
 }
 boolean reviewed(OperationWorkflow.Actor actor,OperationWorkflow.Item item){return reviewed(actor,item,SIGNING_REVIEW);}
 boolean reviewed(OperationWorkflow.Actor actor,OperationWorkflow.Item item,String review){
  Long seen=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND facility_id=? AND item_id=? "+
   "AND action=? AND actor_id=? AND item_version=? AND field_digest=?",Long.class,actor.cell(),actor.facility(),item.id(),
   review,actor.actor(),item.version(),sha(encode(new TreeMap<>(item.fields()))));
  return seen!=null&&seen>0;
 }
 ESignatureProvider.SignatureRequest signatureRequest(OperationWorkflow.Actor actor,UUID id){
  return scoped(actor,()->{
   OperationWorkflow.Item item=getLocked("M31",id,false);
   if(!"DOCUMENT".equals(item.recordType()))throw new WorkflowViolation("record_type_denied");
   // what the provider is asked to sign is the stored content this signer has reviewed
   var stored=signableRendition(actor,item);
   requireReviewed(actor,item);
   return new ESignatureProvider.SignatureRequest(id,(String)stored.get("content_digest"),actor.actor(),(String)stored.get("language"));
  });
 }
 public OperationWorkflow.Item one(OperationWorkflow.Actor actor,String module,UUID itemId){
  actor.require(module.toLowerCase(Locale.ROOT)+":read");
  ModuleCatalog.require(module);
  return scoped(actor,()->getLocked(module,itemId,false));
 }
 public List<OperationWorkflow.Item> list(OperationWorkflow.Actor actor,String module,int limit){return list(actor,module,limit,0);}
 /** The records of a module, newest change first, a page at a time: a hospital has more machines and repairs than one page holds. */
 public List<OperationWorkflow.Item> list(OperationWorkflow.Actor actor,String module,int limit,int offset){
  actor.require(module.toLowerCase(Locale.ROOT)+":read");
  ModuleCatalog.require(module);
  if(limit<1||limit>100)throw new WorkflowViolation("invalid_limit");
  if(offset<0||offset>100_000)throw new WorkflowViolation("invalid_range");
  return scoped(actor,()->queryItems(
   "SELECT * FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND module_id=? " +
   "ORDER BY updated_at DESC,id LIMIT ? OFFSET ?",actor.cell(),actor.facility(),module,limit,offset));
 }

 /** The stock balances table is authoritative. Item.fields.quantity is only a request hint. */
 public record StockMovementRequest(String movement,String lot,String bin,long quantity,
                String referenceCode,long expectedVersion,UUID commandId){}
 public record StockBalanceView(String lot,String bin,long onHand,long reserved,long held,long available,long version){}
 private static String code(String value){
  if(value==null||!value.matches("[A-Za-z0-9_.:/-]{1,160}"))
   throw new WorkflowViolation("invalid_reference");
  return value;
 }
 private StockBalanceView loadBalance(UUID item,String lot,String bin,boolean lock){
  List<StockBalanceView> values=jdbc.query(
   "SELECT lot_code,bin_code,on_hand,reserved,held,version FROM medicuria_operations.stock_balances " +
   "WHERE item_id=? AND lot_code=? AND bin_code=?"+(lock?" FOR UPDATE":""),
   (rs,i)->new StockBalanceView(rs.getString("lot_code"),rs.getString("bin_code"),
     rs.getLong("on_hand"),rs.getLong("reserved"),rs.getLong("held"),
     rs.getLong("on_hand")-rs.getLong("reserved")-rs.getLong("held"),
     rs.getLong("version")),item,lot,bin);
  if(values.size()!=1)throw new WorkflowViolation("stock_balance_not_found");
  return values.getFirst();
 }
 public List<StockBalanceView> balances(OperationWorkflow.Actor actor,UUID stockItem){
  actor.require("m22:read");
  return scoped(actor,()->{
   var item=getLocked("M22",stockItem,false);
   if(!"STOCK_ITEM".equals(item.recordType()))throw new WorkflowViolation("record_type_denied");
   return jdbc.query(
    "SELECT lot_code,bin_code,on_hand,reserved,held,version FROM medicuria_operations.stock_balances " +
    "WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY lot_code,bin_code LIMIT 100",
    (rs,i)->new StockBalanceView(rs.getString("lot_code"),rs.getString("bin_code"),
     rs.getLong("on_hand"),rs.getLong("reserved"),rs.getLong("held"),
     rs.getLong("on_hand")-rs.getLong("reserved")-rs.getLong("held"),
     rs.getLong("version")),actor.cell(),actor.facility(),stockItem);
  });
 }
 private boolean receiptProof(OperationWorkflow.Actor actor,OperationWorkflow.Item item,
                         StockLedger.Movement movement,String ref){
  String kind=switch(movement){
   case RECEIVE -> "stock_receipt";
   case RETURN -> "stock_return";
   default -> "";
  };
  if(kind.isEmpty())return true;
  Long count=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.external_evidence " +
   "WHERE cell_id=? AND facility_id=? AND item_id=? AND for_action=? AND expected_version=? " +
   "AND evidence_kind=? AND external_ref=? AND approver_id<>? AND revoked_at IS NULL " +
   "AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",
   Long.class,actor.cell(),actor.facility(),item.id(),movement.name()+"_STOCK",
   item.version(),kind,ref,item.createdBy());
  return count!=null&&count>0;
 }
 public StockBalanceView moveStock(OperationWorkflow.Actor actor,UUID stockItem,StockMovementRequest req){
  Objects.requireNonNull(req);
  if(req.commandId()==null||req.expectedVersion()<1||req.quantity()<1||req.quantity()>1_000_000)
   throw new WorkflowViolation("invalid_stock_movement");
  String lot=code(req.lot()),bin=code(req.bin()),reference=code(req.referenceCode());
  final StockLedger.Movement movement;
  try{movement=StockLedger.Movement.valueOf(Objects.requireNonNull(req.movement()));}
  catch(IllegalArgumentException | NullPointerException e){throw new WorkflowViolation("movement_not_allowed");}
  if(movement==StockLedger.Movement.ADJUST)
   throw new WorkflowViolation("signed_adjustment_review_required");
  String permission=switch(movement){
   case RECEIVE -> "m22:receive"; case RESERVE -> "m22:reserve"; case ISSUE -> "m22:issue";
   case RELEASE -> "m22:release"; case RETURN -> "m22:return";
   default -> throw new WorkflowViolation("movement_not_allowed");
  };
  actor.require(permission);
  String fp=fingerprint("STOCK","M22",stockItem,req.expectedVersion(),movement.name(),
    Map.of("lot",lot,"bin",bin,"quantity",req.quantity(),"referenceCode",reference));
  return scoped(actor,()->{
   UUID replay=beginCommand(actor,req.commandId(),fp);
   if(replay!=null){
    getVersionedReplay("M22",replay,req.expectedVersion()+1);
    return loadBalance(stockItem,lot,bin,false);
   }
   StockControlService.requireNotFrozen(jdbc,actor);
    OperationWorkflow.Item item=getLocked("M22",stockItem,true);
   if(!"STOCK_ITEM".equals(item.recordType()))throw new WorkflowViolation("record_type_denied");
   org.medicuria.operations.domain.StockClassGuard.check(item.fields(),false);
   if(item.version()!=req.expectedVersion())throw new WorkflowViolation("stale_version");
   if(movement==StockLedger.Movement.RESERVE||movement==StockLedger.Movement.ISSUE){
    if(!Set.of("AVAILABLE","RESERVED").contains(item.status()))
     throw new WorkflowViolation("stock_not_released");
    Long expired=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_lots "+
     "WHERE item_id=? AND lot_code=? AND expiry_date<medicuria_operations.hospital_today()",Long.class,stockItem,lot);
    if(expired!=null&&expired>0)throw new WorkflowViolation("lot_expired");
    // Stock set aside for a department before the recall began is not handed out either.
    if(StockControlService.batchRecalled(jdbc,actor,lot))throw new WorkflowViolation("batch_recalled");
   }
   boolean trustedReceipt=receiptProof(actor,item,StockLedger.Movement.RECEIVE,reference);
   boolean trustedReturn=receiptProof(actor,item,StockLedger.Movement.RETURN,reference);
   jdbc.update("INSERT INTO medicuria_operations.stock_balances " +
    "(cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version) " +
    "VALUES(?,?,?,?,?,0,0,1) ON CONFLICT (cell_id,facility_id,item_id,lot_code,bin_code) DO NOTHING",
    actor.cell(),actor.facility(),stockItem,lot,bin);
   var current=loadBalance(stockItem,lot,bin,true);
   var b=StockLedger.apply(new StockLedger.Balance(current.onHand(),current.reserved(),current.held(),
    current.version()),movement,req.quantity(),trustedReceipt,trustedReturn,false);
   int affected=jdbc.update(
    "UPDATE medicuria_operations.stock_balances SET on_hand=?,reserved=?,held=?,version=? " +
    "WHERE cell_id=? AND facility_id=? AND item_id=? AND lot_code=? AND bin_code=? AND version=?",
    b.onHand(),b.reserved(),b.held(),b.version(),actor.cell(),actor.facility(),stockItem,lot,bin,current.version());
   if(affected!=1)throw new WorkflowViolation("stale_stock_balance");
   boolean recalled=(movement==StockLedger.Movement.RECEIVE||movement==StockLedger.Movement.RELEASE)
    &&StockControlService.keepHeldByRecall(jdbc,actor,stockItem,lot,bin,req.quantity());
   UUID movementId=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.stock_movements" +
    "(movement_id,cell_id,facility_id,item_id,lot_code,bin_code,movement,quantity,actor_id," +
    "command_id,reference_code) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    movementId,actor.cell(),actor.facility(),stockItem,lot,bin,movement.name(),req.quantity(),
    actor.actor(),req.commandId(),reference);
   // Every return is quarantined, whatever its condition, until StockControlService.disposeReturn decides it.
   if(movement==StockLedger.Movement.RETURN)
    jdbc.update("INSERT INTO medicuria_operations.stock_return_holds" +
     "(movement_id,cell_id,facility_id,item_id,lot_code,bin_code,quantity) VALUES (?,?,?,?,?,?,?)",
     movementId,actor.cell(),actor.facility(),stockItem,lot,bin,req.quantity());
   if(jdbc.update("UPDATE medicuria_operations.items SET version=?,last_actor=?,"+
     "updated_at=clock_timestamp() WHERE id=? AND module_id='M22' AND version=?",
     item.version()+1,actor.actor(),stockItem,item.version())!=1)
     throw new WorkflowViolation("stale_version");
   var next=new OperationWorkflow.Item(item.id(),item.cell(),item.facility(),item.module(),
    item.recordType(),item.status(),item.version()+1,item.createdBy(),actor.actor(),item.fields());
   recordChange(actor,req.commandId(),next,"STOCK_"+movement.name(),item.status());
   completeCommand(actor,req.commandId(),next);
   if(recalled)return loadBalance(stockItem,lot,bin,false);
   return new StockBalanceView(lot,bin,b.onHand(),b.reserved(),b.held(),b.available(),b.version());
  });
 }

 
 /**
  * Read-only domain projections. Source data is in authoritative cell-scoped tables
  * and is never queried outside the current RLS-verified transaction.
  * The clinical patient encounter and signed document bytes are deliberately excluded.
  */
 public Map<String,Object> details(OperationWorkflow.Actor actor,String module,UUID id){
  ModuleCatalog.require(module);
  actor.require(module.toLowerCase(Locale.ROOT)+":read");
  return scoped(actor,()->{
   var item=getLocked(module,id,false);
   List<Map<String,Object>> rows=switch(module){
    case "M21" -> jdbc.queryForList("SELECT supplier_ref,purchase_ref,amount_minor,currency,"+
     "state,receipt_ref,invoice_ref,ordered_at FROM medicuria_operations.procurement_orders "+
     "WHERE cell_id=? AND facility_id=? AND item_id=?",actor.cell(),actor.facility(),id);
    case "M22" -> jdbc.queryForList("SELECT lot_code,bin_code,on_hand,reserved,held,version "+
     "FROM medicuria_operations.stock_balances WHERE cell_id=? AND facility_id=? AND item_id=? "+
     "ORDER BY lot_code,bin_code LIMIT 100",actor.cell(),actor.facility(),id);
    case "M23" -> jdbc.queryForList("SELECT asset_ref,technician_ref,inspection_ref,"+
     "state,due_at,verified_at FROM medicuria_operations.maintenance_orders "+
     "WHERE cell_id=? AND facility_id=? AND item_id=?",actor.cell(),actor.facility(),id);
    case "M25" -> jdbc.queryForList("SELECT vehicle_ref,driver_ref,origin_ref,destination_ref,"+
     "state,assigned_at,ended_at FROM medicuria_operations.transport_assignments "+
     "WHERE cell_id=? AND facility_id=? AND item_id=?",actor.cell(),actor.facility(),id);
    case "M29" -> jdbc.queryForList("SELECT config_key,schema_version,item_version,"+
     "content_digest,published_by,effective_at,change_impact,publication_kind,rollback_of,published_at,superseded_at,superseded_by "+
     "FROM medicuria_operations.facility_publications WHERE cell_id=? AND facility_id=? AND item_id=? "+
     "ORDER BY item_version DESC LIMIT 50",actor.cell(),actor.facility(),id);
    case "M31" -> jdbc.queryForList("SELECT document_version,disposition,content_digest,"+
     "signature_ref,previous_ref,actor_id,occurred_at,language,retention_code,render_version,"+
     "field_schema_digest FROM medicuria_operations.document_versions "+
     "WHERE cell_id=? AND facility_id=? AND item_id=? "+
     "ORDER BY document_version DESC LIMIT 50",actor.cell(),actor.facility(),id);
    case "M37" -> jdbc.queryForList("SELECT recipient_ref,template_ref,channel,state,"+
     "delivery_ref,delivery_attempts,next_attempt_at,acknowledged_by,updated_at "+
     "FROM medicuria_operations.notification_jobs WHERE cell_id=? AND facility_id=? AND item_id=?",
     actor.cell(),actor.facility(),id);
    default -> throw new WorkflowViolation("unknown_module");
   };
   // Not all types own a separate materialized detail row (e.g. supplier/vehicle).
   var out=new LinkedHashMap<String,Object>();
   out.put("module",module);out.put("itemId",item.id().toString());
   out.put("aggregateVersion",item.version());out.put("rows",rows);
   if(module.equals("M31")&&"DOCUMENT".equals(item.recordType()))
    out.put("printEvents",jdbc.queryForList("SELECT print_sequence,document_version,language,purpose,"+
     "content_digest,render_version,field_schema_digest,actor_id,printed_at FROM "+
     "medicuria_operations.document_print_events WHERE cell_id=? AND facility_id=? AND item_id=? "+
     "ORDER BY print_sequence DESC LIMIT 50",actor.cell(),actor.facility(),id));
   return out;
  });
 }

}
