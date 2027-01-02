package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.*;

/**
 * Who stands in for the hospital director in this service, for which days and which decisions (V1571, owner 28 December 2026). It covers what this
 * service decides: staff changes and leave. Purchases, stock to destroy, prices and refunds follow the acting director of operations-core.
 *
 * <p>The director or the administrator names the person, never themselves. The stand-in gets no right in their sign-in: {@link DecisionRules} and
 * the database ask at every decision whether the period runs. Every other rule stays, so a stand-in never decides their own request, file or leave.
 */
@Service
public class StandInService {
 private final Db db;
 public StandInService(Db db){this.db=db;}
 public record StandInRequest(UUID staffId,LocalDate startsOn,LocalDate endsOn,List<String> decisions,String reason){}
 public record StandInEnd(long expectedVersion){}

 private static boolean names(Actor a){Set<String> jobs=a.leaderJobs();return jobs.contains("DIRECTOR")||jobs.contains("ADMINISTRATOR");}
 private static void requireNames(Actor a){if(!names(a))throw new Violation("permission_denied");}
 private static final String COLS="d.id,d.staff_id,s.staff_number,s.given_name,s.family_name,d.starts_on,d.ends_on,d.decisions,d.reason,d.named_by,"+
  "(SELECT p.given_name||' '||p.family_name FROM medicuria_hr.staff p WHERE p.user_ref=d.named_by LIMIT 1) AS named_by_name,d.named_at,d.ended_at,d.version,"+
  "CASE WHEN d.ended_at IS NOT NULL THEN 'ENDED' WHEN clock_timestamp()<d.begins_at THEN 'UPCOMING' WHEN clock_timestamp()<d.ends_at THEN 'ACTIVE' ELSE 'EXPIRED' END AS state";
 // a file the caller may not read gives no name, and the row still shows
 private static final String FROM=" FROM medicuria_hr.director_stand_ins d LEFT JOIN medicuria_hr.staff s ON s.id=d.staff_id";

 /** Newest period first. */
 public Map<String,Object> list(Actor a,int page,int size){
  requireNames(a);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_hr.director_stand_ins",Long.class);
   return db.pageOf(db.rows("SELECT "+COLS+FROM+" ORDER BY d.starts_on DESC,d.named_at DESC,d.id LIMIT ? OFFSET ?",size,(long)page*size),page,size,total);
  });
 }
 public Reply name(Actor a,UUID cmd,StandInRequest r){
  requireNames(a);
  if(r==null||r.staffId()==null)throw new Violation("invalid_field",List.of("staffId"));
  if(r.startsOn()==null)throw new Violation("invalid_field",List.of("startsOn"));
  if(r.endsOn()==null||r.endsOn().isBefore(r.startsOn())||!r.endsOn().isBefore(r.startsOn().plusYears(1)))throw new Violation("invalid_field",List.of("endsOn"));
  if(r.decisions()==null||r.decisions().isEmpty()||!DecisionRules.STAND_IN_DECISIONS.containsAll(r.decisions()))throw new Violation("invalid_field",List.of("decisions"));
  List<String> decisions=DecisionRules.STAND_IN_DECISIONS.stream().filter(r.decisions()::contains).toList();
  String reason=r.reason()==null?"":r.reason().strip();
  if(reason.length()<5||reason.length()>300)throw new Violation("invalid_field",List.of("reason"));
  return db.command(a,cmd,"STAND_IN_NAME",r,()->{
   ZoneId zone=db.zone();
   if(r.startsOn().isBefore(LocalDate.ofInstant(db.clock.instant(),zone)))throw new Violation("invalid_field",List.of("startsOn"));
   List<Map<String,Object>> s=db.rows("SELECT user_ref,status FROM medicuria_hr.staff WHERE id=? FOR SHARE",r.staffId());
   if(s.isEmpty())throw new Violation("not_found");
   UUID person=(UUID)s.getFirst().get("userRef");
   if(!"ACTIVE".equals(s.getFirst().get("status"))||person==null)throw new Violation("staff_record_not_linked");
   if(a.id().equals(person))throw new Violation("own_access_forbidden");
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended('hr-stand-in|'||?::text,0))",a.facility().toString());
   String list="{"+String.join(",",decisions)+"}";
   if(!db.rows("SELECT 1 FROM medicuria_hr.director_stand_ins WHERE ended_at IS NULL AND starts_on<=? AND ends_on>=? AND decisions && ?::text[]",
     Date.valueOf(r.endsOn()),Date.valueOf(r.startsOn()),list).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.director_stand_ins(id,cell_id,facility_id,staff_id,user_ref,starts_on,ends_on,begins_at,ends_at,decisions,reason,named_by) VALUES (?,?,?,?,?,?,?,?,?,?::text[],?,?)",
    id,a.cell(),a.facility(),r.staffId(),person,Date.valueOf(r.startsOn()),Date.valueOf(r.endsOn()),Timestamp.from(r.startsOn().atStartOfDay(zone).toInstant()),
    Timestamp.from(r.endsOn().plusDays(1).atStartOfDay(zone).toInstant()),list,reason,a.id());
   db.audit(a,cmd,"STANDIN",id,"NAME",null,"NAMED",1,m("staffId",r.staffId().toString(),"startsOn",r.startsOn().toString(),"endsOn",r.endsOn().toString(),"decisions",decisions,"reason",reason));
   DecisionNotices.standIn(db,a,cmd,r.startsOn(),r.endsOn(),false,person);
   if(!a.leaderJobs().contains("DIRECTOR"))DecisionNotices.standInNamed(db,a,cmd,r.startsOn(),r.endsOn());
   return new Reply(201,one(id));
  });
 }
 /** Ends it now, also before its first day. The row stays. */
 public Reply end(Actor a,UUID cmd,UUID id,StandInEnd r){
  requireNames(a);
  if(r==null)throw new Violation("malformed_request");
  return db.command(a,cmd,"STAND_IN_END|"+id,r,()->{
   List<Map<String,Object>> rows=db.rows("SELECT user_ref,starts_on,ends_on,ended_at,version,clock_timestamp()>=ends_at AS over FROM medicuria_hr.director_stand_ins WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(((Number)x.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(x.get("endedAt")!=null||Boolean.TRUE.equals(x.get("over")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_hr.director_stand_ins SET ended_by=?,ended_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),id);
   db.audit(a,cmd,"STANDIN",id,"END","NAMED","ENDED",r.expectedVersion()+1,m());
   if(!a.id().equals(x.get("userRef")))DecisionNotices.standIn(db,a,cmd,LocalDate.parse((String)x.get("startsOn")),LocalDate.parse((String)x.get("endsOn")),true,(UUID)x.get("userRef"));
   return new Reply(200,one(id));
  });
 }
 private Map<String,Object> one(UUID id){return db.one("SELECT "+COLS+FROM+" WHERE d.id=?",id);}

 /** Routes, /api/v1/hr. Contract: contracts/openapi/medicuria-m24-stand-in-v1.yaml. */
 @RestController
 @RequestMapping("/api/v1/hr")
 public static class Routes {
  private final StandInService svc;private final Clock clock;
  public Routes(StandInService svc,Clock clock){this.svc=svc;this.clock=clock;}
  private Actor actor(Jwt j){return Platform.actorFrom(j,clock.instant());}
  private static UUID key(String h){try{return UUID.fromString(h);}catch(IllegalArgumentException|NullPointerException e){throw new Violation("idempotency_key_required");}}
  private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
  @GetMapping("/director-stand-ins") public ResponseEntity<Map<String,Object>> list(@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="50")int size,@AuthenticationPrincipal Jwt j){return ResponseEntity.ok().header("Cache-Control","no-store").body(svc.list(actor(j),page,size));}
  @PostMapping("/director-stand-ins") public ResponseEntity<Object> name(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody StandInRequest b,@AuthenticationPrincipal Jwt j){return out(svc.name(actor(j),key(k),b));}
  @PostMapping("/director-stand-ins/{id}/end") public ResponseEntity<Object> end(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody StandInEnd b,@AuthenticationPrincipal Jwt j){return out(svc.end(actor(j),key(k),id,b));}
 }
}
