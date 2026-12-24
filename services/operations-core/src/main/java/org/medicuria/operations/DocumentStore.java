package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * One document store for images and attachments of every module (owner decision 19 Dec 2026; V1140). Contract:
 * contracts/openapi/medicuria-operations-document-store-v1.yaml. Built on the V1240 administration attachment pattern, but the bytes go to
 * the hospital's backup server or drive ({@link DocumentFiles}); the row keeps metadata only. One transaction writes the row, its audit row
 * and an outbox row with opaque ids. Opening a file writes who read it (V1392). A retry with the same command id returns the same row. Never updated or deleted: a retraction is a new
 * row. Reading needs documents:read, storing documents:attach; the facility comes from the grant and row-level security. Each job
 * also names the kinds of file its work needs: documents:kind_incident, documents:kind_ward_record ... A person reads and stores those kinds
 * only; a person with none opens no file. Doctors and directors hold all six (job_roles_document_kinds_v1.sql, pilot-roles.catalog).
 * Owner modules are a fixed list (the subjects they name belong to them); the size and media type limits are M31 facility settings.
 */
@Service
public final class DocumentStore {
 private static final String ROLE="medicuria_operations_runtime";
 static final Set<String> OWNERS=Set.of("portal-message","ed-case","incident","imaging-study","blood-register","ward-record");
 public record NewDocument(UUID commandId,String owner,String subject,String fileName,String mediaType,String contentBase64,String contentSha256,
  UUID retracts,String note){}
 public record DocumentView(UUID documentId,String owner,String subject,String fileName,String mediaType,Long sizeBytes,String sha256,UUID retracts,
  boolean retracted,String note,UUID uploadedBy,Instant uploadedAt,boolean replayed){}
 public record DocumentList(List<DocumentView> documents,long maxBytes,List<String> mediaTypes,boolean storeReady){}
 public record FileContent(String fileName,String mediaType,byte[] content){}

 private static final String KIND="documents:kind_";
 static boolean mayUse(Set<String> rights,String owner){
  return rights.contains(KIND+owner.replace('-','_'));
 }
 private static void requireKind(OperationWorkflow.Actor a,String owner){
  if(!mayUse(a.permissions(),owner))throw new WorkflowViolation("capability_denied");
 }

 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 private final JsonMapper json;
 private final DocumentFiles files;
 public DocumentStore(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,DocumentFiles files,
   @Value("${medicuria.ops.db-runtime-role}")String role){
  if(!ROLE.equals(role))throw new IllegalStateException("document_store_non_owner_runtime_required");
  this.jdbc=jdbc;this.tx=new TransactionTemplate(manager);this.json=json;this.files=files;
 }
 private org.medicuria.operations.api.PatientOfFile patients=org.medicuria.operations.api.PatientOfFile.UNKNOWN;
 @org.springframework.beans.factory.annotation.Autowired(required=false)
 void patients(org.medicuria.operations.api.PatientOfFile p){this.patients=p;}
 private <T> T scoped(UUID cell,UUID facility,Supplier<T> op){
  return Objects.requireNonNull(tx.execute(s->{
   String user=jdbc.queryForObject("SELECT current_user",String.class);
   if(!ROLE.equals(user))throw new WorkflowViolation("database_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,cell.toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,facility.toString());
   return op.get();
  }));
 }
 static void checkKey(String owner,String subject){
  if(owner==null||!OWNERS.contains(owner)||subject==null||!subject.matches("[A-Za-z0-9._:|-]{1,120}"))throw new WorkflowViolation("invalid_document");
 }
 /** IMAGE_JPEG -> image/jpeg: the first "_" is the "/", any later "_" a "-". */
 static String mediaTypeOf(String code){
  String s=code.toLowerCase(Locale.ROOT);int i=s.indexOf('_');
  return i<1?s:s.substring(0,i)+"/"+s.substring(i+1).replace('_','-');
 }
 private List<String> mediaTypes(UUID cell,UUID facility){
  return FacilitySettings.codes(jdbc,cell,facility,"M31","document_store_media_types").stream().map(DocumentStore::mediaTypeOf).sorted().toList();
 }
 private static String text(String v,int max,boolean required){
  if(v==null||v.isBlank()){if(required)throw new WorkflowViolation("invalid_document");return null;}
  String s=v.strip();
  if(s.length()>max||s.chars().anyMatch(c->c<32||c==127))throw new WorkflowViolation("invalid_document");
  return s;
 }
 private static final String COLS="d.document_id,d.owner_module,d.subject_ref,d.file_name,d.media_type,d.size_bytes,d.sha256,d.retracts_document_id,d.note,"+
  "d.uploaded_by,d.uploaded_at,d.request_hash,EXISTS(SELECT 1 FROM medicuria_operations.stored_documents r WHERE r.cell_id=d.cell_id AND r.facility_id=d.facility_id "+
  "AND r.retracts_document_id=d.document_id) AS retracted";
 private static DocumentView view(java.sql.ResultSet rs,boolean replayed)throws java.sql.SQLException{
  return new DocumentView(rs.getObject("document_id",UUID.class),rs.getString("owner_module"),rs.getString("subject_ref"),rs.getString("file_name"),
   rs.getString("media_type"),rs.getObject("size_bytes",Long.class),rs.getString("sha256"),rs.getObject("retracts_document_id",UUID.class),rs.getBoolean("retracted"),
   rs.getString("note"),rs.getObject("uploaded_by",UUID.class),rs.getTimestamp("uploaded_at").toInstant(),replayed);
 }

 /** The documents of one record, with the facility's size and type limits. Needs documents:read and the kind of the owner module. */
 public DocumentList list(OperationWorkflow.Actor a,String owner,String subject){
  a.require("documents:read");checkKey(owner,subject);requireKind(a,owner);
  return scoped(a.cell(),a.facility(),()->new DocumentList(
   jdbc.query("SELECT "+COLS+" FROM medicuria_operations.stored_documents d WHERE d.cell_id=? AND d.facility_id=? AND d.owner_module=? AND d.subject_ref=? "+
    "ORDER BY d.uploaded_at DESC LIMIT 200",(rs,n)->view(rs,false),a.cell(),a.facility(),owner,subject),
   FacilitySettings.number(jdbc,a.cell(),a.facility(),"M31","document_store_max_bytes"),mediaTypes(a.cell(),a.facility()),files.ready()));
 }

 /**
  * Stores one file, or a retraction of an earlier one. Needs documents:attach and the kind of the owner module. Refuses a file above the limit,
  * a type the facility does not accept, bytes that do not look like their type, and a retraction without a reason. Writes the row, its audit
  * row and an outbox event.
  */
 public DocumentView store(OperationWorkflow.Actor a,NewDocument r){
  a.require("documents:attach");
  if(r==null||r.commandId()==null)throw new WorkflowViolation("invalid_document");
  checkKey(r.owner(),r.subject());requireKind(a,r.owner());
  String note=text(r.note(),300,false);
  // A retraction with no file: metadata only, naming the retracted document and saying why (at least 5 characters).
  boolean fileless=r.contentBase64()==null;
  if(fileless&&(r.retracts()==null||note==null||note.length()<5||r.fileName()!=null||r.mediaType()!=null||r.contentSha256()!=null))
   throw new WorkflowViolation(r.retracts()!=null&&(note==null||note.length()<5)?"reason_required":"invalid_document");
  String name=null,type=null,digest=null;byte[] bytes=null;
  if(!fileless){
   name=text(r.fileName(),200,true);
   if(name.matches(".*[/\\\\].*"))throw new WorkflowViolation("invalid_document");
   type=r.mediaType()==null?"":r.mediaType().strip().toLowerCase(Locale.ROOT);
   if(!type.matches("[a-z0-9.+-]+/[a-z0-9.+-]+")||type.length()>100)throw new WorkflowViolation("invalid_document");
   long limit=scoped(a.cell(),a.facility(),()->FacilitySettings.number(jdbc,a.cell(),a.facility(),"M31","document_store_max_bytes"));
   if(r.contentBase64().length()>FileSignature.base64Length(limit))throw new WorkflowViolation("document_too_large");
   try{bytes=Base64.getDecoder().decode(r.contentBase64());}catch(IllegalArgumentException e){throw new WorkflowViolation("invalid_document");}
   if(bytes.length==0)throw new WorkflowViolation("invalid_document");
   digest=AdminRecordStore.sha256(bytes);
   if(r.contentSha256()!=null&&!r.contentSha256().equalsIgnoreCase(digest))throw new WorkflowViolation("content_digest_mismatch");
  }
  final String fName=name,fType=type,fDigest=digest;final byte[] fBytes=bytes;
  String hash=AdminRecordStore.sha256(String.join("\u001f",r.owner(),r.subject(),Objects.toString(name,""),Objects.toString(type,""),Objects.toString(digest,""),
   Objects.toString(r.retracts(),""),Objects.toString(note,"")).getBytes(StandardCharsets.UTF_8));
  return scoped(a.cell(),a.facility(),()->{
   var prior=jdbc.query("SELECT "+COLS+" FROM medicuria_operations.stored_documents d WHERE d.cell_id=? AND d.facility_id=? AND d.uploaded_by=? AND d.command_id=?",
    (rs,n)->{if(!hash.equals(rs.getString("request_hash")))throw new WorkflowViolation("idempotency_collision");return view(rs,true);},
    a.cell(),a.facility(),a.actor(),r.commandId());
   if(!prior.isEmpty())return prior.getFirst();
   long max=FacilitySettings.number(jdbc,a.cell(),a.facility(),"M31","document_store_max_bytes");
   List<String> types=mediaTypes(a.cell(),a.facility());
   if(!fileless){
    if(fBytes.length>max)throw new WorkflowViolation("document_too_large");
    if(!types.contains(fType)||!FileSignature.matches(fType,fBytes))throw new WorkflowViolation("document_type_refused");
   }
   if(r.retracts()!=null){
    Integer same=jdbc.queryForObject("SELECT count(*)::int FROM medicuria_operations.stored_documents WHERE cell_id=? AND facility_id=? "+
     "AND document_id=? AND owner_module=? AND subject_ref=?",Integer.class,a.cell(),a.facility(),r.retracts(),r.owner(),r.subject());
    if(same==null||same==0)throw new WorkflowViolation("not_found");
   }
   // The file first: a row never names a file that is not on the backup store. A file with no row (a failed insert) is harmless.
   if(!fileless)files.write(fDigest,fBytes);
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.stored_documents(document_id,cell_id,facility_id,owner_module,subject_ref,file_name,media_type,size_bytes,"+
    "max_bytes_setting,media_types_setting,sha256,retracts_document_id,note,uploaded_by,command_id,request_hash) VALUES(?,?,?,?,?,?,?,?,?,?::text[],?,?,?,?,?,?)",
    id,a.cell(),a.facility(),r.owner(),r.subject(),fName,fType,fileless?null:(Long)(long)fBytes.length,max,"{"+String.join(",",types)+"}",fDigest,r.retracts(),note,
    a.actor(),r.commandId(),hash);
   String action=r.retracts()==null?"DOCUMENT_STORED":"DOCUMENT_RETRACTED";
   jdbc.update("INSERT INTO medicuria_operations.stored_document_audit(event_id,cell_id,facility_id,document_id,action,owner_module,actor_id,command_id,sha256) "+
    "VALUES(?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),id,action,r.owner(),a.actor(),r.commandId(),fDigest);
   // Opaque ids and the fixed owner code only: never a file name, subject or note.
   String payload=json.writeValueAsString(Map.of("documentId",id.toString(),"owner",r.owner(),"actorId",a.actor().toString()));
   jdbc.update("INSERT INTO medicuria_operations.stored_document_outbox(event_id,cell_id,facility_id,subject_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
    UUID.randomUUID(),a.cell(),a.facility(),id,action,payload);
   return jdbc.query("SELECT "+COLS+" FROM medicuria_operations.stored_documents d WHERE d.cell_id=? AND d.facility_id=? AND d.document_id=?",
    (rs,n)->view(rs,false),a.cell(),a.facility(),id).getFirst();
  });
 }

 /**
  * Opens one file and records who opened it. Needs documents:read; a document of a kind the person may not use answers not_found, so its
  * existence is not told.
  */
 public FileContent file(OperationWorkflow.Actor a,UUID document){
  a.require("documents:read");
  if(document==null)throw new WorkflowViolation("not_found");
  return scoped(a.cell(),a.facility(),()->{
   var l=jdbc.query("SELECT file_name,media_type,sha256,owner_module,subject_ref FROM medicuria_operations.stored_documents WHERE cell_id=? AND facility_id=? AND document_id=?",
    (rs,n)->new String[]{rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getString(5)},a.cell(),a.facility(),document);
   if(l.isEmpty()||!mayUse(a.permissions(),l.getFirst()[3])||l.getFirst()[2]==null)throw new WorkflowViolation("not_found"); // a retraction with no file has nothing to download
   String[] row=l.getFirst();
   // Who opened it, in the same transaction (V1392): a line that cannot be written gives no file, and a file that cannot be read leaves no line.
   jdbc.update("INSERT INTO medicuria_operations.stored_document_reads(cell_id,facility_id,document_id,owner_module,patient_ref,actor_id) VALUES(?,?,?,?,?,?)",
    a.cell(),a.facility(),document,row[3],patients.find(a.cell(),a.facility(),row[3],row[4]).orElse(null),a.actor());
   return new FileContent(row[0],row[1],files.read(row[2]));
  });
 }
}
