package org.medicuria.safety;

import java.sql.*;
import java.util.UUID;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;

/**
 * Hash-chained command audit (safety_command_audit, V051). OK rows are written inside the command's own transaction (so they commit or roll back with it);
 * REFUSED rows are written in an INDEPENDENT transaction so a denial is recorded even though the command rolled back (architecture R03).
 * Every row carries the module authorization reference.
 */
public final class SafetyAudit {
 private SafetyAudit(){}
 /** Once-only commands that have no effect row of their own (governed configuration). Serializes on the command id, then refuses one this facility has already committed. */
 public static void claimCommand(Connection c,TrustedAccessContext a,UUID command) throws SQLException {
  SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))::text",r->1,a.tenantId()+"|"+a.facilityId()+"|"+command);
  if(SafetySql.one(c,"SELECT 1 FROM safety_command_audit WHERE tenant_id=? AND facility_id=? AND command_id=? AND outcome='OK' LIMIT 1",r->1,a.tenantId(),a.facilityId(),command).isPresent())throw new SafetyRefused("command_id_reused");
 }
 public static void record(Connection c,TrustedAccessContext a,UUID patient,String module,String operation,UUID command,String authorizationRef,String outcome,String detail) throws SQLException {
  SafetySql.exec(c,"INSERT INTO safety_command_audit (tenant_id,facility_id,audit_id,patient_id,module,operation,actor_id,command_id,authorization_ref,outcome,detail_code) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),patient,module,operation,a.actorId(),command,authorizationRef,outcome,detail);
 }
 /** Best effort: an audit failure must never mask the original refusal. If the patient does not exist in scope (the foreign key refuses), the refusal is audited WITHOUT the probed identifier. */
 public static void recordRefusal(BedOccupancyJdbc.Connections connections,TrustedAccessContext a,UUID patient,String module,String operation,UUID command,String authorizationRef,String detail){
  String code=detail==null||!detail.matches("[a-z][a-z0-9_]{2,63}")?"refused":detail;
  if(!tryRefusal(connections,a,patient,module,operation,command,authorizationRef,code)&&patient!=null)tryRefusal(connections,a,null,module,operation,command,authorizationRef,code);
 }
 private static boolean tryRefusal(BedOccupancyJdbc.Connections connections,TrustedAccessContext a,UUID patient,String module,String operation,UUID command,String authorizationRef,String code){
  try(Connection c=connections.open()){
   try{record(c,a,patient,module,operation,command,authorizationRef,"REFUSED",code);c.commit();return true;}
   catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){}return false;}
  }catch(SQLException|RuntimeException ignored){return false;}
 }
 /** Evidence helper: the first broken audit_seq of a patient chain (tenant, facility, patient), or null when the chain verifies. */
 public static Long firstBreak(Connection c,UUID tenant,UUID facility,UUID patient) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT safety_command_audit_first_break(?,?,?)")){
   s.setObject(1,tenant);s.setObject(2,facility);s.setObject(3,patient);s.setQueryTimeout(10);
   try(ResultSet r=s.executeQuery()){r.next();long v=r.getLong(1);return r.wasNull()?null:v;}
  }
 }
 public static void bind(Connection c,TrustedAccessContext a) throws SQLException {ScopedDbTransaction.bind(c,a);}
}
