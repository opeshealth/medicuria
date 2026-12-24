package org.medicuria.nursing;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.security.TrustedAccessContext;

/** Shared transaction/outbox/validation helpers for the M10 JDBC services (same pattern as DiagnosisJdbc). */
public final class NursingDb {
 private NursingDb(){}
 public static final class Refused extends RuntimeException {
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 public interface Work<T>{T run(Connection c) throws SQLException;}
 static final Pattern REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 static final Pattern CODE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$");
 static final Pattern SYSTEM=Pattern.compile("^(https?://[A-Za-z0-9./_#-]{3,180}|urn:[A-Za-z0-9:._-]{3,180})$");
 static final Pattern DATE=Pattern.compile("^[0-9]{4}-[0-9]{2}-[0-9]{2}$");

 /** This module's own opener of an actor-scoped connection, so new nursing code does not lean on the beds module's type. */
 @FunctionalInterface public interface Open{Connection open() throws SQLException;}
 public static <T> T tx(BedOccupancyJdbc.Connections connections,Work<T> work){return inTx(connections::open,work);}
 /** Runs work in one transaction. A refusal or an error rolls back everything; a database error becomes a refusal code. */
 public static <T> T inTx(Open connections,Work<T> work){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new Refused("unavailable");
   try{T out=work.run(c);c.commit();return out;}
   catch(Refused r){try{c.rollback();}catch(SQLException ignored){}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}throw new Refused(map(e));}
  }catch(SQLException e){throw new Refused("unavailable");}
 }
 /** Refusal code of a database error. The named unique indexes say what already exists, so the screen can explain it. */
 static String map(SQLException e){
  String state=e.getSQLState()==null?"":e.getSQLState();
  String m=String.valueOf(e.getMessage());
  if(state.equals("23505")){
   if(m.contains("nursing_policy_one_proposed"))return "proposal_pending";
   if(m.contains("nursing_policy_one_active"))return "active_policy_exists";
   if(m.contains("nursing_handover_one_open"))return "handover_open_exists";
   if(m.contains("nursing_plan_one_pending"))return "revision_pending";
   return "conflict";
  }
  return switch(state){case "42501"->"forbidden";case "23514","23503","23502","22P02"->"constraint_violation";case "40001","40P01"->"conflict";default->"unavailable";};
 }
 public static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new Refused("permission_denied");}
 static int exec(Connection c,String sql,Object... binds) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(5);
   for(int i=0;i<binds.length;i++){Object b=binds[i];if(b instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));else s.setObject(i+1,b);}
   return s.executeUpdate();
  }
 }
 static Instant ts(ResultSet r,int i) throws SQLException {Timestamp t=r.getTimestamp(i);return t==null?null:t.toInstant();}
 public static String iso(ResultSet r,int i) throws SQLException {Instant t=ts(r,i);return t==null?null:t.toString();}
 /** Outbox event in the same transaction. The payload is PHI-free by construction: ids, machine codes and the authorization reference only. */
 public static void outbox(Connection c,TrustedAccessContext a,String aggregateType,UUID aggregateId,long revision,String eventType,UUID correlation,String authRef,String extraJson) throws SQLException {
  String payload="{\"authorizationRef\":"+NursingJson.quote(authRef)+(extraJson==null||extraJson.isEmpty()?"":","+extraJson)+"}";
  audit(c,a,aggregateType,aggregateId,eventType,correlation,authRef);
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),aggregateType,aggregateId,revision,eventType,correlation,payload);
 }
 /** Hash-chained command audit in the same transaction (V084); the chain fields are computed by the database. */
 static void audit(Connection c,TrustedAccessContext a,String aggregateType,UUID aggregateId,String operation,UUID command,String authRef) throws SQLException {
  exec(c,"INSERT INTO nursing_audit_chain (tenant_id,facility_id,seq,event_id,command_id,actor_id,operation,aggregate_type,aggregate_id,authorization_ref,occurred_at,prev_hash,entry_hash) VALUES (?,?,1,?,?,?,?,?,?,?,transaction_timestamp(),repeat('0',64),repeat('0',64))",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),command,a.actorId(),operation,aggregateType,aggregateId,authRef);
 }
 /** The patient is one of the caller's own (where the caller works with a list), exists and was not merged into another record. */
 public static void checkPatient(Connection c,TrustedAccessContext a,UUID patient) throws SQLException {
  ownPatient(a,patient);
  checkPatient(c,patient);
 }
 static void ownPatient(TrustedAccessContext a,UUID patient){
  if(org.medicuria.security.PatientScopePolicy.outsideOwnPatients(a,patient))throw new Refused("permission_denied");
 }
 /** The patient exists and was not merged. Does not check the caller's own patient list; {@link #checkPatient(Connection,TrustedAccessContext,UUID)} does. */
 public static void checkPatient(Connection c,UUID patient) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT identity_status FROM patient_master_index WHERE patient_id=?")){
   s.setQueryTimeout(5);s.setObject(1,patient);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");if("MERGED".equals(r.getString(1)))throw new Refused("patient_merged");}
  }
 }
 public static String reason(String s){if(s==null||!REASON.matcher(s).matches())throw new Refused("invalid_reason");return s;}
 static String authRef(String ref){if(!NursingModuleGate.wellFormedRef(ref))throw new Refused("module_not_authorized");return ref;}
 /** A terminology REFERENCE (system + code + display). Shape only: meaning is the M30 terminology service's, nothing is looked up or defaulted here. */
 public record Coding(String system,String code,String display){
  public Coding{
   if(system==null||!SYSTEM.matcher(system).matches()||code==null||!CODE.matcher(code).matches()||display==null||display.isBlank()||display.length()>200)throw new Refused("invalid_coding");
  }
  Map<String,Object> toMap(){Map<String,Object> m=new LinkedHashMap<>();m.put("system",system);m.put("code",code);m.put("display",display.strip());return m;}
 }
}
