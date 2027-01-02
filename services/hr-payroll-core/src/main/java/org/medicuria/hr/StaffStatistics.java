package org.medicuria.hr;

import java.sql.Date;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.hr.domain.Domain.*;

/**
 * Hospital statistician figures about staff (docs/statistics/STATISTICS_CONTRACT.md v1, area "staff"): GET /api/v1/hr/statistics and /statistics/{area}.
 * Numbers only, own facility only, m24:statistics_read: no query selects a name, a number or an id of a person, and the right opens no staff file and no list.
 * Confidential staff files stay hidden by row-level security, as for everybody without the right to them; the labels say that they are not counted.
 */
@RestController @RequestMapping("/api/v1/hr/statistics")
public class StaffStatistics{
 public static final String AREA="staff";
 private static final String IN_POST="staff.in_post",NO_DATE="staff.hire_date_not_known";
 /** Employed on the day asked: hired by then and not yet left. A person still being taken on, or a record removed as a mistake, is not in post. */
 private static final String COUNTED="FROM medicuria_hr.staff s JOIN medicuria_hr.departments d ON d.id=s.department_id "+
  "WHERE s.status NOT IN('ONBOARDING','REMOVED') AND s.hire_date<=? AND (s.termination_date IS NULL OR s.termination_date>?)";
 /** A refused request, with the contract's own statuses: 400 invalid_period, 400 invalid_zone, 404 unknown_area. */
 static final class Refused extends RuntimeException{
  final String code;final int status;
  Refused(String code,int status){super(code,null,false,false);this.code=code;this.status=status;}
 }
 private final Db db;private final Clock clock;
 public StaffStatistics(Db db,Clock clock){this.db=db;this.clock=clock;}

 @GetMapping public ResponseEntity<Map<String,Object>> areas(@AuthenticationPrincipal Jwt j){return ok(areas(Platform.actorFrom(j,clock.instant())));}
 @GetMapping("/{area}") public ResponseEntity<Map<String,Object>> area(@PathVariable String area,@RequestParam(required=false)String from,@RequestParam(required=false)String to,
   @RequestParam(required=false)String zone,@AuthenticationPrincipal Jwt j){return ok(report(Platform.actorFrom(j,clock.instant()),area,from,to,zone));}
 @ExceptionHandler(Refused.class) ResponseEntity<Map<String,Object>> refused(Refused e){
  return ResponseEntity.status(e.status).header("Cache-Control","no-store").body(Map.of("error",e.code));
 }
 private static ResponseEntity<Map<String,Object>> ok(Map<String,Object> b){return ResponseEntity.ok().header("Cache-Control","no-store").body(b);}

 Map<String,Object> areas(Actor a){a.require(Perm.STATISTICS_READ);return Map.of("areas",List.of(AREA));}

 /** Staff in post on the last day of the period, or today while the period still runs; the total and one line for each department. The reading is audited. */
 Map<String,Object> report(Actor a,String area,String from,String to,String zone){
  a.require(Perm.STATISTICS_READ);
  if(!AREA.equals(area))throw new Refused("unknown_area",404);
  String name=zone==null||zone.isBlank()?"UTC":zone.strip();
  if(!ZoneId.getAvailableZoneIds().contains(name))throw new Refused("invalid_zone",400);
  LocalDate f,t;
  try{f=LocalDate.parse(from);t=LocalDate.parse(to);}catch(DateTimeException|NullPointerException e){throw new Refused("invalid_period",400);}
  if(f.getYear()<1900||t.getYear()>9999||t.isBefore(f)||ChronoUnit.DAYS.between(f,t)>365)throw new Refused("invalid_period",400);
  LocalDate today=LocalDate.ofInstant(clock.instant(),ZoneId.of(name)),day=t.isAfter(today)?today:t;
  return db.scoped(a,()->{
   Date on=Date.valueOf(day);
   List<Map<String,Object>> rows=new ArrayList<>();long total=0;
   for(var r:db.jdbc.queryForList("SELECT d.code,count(*) AS n "+COUNTED+" GROUP BY d.code ORDER BY d.code",on,on)){
    long n=((Number)r.get("n")).longValue();total+=n;rows.add(row(Map.of("service",(String)r.get("code")),n));
   }
   rows.addFirst(row(Map.of(),total));
   Long unknown=db.jdbc.queryForObject("SELECT count(*) "+COUNTED+" AND NOT s.hire_date_known",Long.class,on,on);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("area",AREA);out.put("from",f.toString());out.put("to",t.toString());out.put("zone",name);out.put("cutoff",clock.instant().toString());
   out.put("indicators",List.of(Map.of("key",IN_POST,"en","Staff in post on the last day of the period (today while it still runs); confidential staff files are not counted",
    "fr","Personnel en poste le dernier jour de la période (aujourd'hui si elle est en cours) ; les dossiers confidentiels ne sont pas comptés","unit","COUNT","counts","PEOPLE")));
   out.put("rows",rows);out.put("notCaptured",List.of());
   out.put("quality",List.of(Map.of("key",NO_DATE,"en","Staff counted whose true hire date is not recorded","fr","Personnel compté dont la vraie date d'embauche n'est pas enregistrée","count",unknown==null?0L:unknown)));
   db.audit(a,UUID.randomUUID(),"STAFF_STATISTICS",a.facility(),"READ",null,"READ",1,Map.of("on",day.toString()));
   return out;
  });
 }
 private static Map<String,Object> row(Map<String,String> breakdown,long n){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("indicator",IN_POST);m.put("breakdown",breakdown);m.put("value",Long.toString(n));m.put("numerator",null);m.put("denominator",null);m.put("status","OBSERVED");
  return m;
 }
}
