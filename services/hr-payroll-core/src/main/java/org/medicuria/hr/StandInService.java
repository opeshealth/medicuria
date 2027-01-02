package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.time.Clock;
import java.util.*;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.*;

/**
 * The earlier records of who stands in for the hospital director in this service (V1571). Naming is one step for every service since V1572 and is done
 * at the sign-in service (contracts/openapi/medicuria-staff-signin-v1.yaml, /internal/workforce/director-stand-ins): this service reads a mark in the
 * person's sign-in. A record that was made here before keeps working until its last day, stays in the list and can be ended.
 *
 * <p>Every other rule stays, so a stand-in never decides their own request, file or leave ({@link DecisionRules}).
 */
@Service
public class StandInService {
 private final Db db;
 public StandInService(Db db){this.db=db;}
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
 /** Ends it now, also before its first day. The row stays. */
 public Reply end(Actor a,UUID cmd,UUID id,StandInEnd r){
  requireNames(a);
  if(r==null)throw new Violation("malformed_request");
  return db.command(a,cmd,"STAND_IN_END|"+id,r,()->{
   List<Map<String,Object>> rows=db.rows("SELECT user_ref,ended_at,version,clock_timestamp()>=ends_at AS over FROM medicuria_hr.director_stand_ins WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(((Number)x.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(x.get("endedAt")!=null||Boolean.TRUE.equals(x.get("over")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_hr.director_stand_ins SET ended_by=?,ended_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),id);
   db.audit(a,cmd,"STANDIN",id,"END","NAMED","ENDED",r.expectedVersion()+1,m());
   if(!a.id().equals(x.get("userRef")))DecisionNotices.standInEnded(db,a,cmd,(UUID)x.get("userRef"));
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
  /** A page from before this release: the person is named in one step for every service, so nothing is recorded here. */
  @PostMapping("/director-stand-ins") public ResponseEntity<Object> name(@AuthenticationPrincipal Jwt j){requireNames(actor(j));throw new Violation("named_in_one_step");}
  @PostMapping("/director-stand-ins/{id}/end") public ResponseEntity<Object> end(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody StandInEnd b,@AuthenticationPrincipal Jwt j){return out(svc.end(actor(j),key(k),id,b));}
 }
}
