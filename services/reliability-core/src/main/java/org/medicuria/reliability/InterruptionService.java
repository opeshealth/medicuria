package org.medicuria.reliability;

import static org.medicuria.reliability.Db.m;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.reliability.Db.Reply;
import org.medicuria.reliability.domain.Domain;
import org.medicuria.reliability.domain.Domain.*;

/**
 * Declared service interruptions (drawing 15, Service interruptions): what is down, what still works locally and the
 * downtime (paper) procedure; then Service restored and, once paper entries are in the system, Close.
 * Each step is idempotent per command id, checks the row version, and writes its audit event and outbox event in the
 * same transaction (Db.command + Db.audit). The database keeps the status moving forward only (V209 trigger).
 */
@Service
public class InterruptionService {
 final Db db;
 public InterruptionService(Db db){this.db=db;}
 public record InterruptionDeclare(String affected,String stillWorks,String downtimeProcedure,String startedAt){}
 public record InterruptionRestore(long expectedVersion,String restoredAt){}
 public record InterruptionClose(long expectedVersion){}

 static final String SEL="SELECT id,affected,still_works,downtime_procedure,status,started_at,declared_by,declared_at,restored_at,restored_by,closed_at,closed_by,version FROM medicuria_reliability.service_interruptions";

 static String text(String v,int max,String code){
  if(v==null||v.isBlank()||v.length()>max)throw new Violation(code);
  return Domain.redactText(v.trim()).value();
 }
 Instant time(String v,String code){
  if(v==null||v.isBlank())return db.clock.instant();
  try{return Instant.parse(v);}
  catch(DateTimeParseException e){throw new Violation(code);}
 }
 Map<String,Object> lock(UUID id,long expected){
  Map<String,Object> r=db.rows("SELECT * FROM medicuria_reliability.service_interruptions WHERE id=? FOR UPDATE",id).stream().findFirst().orElseThrow(()->new Violation("not_found"));
  if(((Number)r.get("version")).longValue()!=expected)throw new Violation("stale_version");
  return r;
 }
 /** Tells staff that something does not work: what is affected, what still works and what to do on paper. Needs the incident right. */
 public Reply declare(Actor a,UUID cmd,InterruptionDeclare d){
  a.require(Perm.INCIDENT_MANAGE);ObservabilityService.req(d);
  String affected=text(d.affected(),300,"invalid_interruption"),works=text(d.stillWorks(),1000,"invalid_interruption"),paper=text(d.downtimeProcedure(),2000,"invalid_interruption");
  Instant started=time(d.startedAt(),"invalid_time");
  return db.command(a,cmd,"INTERRUPTION_DECLARE",d,()->{
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_reliability.service_interruptions(id,cell_id,facility_id,affected,still_works,downtime_procedure,status,started_at,declared_by,declared_at,version) VALUES (?,?,?,?,?,?,'OPEN',?,?,?,1)",
    id,a.cell(),a.facility(),affected,works,paper,Timestamp.from(started),a.id(),Timestamp.from(db.clock.instant()));
   db.audit(a,cmd,"INTERRUPTION",id,"DECLARE",null,"OPEN",1,m());
   return new Reply(201,db.one(SEL+" WHERE id=?",id));
  });
 }
 /** Records when it worked again, not before it stopped. */
 public Reply restore(Actor a,UUID cmd,UUID id,InterruptionRestore r){
  a.require(Perm.INCIDENT_MANAGE);ObservabilityService.req(r);
  Instant at=time(r.restoredAt(),"invalid_time");
  return db.command(a,cmd,"INTERRUPTION_RESTORE|"+id,r,()->{
   Map<String,Object> i=lock(id,r.expectedVersion());
   if(!"OPEN".equals(i.get("status")))throw new Violation("invalid_transition");
   if(at.isBefore(Instant.parse(String.valueOf(i.get("startedAt")))))throw new Violation("invalid_time");
   db.jdbc.update("UPDATE medicuria_reliability.service_interruptions SET status='RESTORED',restored_at=?,restored_by=?,version=version+1 WHERE id=?",Timestamp.from(at),a.id(),id);
   db.audit(a,cmd,"INTERRUPTION",id,"RESTORE","OPEN","RESTORED",r.expectedVersion()+1,m());
   return new Reply(200,db.one(SEL+" WHERE id=?",id));
  });
 }
 /** Closes a restored interruption, once the work done on paper is dealt with. */
 public Reply close(Actor a,UUID cmd,UUID id,InterruptionClose c){
  a.require(Perm.INCIDENT_MANAGE);ObservabilityService.req(c);
  return db.command(a,cmd,"INTERRUPTION_CLOSE|"+id,c,()->{
   Map<String,Object> i=lock(id,c.expectedVersion());
   if(!"RESTORED".equals(i.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_reliability.service_interruptions SET status='CLOSED',closed_at=?,closed_by=?,version=version+1 WHERE id=?",Timestamp.from(db.clock.instant()),a.id(),id);
   db.audit(a,cmd,"INTERRUPTION",id,"CLOSE","RESTORED","CLOSED",c.expectedVersion()+1,m());
   return new Reply(200,db.one(SEL+" WHERE id=?",id));
  });
 }
 /** Interruptions by status, newest first. */
 public Map<String,Object> list(Actor a,String status,int page,int size){
  a.require(Perm.HEALTH_READ);ObservabilityService.paging(page,size);
  if(status!=null&&!Set.of("OPEN","RESTORED","CLOSED").contains(status))throw new Violation("invalid_status");
  return db.scoped(a,()->{
   String w=status==null?"":" WHERE status=?";Object[] base=status==null?new Object[0]:new Object[]{status};
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_reliability.service_interruptions"+w,Long.class,base);
   Object[] args=Arrays.copyOf(base,base.length+2);args[base.length]=size;args[base.length+1]=(long)page*size;
   return db.pageOf(db.rows(SEL+w+" ORDER BY declared_at DESC,id LIMIT ? OFFSET ?",args),page,size,total);
  });
 }
}
