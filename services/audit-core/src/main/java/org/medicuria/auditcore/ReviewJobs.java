package org.medicuria.auditcore;

import java.util.*;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.auditcore.Rules.*;

/**
 * Which jobs review an export, end a hold and review a retention request (setting m34.audit.reviewJobs, V012). BY_RIGHT (the default) means everybody who
 * holds the right, as before. A pick only narrows that circle: the right is still needed, and the second person always stays. The pick in force is written on
 * each request by the database, and the job the reviewer acted in is written beside it and checked there. A pick that nobody in the hospital holds is
 * refused ({@link ReviewHolders}).
 */
@Service
public class ReviewJobs {
 static final String BY_RIGHT="BY_RIGHT",WRITE="m34:activity_all";
 /** The jobs that hold a review right in the job catalogue. */
 static final Set<String> JOBS=Set.of("JOB_HOSPITAL_DIRECTOR","JOB_MEDICAL_DIRECTOR","JOB_IT_ADMINISTRATOR","JOB_PRIVACY_AUDIT_OFFICER");
 private static final Pattern LIST=Pattern.compile("[A-Z_]+(,[A-Z_]+){0,9}");
 public record Change(String jobs,Integer expectedVersion,String reason){}
 private final AuditStore store;private final JdbcTemplate jdbc;private final ReviewHolders holders;
 public ReviewJobs(AuditStore store,JdbcTemplate jdbc,ReviewHolders holders){this.store=store;this.jdbc=jdbc;this.holders=holders;}

 static List<String> parse(String jobs){
  if(jobs==null||!LIST.matcher(jobs).matches())throw new Problem("invalid_review_jobs");
  var out=new TreeSet<String>();
  for(String job:jobs.split(","))if(!(BY_RIGHT.equals(job)||JOBS.contains(job))||!out.add(job))throw new Problem("invalid_review_jobs");
  return List.copyOf(out);
 }
 /** What is written on a review: BY_RIGHT, or the picked job this person holds. Nobody of the picked jobs: refused. */
 static String actingAs(Actor actor,String picked){
  List<String> list=parse(picked);
  if(list.contains(BY_RIGHT))return BY_RIGHT;
  return list.stream().filter(actor.jobs()::contains).findFirst().orElseThrow(()->new Problem("review_job_required"));
 }
 private Map<String,Object> inForce(Actor actor){
  var rows=jdbc.queryForList("SELECT version,review_jobs FROM medicuria_audit.review_settings WHERE cell_id=? AND facility_id=? ORDER BY version DESC LIMIT 1",actor.cell(),actor.facility());
  return rows.isEmpty()?Map.of("jobs",BY_RIGHT,"version",0):Map.of("jobs",rows.getFirst().get("review_jobs"),"version",((Number)rows.getFirst().get("version")).intValue());
 }
 public Map<String,Object> settings(Actor actor){
  actor.require(WRITE);
  var now=store.scoped(actor,()->inForce(actor));
  // A copy that was lost with a restart is sent again when somebody opens the settings.
  keep(actor,now);
  return now;
 }
 private void keep(Actor actor,Map<String,Object> now){if((Integer)now.get("version")>0)holders.keep(actor,(Integer)now.get("version"),parse((String)now.get("jobs")));}
 /** Nobody gives the review to themselves: a person the new pick would let review, and the old one did not, cannot make that choice. */
 public AuditStore.Reply change(Actor actor,UUID key,Change change){
  actor.require(WRITE);
  if(change==null)throw new Problem("invalid_review_jobs");
  List<String> next=parse(change.jobs());
  String reason=change.reason()==null?"":change.reason().strip();
  if(reason.length()<5||reason.length()>300)throw new Problem("reason_required");
  // Asked before the transaction, so a slow answer holds no connection; refused inside it, so a repeated request still gets its first answer.
  String refused=holders.refusal(actor,next);
  var saved=new java.util.concurrent.atomic.AtomicReference<Map<String,Object>>();
  var reply=store.command(actor,key,"REVIEW_JOBS",change,()->{
   var now=inForce(actor);int version=(Integer)now.get("version");
   if(change.expectedVersion()==null||change.expectedVersion()!=version)throw new Problem("stale_version");
   if(may(actor,next)&&!may(actor,parse((String)now.get("jobs"))))throw new Problem("own_access_forbidden");
   if(refused!=null)throw new Problem(refused);
   if(jdbc.update("INSERT INTO medicuria_audit.review_settings(cell_id,facility_id,version,review_jobs,changed_by,reason) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING",
     actor.cell(),actor.facility(),version+1,String.join(",",next),actor.id(),reason)!=1)throw new Problem("stale_version");
   store.log(actor,key,"activity",ActivityStore.LOG,"REVIEW_JOBS_CHANGED",version+1);
   saved.set(inForce(actor));
   return new AuditStore.Reply(200,saved.get());
  });
  if(saved.get()!=null)keep(actor,saved.get());
  return reply;
 }
 private static boolean may(Actor actor,List<String> jobs){return jobs.contains(BY_RIGHT)||jobs.stream().anyMatch(actor.jobs()::contains);}
}
