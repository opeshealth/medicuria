package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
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
 * Attachments and corrections on any administration record page (drawing 15, V1240). Contract:
 * contracts/openapi/medicuria-operations-admin-records-v1.yaml.
 * One transaction writes the row (append-only) and an outbox row with opaque ids only. One command id per intent: a retry after a lost
 * reply returns the same row. The file size limit is the facility setting M31 admin_attachment_max_bytes, stamped on the row.
 * Reading needs m31:read, attaching m31:create, correcting m31:amend and a right to keep the registers. The record's own module keeps its own state; a correction here is the
 * added-to history of what was corrected and why, never an edit of the other module's tables.
 */
@Service
public final class AdminRecordStore {
 private static final String ROLE="medicuria_operations_runtime";
 /** A person who keeps the administration registers holds one of these as well: managing templates, or seeing who has access. */
 static final Set<String> KEEPERS=Set.of("m31:retire","m33:read");
 /** Writing in a register needs more than the right to amend a document, which is given for the person's own documents. */
 static void requireKeeper(OperationWorkflow.Actor a){
  a.require("m31:amend");
  if(Collections.disjoint(a.permissions(),KEEPERS))throw new WorkflowViolation("capability_denied");
 }
 public record NewAttachment(UUID commandId,String fileName,String contentType,String contentBase64,String contentSha256,UUID withdraws,String note){}
 public record NewCorrection(UUID commandId,Map<String,String> corrected,String reason){}
 public record AttachmentView(UUID attachmentId,String fileName,String contentType,int sizeBytes,String contentSha256,UUID withdraws,String note,
  UUID attachedBy,Instant attachedAt,boolean replayed){}
 public record CorrectionView(UUID correctionId,Map<String,Object> corrected,String reason,UUID correctedBy,Instant correctedAt,boolean replayed){}
 public record Trail(List<AttachmentView> attachments,List<CorrectionView> corrections,long maxBytes){}
 public record FileContent(String fileName,String contentType,byte[] content){}

 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 private final JsonMapper json;
 public AdminRecordStore(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,@Value("${medicuria.ops.db-runtime-role}")String role){
  if(!ROLE.equals(role))throw new IllegalStateException("admin_record_non_owner_runtime_required");
  this.jdbc=jdbc;this.tx=new TransactionTemplate(manager);this.json=json;
 }
 private <T> T scoped(UUID cell,UUID facility,Supplier<T> op){
  return Objects.requireNonNull(tx.execute(s->{
   String user=jdbc.queryForObject("SELECT current_user",String.class);
   if(!ROLE.equals(user))throw new WorkflowViolation("database_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,cell.toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,facility.toString());
   return op.get();
  }));
 }
 static void checkKey(String register,String ref){
  if(register==null||ref==null||!register.matches("[a-z][a-z0-9-]{1,47}")||!ref.matches("[A-Za-z0-9._:|-]{1,120}"))
   throw new WorkflowViolation("invalid_admin_record");
 }
 static String sha256(byte[] b){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(b));}
  catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 private static String text(String v,int max,boolean required){
  if(v==null||v.isBlank()){if(required)throw new WorkflowViolation("invalid_admin_record");return null;}
  String s=v.strip();
  if(s.length()>max||s.chars().anyMatch(c->c<32))throw new WorkflowViolation("invalid_admin_record");
  return s;
 }
 private static final String ACOLS="attachment_id,file_name,content_type,size_bytes,content_sha256,withdraws_attachment_id,note,actor_id,attached_at,request_hash";
 private AttachmentView attachment(java.sql.ResultSet rs,boolean replayed)throws java.sql.SQLException{
  return new AttachmentView(rs.getObject("attachment_id",UUID.class),rs.getString("file_name"),rs.getString("content_type"),rs.getInt("size_bytes"),
   rs.getString("content_sha256"),rs.getObject("withdraws_attachment_id",UUID.class),rs.getString("note"),rs.getObject("actor_id",UUID.class),
   rs.getTimestamp("attached_at").toInstant(),replayed);
 }
 private static final String CCOLS="correction_id,corrected::text AS corrected,reason,actor_id,corrected_at,request_hash";
 @SuppressWarnings("unchecked")
 private CorrectionView correction(java.sql.ResultSet rs,boolean replayed)throws java.sql.SQLException{
  return new CorrectionView(rs.getObject("correction_id",UUID.class),json.readValue(rs.getString("corrected"),Map.class),rs.getString("reason"),
   rs.getObject("actor_id",UUID.class),rs.getTimestamp("corrected_at").toInstant(),replayed);
 }

 /** Reads the attachments and corrections of one register record. Needs m31:read. */
 public Trail trail(OperationWorkflow.Actor a,String register,String ref){return trail(a,register,ref,"m31:read");}
 /** The same trail for another module's record pages (for example the director's, gov:read); the caller names the permission and the register. */
 Trail trail(OperationWorkflow.Actor a,String register,String ref,String permission){
  a.require(permission);checkKey(register,ref);
  return scoped(a.cell(),a.facility(),()->new Trail(
   jdbc.query("SELECT "+ACOLS+" FROM medicuria_operations.admin_record_attachments WHERE cell_id=? AND facility_id=? AND register_code=? AND record_ref=? "+
    "ORDER BY attached_at DESC LIMIT 200",(rs,n)->attachment(rs,false),a.cell(),a.facility(),register,ref),
   jdbc.query("SELECT "+CCOLS+" FROM medicuria_operations.admin_record_corrections WHERE cell_id=? AND facility_id=? AND register_code=? AND record_ref=? "+
    "ORDER BY corrected_at DESC LIMIT 200",(rs,n)->correction(rs,false),a.cell(),a.facility(),register,ref),
   FacilitySettings.number(jdbc,a.cell(),a.facility(),"M31","admin_attachment_max_bytes")));
 }

 /** Attaches one file to a register record. Needs m31:create. See the method below for the checks. */
 public AttachmentView attach(OperationWorkflow.Actor a,String register,String ref,NewAttachment r){return attach(a,register,ref,r,"m31:create");}
 /**
  * The same attachment, checked against the right the caller's page asks for. Refuses a path in the file name, a digest that does not match the
  * bytes, a file above the facility limit, and a withdrawal of an attachment of another record. Writes the row and its outbox event in one
  * transaction.
  */
 AttachmentView attach(OperationWorkflow.Actor a,String register,String ref,NewAttachment r,String permission){
  a.require(permission);checkKey(register,ref);
  if(r==null||r.commandId()==null||r.contentBase64()==null)throw new WorkflowViolation("invalid_admin_record");
  String name=text(r.fileName(),200,true);
  if(name.matches(".*[/\\\\].*"))throw new WorkflowViolation("invalid_admin_record");
  String type=r.contentType()==null||r.contentType().isBlank()?"application/octet-stream":r.contentType().strip().toLowerCase(Locale.ROOT);
  if(!type.matches("[a-z0-9.+-]+/[a-z0-9.+-]+")||type.length()>100)throw new WorkflowViolation("invalid_admin_record");
  String note=text(r.note(),300,false);
  byte[] bytes;
  try{bytes=Base64.getDecoder().decode(r.contentBase64());}catch(IllegalArgumentException e){throw new WorkflowViolation("invalid_admin_record");}
  if(bytes.length==0)throw new WorkflowViolation("invalid_admin_record");
  String digest=sha256(bytes);
  if(r.contentSha256()!=null&&!r.contentSha256().equalsIgnoreCase(digest))throw new WorkflowViolation("content_digest_mismatch");
  String hash=sha256(String.join("\u001f",register,ref,name,type,digest,Objects.toString(r.withdraws(),""),Objects.toString(note,"")).getBytes(StandardCharsets.UTF_8));
  return scoped(a.cell(),a.facility(),()->{
   var prior=jdbc.query("SELECT "+ACOLS+" FROM medicuria_operations.admin_record_attachments WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    (rs,n)->{if(!hash.equals(rs.getString("request_hash")))throw new WorkflowViolation("idempotency_collision");return attachment(rs,true);},
    a.cell(),a.facility(),a.actor(),r.commandId());
   if(!prior.isEmpty())return prior.getFirst();
   long max=FacilitySettings.number(jdbc,a.cell(),a.facility(),"M31","admin_attachment_max_bytes");
   if(bytes.length>max)throw new WorkflowViolation("attachment_too_large");
   if(r.withdraws()!=null){
    Integer same=jdbc.queryForObject("SELECT count(*)::int FROM medicuria_operations.admin_record_attachments WHERE cell_id=? AND facility_id=? "+
     "AND attachment_id=? AND register_code=? AND record_ref=?",Integer.class,a.cell(),a.facility(),r.withdraws(),register,ref);
    if(same==null||same==0)throw new WorkflowViolation("not_found");
   }
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.admin_record_attachments(attachment_id,cell_id,facility_id,register_code,record_ref,file_name,content_type,"+
    "size_bytes,max_bytes_setting,content_sha256,content,withdraws_attachment_id,note,actor_id,command_id,request_hash) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),register,ref,name,type,bytes.length,(int)max,digest,bytes,r.withdraws(),note,a.actor(),r.commandId(),hash);
   outbox(a,id,"ADMIN_RECORD_ATTACHED",register);
   return jdbc.query("SELECT "+ACOLS+" FROM medicuria_operations.admin_record_attachments WHERE cell_id=? AND facility_id=? AND attachment_id=?",
    (rs,n)->attachment(rs,false),a.cell(),a.facility(),id).getFirst();
  });
 }

 /** The bytes of one attachment. Needs m31:read; an attachment of another record or facility answers not_found. */
 public FileContent file(OperationWorkflow.Actor a,String register,String ref,UUID attachment){return file(a,register,ref,attachment,"m31:read");}
 FileContent file(OperationWorkflow.Actor a,String register,String ref,UUID attachment,String permission){
  a.require(permission);checkKey(register,ref);
  return scoped(a.cell(),a.facility(),()->{
   var l=jdbc.query("SELECT file_name,content_type,content FROM medicuria_operations.admin_record_attachments WHERE cell_id=? AND facility_id=? "+
    "AND register_code=? AND record_ref=? AND attachment_id=?",(rs,n)->new FileContent(rs.getString(1),rs.getString(2),rs.getBytes(3)),
    a.cell(),a.facility(),register,ref,attachment);
   if(l.isEmpty())throw new WorkflowViolation("not_found");
   return l.getFirst();
  });
 }

 /**
  * Adds a correction (field names, new values, reason of at least 5 characters) to a register record. For those who keep the registers (requireKeeper). The earlier values stay;
  * writes the row and its outbox event in one transaction.
  */
 public CorrectionView correct(OperationWorkflow.Actor a,String register,String ref,NewCorrection r){
  requireKeeper(a);checkKey(register,ref);
  if(r==null||r.commandId()==null||r.corrected()==null||r.corrected().isEmpty()||r.corrected().size()>40)throw new WorkflowViolation("invalid_admin_record");
  String reason=text(r.reason(),500,true);
  if(reason.length()<5)throw new WorkflowViolation("reason_required");
  var values=new TreeMap<String,String>();
  for(var e:r.corrected().entrySet()){
   if(e.getKey()==null||!e.getKey().matches("[A-Za-z][A-Za-z0-9_]{0,39}"))throw new WorkflowViolation("invalid_admin_record");
   String v=e.getValue()==null?"":e.getValue().strip();
   if(v.length()>500||v.chars().anyMatch(c->c<32))throw new WorkflowViolation("invalid_admin_record");
   values.put(e.getKey(),v);
  }
  String body=json.writeValueAsString(values);
  String hash=sha256(String.join("\u001f",register,ref,body,reason).getBytes(StandardCharsets.UTF_8));
  return scoped(a.cell(),a.facility(),()->{
   var prior=jdbc.query("SELECT "+CCOLS+" FROM medicuria_operations.admin_record_corrections WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    (rs,n)->{if(!hash.equals(rs.getString("request_hash")))throw new WorkflowViolation("idempotency_collision");return correction(rs,true);},
    a.cell(),a.facility(),a.actor(),r.commandId());
   if(!prior.isEmpty())return prior.getFirst();
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.admin_record_corrections(correction_id,cell_id,facility_id,register_code,record_ref,corrected,reason,"+
    "actor_id,command_id,request_hash) VALUES(?,?,?,?,?,?::jsonb,?,?,?,?)",id,a.cell(),a.facility(),register,ref,body,reason,a.actor(),r.commandId(),hash);
   outbox(a,id,"ADMIN_RECORD_CORRECTED",register);
   return jdbc.query("SELECT "+CCOLS+" FROM medicuria_operations.admin_record_corrections WHERE cell_id=? AND facility_id=? AND correction_id=?",
    (rs,n)->correction(rs,false),a.cell(),a.facility(),id).getFirst();
  });
 }

 /* Opaque ids and the fixed register code only: never a file name, value or reason. */
 private void outbox(OperationWorkflow.Actor a,UUID subject,String type,String register){
  String payload=json.writeValueAsString(Map.of("subjectId",subject.toString(),"register",register,"actorId",a.actor().toString()));
  jdbc.update("INSERT INTO medicuria_operations.admin_record_outbox(event_id,cell_id,facility_id,subject_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
   UUID.randomUUID(),a.cell(),a.facility(),subject,type,payload);
 }
}
