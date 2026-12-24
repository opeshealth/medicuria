package org.medicuria.reliability;

import static org.medicuria.reliability.Db.m;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.*;
import org.medicuria.reliability.Db.Reply;
import org.medicuria.reliability.domain.Domain.*;

/**
 * Support requests (V609; 2-doctor.html Help "Still stuck?"). Any member of staff (m40:support_request, held by every job) describes a
 * problem; it becomes an OPEN SEV4 incident in the IT incidents queue (m40:incident_manage acknowledges, assigns and resolves it there) and a
 * support_requests row links it to the person. Incident, timeline line, link row, audit event and outbox event are written in one
 * transaction through Db.command, so a retry with the same Idempotency-Key replays the first answer.
 * The person reads only their own requests and the status of each. Contract: contracts/openapi/medicuria-m40-support-requests-v1.json.
 */
@Service
public class SupportRequestService {
 private final Db db;private final IncidentService incidents;
 public SupportRequestService(Db db,IncidentService incidents){this.db=db;this.incidents=incidents;}
 public record File(String description,String page){}
 static final int MIN=5,MAX=500;

 static String description(String raw){
  String d=raw==null?"":raw.strip();
  if(d.length()<MIN||d.length()>MAX||d.chars().anyMatch(ch->ch<0x20&&ch!='\n'))throw new Violation("invalid_support_request");
  return d;
 }
 static String page(String raw){
  if(raw==null||raw.isBlank())return null;
  String p=raw.strip();
  if(!p.matches("/[A-Za-z0-9/_.-]{0,199}"))throw new Violation("invalid_support_request");
  return p;
 }
 /** The incident title: the first line of the description, at most 80 characters. */
 static String title(String d){
  String first=d.lines().findFirst().orElse(d).strip();
  return "Support: "+(first.length()>80?first.substring(0,80):first);
 }

 /** Files a problem reported by a member of staff. It opens an incident of the lowest severity, so the support team sees it in the same list. */
 public Reply file(Actor a,UUID cmd,File f){
  a.require(Perm.SUPPORT_REQUEST);ObservabilityService.req(f);
  String d=description(f.description()),p=page(f.page());
  return db.command(a,cmd,"SUPPORT_REQUEST",f,()->{
   UUID incident=UUID.randomUUID(),id=UUID.randomUUID();Instant now=db.clock.instant();
   long number=db.jdbc.queryForObject("SELECT nextval('medicuria_reliability.incident_number')",Long.class);
   db.jdbc.update("INSERT INTO medicuria_reliability.incidents(id,cell_id,facility_id,number,title,severity,status,service_id,impact,created_by,declared_at,version) VALUES (?,?,?,?,?,'SEV4','OPEN',NULL,?,?,?,1)",
    incident,a.cell(),a.facility(),number,title(d),d,a.id(),Timestamp.from(now));
   incidents.line(a,incident,"DECLARED","Support request from staff");
   db.jdbc.update("INSERT INTO medicuria_reliability.support_requests(id,cell_id,facility_id,incident_id,reported_by,description,page,reported_at) VALUES (?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),incident,a.id(),d,p,Timestamp.from(now));
   db.audit(a,cmd,"INCIDENT",incident,"DECLARE",null,"OPEN",1,m("severity","SEV4","source","SUPPORT_REQUEST"));
   return new Reply(201,m("id",id,"incidentId",incident,"number",number,"status","OPEN","reportedAt",now.toString()));
  });
 }
 /** The caller's own requests, newest first, with the incident's status (at most 50). */
 public Map<String,Object> mine(Actor a){
  a.require(Perm.SUPPORT_REQUEST);
  return db.scoped(a,()->m("items",db.rows("SELECT r.id,r.incident_id,i.number,i.status,r.description,r.page,r.reported_at,i.acknowledged_at,i.resolved_at "+
   "FROM medicuria_reliability.support_requests r JOIN medicuria_reliability.incidents i ON i.id=r.incident_id WHERE r.reported_by=? ORDER BY r.reported_at DESC,r.id LIMIT 50",a.id())));
 }

 /** Routes, /api/v1/reliability. */
 @RestController
 @RequestMapping("/api/v1/reliability")
 public static class Routes {
  private final SupportRequestService svc;private final Clock clock;
  public Routes(SupportRequestService svc,Clock clock){this.svc=svc;this.clock=clock;}
  private Actor actor(Jwt j){return Platform.actorFrom(j,clock.instant());}
  private static UUID key(String h){
   if(h==null)throw new Violation("idempotency_key_required");
   try{return UUID.fromString(h);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
  }
  @PostMapping("/support-requests") public ResponseEntity<Object> file(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody File b,@AuthenticationPrincipal Jwt j){
   Reply r=svc.file(actor(j),key(k),b);return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());
  }
  @GetMapping("/support-requests/mine") public ResponseEntity<Map<String,Object>> mine(@AuthenticationPrincipal Jwt j){return ResponseEntity.ok().header("Cache-Control","no-store").body(svc.mine(actor(j)));}
 }
}
