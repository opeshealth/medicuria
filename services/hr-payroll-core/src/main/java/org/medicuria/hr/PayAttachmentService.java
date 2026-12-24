package org.medicuria.hr;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.util.*;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.*;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;
import static org.medicuria.hr.Db.m;

/**
 * Attachments on payroll records (V1500, drawing 11-payroll.html ACT.r_attach). A record is named by a register code (runs, adjustments,
 * advances, settlements, declarations...) and its own id. Add-only: a wrong file is withdrawn by a later row naming it, never deleted.
 * Reading needs m24:payroll_read and is audited (READ event); attaching needs m24:payroll_prepare. Every attach runs in Db.command:
 * idempotency record, row, audit event and outbox event in one transaction. The size limit is the facility setting
 * pay_attachment_max_bytes, stamped on the row. Contract: contracts/openapi/medicuria-m24-hr-v1.yaml (pay-attachments).
 */
@Component
public class PayAttachmentService {
 static final Set<String> REGISTERS=Set.of("runs","adjustments","advances","settlements","declarations","periods","payments","part-month","pay-questions");
 private static final String COLS="attachment_id,register_code,record_ref,file_name,content_type,size_bytes,content_sha256,withdraws_attachment_id,note,actor_id,attached_at";
 /** The codes of the setting pay_attachment_kinds and the media type each stands for. */
 static final Map<String,String> KINDS=Map.of("JPEG","image/jpeg","PNG","image/png","WEBP","image/webp","HEIC","image/heic","PDF","application/pdf",
  "XLSX","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","DOCX","application/vnd.openxmlformats-officedocument.wordprocessingml.document","CSV","text/csv");
 /** Refuses a kind the hospital does not accept, and a file whose first bytes are not what its type says. */
 static void checkKind(String accepted,String contentType,byte[] bytes){
  if(!"ANY".equals(accepted)&&Arrays.stream(accepted.split(",")).map(KINDS::get).noneMatch(contentType::equals))throw new Violation("attachment_type_refused");
  if(!FileSignature.matches(contentType,bytes))throw new Violation("attachment_type_mismatch");
 }
 private final Db db;
 public PayAttachmentService(Db db){this.db=db;}

 public record NewAttachment(String fileName,String contentType,String contentBase64,String contentSha256,UUID withdraws,String note){}

 static void check(String register,String ref){
  if(register==null||!REGISTERS.contains(register))throw new Violation("invalid_field",List.of("register"));
  if(ref==null||!ref.matches("[A-Za-z0-9._:|-]{1,120}"))throw new Violation("invalid_field",List.of("ref"));
 }
 static String sha(byte[] b){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(b));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 /** The files on one payroll record, without their content. Needs m24:payroll_read and a right to see other people's pay. The read is audited. */
 public Map<String,Object> list(Actor a,String register,String ref){
  a.require(Perm.PAYROLL_READ);a.requireOthersPay();check(register,ref);
  return db.scoped(a,()->{
   List<Map<String,Object>> items=db.rows("SELECT "+COLS+" FROM medicuria_hr.pay_record_attachments WHERE register_code=? AND record_ref=? ORDER BY attached_at DESC LIMIT 200",register,ref);
   db.audit(a,UUID.randomUUID(),"PAYATTACHMENT",UUID.nameUUIDFromBytes((register+"|"+ref).getBytes(StandardCharsets.UTF_8)),"READ",null,"READ",1,m("register",register,"count",items.size()));
   return m("items",items,"maxBytes",FacilitySettings.number(FacilitySettings.current(db),"pay_attachment_max_bytes"));
  });
 }

 /** Adds a file, or withdraws an earlier one by naming it. Refuses a wrong digest, a file above the hospital's limit and a kind it does not allow. */
 public Reply attach(Actor a,UUID cmd,String register,String ref,NewAttachment r){
  a.require(Perm.PAYROLL_PREPARE);check(register,ref);
  return db.command(a,cmd,"PAY_ATTACH|"+register+"|"+ref,r,()->{
   if(r==null||r.fileName()==null||r.fileName().isBlank()||r.fileName().length()>200||r.fileName().matches(".*[\\p{Cntrl}/\\\\].*"))throw new Violation("invalid_field",List.of("fileName"));
   if(r.contentType()==null||!r.contentType().matches("[a-z0-9.+-]+/[a-z0-9.+-]+"))throw new Violation("invalid_field",List.of("contentType"));
   var settings=FacilitySettings.current(db);
   long max=FacilitySettings.number(settings,"pay_attachment_max_bytes");
   if(r.contentBase64()!=null&&r.contentBase64().length()>FileSignature.base64Length(max))throw new Violation("attachment_too_large");
   byte[] bytes;
   try{bytes=Base64.getDecoder().decode(r.contentBase64()==null?"":r.contentBase64());}catch(IllegalArgumentException e){throw new Violation("invalid_field",List.of("contentBase64"));}
   if(bytes.length==0)throw new Violation("invalid_field",List.of("contentBase64"));
   if(r.contentSha256()!=null&&!r.contentSha256().equalsIgnoreCase(sha(bytes)))throw new Violation("content_digest_mismatch");
   if(bytes.length>max)throw new Violation("attachment_too_large");
   checkKind(FacilitySettings.text(settings,"pay_attachment_kinds"),r.contentType(),bytes);
   String note=r.note()==null||r.note().isBlank()?null:r.note().strip();
   if(note!=null&&note.length()>300)throw new Violation("invalid_field",List.of("note"));
   if(r.withdraws()!=null){
    Integer same=db.jdbc.queryForObject("SELECT count(*)::int FROM medicuria_hr.pay_record_attachments WHERE attachment_id=? AND register_code=? AND record_ref=?",
     Integer.class,r.withdraws(),register,ref);
    if(same==null||same==0)throw new Violation("not_found");
    if(note==null)throw new Violation("reason_required");
   }
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.pay_record_attachments(attachment_id,cell_id,facility_id,register_code,record_ref,file_name,content_type,size_bytes,"+
    "max_bytes_setting,content_sha256,content,withdraws_attachment_id,note,actor_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),register,ref,r.fileName().strip(),r.contentType(),bytes.length,(int)max,sha(bytes),bytes,r.withdraws(),note,a.id());
   db.audit(a,cmd,"PAYATTACHMENT",id,r.withdraws()==null?"ATTACH":"WITHDRAW",null,"ATTACHED",1,m("register",register,"sizeBytes",bytes.length));
   return new Reply(201,db.one("SELECT "+COLS+" FROM medicuria_hr.pay_record_attachments WHERE attachment_id=?",id));
  });
 }

 public record FileContent(String fileName,String contentType,byte[] content){}
 /** One file with its content. Same rights as the list; the read is audited. */
 public FileContent file(Actor a,String register,String ref,UUID id){
  a.require(Perm.PAYROLL_READ);a.requireOthersPay();check(register,ref);
  return db.scoped(a,()->{
   List<FileContent> l=db.jdbc.query("SELECT file_name,content_type,content FROM medicuria_hr.pay_record_attachments WHERE register_code=? AND record_ref=? AND attachment_id=?",
    (rs,n)->new FileContent(rs.getString(1),rs.getString(2),rs.getBytes(3)),register,ref,id);
   if(l.isEmpty())throw new Violation("not_found");
   db.audit(a,UUID.randomUUID(),"PAYATTACHMENT",id,"READ",null,"READ",1,m("register",register));
   return l.getFirst();
  });
 }

 /** Routes, /api/v1/hr. */
 @RestController
 @RequestMapping("/api/v1/hr")
 public static class Routes {
  private final PayAttachmentService svc;private final Clock clock;
  public Routes(PayAttachmentService svc,Clock clock){this.svc=svc;this.clock=clock;}
  private Actor actor(Jwt j){return Platform.actorFrom(j,clock.instant());}
  private static UUID key(String h){
   if(h==null)throw new Violation("idempotency_key_required");
   try{return UUID.fromString(h);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
  }
  @GetMapping("/pay-attachments/{register}/{ref}") public ResponseEntity<Map<String,Object>> list(@PathVariable String register,@PathVariable String ref,@AuthenticationPrincipal Jwt j){
   return ResponseEntity.ok().header("Cache-Control","no-store").body(svc.list(actor(j),register,ref));}
  @PostMapping("/pay-attachments/{register}/{ref}") public ResponseEntity<Object> attach(@PathVariable String register,@PathVariable String ref,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody NewAttachment b,@AuthenticationPrincipal Jwt j){
   if(b==null)throw new Violation("malformed_request");
   Reply r=svc.attach(actor(j),key(k),register,ref,b);return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
  @GetMapping("/pay-attachments/{register}/{ref}/{id}/file") public ResponseEntity<byte[]> file(@PathVariable String register,@PathVariable String ref,@PathVariable UUID id,@AuthenticationPrincipal Jwt j){
   FileContent f=svc.file(actor(j),register,ref,id);
   return ResponseEntity.ok().header("Cache-Control","no-store").header(HttpHeaders.CONTENT_TYPE,"application/octet-stream")
    .header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\""+f.fileName().replace("\"","")+"\"").header("X-Content-Type-Options","nosniff").body(f.content());}
 }
}
