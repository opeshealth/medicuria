package org.medicuria.testdeployment;

import java.sql.*;
import java.util.*;
import java.util.function.Function;
import javax.sql.DataSource;

/**
 * The clinical rights of a staff member an administrator added on screen, from the identity database: medicuria_identity.staff_clinical_rights
 * (services/identity/db/staff_onboarding_v1.sql). Read at every request with no cache, as WorkforceGrantRoster does, so a suspension or an ended
 * job stops the next request. The login may only take the NOLOGIN grant feed reader role, inside the transaction. The database decides; any failure
 * is no rights.
 */
final class SyntheticStaffRights implements SyntheticRoster.StaffRights {
 static final String PREFIX="MEDICURIA_TEST_STAFF_IDENTITY_";
 private final DataSource source;private final UUID cell;
 SyntheticStaffRights(DataSource source,UUID cell){this.source=Objects.requireNonNull(source);this.cell=Objects.requireNonNull(cell);}

 /** DB_URL, DB_USER, DB_PASSWORD and CELL_ID together, written by init/identity-init.sh; null when none is set. A part of them is a mistake: refused at start. */
 static SyntheticStaffRights configured(Function<String,String> env,Map<String,String> pool){
  List<String> v=new ArrayList<>();
  for(String k:List.of("DB_URL","DB_USER","DB_PASSWORD","CELL_ID")){String x=env.apply(PREFIX+k);v.add(x==null?"":x.strip());}
  if(v.stream().allMatch(String::isEmpty))return null;
  if(v.stream().anyMatch(String::isEmpty))throw new SyntheticDeploymentRefused("staff_identity_configuration");
  UUID cell;try{cell=UUID.fromString(v.get(3));}catch(IllegalArgumentException e){throw new SyntheticDeploymentRefused("staff_identity_configuration");}
  Properties p=new Properties();p.setProperty("user",v.get(1));p.setProperty("password",v.get(2));
  return new SyntheticStaffRights(org.medicuria.persistence.PooledDataSource.secondary("clinical-staff-identity",v.get(0),p,pool,"MEDICURIA_DB_POOL_SIZE_STAFF_IDENTITY",4),cell);
 }

 /** break_glass_admit_patients decides and records the use (services/identity/db/break_glass_care_scope_v1.sql), as for WorkforceGrantRoster. */
 @Override public Set<UUID> emergency(UUID actor,UUID tenant,UUID facility){
  try(Connection c=source.getConnection()){
   c.setAutoCommit(false);
   try{
    try(Statement s=c.createStatement()){s.execute("SET LOCAL ROLE medicuria_identity_grant_feed_reader");s.execute("SET LOCAL statement_timeout='5000ms'");}
    try(PreparedStatement p=c.prepareStatement("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)")){p.setString(1,cell.toString());p.setString(2,facility.toString());p.executeQuery().close();}
    Set<UUID> out=new HashSet<>();
    try(PreparedStatement p=c.prepareStatement("SELECT x FROM medicuria_identity.break_glass_admit_patients(?,?,?,NULL) x")){
     p.setObject(1,cell);p.setObject(2,facility);p.setObject(3,actor);
     try(ResultSet r=p.executeQuery()){while(r.next())out.add(r.getObject(1,UUID.class));}
    }
    c.commit();return out;
   }catch(SQLException|RuntimeException e){c.rollback();return Set.of();}
  }catch(SQLException|RuntimeException e){return Set.of();}
 }

 /** As WorkforceGrantRoster.noteValidatorJobs. */
 void noteValidatorJobs(UUID facility,List<String> jobs){
  try(Connection c=source.getConnection()){
   c.setAutoCommit(false);
   try{
    try(Statement s=c.createStatement()){s.execute("SET LOCAL ROLE medicuria_identity_grant_feed_reader");s.execute("SET LOCAL statement_timeout='5000ms'");}
    try(PreparedStatement p=c.prepareStatement("SELECT set_config('medicuria.cell',?,true)")){p.setString(1,cell.toString());p.executeQuery().close();}
    org.medicuria.laboratory.PickedJobsCopy.write(c,cell,facility,jobs);c.commit();
   }catch(SQLException|RuntimeException e){c.rollback();throw e;}
  }catch(SQLException e){throw new org.medicuria.security.AdmissionUnavailable("picked jobs",e);}
 }

 /** Does anybody with an active account hold one of these jobs now (services/identity/db/staff_current_jobs_v1.sql)? Not readable: thrown, never "nobody". */
 boolean anyoneHolds(UUID facility,List<String> jobs){
  try(Connection c=source.getConnection()){
   c.setAutoCommit(false);
   try{
    try(Statement s=c.createStatement()){s.execute("SET LOCAL ROLE medicuria_identity_grant_feed_reader");s.execute("SET LOCAL statement_timeout='5000ms'");}
    try(PreparedStatement p=c.prepareStatement("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)")){p.setString(1,cell.toString());p.setString(2,facility.toString());p.executeQuery().close();}
    try(PreparedStatement p=c.prepareStatement("SELECT medicuria_identity.any_job_held(?,?,?)")){
     p.setObject(1,cell);p.setObject(2,facility);p.setArray(3,c.createArrayOf("text",jobs.toArray(String[]::new)));
     try(ResultSet r=p.executeQuery()){r.next();return r.getBoolean(1);}
    }
   }finally{c.rollback();}
  }catch(SQLException|RuntimeException e){throw new org.medicuria.security.AdmissionUnavailable("job holders",e);}
 }

 /** Did this identity ever hold a job here (services/identity/db/staff_job_holders_feed_v1.sql)? Ended and suspended jobs count. Not readable: thrown, never "no". */
 boolean everHeldAJob(UUID actor,UUID facility){
  try(Connection c=source.getConnection()){
   c.setAutoCommit(false);
   try{
    try(Statement s=c.createStatement()){s.execute("SET LOCAL ROLE medicuria_identity_grant_feed_reader");s.execute("SET LOCAL statement_timeout='5000ms'");}
    try(PreparedStatement p=c.prepareStatement("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)")){p.setString(1,cell.toString());p.setString(2,facility.toString());p.executeQuery().close();}
    try(PreparedStatement p=c.prepareStatement("SELECT EXISTS(SELECT 1 FROM medicuria_identity.staff_assignments WHERE cell_id=? AND facility_id=? AND actor_id=?)")){
     p.setObject(1,cell);p.setObject(2,facility);p.setObject(3,actor);
     try(ResultSet r=p.executeQuery()){r.next();return r.getBoolean(1);}
    }
   }finally{c.rollback();}
  }catch(SQLException|RuntimeException e){throw new org.medicuria.security.AdmissionUnavailable("staff jobs",e);}
 }

 /** The rights of one person now. Empty when they have none; a database that cannot be read is thrown (HTTP 503). */
 @Override public Optional<SyntheticRoster.Held> of(UUID actor,UUID tenant,UUID facility){
  try(Connection c=source.getConnection()){
   c.setAutoCommit(false);
   try{
    try(Statement s=c.createStatement()){s.execute("SET LOCAL ROLE medicuria_identity_grant_feed_reader");s.execute("SET LOCAL statement_timeout='5000ms'");}
    try(PreparedStatement p=c.prepareStatement("SELECT set_config('medicuria.cell',?,true)")){p.setString(1,cell.toString());p.executeQuery().close();}
    Optional<SyntheticRoster.Held> held=Optional.empty();
    try(PreparedStatement p=c.prepareStatement("SELECT permissions,patient_scope FROM medicuria_identity.staff_clinical_rights(?,?,?,?)")){
     p.setObject(1,cell);p.setObject(2,tenant);p.setObject(3,facility);p.setObject(4,actor);
     try(ResultSet r=p.executeQuery()){
      if(r.next())held=Optional.of(new SyntheticRoster.Held(Set.of((String[])r.getArray(1).getArray()),r.getBoolean(2)));
     }
    }
    c.commit();   // the function brings the person's grant up to date when a job has started or ended since
    return held;
   }catch(SQLException|RuntimeException e){c.rollback();throw e;}
  }catch(SQLException|RuntimeException e){throw new org.medicuria.security.AdmissionUnavailable("staff rights",e);}
 }
}
