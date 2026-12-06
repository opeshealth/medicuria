package org.medicuria.triage;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.postgresql.ds.PGSimpleDataSource;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import org.medicuria.security.TrustedSessionAdmission;
/** Open-patient index (V451/R451) on a REAL PostgreSQL as the restricted runtime role. Synthetic identities only. */
final class TriageOpenPatientIndexPgIntegrationTest {
  private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static PGSimpleDataSource runtimeSource(){var d=new PGSimpleDataSource();d.setUrl(env("MEDICURIA_CC_TEST_JDBC_URL"));d.setUser(env("MEDICURIA_CC_TEST_DB_USER"));d.setPassword(env("MEDICURIA_CC_TEST_DB_PASSWORD"));return d;}
 private static PGSimpleDataSource adminSource(){var d=new PGSimpleDataSource();d.setUrl(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"));d.setUser(env("MEDICURIA_CC_TEST_ADMIN_USER"));d.setPassword(env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));return d;}
 private static final SecretKey KEY=new SecretKeySpec(new byte[]{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32},"AES");
 private static final TriageJdbcPersistence.KeyResolver KEYS=new TriageJdbcPersistence.KeyResolver(){
  public SecretKey activeKey(){return KEY;} public SecretKey resolve(String id){if(!"kms-dev-test-01".equals(id))throw new SecurityException("unknown key");return KEY;} public String activeId(){return "kms-dev-test-01";}};
 private static final Set<String> CAPS=Set.of("triage:intake","triage:queue","triage:manage","triage:assess","triage:sign","triage:prioritize","triage:handover","triage:receive","triage:read");
 private static final String MARKER="SYNTHETIC-PRIORITY-MARKER-7431";

 private final UUID tenant=UUID.randomUUID(),facility=UUID.randomUUID(),patient=UUID.randomUUID(),actor=UUID.randomUUID(),prioritizer=UUID.randomUUID(),station=UUID.randomUUID();
 private final TriageJdbcPersistence port=new TriageJdbcPersistence(runtimeSource(),KEYS);
 private final TriageCommandCoordinator coordinator=new TriageCommandCoordinator(port,TestPatientGates.ALLOW_ALL);
 private final TriageAuthenticatedCommandGateway gateway=new TriageAuthenticatedCommandGateway(coordinator);
 private HttpServer server;

 private TrustedAccessContext who(UUID t,UUID f,UUID a,UUID p,Set<String> caps){return new TrustedAccessContext(t,f,a,caps,Set.of(p));}
 private TrustedClinicalAccessEvidence proof(TrustedAccessContext c,UUID p){Instant n=Instant.now();return new TrustedClinicalAccessEvidence(c.tenantId(),c.facilityId(),c.actorId(),p,n.minusSeconds(600),n.plusSeconds(600),true,true,true,true,true,true,true,c.capabilities());}
 private TriageCommand cmd(int expected){return new TriageCommand(UUID.randomUUID(),actor,Instant.now(),expected,"Reviewed rationale");}
 private TriagePersistencePort.Scope scope(UUID c){return new TriagePersistencePort.Scope(tenant,facility,patient,c);}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private TriageCommandCoordinator.Result arrive(UUID caseId)throws Exception{var me=who(tenant,facility,actor,patient,CAPS);return coordinator.arrive(me,proof(me,patient),scope(caseId),cmd(0),null);}
 private TriageCommandCoordinator.Result step(UUID caseId,int rev,TriageAuthenticatedCommandGateway.Input in){var me=who(tenant,facility,actor,patient,CAPS);return gateway.execute(me,proof(me,patient),scope(caseId),cmd(rev),in);}
 /** Maker-checker: the clinician priority is set by a different person from the one who signed the assessment. */
 private TriageCommandCoordinator.Result stepAs(UUID who,UUID caseId,int rev,TriageAuthenticatedCommandGateway.Input in){var me=who(tenant,facility,who,patient,CAPS);return gateway.execute(me,proof(me,patient),scope(caseId),new TriageCommand(UUID.randomUUID(),who,Instant.now(),rev,"Reviewed rationale"),in);}
 private int journey(UUID caseId){
  int r=arrive0(caseId);
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_CHANNEL","APPOINTMENT")).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.reference("QUEUE_ENQUEUE",station)).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("QUEUE_CALL")).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_BEGIN")).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.observation("OBSERVATION_RECORD",new TriageCase.Observation(UUID.randomUUID(),"pulse","72","/min",Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS),actor,null))).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_ATTEST")).revision();
  r=stepAs(prioritizer,caseId,r,TriageAuthenticatedCommandGateway.Input.text("CLINICIAN_PRIORITY_SET",MARKER)).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.reference("CLINICIAN_ASSIGNMENT",actor)).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("HANDOVER_REQUEST")).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("HANDOVER_ACCEPT")).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.text("HANDOVER_NOTE","Receiving team aware of current observations")).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("RECEIVER_ACKNOWLEDGEMENT")).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("HANDOVER_FINALIZED")).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("TRIAGE_CLOSED")).revision();
  return r;
 }
 private int arrive0(UUID caseId){try{return arrive(caseId).revision();}catch(Exception e){throw new RuntimeException(e);}}

 /** An arrival for any patient of the facility (the helper above arrives only for the one patient this class holds). */
 private TriageCommandCoordinator.Result arriveFor(UUID p,UUID caseId)throws Exception{var me=who(tenant,facility,actor,p,CAPS);return coordinator.arrive(me,proof(me,p),new TriagePersistencePort.Scope(tenant,facility,p,caseId),cmd(0),null);}
 private long marked(UUID p)throws SQLException{return count("SELECT count(*) FROM medicuria_triage_open_patients WHERE tenant_id=? AND facility_id=? AND patient_id=?",tenant,facility,p);}
 private List<UUID> crowd(int n){var out=new ArrayList<UUID>();for(int i=0;i<n;i++)out.add(UUID.randomUUID());return out;}

 /** The facility list reads only patients the index names, yet still finds every patient with an open case. */
 @Test void theFacilityListReadsOnlyPatientsWithOpenWorkAndNeverMissesOne()throws Exception{
  ready();
  var crowd=crowd(60);var withCase=crowd.get(7);
  crowd.set(41,patient);
  arriveFor(withCase,UUID.randomUUID());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_open_patients WHERE tenant_id=? AND facility_id=?",tenant,facility));
  assertEquals(1L,marked(withCase));
  assertEquals(Set.of(withCase),port.caseIdsByPatient(tenant,facility,new TreeSet<>(crowd),51,true).keySet(),"only the patient with an open case is read, and it is found");
  assertEquals(Set.of(withCase),port.caseIdsByPatient(tenant,facility,new TreeSet<>(crowd),51,false).keySet(),"reading every patient gives the same answer");
  // a second patient arrives: marked in the same transaction, found at once
  arrive(UUID.randomUUID());
  assertEquals(1L,marked(patient));
  assertEquals(Set.of(withCase,patient),port.caseIdsByPatient(tenant,facility,new TreeSet<>(crowd),51,true).keySet());
  // another facility sees nothing of this one
  assertTrue(port.caseIdsByPatient(tenant,UUID.randomUUID(),new TreeSet<>(crowd),51,true).isEmpty());
 }

 /** Closing the only open case takes the patient off the index; a second open case keeps the patient on it. */
 @Test void aClosedCaseLeavesTheIndexOnlyWhenNoOtherCaseIsOpen()throws Exception{
  ready();
  var crowd=crowd(40);crowd.set(3,patient);
  UUID stillOpen=UUID.randomUUID();
  arrive(stillOpen);
  journey(UUID.randomUUID());
  assertEquals(1L,marked(patient),"another case of the patient is still open");
  assertEquals(Set.of(patient),port.caseIdsByPatient(tenant,facility,new TreeSet<>(crowd),51,true).keySet());
 }
 @Test void aPatientWhoseOnlyCaseIsClosedIsNoLongerListed()throws Exception{
  ready();
  var crowd=crowd(40);crowd.set(3,patient);
  journey(UUID.randomUUID());
  assertEquals(0L,marked(patient));
  assertTrue(port.caseIdsByPatient(tenant,facility,new TreeSet<>(crowd),51,true).isEmpty());
 }
}
