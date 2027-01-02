package org.medicuria.production;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import javax.sql.DataSource;
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.security.*;

/**
 * Authoritative roster over medicuria_identity.workforce_grants_feed (M33). It is read on every admission with no cache, so a revocation takes effect on the
 * next request. The connection logs in as a dedicated principal and assumes the NOLOGIN read-only role inside the transaction; the feed's forced RLS then
 * limits it to this cell. The grant row has no tenant, so one process serves exactly one configured tenant. A feed that cannot be read
 * lets nobody in and is thrown as AdmissionUnavailable (HTTP 503), because it is not the same as a missing grant (401).
 */
public final class WorkforceGrantRoster implements TrustedSessionAdmission.PrivilegeSource,SessionEpochFence,PatientRegistryHttpHandler.Posture {
 static final String ROLE="medicuria_identity_grant_feed_reader";
 private record Grant(Set<String> permissions,boolean active,Instant shiftFrom,Instant shiftUntil,Instant validUntil){
  boolean current(Instant now){return active&&now.isBefore(validUntil);}
  boolean onShift(Instant now){return !now.isBefore(shiftFrom)&&now.isBefore(shiftUntil);}
 }
 private final DataSource source;private final UUID cell,tenant;private final PatientCareScopePort care;private final java.time.Clock clock;

 public WorkforceGrantRoster(DataSource source,UUID cell,UUID tenant,PatientCareScopePort care,java.time.Clock clock){
  this.source=Objects.requireNonNull(source);this.cell=Objects.requireNonNull(cell);this.tenant=Objects.requireNonNull(tenant);
  this.care=Objects.requireNonNull(care);this.clock=Objects.requireNonNull(clock);
 }

 private void scope(Connection c)throws SQLException{
  try(Statement s=c.createStatement()){s.execute("SET LOCAL ROLE "+ROLE);s.execute("SET LOCAL statement_timeout='5000ms'");}
  try(PreparedStatement p=c.prepareStatement("SELECT set_config('medicuria.cell',?,true)")){p.setString(1,cell.toString());p.executeQuery().close();}
 }

 /** Start-up probe: the role can be assumed and the feed is readable. Throws on any problem. */
 void probe()throws SQLException{
  try(Connection c=source.getConnection()){
   c.setAutoCommit(false);
   try{
    scope(c);
    try(Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT 1 FROM medicuria_identity.workforce_grants_feed LIMIT 1")){r.next();}
   }finally{c.rollback();}
  }
 }

 /** The grant of one person in one facility, or empty. A wildcard permission is never accepted. Throws AdmissionUnavailable when it cannot be read. */
 private Optional<Grant> load(UUID actorTenant,UUID facility,UUID actor){
  if(!tenant.equals(actorTenant))return Optional.empty();
  try(Connection c=source.getConnection()){
   c.setAutoCommit(false);
   try{
    scope(c);
    try(PreparedStatement p=c.prepareStatement("SELECT permissions,active,shift_from,shift_until,valid_until FROM medicuria_identity.workforce_grants_feed WHERE cell_id=? AND facility_id=? AND actor_id=?")){
     p.setObject(1,cell);p.setObject(2,facility);p.setObject(3,actor);
     try(ResultSet r=p.executeQuery()){
      if(!r.next())return Optional.empty();
      Set<String> perms=new TreeSet<>(Arrays.asList((String[])r.getArray(1).getArray()));
      if(perms.stream().anyMatch(x->x.contains("*")))return Optional.empty();
      return Optional.of(new Grant(perms,r.getBoolean(2),r.getTimestamp(3).toInstant(),r.getTimestamp(4).toInstant(),r.getTimestamp(5).toInstant()));
     }
    }
   // Read only: the rollback also drops the role and scope that were set for this transaction.
   }finally{c.rollback();}
  }catch(SQLException|RuntimeException e){throw new AdmissionUnavailable("grant feed",e);}
 }

 /** Copies lab.validatorJobs for the warning that nobody holds a picked job any more. Not written: thrown; the next round writes it again. */
 public void noteValidatorJobs(UUID tenantId,UUID facility,List<String> jobs){
  if(!tenant.equals(tenantId))return;
  try(Connection c=source.getConnection()){
   c.setAutoCommit(false);
   try{scope(c);org.medicuria.laboratory.PickedJobsCopy.write(c,cell,facility,jobs);c.commit();}
   catch(SQLException|RuntimeException e){c.rollback();throw e;}
  }catch(SQLException e){throw new AdmissionUnavailable("picked jobs",e);}
 }

 /** Does anybody with an active account hold one of these jobs now (services/identity/db/staff_current_jobs_v1.sql)? Not readable: thrown, never "nobody". */
 public boolean anyoneHolds(UUID tenantId,UUID facility,List<String> jobs){
  if(!tenant.equals(tenantId))return false;
  try(Connection c=source.getConnection()){
   c.setAutoCommit(false);
   try{
    scope(c);
    try(PreparedStatement p=c.prepareStatement("SELECT set_config('medicuria.facility',?,true)")){p.setString(1,facility.toString());p.executeQuery().close();}
    try(PreparedStatement p=c.prepareStatement("SELECT medicuria_identity.any_job_held(?,?,?)")){
     p.setObject(1,cell);p.setObject(2,facility);p.setArray(3,c.createArrayOf("text",jobs.toArray(String[]::new)));
     try(ResultSet r=p.executeQuery()){r.next();return r.getBoolean(1);}
    }
   }finally{c.rollback();}
  }catch(SQLException|RuntimeException e){throw new AdmissionUnavailable("job holders",e);}
 }

 /**
  * Patients opened for this person by an active emergency (break-glass) grant: docs/specs/SPEC-emergency-access.md and
  * services/identity/db/break_glass_care_scope_v1.sql. The database decides (one patient per grant, 30 minutes, not revoked) and records the
  * activity; this only widens the patient set, never the permissions. Any failure, including a database without that function, opens nothing.
  */
 private Set<UUID> emergencyPatients(UUID facility,UUID actor){
  try(Connection c=source.getConnection()){
   c.setAutoCommit(false);
   try{
    scope(c);
    try(PreparedStatement p=c.prepareStatement("SELECT set_config('medicuria.facility',?,true)")){p.setString(1,facility.toString());p.executeQuery().close();}
    Set<UUID> out=new HashSet<>();
    try(PreparedStatement p=c.prepareStatement("SELECT x FROM medicuria_identity.break_glass_admit_patients(?,?,?,NULL) x")){
     p.setObject(1,cell);p.setObject(2,facility);p.setObject(3,actor);
     try(ResultSet r=p.executeQuery()){while(r.next())out.add(r.getObject(1,UUID.class));}
    }
    c.commit();
    return out;
   }catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){}return Set.of();}
  }catch(SQLException|RuntimeException e){return Set.of();}
 }

 /**
  * The rights and patients of a verified person, or empty when the grant is missing, ended or stopped.
  * Patients opened by emergency access are added to those in the person's care.
  */
 @Override public Optional<TrustedSessionAdmission.Privileges> forVerifiedIdentity(TrustedSessionAdmission.VerifiedIdentity id){
  Instant now=clock.instant();
  var grant=load(id.tenant(),id.facility(),id.actor());
  if(grant.isEmpty()||!grant.get().current(now))return Optional.empty();
  // A care list that cannot be read is not an empty one: "no such patient" would be a false answer.
  Set<UUID> patients=care.permittedPatients(id,now);
  Set<UUID> emergency=emergencyPatients(id.facility(),id.actor());
  if(!emergency.isEmpty()){Set<UUID> all=new HashSet<>(patients==null?Set.of():patients);all.addAll(emergency);patients=all;}
  return Optional.of(new TrustedSessionAdmission.Privileges(grant.get().permissions(),patients==null?Set.of():patients,true,grant.get().onShift(now)));
 }
 @Override public boolean current(TrustedSessionAdmission.VerifiedIdentity id,Instant now){
  var grant=load(id.tenant(),id.facility(),id.actor());
  return grant.isPresent()&&grant.get().current(now);
 }

 private Optional<Grant> of(TrustedAccessContext a){return load(a.tenantId(),a.facilityId(),a.actorId());}
 @Override public boolean facilityActive(TrustedAccessContext a){return of(a).isPresent();}
 @Override public boolean shiftValid(TrustedAccessContext a,Instant now){return of(a).filter(g->g.onShift(now)).isPresent();}
 @Override public boolean grantsCurrent(TrustedAccessContext a,Instant now){return of(a).filter(g->g.current(now)).isPresent();}
}
