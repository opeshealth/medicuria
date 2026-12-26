package org.medicuria.medication;

import java.sql.*;
import java.time.Instant;
import java.time.LocalTime;
import java.util.*;
import java.util.stream.Collectors;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * The hospital's medicine round times (V1240): append-only versions with author, time and reason; without a row the defaults of {@link DoseTimes} apply.
 * {@link MedicationDoses} uses the row in force to place the ward doses. A change does not move doses that were already issued.
 */
public final class MedicationRoundTimes extends MedicationSupport {
 /** Works on the connections and the module gate of another medicine service. */
 public MedicationRoundTimes(MedicationDoses doses){super(doses.connections,doses.gate);}
 private record Row(DoseTimes.Rounds rounds,long version,Instant changedAt){}
 private static final String COLS="once_daily,twice_daily,three_times_daily,four_times_daily,bedtime,days_ahead";
 private static DoseTimes.Rounds rounds(ResultSet r) throws SQLException{
  return new DoseTimes.Rounds(DoseTimes.parse(r.getString(1)),DoseTimes.parse(r.getString(2)),DoseTimes.parse(r.getString(3)),DoseTimes.parse(r.getString(4)),DoseTimes.parse(r.getString(5)),r.getInt(6));
 }
 private static Row row(Connection c,TrustedAccessContext a) throws SQLException{
  return SafetySql.one(c,"SELECT "+COLS+",version,changed_at FROM medication_round_times WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1",
   r->new Row(rounds(r),r.getLong(7),r.getTimestamp(8).toInstant()),a.tenantId(),a.facilityId()).orElse(new Row(DoseTimes.DEFAULT,0,null));
 }
 static DoseTimes.Rounds inForce(Connection c,TrustedAccessContext a) throws SQLException{return row(c,a).rounds();}
 private static String text(List<LocalTime> times){return times.stream().map(LocalTime::toString).collect(Collectors.joining(","));}
 private static Map<String,Object> view(Row x){
  return map("onceDaily",text(x.rounds().once()),"twiceDaily",text(x.rounds().twice()),"threeTimesDaily",text(x.rounds().thrice()),"fourTimesDaily",text(x.rounds().fourTimes()),"bedtime",text(x.rounds().bedtime()),
   "daysAhead",(long)x.rounds().daysAhead(),"version",x.version(),"changedAt",x.changedAt()==null?null:x.changedAt().toString());
 }
 public Map<String,Object> settings(TrustedAccessContext a){
  gate.authorizationRef();
  if(!a.capabilities().contains("clinical:workflow_rules"))need(a,"medication:read");
  return tx(c->view(row(c,a)));
 }
 /**
  * When the first dose of a ward order would be given, for the prescriber who is still writing it: at the next round, or when it starts at the signature. Both are null
  * for a frequency without times, and equal when there is nothing to choose (a dose ordered once, a dose at bedtime). Needs medication:prescribe. Nothing is stored.
  */
 public Map<String,Object> firstDose(TrustedAccessContext a,String frequency,Instant now){
  gate.authorizationRef();need(a,"medication:prescribe");
  return tx(c->{
   var rounds=row(c,a).rounds();var zone=HospitalDay.zone(a);Instant at=now.truncatedTo(java.time.temporal.ChronoUnit.MINUTES);
   Instant round=DoseTimes.first(frequency,"routine",at,rounds,zone),soon=DoseTimes.first(frequency,"asap",at,rounds,zone);
   return map("nextRoundAt",round==null?null:round.toString(),"nowAt",soon==null?null:soon.toString());
  });
 }
 private static List<LocalTime> times(String text,int count){
  try{List<LocalTime> t=DoseTimes.parse(text==null?null:text.replace(" ",""));if(t.size()==count)return t;}catch(IllegalArgumentException e){/* refused below */}
  throw new SafetyRefused("invalid_settings");
 }
 /** A new version (clinical:workflow_rules). It applies to orders signed from now on; doses that exist keep their time. */
 public Map<String,Object> change(TrustedAccessContext a,UUID command,Long seenVersion,String once,String twice,String thrice,String four,String bedtime,int daysAhead,String reasonCode,Instant now){
  gate.authorizationRef();need(a,"clinical:workflow_rules");
  if(command==null||daysAhead<1||daysAhead>30||reasonCode==null||!reasonCode.matches("[A-Z][A-Z0-9_]{2,63}")||(seenVersion!=null&&seenVersion<0))throw new SafetyRefused("invalid_settings");
  DoseTimes.Rounds asked=new DoseTimes.Rounds(times(once,1),times(twice,2),times(thrice,3),times(four,4),times(bedtime,1),daysAhead);
  return tx(c->{
   SafetySql.query(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))",r->r.getObject(1),"medication-round-times|"+a.tenantId()+"|"+a.facilityId());
   var prior=SafetySql.one(c,"SELECT "+COLS+",changed_by,reason_code FROM medication_round_times WHERE tenant_id=? AND facility_id=? AND command_id=?",
    r->rounds(r).equals(asked)&&a.actorId().equals(r.getObject(7,UUID.class))&&reasonCode.equals(r.getString(8)),a.tenantId(),a.facilityId(),command);
   if(prior.isPresent()){
    if(!prior.get())throw new SafetyRefused("command_id_reused");
    var m=view(row(c,a));m.put("replay",true);return m;
   }
   long inForce=row(c,a).version();
   if(seenVersion!=null&&inForce!=seenVersion)throw new SafetyRefused("stale_version");
   SafetySql.exec(c,"INSERT INTO medication_round_times(tenant_id,facility_id,version,command_id,"+COLS+",reason_code,changed_by,changed_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),inForce+1,command,text(asked.once()),text(asked.twice()),text(asked.thrice()),text(asked.fourTimes()),text(asked.bedtime()),daysAhead,reasonCode,a.actorId(),now);
   event(c,a,"medication_round_times",a.facilityId(),inForce+1,"medication.round_times.changed",command,map("facilityId",a.facilityId().toString(),"version",inForce+1));
   var m=view(row(c,a));m.put("replay",false);return m;
  });
 }
}
