package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.*;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;

/**
 * The photo of a member of staff (V1590). The person changes their own, Human Resources anybody's; who may is the setting staff_photo_changed_by. A
 * photo the person added waits for Human Resources when staff_photo_needs_confirmation is on. What is kept is made by {@link StaffPicture}. Each change
 * is one Db.command: repeat-safe, with its audit record in the same transaction. The earlier picture is erased, the record of it stays.
 * Contract: contracts/openapi/medicuria-m24-hr-v1.yaml (me/photo, staff/{id}/photo, staff-photos).
 */
@Component
public class StaffPhotoService {
 static final int LIST=50;
 private final Db db;
 public StaffPhotoService(Db db){this.db=db;}
 public record NewPhoto(String contentBase64){}
 public record PhotoDecision(UUID photoId,long expectedVersion,boolean approve,String note){}

 /** Whoever keeps the staff records: Human Resources and the administrator who prepares them, as for the contact details. */
 private static void keeper(Actor a){if(!a.has(Perm.STAFF_MANAGE))a.require(Perm.STAFF_APPROVE);}
 private static boolean keeps(Actor a){return a.has(Perm.STAFF_MANAGE)||a.has(Perm.STAFF_APPROVE);}
 private UUID self(){
  var r=db.rows("SELECT id FROM medicuria_hr.self_staff()");
  if(r.size()!=1)throw new Violation("staff_record_not_linked");
  return (UUID)r.getFirst().get("id");
 }
 /** The person's file, as far as the caller may see it; a confidential or removed one is not found. */
 private void seen(UUID staff){db.one("SELECT id FROM medicuria_hr.staff WHERE id=?",staff);}
 private static boolean allowed(Map<String,Object> settings,String side){return Arrays.asList(FacilitySettings.text(settings,StaffPhotoSettings.BY).split(",")).contains(side);}

 public Map<String,Object> mine(Actor a){
  a.require(Perm.SELF_PROFILE);
  return db.scoped(a,()->view(self(),true,true));
 }
 public Map<String,Object> of(Actor a,UUID staff){
  a.require(Perm.STAFF_READ);
  return db.scoped(a,()->{seen(staff);boolean own=db.ownRecord(staff);return view(staff,own,own||keeps(a));});
 }
 private Map<String,Object> view(UUID staff,boolean own,boolean mayWrite){
  var settings=FacilitySettings.current(db);
  Map<String,Object> out=m("photo",null,"waiting",null,"mayChange",mayWrite&&allowed(settings,own?"SELF":"HR"),"mayDecide",mayWrite&&!own,
   "maxBytes",FacilitySettings.number(settings,StaffPhotoSettings.MAX),"confirmation",own&&FacilitySettings.number(settings,StaffPhotoSettings.CONFIRM)==1);
  for(var r:db.jdbc.queryForList("SELECT id,status,content,uploaded_at,version FROM medicuria_hr.staff_photos WHERE staff_id=? AND status IN ('CURRENT','WAITING')",staff)){
   boolean waits="WAITING".equals(r.get("status"));
   if(waits&&!mayWrite)continue;   // a photo nobody confirmed is shown to the person and to whoever confirms it
   out.put(waits?"waiting":"photo",m("id",r.get("id"),"version",r.get("version"),"uploadedAt",((java.sql.Timestamp)r.get("uploaded_at")).toInstant().toString(),
    "dataUrl",dataUrl((byte[])r.get("content"))));
  }
  return out;
 }
 private static String dataUrl(byte[] b){return "data:image/jpeg;base64,"+Base64.getEncoder().encodeToString(b);}

 /** The small pictures of one page of a list; a person without one is left out. */
 public Map<String,Object> small(Actor a,List<UUID> ids){
  a.require(Perm.STAFF_READ);
  if(ids.isEmpty()||ids.size()>LIST)throw new Violation("invalid_field",List.of("ids"));
  return db.scoped(a,()->{
   Map<String,Object> out=new LinkedHashMap<>();
   for(var r:db.jdbc.queryForList("SELECT p.staff_id,p.thumbnail FROM medicuria_hr.staff_photos p JOIN medicuria_hr.staff s ON s.id=p.staff_id WHERE p.status='CURRENT' AND p.staff_id::text=ANY(?)",
     (Object)ids.stream().map(UUID::toString).toArray(String[]::new)))out.put(r.get("staff_id").toString(),dataUrl((byte[])r.get("thumbnail")));
   return m("photos",out);
  });
 }
 /** The photos that wait for a confirmation, oldest first, never the caller's own. */
 public Map<String,Object> waiting(Actor a){
  keeper(a);
  return db.scoped(a,()->{
   List<Map<String,Object>> items=new ArrayList<>();
   for(var r:db.jdbc.queryForList("SELECT p.id,p.staff_id,s.given_name||' '||s.family_name AS name,p.thumbnail,p.uploaded_at,p.version FROM medicuria_hr.staff_photos p JOIN medicuria_hr.staff s ON s.id=p.staff_id "+
     "WHERE p.status='WAITING' AND NOT medicuria_hr.leaving_is_own(p.staff_id) ORDER BY p.uploaded_at,p.id LIMIT 100"))
    items.add(m("id",r.get("id"),"staffId",r.get("staff_id"),"name",r.get("name"),"version",r.get("version"),"uploadedAt",((java.sql.Timestamp)r.get("uploaded_at")).toInstant().toString(),"dataUrl",dataUrl((byte[])r.get("thumbnail"))));
   return m("items",items);
  });
 }

 public Reply saveMine(Actor a,UUID cmd,NewPhoto r){
  a.require(Perm.SELF_PROFILE);
  return db.command(a,cmd,"SELF_PHOTO",r,()->save(a,cmd,self(),true,r));
 }
 public Reply save(Actor a,UUID cmd,UUID staff,NewPhoto r){
  keeper(a);
  return db.command(a,cmd,"STAFF_PHOTO|"+staff,r,()->{seen(staff);return save(a,cmd,staff,db.ownRecord(staff),r);});
 }
 private Reply save(Actor a,UUID cmd,UUID staff,boolean own,NewPhoto r){
  var settings=FacilitySettings.current(db);
  if(!allowed(settings,own?"SELF":"HR"))throw new Violation("permission_denied");
  long max=FacilitySettings.number(settings,StaffPhotoSettings.MAX);
  String text=r==null?null:r.contentBase64();
  if(text==null||text.isBlank())throw new Violation("invalid_field",List.of("contentBase64"));
  if(text.length()>FileSignature.base64Length(max))throw new Violation("photo_too_large",List.of(String.valueOf(max)));
  byte[] file;
  try{file=Base64.getDecoder().decode(text);}catch(IllegalArgumentException e){throw new Violation("invalid_field",List.of("contentBase64"));}
  if(file.length>max)throw new Violation("photo_too_large",List.of(String.valueOf(max)));
  var kept=StaffPicture.of(file);
  boolean waits=own&&FacilitySettings.number(settings,StaffPhotoSettings.CONFIRM)==1;
  lock(staff);
  // A new photo replaces one that still waits; the one in use stays in use until the new one is confirmed.
  end(a,staff,"REPLACED",waits?"'WAITING'":"'WAITING','CURRENT'");
  UUID id=UUID.randomUUID();
  db.jdbc.update("INSERT INTO medicuria_hr.staff_photos(id,cell_id,facility_id,staff_id,status,content,thumbnail,width,height,received_bytes,max_bytes_setting,self_uploaded,confirmation_required,uploaded_by) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),staff,waits?"WAITING":"CURRENT",kept.content(),kept.thumbnail(),kept.width(),kept.height(),file.length,(int)max,own,waits,a.id());
  db.audit(a,cmd,"STAFFPHOTO",id,"ADD",null,waits?"WAITING":"CURRENT",1,m("staffId",staff,"self",own));
  return new Reply(201,m("id",id,"status",waits?"WAITING":"CURRENT","version",1));
 }

 public Reply removeMine(Actor a,UUID cmd){
  a.require(Perm.SELF_PROFILE);
  return db.command(a,cmd,"SELF_PHOTO_REMOVE",Map.of(),()->remove(a,cmd,self(),true));
 }
 public Reply remove(Actor a,UUID cmd,UUID staff){
  keeper(a);
  return db.command(a,cmd,"STAFF_PHOTO_REMOVE|"+staff,Map.of(),()->{seen(staff);return remove(a,cmd,staff,db.ownRecord(staff));});
 }
 private Reply remove(Actor a,UUID cmd,UUID staff,boolean own){
  if(!allowed(FacilitySettings.current(db),own?"SELF":"HR"))throw new Violation("permission_denied");
  lock(staff);
  var ended=end(a,staff,"REMOVED","'WAITING','CURRENT'");
  if(ended.isEmpty())throw new Violation("not_found");
  for(var p:ended)db.audit(a,cmd,"STAFFPHOTO",(UUID)p.get("id"),"REMOVE",null,"REMOVED",((Number)p.get("version")).longValue(),m("staffId",staff,"self",own));
  return new Reply(200,m("status","REMOVED"));
 }
 /** Ends the photos in these states and erases the pictures. The states are constants of this class. */
 private List<Map<String,Object>> end(Actor a,UUID staff,String as,String states){
  return db.rows("UPDATE medicuria_hr.staff_photos SET status=?,content=NULL,thumbnail=NULL,ended_by=?,ended_at=clock_timestamp(),version=version+1 WHERE staff_id=? AND status IN ("+states+") RETURNING id,version",as,a.id(),staff);
 }
 private void lock(UUID staff){db.jdbc.queryForObject("SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))",Object.class,"photo|"+staff);}

 /** Confirms or refuses the photo a person added. Never one's own, whatever the settings say. */
 public Reply decide(Actor a,UUID cmd,UUID staff,PhotoDecision r){
  keeper(a);
  if(r==null||r.photoId()==null)throw new Violation("invalid_field",List.of("photoId"));
  return db.command(a,cmd,"STAFF_PHOTO_DECIDE|"+staff,r,()->{
   seen(staff);
   if(db.ownRecord(staff))throw new Violation("decider_is_subject");
   String note=r.note()==null||r.note().isBlank()?null:r.note().strip();
   if(!r.approve()&&(note==null||note.length()<3))throw new Violation("reason_required");
   if(note!=null&&(note.length()>300||note.chars().anyMatch(Character::isISOControl)))throw new Violation("invalid_field",List.of("note"));
   lock(staff);
   var now=db.one("SELECT status,version,uploaded_by FROM medicuria_hr.staff_photos WHERE id=? AND staff_id=?",r.photoId(),staff);
   if(!"WAITING".equals(now.get("status"))||((Number)now.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(a.id().equals(now.get("uploadedBy")))throw new Violation("decider_is_subject");
   if(r.approve()){
    end(a,staff,"REPLACED","'CURRENT'");
    db.jdbc.update("UPDATE medicuria_hr.staff_photos SET status='CURRENT',decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",a.id(),note,r.photoId());
   }else db.jdbc.update("UPDATE medicuria_hr.staff_photos SET status='REFUSED',decided_by=?,decided_at=clock_timestamp(),decision_note=?,ended_by=?,ended_at=clock_timestamp(),content=NULL,thumbnail=NULL,version=version+1 WHERE id=?",
     a.id(),note,a.id(),r.photoId());
   String to=r.approve()?"CURRENT":"REFUSED";
   db.audit(a,cmd,"STAFFPHOTO",r.photoId(),r.approve()?"CONFIRM":"REFUSE","WAITING",to,r.expectedVersion()+1,m("staffId",staff));
   return new Reply(200,m("id",r.photoId(),"status",to,"version",r.expectedVersion()+1));
  });
 }

 /** Routes, /api/v1/hr. */
 @RestController
 @RequestMapping("/api/v1/hr")
 public static class Routes {
  private static final String K="Idempotency-Key";
  private final StaffPhotoService svc;private final Clock clock;
  public Routes(StaffPhotoService svc,Clock clock){this.svc=svc;this.clock=clock;}
  private Actor actor(Jwt j){return Platform.actorFrom(j,clock.instant());}
  private static UUID key(String h){
   if(h==null)throw new Violation("idempotency_key_required");
   try{return UUID.fromString(h);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
  }
  private static ResponseEntity<Map<String,Object>> ok(Map<String,Object> b){return ResponseEntity.ok().header("Cache-Control","no-store").body(b);}
  private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
  @GetMapping("/me/photo") public ResponseEntity<Map<String,Object>> mine(@AuthenticationPrincipal Jwt j){return ok(svc.mine(actor(j)));}
  @PostMapping("/me/photo") public ResponseEntity<Object> saveMine(@RequestHeader(value=K,required=false)String k,@RequestBody NewPhoto b,@AuthenticationPrincipal Jwt j){return out(svc.saveMine(actor(j),key(k),b));}
  @PostMapping("/me/photo/remove") public ResponseEntity<Object> removeMine(@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(svc.removeMine(actor(j),key(k)));}
  @GetMapping("/staff/{id}/photo") public ResponseEntity<Map<String,Object>> of(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(svc.of(actor(j),id));}
  @PostMapping("/staff/{id}/photo") public ResponseEntity<Object> save(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody NewPhoto b,@AuthenticationPrincipal Jwt j){return out(svc.save(actor(j),key(k),id,b));}
  @PostMapping("/staff/{id}/photo/remove") public ResponseEntity<Object> remove(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(svc.remove(actor(j),key(k),id));}
  @PostMapping("/staff/{id}/photo/decision") public ResponseEntity<Object> decide(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PhotoDecision b,@AuthenticationPrincipal Jwt j){return out(svc.decide(actor(j),key(k),id,b));}
  @GetMapping("/staff-photos") public ResponseEntity<Map<String,Object>> small(@RequestParam List<UUID> ids,@AuthenticationPrincipal Jwt j){return ok(svc.small(actor(j),ids));}
  @GetMapping("/staff-photos/waiting") public ResponseEntity<Map<String,Object>> waiting(@AuthenticationPrincipal Jwt j){return ok(svc.waiting(actor(j)));}
 }
}
