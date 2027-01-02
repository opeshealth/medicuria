package org.medicuria.offline;

import static org.medicuria.offline.Db.m;

import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.medicuria.offline.Db.Reply;
import org.medicuria.offline.domain.Domain.*;

/**
 * Which jobs may be the second person here: approve the rules for offline work, confirm a device, settle a conflict and approve a move (V009).
 * BY_RIGHT (the default) means everybody who holds the right, as before. A pick only narrows that circle: the right and the other person are still asked.
 * PostgreSQL writes the pick on the record when it is decided and refuses somebody who holds none of its jobs. A pick that nobody holds is not saved ({@link JobHolders}).
 */
@Service
public class SecondJobs {
 static final String BY_RIGHT="BY_RIGHT";
 static final Set<String> JOBS=Set.of("JOB_HOSPITAL_DIRECTOR","JOB_IT_ADMINISTRATOR");
 /** The rights of these decisions. Somebody who holds none of them gains nothing by a pick, so they can always widen it again. */
 private static final Set<String> RIGHTS=Set.of(Perm.CONTRACT_APPROVE,Perm.DEVICE_MANAGE,Perm.TRANSFER_APPROVE,Perm.CONFLICT_RESOLVE);
 private static final Pattern JOB=Pattern.compile("JOB_[A-Z0-9_]{2,44}");
 private static final int MOST=64;
 public record SecondJobsChange(String jobs,Integer expectedVersion,String reason){}
 private record Pick(List<String> jobs,int version){}
 private final Db db;private final JobHolders holders;
 public SecondJobs(Db db,JobHolders holders){this.db=db;this.holders=holders;}

 /** The jobs the sign-in issuer names (claim medicuria_jobs). No claim: no named job. Any other shape than the issuer writes refuses the token. */
 static Set<String> held(Object claim){
  if(claim==null)return Set.of();
  if(!(claim instanceof List<?> l)||l.size()>MOST)throw new IllegalArgumentException("medicuria_jobs");
  Set<String> out=new HashSet<>();
  for(Object o:l)if(!(o instanceof String s)||!JOB.matcher(s).matches()||!out.add(s))throw new IllegalArgumentException("medicuria_jobs");
  return out;
 }
 static List<String> parse(String jobs){
  if(jobs==null||jobs.length()>300)throw new Violation("invalid_second_jobs");
  var out=new TreeSet<String>();
  for(String job:jobs.split(",",-1))if(!(BY_RIGHT.equals(job)||JOBS.contains(job))||!out.add(job))throw new Violation("invalid_second_jobs");
  return List.copyOf(out);
 }
 private static boolean may(Actor a,List<String> jobs){return jobs.contains(BY_RIGHT)||jobs.stream().anyMatch(a.jobs()::contains);}
 private static Pick inForce(Db db,Actor a){
  var r=db.rows("SELECT version,jobs FROM medicuria_offline.second_job_picks WHERE cell_id=? AND facility_id=? ORDER BY version DESC LIMIT 1",a.cell(),a.facility());
  return r.isEmpty()?new Pick(List.of(BY_RIGHT),0):new Pick(parse((String)r.getFirst().get("jobs")),((Number)r.getFirst().get("version")).intValue());
 }
 /** Refuses a decision by somebody who holds none of the picked jobs. Call inside the transaction of the decision. */
 static void require(Db db,Actor a){if(!may(a,inForce(db,a).jobs()))throw new Violation("second_job_required");}
 private static Map<String,Object> shown(Pick p){return m("jobs",String.join(",",p.jobs()),"version",p.version());}
 public Map<String,Object> settings(Actor a){
  a.require(Perm.CONTRACT_MANAGE);
  return db.scoped(a,()->shown(inForce(db,a)));
 }
 /** Nobody gives the decision to themselves: somebody with the right whom the new pick lets decide, and the old one did not, cannot make that choice. */
 public Reply choose(Actor a,UUID cmd,SecondJobsChange c){
  a.require(Perm.CONTRACT_MANAGE);
  if(c==null||c.expectedVersion()==null||c.expectedVersion()<0)throw new Violation("invalid_second_jobs");
  List<String> next=parse(c.jobs());
  String reason=c.reason()==null?"":c.reason().strip();
  if(reason.length()<5||reason.length()>300||reason.chars().anyMatch(x->x<32))throw new Violation("reason_required");
  // Asked before the transaction, so a slow answer holds no connection; refused inside it, so a repeated request still gets its first answer.
  String refused=next.contains(BY_RIGHT)?null:holders.refusal(a,next);
  return db.command(a,cmd,"SECOND_JOBS",c,()->{
   Pick now=inForce(db,a);
   if(now.version()!=c.expectedVersion())throw new Violation("stale_version");
   if(may(a,next)&&!may(a,now.jobs())&&!Collections.disjoint(a.grants(),RIGHTS))throw new Violation("own_access_forbidden");
   if(refused!=null)throw new Violation(refused);
   if(db.jdbc.update("INSERT INTO medicuria_offline.second_job_picks(cell_id,facility_id,version,jobs,changed_by,reason) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING",
     a.cell(),a.facility(),now.version()+1,String.join(",",next),a.id(),reason)!=1)throw new Violation("stale_version");
   db.audit(a,cmd,"SETTING",UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|second_jobs").getBytes(StandardCharsets.UTF_8)),"SECOND_JOBS_CHANGED",null,"IN_FORCE",now.version()+1,m("key","m38.secondJobs","jobs",String.join(",",next)));
   return new Reply(200,shown(new Pick(next,now.version()+1)));
  });
 }
}
