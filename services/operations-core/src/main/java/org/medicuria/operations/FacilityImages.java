package org.medicuria.operations;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * The hospital's own print images (M29, V501): logo, official seal or stamp, and watermark. One current image per kind.
 * Reading needs only facility membership, because every printed document of the facility shows them; a replace or removal needs
 * m29:settings_manage, the permission of the hospital profile. Each change carries a reason (5 to 300 characters), a command id and
 * the version it expects, and writes a permanent row to facility_setting_history (module M29) in the same transaction, like every
 * other facility setting. The history row holds the media type, size and digest, never the bytes.
 * Only PNG and JPEG are accepted, recognised by their magic bytes; anything else (an SVG included) is refused, so no markup is served.
 */
@Service
public final class FacilityImages {
 static final String MODULE="M29";
 public static final List<String> KINDS=List.of("logo","seal","watermark");
 /** 1 MiB. The browser checks the same limit before sending. */
 static final int MAX_BYTES=1_048_576;
 static final int MIN_BYTES=8;

 public record Upload(Long expectedVersion,UUID commandId,String reason,String mediaType,String contentBase64){}
 public record Removal(Long expectedVersion,UUID commandId,String reason){}
 /** What a screen needs to draw the image: no bytes. Absent kinds are listed with version and no media type. */
 public record Meta(String kind,long version,String mediaType,String sha256,Integer byteSize,String updatedAt){}
 public record Image(String mediaType,byte[] content,String sha256){}

 private final OperationsStore store;private final JdbcTemplate jdbc;private final JsonMapper json;
 public FacilityImages(OperationsStore store,JdbcTemplate jdbc,JsonMapper json){this.store=store;this.jdbc=jdbc;this.json=json;}

 /** The media type proven by the first bytes, or null. PNG: 89 50 4E 47 0D 0A 1A 0A. JPEG: FF D8 FF. */
 public static String sniff(byte[] b){
  if(b==null||b.length<MIN_BYTES)return null;
  if((b[0]&255)==0x89&&b[1]=='P'&&b[2]=='N'&&b[3]=='G'&&b[4]==13&&b[5]==10&&(b[6]&255)==26&&b[7]==10)return "image/png";
  if((b[0]&255)==0xFF&&(b[1]&255)==0xD8&&(b[2]&255)==0xFF)return "image/jpeg";
  return null;
 }
 /** The decoded bytes of a valid upload, or WorkflowViolation invalid_setting_value. Pure, unit tested without a database. */
 public static byte[] check(String kind,String mediaType,String base64){
  if(!KINDS.contains(kind))throw new WorkflowViolation("not_found");
  if(base64==null||base64.length()>((MAX_BYTES+2)/3)*4)throw new WorkflowViolation("invalid_setting_value");
  byte[] b;
  try{b=Base64.getDecoder().decode(base64);}catch(IllegalArgumentException e){throw new WorkflowViolation("invalid_setting_value");}
  if(b.length<MIN_BYTES||b.length>MAX_BYTES)throw new WorkflowViolation("invalid_setting_value");
  String real=sniff(b);
  if(real==null||!real.equals(mediaType))throw new WorkflowViolation("invalid_setting_value");
  return b;
 }
 static String reason(String raw){
  String r=raw==null?"":raw.strip();
  if(r.length()<5||r.length()>300||r.chars().anyMatch(c->c<32))throw new WorkflowViolation("invalid_setting_value");
  return r;
 }
 static String sha256(byte[] b){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(b));}
  catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 static String kind(String kind){if(!KINDS.contains(kind))throw new WorkflowViolation("not_found");return kind;}

 /** Every kind with its current version and, when an image is set, its media type, digest and size. */
 public List<Meta> list(OperationWorkflow.Actor member){return store.scoped(member,()->listOf(member));}
 private List<Meta> listOf(OperationWorkflow.Actor a){
  Map<String,Meta> found=new HashMap<>();
  for(var r:jdbc.queryForList("SELECT kind,version,media_type,content_sha256,byte_size,updated_at FROM medicuria_operations.facility_images WHERE cell_id=? AND facility_id=?",a.cell(),a.facility())){
   String k=(String)r.get("kind");
   found.put(k,new Meta(k,((Number)r.get("version")).longValue(),(String)r.get("media_type"),(String)r.get("content_sha256"),
    r.get("byte_size")==null?null:((Number)r.get("byte_size")).intValue(),r.get("updated_at")==null?null:((java.sql.Timestamp)r.get("updated_at")).toInstant().toString()));
  }
  return KINDS.stream().map(k->found.getOrDefault(k,new Meta(k,0,null,null,null,null))).toList();
 }
 /** The bytes of the current image, or not_found when none is set. */
 public Image read(OperationWorkflow.Actor member,String kind){
  kind(kind);
  return store.scoped(member,()->{
   var rows=jdbc.query("SELECT media_type,content,content_sha256 FROM medicuria_operations.facility_images WHERE cell_id=? AND facility_id=? AND kind=? AND content IS NOT NULL",
    (rs,i)->new Image(rs.getString(1),rs.getBytes(2),rs.getString(3)),member.cell(),member.facility(),kind);
   if(rows.isEmpty())throw new WorkflowViolation("not_found");
   return rows.getFirst();
  });
 }
 public List<Meta> replace(OperationWorkflow.Actor a,String kind,Upload u){
  a.require("m29:settings_manage");
  kind(kind);
  if(u==null||u.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  if(u.expectedVersion()==null||u.expectedVersion()<0)throw new WorkflowViolation("invalid_setting_value");
  String reason=reason(u.reason());
  byte[] bytes=check(kind,u.mediaType(),u.contentBase64());
  String digest=sha256(bytes);
  Map<String,Object> value=new LinkedHashMap<>();
  value.put("mediaType",u.mediaType());value.put("sha256",digest);value.put("byteSize",bytes.length);
  return write(a,kind,u.expectedVersion(),u.commandId(),reason,value,u.mediaType(),bytes,digest);
 }
 public List<Meta> remove(OperationWorkflow.Actor a,String kind,Removal r){
  a.require("m29:settings_manage");
  kind(kind);
  if(r==null||r.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  if(r.expectedVersion()==null||r.expectedVersion()<1)throw new WorkflowViolation("invalid_setting_value");
  return write(a,kind,r.expectedVersion(),r.commandId(),reason(r.reason()),Map.of("removed",true),null,null,null);
 }
 private List<Meta> write(OperationWorkflow.Actor a,String kind,long expected,UUID command,String reason,Map<String,Object> value,String media,byte[] bytes,String digest){
  String key="facility_image_"+kind,encoded=json.writeValueAsString(value);
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,200))::text","facility-settings|"+a.cell()+"|"+a.facility()+"|"+MODULE);
   var replay=jdbc.queryForList("SELECT 1 FROM medicuria_operations.facility_setting_history WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    a.cell(),a.facility(),a.actor(),command);
   if(!replay.isEmpty()){
    Long same=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.facility_setting_history WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? "+
     "AND module_id=? AND setting_key=? AND version=? AND value=?::jsonb AND reason=?",Long.class,a.cell(),a.facility(),a.actor(),command,MODULE,key,expected+1,encoded,reason);
    if(same==null||same!=1)throw new WorkflowViolation("idempotency_collision");
    return listOf(a);
   }
   var now=jdbc.queryForList("SELECT version,media_type,content_sha256,byte_size FROM medicuria_operations.facility_images WHERE cell_id=? AND facility_id=? AND kind=? FOR UPDATE",
    a.cell(),a.facility(),kind);
   long version=now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();
   if(version!=expected)throw new WorkflowViolation("stale_version");
   String previous=null;
   if(!now.isEmpty()){
    var p=now.getFirst();
    if(p.get("media_type")==null){
     if(bytes==null)throw new WorkflowViolation("facility_profile_unchanged");
     previous=json.writeValueAsString(Map.of("removed",true));
    }else{
     if(digest!=null&&digest.equals(p.get("content_sha256"))&&p.get("media_type").equals(media))throw new WorkflowViolation("facility_profile_unchanged");
     Map<String,Object> was=new LinkedHashMap<>();
     was.put("mediaType",p.get("media_type"));was.put("sha256",p.get("content_sha256"));was.put("byteSize",p.get("byte_size"));
     previous=json.writeValueAsString(was);
    }
   }else if(bytes==null)throw new WorkflowViolation("not_found");
   if(now.isEmpty())jdbc.update("INSERT INTO medicuria_operations.facility_images(cell_id,facility_id,kind,media_type,content,content_sha256,byte_size,updated_by) VALUES(?,?,?,?,?,?,?,?)",
     a.cell(),a.facility(),kind,media,bytes,digest,bytes.length,a.actor());
   else jdbc.update("UPDATE medicuria_operations.facility_images SET media_type=?,content=?,content_sha256=?,byte_size=?,version=version+1,updated_by=?,updated_at=clock_timestamp() "+
     "WHERE cell_id=? AND facility_id=? AND kind=?",media,bytes,digest,bytes==null?null:bytes.length,a.actor(),a.cell(),a.facility(),kind);
   jdbc.update("INSERT INTO medicuria_operations.facility_setting_history(change_id,cell_id,facility_id,module_id,setting_key,version,previous_value,value,reason,actor_id,command_id) "+
    "VALUES(?,?,?,?,?,?,?::jsonb,?::jsonb,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),MODULE,key,version+1,previous,encoded,reason,a.actor(),command);
   return listOf(a);
  });
 }
}
