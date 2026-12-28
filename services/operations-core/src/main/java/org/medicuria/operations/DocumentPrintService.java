package org.medicuria.operations;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M31-S04 stored document renditions and the M31-S06 archive with controlled print release. Everything runs inside
 * OperationsStore's scoped, RLS-verified transaction. A print is the existing PRINT transition (print event, audit, outbox)
 * plus the stored rendition it releases: either all of it commits or none of it.
 */
@Service
public final class DocumentPrintService {
 public record SaveContent(Map<String,Object> values,String language,long expectedVersion,UUID commandId){}
 public record PrintRequest(long documentVersion,long expectedVersion,String printPurpose,String printKind,UUID commandId){}
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 public DocumentPrintService(OperationsStore store,JdbcTemplate jdbc){
  this.store=Objects.requireNonNull(store);this.jdbc=Objects.requireNonNull(jdbc);
 }
 private static long number(Object v){return ((Number)v).longValue();}
 private static Instant instant(Object v){return ((java.sql.Timestamp)v).toInstant();}
 private static String stamp(Object v){return instant(v).truncatedTo(ChronoUnit.SECONDS).toString();}
 static String storageRef(UUID id,long version){return "m31-document-rendition:"+id+":"+version;}

 // ------------------------------------------------------------------ content (M31-S04)
 private record Template(UUID id,String title,String schemaVersion,long definitionVersion,Map<String,Object> definition,
  String renderVersion,String fieldSchemaDigest){}
 /** A draft follows its published template; a signed document keeps the template it was signed with, even once retired. */
 private Template template(OperationWorkflow.Actor a,OperationWorkflow.Item item){
  UUID id;
  if("DOCUMENT_DRAFT".equals(item.status())){
   try{id=UUID.fromString(String.valueOf(item.fields().get("templateRef")));}
   catch(IllegalArgumentException e){throw new WorkflowViolation("document_template_not_published");}
  }else id=jdbc.queryForObject("SELECT template_ref FROM medicuria_operations.document_versions WHERE cell_id=? AND facility_id=? "+
   "AND item_id=? AND disposition IN('SIGNED','RESIGNED') ORDER BY document_version DESC LIMIT 1",UUID.class,a.cell(),a.facility(),item.id());
  var rows=jdbc.queryForList("SELECT i.status,i.fields->>'title' title,i.fields->>'schemaVersion' schema_version,d.definition_version,"+
   "d.definition::text body,d.render_version,d.field_schema_digest FROM medicuria_operations.items i "+
   "LEFT JOIN medicuria_operations.template_definitions d ON d.cell_id=i.cell_id AND d.facility_id=i.facility_id AND d.item_id=i.id "+
   "AND d.content_digest=i.fields->>'contentDigest' WHERE i.cell_id=? AND i.facility_id=? AND i.id=? AND i.module_id='M31' "+
   "AND i.record_type='TEMPLATE' ORDER BY d.definition_version DESC LIMIT 1",a.cell(),a.facility(),id);
  if(rows.isEmpty()||"DOCUMENT_DRAFT".equals(item.status())&&!"PUBLISHED".equals(rows.getFirst().get("status")))
   throw new WorkflowViolation("document_template_not_published");
  var r=rows.getFirst();
  if(r.get("body")==null)throw new WorkflowViolation("document_template_definition_missing");
  return new Template(id,(String)r.get("title"),(String)r.get("schema_version"),number(r.get("definition_version")),
   store.decode((String)r.get("body")),(String)r.get("render_version"),(String)r.get("field_schema_digest"));
 }
 /** Writing document content is for authors (m31:create) or correctors (m31:amend). */
 private static void requireAuthor(OperationWorkflow.Actor a){
  if(!a.permissions().contains("m31:create"))a.require("m31:amend");
 }
 /** Loads a document whose content may still be edited: a draft needs m31:create, a signed one m31:amend. Any other state is frozen. */
 private OperationWorkflow.Item openDocument(OperationWorkflow.Actor a,UUID id,boolean lock){
  var item=store.getLocked("M31",id,lock);
  if(!"DOCUMENT".equals(item.recordType()))throw new WorkflowViolation("record_type_denied");
  switch(item.status()){
   case "DOCUMENT_DRAFT" -> a.require("m31:create");
   case "DOCUMENT_SIGNED" -> a.require("m31:amend");
   default -> throw new WorkflowViolation("document_content_frozen");
  }
  return item;
 }
 /** The template definition with the stored values, digest and page of the document; atVersion null means the latest stored version. */
 private Map<String,Object> contentView(OperationWorkflow.Actor a,OperationWorkflow.Item item,Long atVersion){
  var t=template(a,item);
  var rows=jdbc.queryForList("SELECT item_version,language,field_values::text v,body_html,content_digest FROM medicuria_operations.document_renditions "+
   "WHERE cell_id=? AND facility_id=? AND item_id=? AND (?::bigint IS NULL OR item_version=?) ORDER BY item_version DESC LIMIT 1",
   a.cell(),a.facility(),item.id(),atVersion,atVersion);
  var out=new LinkedHashMap<String,Object>();
  out.put("itemId",item.id().toString());out.put("itemVersion",item.version());out.put("status",item.status());
  out.put("definition",t.definition());
  if(rows.isEmpty()){out.put("values",Map.of());out.put("language",item.fields().getOrDefault("language","en"));return out;}
  var r=rows.getFirst();
  out.put("values",store.decode((String)r.get("v")));out.put("language",r.get("language"));
  out.put("contentDigest",r.get("content_digest"));out.put("storageRef",storageRef(item.id(),number(r.get("item_version"))));
  out.put("html",r.get("body_html"));
  return out;
 }
 /** The content of an editable document, for its author. Needs m31:create or m31:amend. */
 public Map<String,Object> content(OperationWorkflow.Actor actor,UUID id){
  requireAuthor(actor);
  return store.scoped(actor,()->contentView(actor,openDocument(actor,id,false),null));
 }
 /** The stored bytes with this digest, for an author of the open document or for a signer who opened this version for signature. */
 public Map<String,Object> rendition(OperationWorkflow.Actor actor,UUID id,String digest){
  if(digest==null||!digest.matches("[a-f0-9]{64}"))throw new WorkflowViolation("not_found");
  boolean signer=actor.permissions().contains("m31:sign");
  if(!signer)requireAuthor(actor);
  return store.scoped(actor,()->{
   var item=store.getLocked("M31",id,false);
   if(!"DOCUMENT".equals(item.recordType()))throw new WorkflowViolation("record_type_denied");
   if(!(signer&&digest.equals(item.fields().get("contentDigest"))&&(store.reviewed(actor,item)||store.reviewed(actor,item,NativeSigningService.COUNTERSIGN_REVIEW))))openDocument(actor,id,false);
   var rows=jdbc.queryForList("SELECT language,body_html FROM medicuria_operations.document_renditions WHERE cell_id=? AND facility_id=? "+
    "AND item_id=? AND content_digest=? ORDER BY item_version DESC LIMIT 1",actor.cell(),actor.facility(),id,digest);
   if(rows.isEmpty()||!digest.equals(store.sha((String)rows.getFirst().get("body_html"))))throw new WorkflowViolation("not_found");
   return Map.of("itemId",id.toString(),"contentDigest",digest,"language",rows.getFirst().get("language"),"html",rows.getFirst().get("body_html"));
  });
 }
 /**
  * Stores the rendition that will be signed. The digest and storage reference are derived here, never taken from the client.
  * On a signed document this only prepares the amended content; the signed version stays in force until AMEND.
  */
 public Map<String,Object> saveContent(OperationWorkflow.Actor actor,UUID id,SaveContent req){
  requireAuthor(actor);
  if(req==null||req.values()==null||req.commandId()==null||req.expectedVersion()<1||req.language()==null||!req.language().matches("en|fr"))
   throw new WorkflowViolation("invalid_document_content");
  String hash=store.fingerprint("DOCUMENT_CONTENT","M31",id,req.expectedVersion(),"SAVE_CONTENT",
   Map.of("language",req.language(),"values",new TreeMap<>(req.values())));
  return store.scoped(actor,()->{
   UUID previous=store.beginCommand(actor,req.commandId(),hash);
   if(previous!=null){
    var replay=store.getVersionedReplay("M31",previous,req.expectedVersion()+1);
    return contentView(actor,replay,replay.version());
   }
   var before=openDocument(actor,id,true);
   if(before.version()!=req.expectedVersion())throw new WorkflowViolation("stale_version");
   boolean draft="DOCUMENT_DRAFT".equals(before.status());
   if(!draft&&!req.language().equals(before.fields().get("language")))throw new WorkflowViolation("invalid_document_content");
   var t=template(actor,before);
   var values=M31DocumentRenderer.values(t.definition(),req.values());
   String html=M31DocumentRenderer.body(id,String.valueOf(before.fields().get("title")),t.title(),t.schemaVersion(),req.language(),t.definition(),values);
   String digest=store.sha(html);
   long version=before.version()+1;
   Map<String,Object> fields=new LinkedHashMap<>(before.fields());
   if(draft){fields.put("contentDigest",digest);fields.put("storageRef",storageRef(id,version));fields.put("language",req.language());}
   jdbc.update("INSERT INTO medicuria_operations.document_renditions(cell_id,facility_id,item_id,item_version,template_ref,"+
    "template_definition_version,language,render_version,field_schema_digest,field_values,body_html,content_digest,created_by) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?::jsonb,?,?,?)",actor.cell(),actor.facility(),id,version,t.id(),t.definitionVersion(),req.language(),
    t.renderVersion(),t.fieldSchemaDigest(),store.encode(values),html,digest,actor.actor());
   if(jdbc.update("UPDATE medicuria_operations.items SET version=?,last_actor=?,fields=?::jsonb,updated_at=clock_timestamp() "+
     "WHERE id=? AND module_id='M31' AND version=?",version,actor.actor(),store.encode(fields),id,before.version())!=1)
    throw new WorkflowViolation("stale_version");
   var next=store.getLocked("M31",id,false);
   store.recordChange(actor,req.commandId(),next,"SAVE_CONTENT",before.status());
   store.completeCommand(actor,req.commandId(),next);
   return contentView(actor,next,version);
  });
 }

 // ------------------------------------------------------------------ archive and print (M31-S06)
 private static final String ARCHIVE="SELECT i.id,i.fields->>'title' title,i.fields->>'patientRef' patient_ref,i.status,i.version,v.document_version,v.language,"+
  "v.retention_code,v.render_version,v.content_digest,v.signature_ref,v.actor_id signed_by,v.occurred_at signed_at,"+
  "c.retention_period_months,c.status retention_status,c.review_basis_ref,"+
  "v.occurred_at+make_interval(months=>c.retention_period_months) retention_review_at,"+
  "r.item_version rendition_version,p.prints,p.last_printed_at,e.known,e.live,g.given,"+
  "medicuria_operations.m31_countersignatures_needed(i.cell_id,i.facility_id,v.template_ref::text) needed "+
  "FROM medicuria_operations.items i "+
  "LEFT JOIN LATERAL(SELECT * FROM medicuria_operations.document_versions x WHERE x.cell_id=i.cell_id AND x.facility_id=i.facility_id "+
  " AND x.item_id=i.id AND x.disposition IN('SIGNED','RESIGNED') ORDER BY x.document_version DESC LIMIT 1) v ON true "+
  "LEFT JOIN medicuria_operations.document_retention_catalogue c ON c.cell_id=i.cell_id AND c.facility_id=i.facility_id AND c.retention_code=v.retention_code "+
  "LEFT JOIN LATERAL(SELECT x.item_version FROM medicuria_operations.document_renditions x WHERE x.cell_id=i.cell_id AND x.facility_id=i.facility_id "+
  " AND x.item_id=i.id AND x.content_digest=v.content_digest AND x.language=v.language AND x.render_version=v.render_version "+
  " AND x.field_schema_digest=v.field_schema_digest ORDER BY x.item_version DESC LIMIT 1) r ON true "+
  "LEFT JOIN LATERAL(SELECT count(*) prints,max(x.printed_at) last_printed_at FROM medicuria_operations.document_print_events x "+
  " WHERE x.cell_id=i.cell_id AND x.facility_id=i.facility_id AND x.item_id=i.id AND x.document_version=v.document_version) p ON true "+
  // the independent evidence or the native signature this version was signed with; a lapsed issuance window or key is not a revocation, a leaked key is
  "LEFT JOIN LATERAL(SELECT count(*) known,count(*) FILTER(WHERE q.ok) live FROM(SELECT x.revoked_at IS NULL ok FROM medicuria_operations.external_evidence x "+
  " WHERE x.cell_id=i.cell_id AND x.facility_id=i.facility_id AND x.item_id=i.id AND x.evidence_kind='verified_signature' "+
  " AND x.for_action IN('SIGN','RESIGN') AND x.expected_version=v.document_version-1 AND x.external_ref=v.signature_ref "+
  " UNION ALL SELECT c.revoke_reason IS DISTINCT FROM 'KEY_COMPROMISE' AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m31_signature_revocations w "+
  "  WHERE w.signature_id=s.signature_id) FROM medicuria_operations.m31_signatures s JOIN medicuria_operations.m31_signer_credentials c "+
  "  ON c.cell_id=s.cell_id AND c.facility_id=s.facility_id AND c.credential_id=s.credential_id WHERE s.cell_id=i.cell_id AND s.facility_id=i.facility_id "+
  "  AND s.subject_type='M31_DOCUMENT' AND s.subject_id=i.id AND s.subject_version=v.document_version AND s.signature_role='AUTHOR' "+
  "  AND s.content_digest=v.content_digest AND 'native:'||s.signature_id=v.signature_ref) q) e ON true "+
  "LEFT JOIN LATERAL(SELECT count(DISTINCT s.signer_id) given FROM medicuria_operations.m31_signatures s JOIN medicuria_operations.m31_signer_credentials c "+
  "  ON c.cell_id=s.cell_id AND c.facility_id=s.facility_id AND c.credential_id=s.credential_id WHERE s.cell_id=i.cell_id AND s.facility_id=i.facility_id "+
  "  AND s.subject_type='M31_DOCUMENT' AND s.subject_id=i.id AND s.subject_version=v.document_version AND s.signature_role='COUNTERSIGN' "+
  "  AND s.content_digest=v.content_digest AND c.revoke_reason IS DISTINCT FROM 'KEY_COMPROMISE' "+
  "  AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m31_signature_revocations w WHERE w.signature_id=s.signature_id)) g ON true "+
  "WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M31' AND i.record_type='DOCUMENT' ";
 /** The stable reason a document cannot be printed, or null. The release and the archive listing share this one decision. */
 private static String refusal(Map<String,Object> r){
  if("DOCUMENT_AMENDED".equals(r.get("status")))return "document_version_superseded";
  if(!"DOCUMENT_SIGNED".equals(r.get("status"))||r.get("document_version")==null)return "document_not_signed";
  if(r.get("language")==null||r.get("render_version")==null)return "document_not_printable";
  if(number(r.get("known"))==0)return "document_signature_unverified";
  if(number(r.get("live"))==0)return "document_signature_revoked";
  if(number(r.get("given"))<number(r.get("needed")))return "document_countersignature_missing";
  return r.get("rendition_version")==null?"document_rendition_not_stored":null;
 }
 /** One archive line: the document, who may print it, its retention code and, when printing is refused, why. */
 private static Map<String,Object> view(OperationWorkflow.Actor a,Map<String,Object> r){
  var out=new LinkedHashMap<String,Object>();
  out.put("itemId",r.get("id").toString());out.put("title",r.get("title"));out.put("status",r.get("status"));
  // The patient record the document is about (opaque M01 id), when the document was written for a patient (drawing 21 archive column).
  out.put("patientRef",r.get("patient_ref"));
  out.put("itemVersion",r.get("version"));out.put("documentVersion",r.get("document_version"));out.put("language",r.get("language"));
  out.put("contentDigest",r.get("content_digest"));out.put("signatureRef",r.get("signature_ref"));
  out.put("signedAt",r.get("signed_at")==null?null:instant(r.get("signed_at")).toString());
  out.put("accessScope",Map.of("facilityId",a.facility().toString(),"readPermission","m31:read","printPermission","m31:print",
   "canPrint",a.permissions().contains("m31:print")));
  out.put("retentionCode",r.get("retention_code"));out.put("retentionPeriodMonths",r.get("retention_period_months"));
  out.put("retentionCodeStatus",r.get("retention_status"));out.put("retentionBasisRef",r.get("review_basis_ref"));
  out.put("retentionReviewAt",r.get("retention_review_at")==null?null:instant(r.get("retention_review_at")).toString());
  out.put("printCount",r.get("prints"));
  out.put("lastPrintedAt",r.get("last_printed_at")==null?null:instant(r.get("last_printed_at")).toString());
  out.put("printRefusal",refusal(r));
  return out;
 }
 private Map<String,Object> row(OperationWorkflow.Actor a,UUID id){
  var rows=jdbc.queryForList(ARCHIVE+"AND i.id=?",a.cell(),a.facility(),id);
  if(rows.isEmpty())throw new WorkflowViolation("not_found");
  return rows.getFirst();
 }
 /** The document archive, newest first, optionally of one status. Needs m31:read. */
 public List<Map<String,Object>> archive(OperationWorkflow.Actor actor,String status,int limit,int offset){
  actor.require("m31:read");
  if(limit<1||limit>100||offset<0||offset>1_000_000)throw new WorkflowViolation("invalid_limit");
  return store.scoped(actor,()->jdbc.queryForList(ARCHIVE+"AND (?::text IS NULL OR i.status=?) ORDER BY i.created_at DESC,i.id LIMIT ? OFFSET ?",
   actor.cell(),actor.facility(),status,status,limit,offset).stream().map(r->view(actor,r)).toList());
 }
 /**
  * Prints recorded in a window of at most 36 hours (the caller's facility day), counts only: this person's own prints by document title
  * ("from this desk") and the facility total. No patient data, no content. m31:read.
  */
 public Map<String,Object> printSummary(OperationWorkflow.Actor actor,java.time.Instant from,java.time.Instant to){
  actor.require("m31:read");
  if(from==null||to==null||!to.isAfter(from)||java.time.Duration.between(from,to).toHours()>36)throw new WorkflowViolation("invalid_window");
  return store.scoped(actor,()->{
   var mine=new LinkedHashMap<String,Object>();long mineTotal=0;
   var start=java.sql.Timestamp.from(from);var end=java.sql.Timestamp.from(to);
   // Two print logs: signed M31 documents (document_print_events) and every other printed document, reception's cards, slips, tickets and
   // lists included (m31_print_releases, V960). A print is written to one of them only, so nothing is counted twice.
   for(var r:jdbc.queryForList("SELECT p.title,count(*) AS n FROM ("+
     "SELECT COALESCE(NULLIF(i.fields->>'title',''),'—') AS title FROM medicuria_operations.document_print_events e "+
     "JOIN medicuria_operations.items i ON i.cell_id=e.cell_id AND i.facility_id=e.facility_id AND i.id=e.item_id "+
     "WHERE e.cell_id=? AND e.facility_id=? AND e.actor_id=? AND e.printed_at>=? AND e.printed_at<? "+
     "UNION ALL SELECT COALESCE(l.document_title,l.document_kind)::text FROM medicuria_operations.m31_print_releases l "+
     "WHERE l.cell_id=? AND l.facility_id=? AND l.actor_id=? AND l.printed_at>=? AND l.printed_at<?) p GROUP BY 1 ORDER BY 2 DESC,1 LIMIT 12",
     actor.cell(),actor.facility(),actor.actor(),start,end,actor.cell(),actor.facility(),actor.actor(),start,end)){
    long n=((Number)r.get("n")).longValue();mine.put((String)r.get("title"),n);mineTotal+=n;
   }
   Long all=jdbc.queryForObject("SELECT (SELECT count(*) FROM medicuria_operations.document_print_events WHERE cell_id=? AND facility_id=? AND printed_at>=? AND printed_at<?)+"+
     "(SELECT count(*) FROM medicuria_operations.m31_print_releases WHERE cell_id=? AND facility_id=? AND printed_at>=? AND printed_at<?)",
    Long.class,actor.cell(),actor.facility(),start,end,actor.cell(),actor.facility(),start,end);
   var out=new LinkedHashMap<String,Object>();
   out.put("from",from.toString());out.put("to",to.toString());out.put("mineByTitle",mine);out.put("mineTotal",mineTotal);out.put("facilityTotal",all==null?0:all);
   return out;
  });
 }
 /** The one right of the patient portal's service client here. No staff job holds it: staff read documents through the archive. */
 static final String PORTAL_READ="documents:patient_portal_read";
 /** This patient's signed documents, title and date only. The portal shows those its own staff released and nothing else. */
 public List<Map<String,Object>> portalDocuments(OperationWorkflow.Actor actor,UUID patient){
  actor.require(PORTAL_READ);
  return store.scoped(actor,()->jdbc.queryForList(ARCHIVE+"AND i.fields->>'patientRef'=? ORDER BY i.created_at DESC,i.id LIMIT 200",actor.cell(),actor.facility(),patient.toString())
   .stream().filter(r->refusal(r)==null).map(DocumentPrintService::portalView).toList());
 }
 /**
  * The signed page of one document, exactly as it was signed. Another patient's document, an unsigned or withdrawn one and an unknown number get the
  * same answer, so nothing is learned from asking.
  */
 public Map<String,Object> portalDocument(OperationWorkflow.Actor actor,UUID patient,UUID id){
  actor.require(PORTAL_READ);
  return store.scoped(actor,()->{
   var r=row(actor,id);
   if(!patient.toString().equals(r.get("patient_ref"))||refusal(r)!=null)throw new WorkflowViolation("not_found");
   String html=jdbc.queryForObject("SELECT body_html FROM medicuria_operations.document_renditions WHERE cell_id=? AND facility_id=? AND item_id=? AND item_version=?",
    String.class,actor.cell(),actor.facility(),id,r.get("rendition_version"));
   if(!store.sha(html).equals(r.get("content_digest")))throw new WorkflowViolation("not_found");
   var out=portalView(r);out.put("html",html);return out;
  });
 }
 private static Map<String,Object> portalView(Map<String,Object> r){
  var out=new LinkedHashMap<String,Object>();
  out.put("itemId",r.get("id").toString());out.put("title",r.get("title"));out.put("language",r.get("language"));
  out.put("signedAt",instant(r.get("signed_at")).toString());
  return out;
 }
 /** One archived document with its last 50 versions and last 50 prints. Needs m31:read. */
 public Map<String,Object> document(OperationWorkflow.Actor actor,UUID id){
  actor.require("m31:read");
  return store.scoped(actor,()->{
   var out=view(actor,row(actor,id));
   out.put("versions",jdbc.queryForList("SELECT document_version AS \"documentVersion\",disposition,language,content_digest AS \"contentDigest\","+
    "retention_code AS \"retentionCode\",occurred_at AS \"recordedAt\" FROM medicuria_operations.document_versions "+
    "WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY document_version DESC LIMIT 50",actor.cell(),actor.facility(),id));
   out.put("prints",jdbc.queryForList("SELECT e.print_id::text AS \"printId\",e.print_sequence AS \"printSequence\",e.document_version AS \"documentVersion\","+
    "l.print_kind AS \"printKind\",l.copy_number AS \"copyNumber\",e.purpose,e.actor_id::text AS \"printedBy\",e.printed_at AS \"printedAt\" "+
    "FROM medicuria_operations.document_print_events e LEFT JOIN medicuria_operations.document_print_releases l ON l.print_id=e.print_id "+
    "WHERE e.cell_id=? AND e.facility_id=? AND e.item_id=? ORDER BY e.print_sequence DESC LIMIT 50",actor.cell(),actor.facility(),id));
   // The hospital's usual reasons for a print, to pick from; any other reason may be typed.
   out.put("printPurposes",FacilitySettings.valueOrDefault(jdbc,actor.cell(),actor.facility(),"M31","document_print_purposes"));
   return out;
  });
 }
 /**
  * Releases the stored rendition of the current signed version. The same command returns the same print, so a lost response
  * never creates a second one, but only while the document is still printable and that version is still current.
  */
 public Map<String,Object> release(OperationWorkflow.Actor actor,UUID id,PrintRequest req){
  actor.require("m31:print");
  if(req==null||req.commandId()==null||req.expectedVersion()<1||req.documentVersion()<1||req.printPurpose()==null
    ||req.printPurpose().isBlank()||req.printKind()==null||!req.printKind().matches("ORIGINAL|COPY|REPRINT"))
   throw new WorkflowViolation("invalid_print_request");
  String purpose=req.printPurpose().strip();
  String hash=store.fingerprint("PRINT_RELEASE","M31",id,req.expectedVersion(),req.printKind(),
   Map.of("purpose",purpose,"documentVersion",req.documentVersion()));
  return store.scoped(actor,()->{
   store.getLocked("M31",id,true);
   var document=row(actor,id);
   String refused=refusal(document);
   if(refused!=null)throw new WorkflowViolation(refused);
   if(number(document.get("document_version"))!=req.documentVersion())throw new WorkflowViolation("document_version_superseded");
   var prior=jdbc.queryForList("SELECT print_id,request_hash FROM medicuria_operations.document_print_releases "+
    "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",actor.cell(),actor.facility(),actor.actor(),req.commandId());
   if(!prior.isEmpty()){
    if(!hash.equals(prior.getFirst().get("request_hash")))throw new WorkflowViolation("idempotency_collision");
    return released(actor,id,(UUID)prior.getFirst().get("print_id"),true);
   }
   // The document is locked above, so two prints never get the same copy number.
   long copy=1+Objects.requireNonNull(jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.document_print_releases "+
    "WHERE cell_id=? AND facility_id=? AND item_id=? AND document_version=?",Long.class,actor.cell(),actor.facility(),id,req.documentVersion()));
   if(req.printKind().equals("ORIGINAL")!=(copy==1))throw new WorkflowViolation("document_print_kind_invalid");
   store.transition(actor,"M31",id,new OperationsApi.TransitionItem("PRINT",req.expectedVersion(),
    Map.of("printPurpose",purpose,"language",document.get("language")),req.commandId()));
   UUID printId=jdbc.queryForObject("SELECT print_id FROM medicuria_operations.document_print_events WHERE cell_id=? AND facility_id=? "+
    "AND item_id=? ORDER BY print_sequence DESC LIMIT 1",UUID.class,actor.cell(),actor.facility(),id);
   jdbc.update("INSERT INTO medicuria_operations.document_print_releases(print_id,cell_id,facility_id,item_id,document_version,"+
    "rendition_version,content_digest,print_kind,copy_number,actor_id,command_id,request_hash) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    printId,actor.cell(),actor.facility(),id,req.documentVersion(),document.get("rendition_version"),document.get("content_digest"),
    req.printKind(),copy,actor.actor(),req.commandId(),hash);
   return released(actor,id,printId,false);
  });
 }
 /** The page of a print this person has just recorded, while it is still printable. It records nothing and gives no further copy number. */
 public Map<String,Object> printed(OperationWorkflow.Actor actor,UUID id,UUID printId){
  actor.require("m31:print");
  return store.scoped(actor,()->{
   String refused=refusal(row(actor,id));
   if(refused!=null)throw new WorkflowViolation(refused);
   if(Objects.requireNonNull(jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.document_print_releases WHERE cell_id=? AND facility_id=? "+
     "AND item_id=? AND print_id=? AND actor_id=? AND released_at>clock_timestamp()-make_interval(mins=>?)",Long.class,actor.cell(),actor.facility(),
     id,printId,actor.actor(),store.printSettings(actor,null).reopenMinutes()))<1)throw new WorkflowViolation("not_found");
   return released(actor,id,printId,true);
  });
 }
 /** The letterhead at the time of the print, in the same order as every other print (letterhead-model.ts): the hospital profile first, then the print
  * settings. The French name and the footers exist only in the print settings. */
 private SigningSettings.Branding letterhead(OperationWorkflow.Actor actor,java.sql.Timestamp at){
  var b=store.printSettings(actor,at).branding();
  var rows=jdbc.queryForList("SELECT hospital_name,address,phone,email FROM medicuria_operations.facility_profile_versions "+
   "WHERE cell_id=? AND facility_id=? AND changed_at<=? ORDER BY version DESC LIMIT 1",actor.cell(),actor.facility(),at);
  if(rows.isEmpty())return b;
  var p=rows.getFirst();
  String name=(String)p.get("hospital_name"),address=(String)p.get("address"),phone=(String)p.get("phone"),email=(String)p.get("email");
  String contact=phone==null?email:email==null?phone:phone+" · "+email;
  return new SigningSettings.Branding(name,b.nameFr()==null||b.nameFr().isBlank()?name:b.nameFr(),address==null?b.address():address,
   contact==null?b.contact():contact,b.footerEn(),b.footerFr());
 }
 /** Builds the page of a recorded print release from the stored body; also used to answer a repeated command. */
 private Map<String,Object> released(OperationWorkflow.Actor actor,UUID id,UUID printId,boolean replayed){
  var r=jdbc.queryForMap("SELECT l.print_kind,l.copy_number,l.document_version,l.content_digest,e.print_sequence,e.purpose,e.actor_id,e.printed_at,"+
   "v.language,v.signature_ref,v.actor_id signed_by,v.occurred_at signed_at,v.retention_code,d.body_html,i.version item_version "+
   "FROM medicuria_operations.document_print_releases l JOIN medicuria_operations.document_print_events e ON e.print_id=l.print_id "+
   "JOIN medicuria_operations.document_versions v ON v.cell_id=l.cell_id AND v.facility_id=l.facility_id AND v.item_id=l.item_id AND v.document_version=l.document_version "+
   "JOIN medicuria_operations.document_renditions d ON d.cell_id=l.cell_id AND d.facility_id=l.facility_id AND d.item_id=l.item_id AND d.item_version=l.rendition_version "+
   "JOIN medicuria_operations.items i ON i.cell_id=l.cell_id AND i.facility_id=l.facility_id AND i.id=l.item_id "+
   "WHERE l.cell_id=? AND l.facility_id=? AND l.item_id=? AND l.print_id=?",actor.cell(),actor.facility(),id,printId);
  String body=(String)r.get("body_html"),digest=(String)r.get("content_digest");
  // last check before the content leaves the service: the bytes are the ones that were signed
  if(!digest.equals(store.sha(body)))throw new WorkflowViolation("document_not_printable");
  var out=new LinkedHashMap<String,Object>();
  out.put("printId",printId.toString());out.put("itemId",id.toString());out.put("itemVersion",r.get("item_version"));
  out.put("documentVersion",r.get("document_version"));out.put("language",r.get("language"));out.put("contentDigest",digest);
  out.put("printSequence",r.get("print_sequence"));out.put("printKind",r.get("print_kind"));out.put("copyNumber",r.get("copy_number"));
  out.put("printedAt",stamp(r.get("printed_at")));out.put("replayed",replayed);
  out.put("html",M31DocumentRenderer.page(body,new M31DocumentRenderer.Issue(id,printId,number(r.get("document_version")),
   (String)r.get("language"),(String)r.get("print_kind"),number(r.get("copy_number")),number(r.get("print_sequence")),(String)r.get("purpose"),
   (UUID)r.get("actor_id"),stamp(r.get("printed_at")),(String)r.get("signature_ref"),(UUID)r.get("signed_by"),stamp(r.get("signed_at")),
   digest,(String)r.get("retention_code")),letterhead(actor,(java.sql.Timestamp)r.get("printed_at"))));
  return out;
 }
}
