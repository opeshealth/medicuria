package org.medicuria.longitudinal;

import java.lang.reflect.Proxy;
import java.sql.*;
import java.time.*;
import java.util.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ProfessionalAuthorityJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.longitudinal.ClinicalCaseCore.*;

/**
 * M05 signing authority end to end on a REAL PostgreSQL 18.6 as the restricted runtime role: the production gate ({@link ProfessionalAuthorityJdbc#scopedRegistryGate}
 * over the V046 registry, FORCE RLS) wired into the real {@link LongitudinalAuthenticatedGateway} over {@link LongitudinalJdbcPersistence}.
 * The privilege code below is a SYNTHETIC TEST VALUE; it is not a hospital vocabulary. Synthetic data only.
 */
final class NoteSigningAuthorityPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static DataSource source(){
  return (DataSource)Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{
   if(m.getName().equals("getConnection"))return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));
   throw new UnsupportedOperationException(m.getName());});
 }
 private static final SecretKey KEY=new SecretKeySpec(new byte[32],"AES");
 private static final LongitudinalEnvelopeCrypto.KeyResolver KEYS=new LongitudinalEnvelopeCrypto.KeyResolver(){
  public String activeId(){return "kms-test";}public SecretKey activeKey(){return KEY;}public SecretKey resolve(String id){return KEY;}};
 private static final String CODE="SYNTHETIC_TEST_SIGNER";
 private static final Set<String> CAPS=Set.of("encounter.write","note.write","note.read","note.sign","note.cosign","encounter.read");

 private final UUID AUTHOR=UUID.randomUUID(),REVIEWER=UUID.randomUUID(),CREDENTIALER=UUID.randomUUID();
 private final Scope scope=new Scope(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID());
 private final DataSource ds=source();
 private final LongitudinalAuthenticatedGateway gateway=new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(ds,KEYS),
   new NoteSigningPolicy(ProfessionalAuthorityJdbc.scopedRegistryGate(ds),Map.of("note.sign",Set.of(CODE),"note.sign_amendment",Set.of(CODE),"note.cosign",Set.of(CODE))));
 private final Instant now=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.SECONDS);

 private TrustedAccessContext id(UUID actor,Set<String> caps){return new TrustedAccessContext(scope.tenant(),scope.facility(),actor,caps,Set.of(scope.patient()));}
 private TrustedClinicalAccessEvidence proof(UUID actor){return new TrustedClinicalAccessEvidence(scope.tenant(),scope.facility(),actor,scope.patient(),now.minusSeconds(60),now.plusSeconds(600),true,true,true,true,true,true,true,CAPS);}
 private long revision()throws SQLException{
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT revision FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=?")){s.setObject(1,scope.encounter());try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}
 }
 private void run(UUID actor,String op,Map<String,String> in)throws SQLException{
  gateway.command(id(actor,CAPS),proof(actor),scope,new Command(UUID.randomUUID(),revision(),now),op,in,now);
 }
 private static Map<String,String> n(UUID note,String...kv){Map<String,String> m=new LinkedHashMap<>();m.put("noteId",note.toString());for(int i=0;i<kv.length;i+=2)m.put(kv[i],kv[i+1]);return m;}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private UUID cell;
 private void activate()throws SQLException{
  cell=UUID.randomUUID();
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",scope.tenant(),cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",scope.tenant(),cell,scope.facility(),"S-"+scope.facility());
  }
  TestScopeSeed.seed(scope);
  new LongitudinalJdbcProvisioning(ds,KEYS).initialize(new TrustedAccessContext(scope.tenant(),scope.facility(),AUTHOR,Set.of("encounter.provision"),Set.of(scope.patient())),
   new TrustedClinicalAccessEvidence(scope.tenant(),scope.facility(),AUTHOR,scope.patient(),now.minusSeconds(60),now.plusSeconds(600),true,true,true,true,true,true,true,Set.of("encounter.provision")),scope,now);
  run(AUTHOR,"encounter.checkin",Map.of());run(AUTHOR,"encounter.activate",Map.of());
 }
 private ProfessionalAuthorityJdbc registry(TrustedAccessContext c){
  return new ProfessionalAuthorityJdbc(()->{Connection k=ds.getConnection();k.setAutoCommit(false);ScopedDbTransaction.bind(k,c);return k;});
 }
 private UUID grant(UUID practitioner,String code,Instant from,Instant until){
  var c=id(CREDENTIALER,Set.of("authority:grant"));
  return registry(c).grant(c,UUID.randomUUID(),new ProfessionalAuthorityJdbc.Grant(practitioner,code,"credential-file:synthetic-0001",from,until),now).grantId();
 }
 private void readyNote(UUID note)throws SQLException{
  run(AUTHOR,"note.create_draft",n(note));run(AUTHOR,"note.write_draft",n(note,"body","Synthetic narrative."));
  run(AUTHOR,"note.request_review",n(note,"reviewerId",REVIEWER.toString()));run(REVIEWER,"note.ready_to_sign",n(note));
 }
 private String status(UUID note){return gateway.note(id(AUTHOR,CAPS),proof(AUTHOR),scope,note,now).status().name();}

 @Test void aSignatureNeedsALiveRegistryGrantAndAnEmptyRegistryDeniesEverything()throws Exception{
  ready();activate();UUID note=UUID.randomUUID();readyNote(note);
  long rev=revision();
  // the registry ships empty: the author has every capability and the state machine allows signing, yet nothing is signed
  assertThrows(SecurityException.class,()->run(AUTHOR,"note.sign",n(note)));
  assertEquals(rev,revision(),"a refused signature commits nothing");
  assertEquals("READY",status(note));
  // a grant for ANOTHER practitioner, or for ANOTHER code, does not help
  grant(REVIEWER,CODE,now.minusSeconds(60),null);
  grant(AUTHOR,"SYNTHETIC_OTHER_CODE",now.minusSeconds(60),null);
  assertThrows(SecurityException.class,()->run(AUTHOR,"note.sign",n(note)));
  // an expired grant and a not-yet-valid grant do not help
  grant(AUTHOR,CODE,now.minusSeconds(3600),now.minusSeconds(60));
  assertThrows(SecurityException.class,()->run(AUTHOR,"note.sign",n(note)));
  grant(AUTHOR,CODE,now.plusSeconds(3600),null);
  assertThrows(SecurityException.class,()->run(AUTHOR,"note.sign",n(note)));
  assertEquals("READY",status(note));
  // a current grant allows the signature
  UUID live=grant(AUTHOR,CODE,now.minusSeconds(60),now.plusSeconds(3600));
  run(AUTHOR,"note.sign",n(note));
  assertEquals("SIGNED",status(note));
  // revoking the grant blocks the next signature (an amendment) immediately; the signed original is untouched
  var c=id(CREDENTIALER,Set.of("authority:grant"));
  registry(c).revoke(c,live,"SYNTHETIC_REVOKED",now);
  UUID amend=UUID.randomUUID();
  run(AUTHOR,"note.start_amendment",Map.of("noteId",amend.toString(),"parentId",note.toString()));
  run(AUTHOR,"note.update_amendment",Map.of("noteId",amend.toString(),"body","Synthetic correction"));
  assertThrows(SecurityException.class,()->run(AUTHOR,"note.sign_amendment",Map.of("noteId",amend.toString())));
  assertEquals("SIGNED",status(note),"parent not amended without authority");
 }

 @Test void registryGrantsAreFacilityScopedSoAnotherFacilitiesGrantNeverSigns()throws Exception{
  ready();activate();UUID note=UUID.randomUUID();readyNote(note);
  UUID otherFacility=UUID.randomUUID();
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",scope.tenant(),cell,otherFacility,"S-"+otherFacility);
   exec(c,"INSERT INTO professional_authority_grants(tenant_id,facility_id,grant_id,command_id,practitioner_id,privilege_code,evidence_ref,valid_from,granted_by,granted_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
     scope.tenant(),otherFacility,UUID.randomUUID(),UUID.randomUUID(),AUTHOR,CODE,"credential-file:synthetic-0002",Timestamp.from(now.minusSeconds(60)),CREDENTIALER,Timestamp.from(now));
  }
  assertThrows(SecurityException.class,()->run(AUTHOR,"note.sign",n(note)),"a grant in another facility is invisible under FORCE RLS");
  assertEquals("READY",status(note));
 }

 @Test void theDefaultGatewayAndARegistryOutageBothFailClosed()throws Exception{
  ready();activate();UUID note=UUID.randomUUID();readyNote(note);
  grant(AUTHOR,CODE,now.minusSeconds(60),null);
  var denyAll=new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(ds,KEYS));
  assertThrows(SecurityException.class,()->denyAll.command(id(AUTHOR,CAPS),proof(AUTHOR),scope,new Command(UUID.randomUUID(),revision(),now),"note.sign",n(note),now),
   "an unconfigured gateway never signs even with a registry grant");
  DataSource broken=(DataSource)Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{throw new SQLException("down");});
  var gw=new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(ds,KEYS),new NoteSigningPolicy(ProfessionalAuthorityJdbc.scopedRegistryGate(broken),Map.of("note.sign",Set.of(CODE))));
  assertThrows(SecurityException.class,()->gw.command(id(AUTHOR,CAPS),proof(AUTHOR),scope,new Command(UUID.randomUUID(),revision(),now),"note.sign",n(note),now));
  run(AUTHOR,"note.sign",n(note));
  assertEquals("SIGNED",status(note));
 }
}
