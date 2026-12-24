package org.medicuria.longitudinal;

import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.medicuria.longitudinal.api.StayWork;
import org.medicuria.safety.SafetyAudit;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * What is still open when a stay ends, and what the person who ends it decided for each line: cancel or keep (V1446). Nothing is cancelled without such a
 * decision, and ending the stay never waits for one. The decision is written first, then the owner is asked to cancel, then its answer is written: a
 * failure in between leaves a line without an answer, which the same command finishes. Theatre and the blood bank live in operations-core: the page asks
 * them and the decision is kept here.
 */
final class StayOpenWork {
 static final Set<String> RIGHTS=Set.of("adt:outcome:propose","adt:outcome:confirm");
 static final Set<String> ELSEWHERE=Set.of("theatre","blood");
 static final int MAX_ROWS=100;
 /** The owner could not answer now; the line stays without an answer and is tried again. */
 private static final Set<String> TRY_AGAIN=Set.of("unavailable","conflict","module_not_authorized","command_in_progress","stale_version","version_conflict");
 record Choice(String kind,UUID id,boolean cancel){}
 private record Row(Choice choice,String outcome,String code){}
 private final List<StayWork> works;private final OrderSearchHttpHandler.ScopedConnections connections;
 StayOpenWork(List<StayWork> works,OrderSearchHttpHandler.ScopedConnections connections){this.works=List.copyOf(works);this.connections=connections;}

 private interface Work<T>{T run(Connection c)throws SQLException;}
 private <T> T tx(TrustedAccessContext a,Work<T> work){
  try(Connection c=connections.forActor(a).open()){
   try{T out=work.run(c);c.commit();return out;}
   catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){/* the first failure is the one to report */}throw e;}
  }catch(SQLException e){throw new DoctorDeskRefused(SafetySql.map(e));}
 }
 private static void allowed(TrustedAccessContext a,UUID patient){
  if(RIGHTS.stream().noneMatch(a.capabilities()::contains))throw new DoctorDeskRefused("permission_denied");
  // Outside the care scope and unknown answer the same, so nothing is learnt about a patient.
  if(!a.permittedPatientIds().contains(patient))throw new DoctorDeskRefused("not_found");
 }

 /** Every open line, this visit first. A kind that was not read is named in "unavailable", so a missing line never stands for no work. */
 Map<String,Object> list(TrustedAccessContext a,UUID patient,UUID encounter){
  allowed(a,patient);
  return tx(a,c->{
   Map<String,String> kept=new HashMap<>();
   for(var r:SafetySql.query(c,"SELECT DISTINCT ON (kind,item_id) kind||item_id::text,decision,decided_at FROM stay_open_work_decisions WHERE tenant_id=? AND facility_id=? AND patient_id=? ORDER BY kind,item_id,decided_at DESC,command_id",
     x->new String[]{x.getString(1),x.getString(2),x.getTimestamp(3).toInstant().toString()},a.tenantId(),a.facilityId(),patient))if("KEEP".equals(r[1]))kept.put(r[0],r[2]);
   List<Map<String,Object>> items=new ArrayList<>(),unavailable=new ArrayList<>();boolean more=false;
   for(StayWork w:works){
    String why=!w.on()?"module_not_authorized":w.mayRead(a)?null:"forbidden";
    if(why!=null){unavailable.add(Map.of("kind",w.kind(),"reason",why));continue;}
    var lines=w.open(c,a,patient,encounter,MAX_ROWS+1);
    more|=lines.size()>MAX_ROWS;
    for(var l:lines.subList(0,Math.min(MAX_ROWS,lines.size()))){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("kind",w.kind());m.put("id",l.id().toString());m.put("state",l.state());m.put("display",l.display());m.put("at",l.at().toString());
     m.put("thisVisit",l.encounter().equals(encounter));m.put("mayCancel",l.cancellable()&&w.mayCancel(a));m.put("cancellable",l.cancellable());
     m.put("keptAt",kept.get(w.kind()+l.id()));
     items.add(m);
    }
   }
   items.sort(Comparator.comparing((Map<String,Object> m)->!Boolean.TRUE.equals(m.get("thisVisit"))));
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("patientId",patient.toString());out.put("encounterId",encounter.toString());out.put("items",items);out.put("truncated",more);out.put("unavailable",unavailable);
   return out;
  });
 }

 /** Writes the decisions and carries out the cancellations. The same command again finishes what was left and answers the stored lines. */
 Map<String,Object> decide(TrustedAccessContext a,UUID command,UUID patient,UUID encounter,List<Choice> choices,Instant now){
  allowed(a,patient);
  if(choices.isEmpty()||choices.size()>4*MAX_ROWS||choices.stream().map(x->x.kind()+x.id()).distinct().count()!=choices.size())throw new DoctorDeskRefused("invalid_decision");
  for(Choice x:choices)if(!ELSEWHERE.contains(x.kind())&&work(x.kind())==null)throw new DoctorDeskRefused("invalid_decision");
  List<Row> rows=tx(a,c->{
   SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))::text",r->1,"stay-open-work|"+a.tenantId()+"|"+a.facilityId()+"|"+command);
   var before=stored(c,a,command,patient,encounter);
   if(!before.isEmpty()){
    if(!Set.copyOf(before.stream().map(Row::choice).toList()).equals(Set.copyOf(choices)))throw new DoctorDeskRefused("command_id_reused");
    return before;
   }
   Map<String,Set<UUID>> open=new HashMap<>();
   for(Choice x:choices){
    StayWork w=work(x.kind());
    if(w!=null){
     if(!w.on()||!w.mayRead(a)||x.cancel()&&!w.mayCancel(a))throw new DoctorDeskRefused("permission_denied");
     // The line must be open work of this patient: a decision never names somebody else's order.
     if(!open.containsKey(x.kind())){Set<UUID> ids=new HashSet<>();for(var l:w.open(c,a,patient,encounter,MAX_ROWS+1))ids.add(l.id());open.put(x.kind(),ids);}
     if(!open.get(x.kind()).contains(x.id()))throw new DoctorDeskRefused("no_longer_open");
    }
    String outcome=!x.cancel()?"KEPT":w==null?"ASKED":null;
    SafetySql.exec(c,"INSERT INTO stay_open_work_decisions(tenant_id,facility_id,command_id,kind,item_id,patient_id,encounter_id,decision,outcome,decided_by,decided_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),command,x.kind(),x.id(),patient,encounter,x.cancel()?"CANCEL":"KEEP",outcome,a.actorId(),now.truncatedTo(ChronoUnit.MICROS));
   }
   SafetyAudit.record(c,a,patient,"M05","stay.open_work.decide",command,"capability:"+(a.capabilities().contains("adt:outcome:propose")?"adt:outcome:propose":"adt:outcome:confirm"),"OK",null);
   return stored(c,a,command,patient,encounter);
  });
  for(Row r:rows)if(r.outcome()==null)carryOut(a,command,patient,r.choice(),now);
  var end=tx(a,c->stored(c,a,command,patient,encounter));
  List<Map<String,Object>> items=new ArrayList<>();
  for(Row r:end){
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("kind",r.choice().kind());m.put("id",r.choice().id().toString());m.put("decision",r.choice().cancel()?"CANCEL":"KEEP");m.put("outcome",r.outcome()==null?"NOT_DONE_YET":r.outcome());m.put("reason",r.code());
   items.add(m);
  }
  return Map.of("items",items);
 }
 private StayWork work(String kind){return works.stream().filter(w->w.kind().equals(kind)).findFirst().orElse(null);}
 private void carryOut(TrustedAccessContext a,UUID command,UUID patient,Choice x,Instant now){
  String outcome="CANCELLED",code=null;
  // One id for each line, made from the command, so a repeat finds the same cancellation.
  try{work(x.kind()).cancel(a,UUID.nameUUIDFromBytes((command+"|"+x.kind()+"|"+x.id()).getBytes(StandardCharsets.UTF_8)),x.id(),now);}
  catch(StayWork.NotCancelled e){
   if(TRY_AGAIN.contains(e.code()))return;
   // Started meanwhile (sample taken, picture made): the work goes on and its result is still seen by a doctor.
   outcome="STAYS_OPEN";code=e.code();
  }
  final String said=outcome,why=code;
  tx(a,c->{
   if(SafetySql.exec(c,"UPDATE stay_open_work_decisions SET outcome=?,outcome_code=?,outcome_at=? WHERE tenant_id=? AND facility_id=? AND command_id=? AND kind=? AND item_id=? AND outcome IS NULL",
     said,why,now.truncatedTo(ChronoUnit.MICROS),a.tenantId(),a.facilityId(),command,x.kind(),x.id())==1)
    SafetyAudit.record(c,a,patient,"M05","stay.open_work.outcome",command,"capability:adt:outcome","OK","CANCELLED".equals(said)?"cancelled":"stays_open");
   return null;
  });
 }
 private static List<Row> stored(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID encounter)throws SQLException{
  List<Row> out=new ArrayList<>();
  for(var r:SafetySql.query(c,"SELECT kind,item_id,decision,outcome,outcome_code,patient_id=? AND encounter_id=? AND decided_by=? FROM stay_open_work_decisions WHERE tenant_id=? AND facility_id=? AND command_id=? ORDER BY kind,item_id",
    x->new Object[]{new Row(new Choice(x.getString(1),x.getObject(2,UUID.class),"CANCEL".equals(x.getString(3))),x.getString(4),x.getString(5)),x.getBoolean(6)},patient,encounter,a.actorId(),a.tenantId(),a.facilityId(),command)){
   if(!(Boolean)r[1])throw new DoctorDeskRefused("command_id_reused");
   out.add((Row)r[0]);
  }
  return out;
 }
}
