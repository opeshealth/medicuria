package org.medicuria.observation;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.observation.ObservationPorts.*;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/**
 * "Device readings must be verified" (V1061) and its second-person mode (V1062) on a REAL PostgreSQL as the restricted runtime role.
 * OFF (default): the database refuses a DEVICE_READING_UNVERIFIED hold. ON: the hold is accepted and stamped. Synthetic data only.
 */
final class ObservationDeviceVerificationPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> ALL=Set.of("observation.read","observation.write","observation:settings_manage","observation:quarantine_resolve","observation:quarantine_read");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID();
 private final Instant now=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS);
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private boolean bool(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getBoolean(1);}}}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"DV-"+fac);
  }
 }
 private TrustedAccessContext who(){return new TrustedAccessContext(tenant,fac,UUID.randomUUID(),ALL,Set.of());}
 private BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private ObservationGovernanceJdbc svc(TrustedAccessContext a){return new ObservationGovernanceJdbc(scoped(a),clear->{byte[] out=new byte[clear.length+16];for(int i=0;i<clear.length;i++)out[i]=(byte)(clear[i]^0x5A);return out;});}
 private UUID patient()throws Exception{UUID p=UUID.randomUUID();try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);}return p;}
 private QuarantineRequest hold(UUID p){
  return new QuarantineRequest(UUID.randomUUID(),p,UUID.randomUUID(),"observation.capture_numeric","code-x","unit-x",ObservationAdmissionGuard.DEVICE_READING_UNVERIFIED,null,
   Map.of("observationId",UUID.randomUUID().toString(),"code","code-x","unit","unit-x","value","72","measuredAt",now.toString(),"device","MONITOR-7"),now);
 }

 @Test void offByDefaultTheDatabaseRefusesADeviceHoldAndOnItAcceptsAndStampsIt()throws Exception{
  ready();fixtures();
  var admin=who();var s=svc(admin);UUID p=patient();
  assertFalse(s.deviceVerification(admin).required(),"default off");
  assertFalse(s.deviceVerificationRequired());
  var off=assertThrows(ObservationGovernanceJdbc.Refused.class,()->s.quarantine(admin,hold(p)));
  assertEquals("constraint_violation",off.code(),"CHECK: a device hold needs the setting stamped on");
  var on=s.changeDeviceVerification(admin,UUID.randomUUID(),0,true,"Monitors not yet calibrated",now);
  assertTrue(on.required());assertEquals(1,on.version());
  assertTrue(svc(who()).deviceVerificationRequired());
  var req=hold(p);s.quarantine(admin,req);
  assertTrue(bool("SELECT device_verification_required FROM observation_quarantine WHERE tenant_id=? AND command_id=?",tenant,req.commandId()),"stamped by the database");
  assertFalse(s.changeDeviceVerification(admin,UUID.randomUUID(),1,false,"Calibrated",now).required());
  assertFalse(s.deviceVerificationRequired(),"off again");
 }

 @Test void withTheSecondPersonModeOnAChangeIsAProposalThatOnlyAnotherPersonApproves()throws Exception{
  ready();fixtures();
  var maker=who();var checker=who();var s=svc(maker);
  assertFalse(s.deviceVerification(maker).secondPerson(),"second person is off by default");
  s.changeDeviceApprovalMode(maker,UUID.randomUUID(),0,true,"Hospital policy",now);
  var proposed=s.changeDeviceVerification(maker,UUID.randomUUID(),0,true,"Monitors not yet calibrated",now);
  assertFalse(proposed.required(),"nothing applies until approved");assertNotNull(proposed.pending());
  var self=assertThrows(ObservationGovernanceJdbc.Refused.class,()->s.decideDeviceVerification(maker,proposed.pending().proposalId(),true,now));
  assertEquals("maker_checker",self.code());
  var done=svc(checker).decideDeviceVerification(checker,proposed.pending().proposalId(),true,now);
  assertTrue(done.required());assertNull(done.pending());assertEquals(maker.actorId(),done.changedBy(),"the change is the proposer's");
 }
}
