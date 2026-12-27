package org.medicuria.nursing;

import java.sql.*;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.*;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;

/**
 * M10 facility setting {@code m10.carePlan.secondPerson} (V1240/R1240): whether a care plan, or a change to one, waits for another person.
 * Off at installation: the nurse who writes the plan puts it in force. Same pattern as {@link NursingTaskReopenSettings}: append-only versions with
 * author, time and reason, audited and sent through the outbox in the same transaction. The database stamps the rule in force on every decision.
 */
public final class CarePlanSettings {
 public static final String CHANGE="clinical:workflow_rules",EVENT="nursing_care_plan.settings_changed";
 private final org.medicuria.facility.BedOccupancyJdbc.Connections connections;private final String authRef;
 public CarePlanSettings(org.medicuria.facility.BedOccupancyJdbc.Connections connections,String authorizationRef){this.connections=Objects.requireNonNull(connections);this.authRef=NursingDb.authRef(authorizationRef);}
 /** waiting: letting one person decide waits for another person, who makes the same change (V1590); version is then the one still in force. */
 public record Outcome(boolean replayed,long version,boolean waiting){public Outcome(boolean replayed,long version){this(replayed,version,false);}}

 /** The setting in force, or the installation default with version 0. Needs nursing_plan:read or the right to change it. */
 public Map<String,Object> settings(TrustedAccessContext a){
  if(!a.capabilities().contains("nursing_plan:read")&&!a.capabilities().contains(CHANGE))throw new Refused("permission_denied");
  return NursingDb.tx(connections,c->{
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("secondPerson",false);m.put("defaultSecondPerson",false);m.put("version",0L);m.put("changedAt",null);m.put("changedBy",null);m.put("reasonCode",null);
   try(PreparedStatement s=c.prepareStatement("SELECT second_person,version,changed_at,changed_by,reason_code FROM nursing_care_plan_settings WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
    try(ResultSet r=s.executeQuery()){if(r.next()){
     m.put("secondPerson",r.getBoolean(1));m.put("version",r.getLong(2));m.put("changedAt",r.getObject(3,OffsetDateTime.class).toInstant().toString());
     m.put("changedBy",r.getObject(4,UUID.class).toString());m.put("reasonCode",r.getString(5));
    }}
   }
   return m;
  });
 }

 /** The rule in force, read by the same database function that stamps the decision. */
 static boolean secondPerson(Connection c,TrustedAccessContext a)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT nursing_care_plan_second_person(?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());try(ResultSet r=s.executeQuery()){r.next();return r.getBoolean(1);}
  }
 }

 /** Writes the next version of the setting. Refuses a caller who did not see the version in force; the same command id answers its first result again. */
 public Outcome change(TrustedAccessContext a,UUID command,long seenVersion,boolean secondPerson,String reasonCode,Instant now){
  NursingDb.need(a,CHANGE);
  if(command==null||seenVersion<0)throw new Refused("invalid_settings");
  NursingDb.reason(reasonCode);
  return NursingDb.tx(connections,c->{
   // One change at a time in a hospital, so two administrators cannot both write the same next version.
   try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){s.setQueryTimeout(5);s.setString(1,"care-plan-settings|"+a.tenantId()+"|"+a.facilityId());s.executeQuery().close();}
   try(PreparedStatement s=c.prepareStatement("SELECT version,second_person,changed_by,reason_code FROM nursing_care_plan_settings WHERE tenant_id=? AND facility_id=? AND command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(r.getLong(1)!=seenVersion+1||r.getBoolean(2)!=secondPerson||!a.actorId().equals(r.getObject(3,UUID.class))||!reasonCode.equals(r.getString(4)))throw new Refused("command_id_reused");
     return new Outcome(true,r.getLong(1));
    }}
   }
   long inForce;
   try(PreparedStatement s=c.prepareStatement("SELECT COALESCE(max(version),0) FROM nursing_care_plan_settings WHERE tenant_id=? AND facility_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());try(ResultSet r=s.executeQuery()){r.next();inForce=r.getLong(1);}
   }
   if(inForce!=seenVersion)throw new Refused("version_conflict");
   if(!secondPerson&&secondPerson(c,a)&&org.medicuria.workflowrules.WorkflowRules.choiceWaits(c,a,command,"m10.carePlan.secondPerson",inForce,reasonCode,now))return new Outcome(false,inForce,true);
   long version=inForce+1;
   NursingDb.exec(c,"INSERT INTO nursing_care_plan_settings(tenant_id,facility_id,version,command_id,second_person,reason_code,changed_by,changed_at) VALUES(?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),version,command,secondPerson,reasonCode,a.actorId(),now);
   NursingDb.outbox(c,a,"nursing_care_plan_settings",a.facilityId(),version,EVENT,command,authRef,"\"secondPerson\":"+secondPerson+",\"reasonCode\":"+NursingJson.quote(reasonCode));
   return new Outcome(false,version);
  });
 }
}
