package org.medicuria.registration;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** M01 keyed-HMAC lookup indexing (R030) and the reviewer duplicate-candidate queue on a REAL PostgreSQL. Synthetic data only. */
final class PatientLookupIndexPgIntegrationTest {
 private static void ready(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));
  Assumptions.assumeTrue(System.getenv("MEDICURIA_CC_TEST_INDEXER_USER")!=null);
 }
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static Connection indexerConn()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_INDEXER_USER"),env("MEDICURIA_CC_TEST_INDEXER_PASSWORD"));}
 private static final Set<String> REG=Set.of("patient:register","patient:identity-review","patient:read","patient:update","patient:correct");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final Instant now=Instant.now();
 private final byte[] key=new byte[32];
 { Arrays.fill(key,(byte)7); }

 private void exec(Connection c,String sql,Object...args)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<args.length;i++)s.setObject(i+1,args[i]);s.executeUpdate();}}
 private long count(String sql,Object...args)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<args.length;i++)s.setObject(i+1,args[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"F1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"F2-"+fac2);
  }
 }
 private TrustedAccessContext who(UUID f,Set<String> caps){return new TrustedAccessContext(tenant,f,UUID.randomUUID(),caps,Set.of());}
 private RegistrationJdbc.Connections scoped(TrustedAccessContext a,boolean asIndexer){
  return ()->{Connection c=asIndexer?indexerConn():runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};
 }
 private UUID register(TrustedAccessContext a,String name)throws Exception{
  var d=new RegistrationDraft(name,LocalDate.of(1990,5,17),null,RegistrationDraft.BirthInformation.KNOWN,"en",true,RegistrationDraft.AdministrativeSex.FEMALE);
  var cmd=new RegistrationCommand(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),new byte[32],d,now);
  assertEquals(RegistrationJdbc.State.COMMITTED,new RegistrationJdbc(scoped(a,false)).create(a,cmd,true,true,true,false,now).state());
  return cmd.patientId();
 }

 @Test void keyedTokenIsNormalisedAndFailsClosedWithoutAKey()throws Exception{
  ready();
  assertThrows(IllegalStateException.class,()->new PatientLookupIndexer(()->null,new byte[8]));
  var ix=new PatientLookupIndexer(()->null,key);
  LocalDate d=LocalDate.of(1990,5,17);
  assertArrayEquals(ix.token("Ada  Lovelace",d),ix.token("ada lovelace",d));
  assertArrayEquals(ix.token("José Álvarez",d),ix.token("Jose Alvarez",d));
  assertFalse(Arrays.equals(ix.token("Ada Lovelace",d),ix.token("Ada Lovelace",d.plusDays(1))));
  assertArrayEquals(ix.token("Eric Mbarga",d),ix.tokens("Mbarga Eric",d).get(1),"the same words in another order share a token");
  assertEquals(1,ix.tokens("Eric Mbarga",d).size());
  assertNull(ix.token("Madonna",d),"a single name token is too weak to index");
  assertNull(ix.token("Ada Lovelace",null));
  // REG-13: an age-only record is indexed on its name, and a search with a birth date finds it too; a single word stays too weak.
  assertEquals(2,ix.tokens("Mbarga Eric",null).size());assertArrayEquals(ix.tokens("Eric Mbarga",null).get(0),ix.searchTokens("Eric Mbarga",d).get(1));
  assertFalse(Arrays.equals(ix.token("Eric Mbarga",d),ix.tokens("Eric Mbarga",null).get(0)));assertTrue(ix.tokens("Madonna",null).isEmpty());assertTrue(ix.searchTokens("Eric Mbarga",null).isEmpty());
  assertFalse(Arrays.equals(ix.token("Ada Lovelace",d),new PatientLookupIndexer(()->null,new byte[32]).token("Ada Lovelace",d)),"keyed: another key gives another token");
 }

 @Test void indexerPopulatesAndReviewerSeesCandidatesWithinScopeOnly()throws Exception{
  ready();fixtures();
  var reg=who(fac,REG);var idx=who(fac,Set.of(PatientLookupIndexer.CAPABILITY));
  UUID a=register(reg,"Ada Lovelace"),b=register(reg,"ADA  LOVELACE"),c=register(reg,"Grace Hopper");
  var ixr=new PatientLookupIndexer(scoped(idx,true),key);
  assertEquals(PatientLookupIndexer.Result.INDEXED,ixr.index(idx,a));
  assertEquals(PatientLookupIndexer.Result.INDEXED,ixr.index(idx,b));
  assertEquals(PatientLookupIndexer.Result.INDEXED,ixr.index(idx,c));
  assertEquals(PatientLookupIndexer.Result.UNCHANGED,ixr.index(idx,a),"idempotent");
  assertEquals(3L,count("SELECT count(DISTINCT patient_id) FROM patient_identity_lookup WHERE tenant_id=?",tenant));
  var svc=new PatientIdentityJdbc(scoped(reg,false));
  var cands=svc.reviewCandidates(reg,a,20);
  assertEquals(1,cands.size());assertEquals(b.toString(),cands.get(0).get("patientId"));
  assertEquals(0,svc.reviewCandidates(reg,c,20).size());
  // authority and scope
  var readOnly=who(fac,Set.of("patient:read"));
  assertEquals("permission_denied",assertThrows(PatientIdentityJdbc.Refused.class,()->new PatientIdentityJdbc(scoped(readOnly,false)).reviewCandidates(readOnly,a,20)).code());
  var otherFacility=who(fac2,REG);
  assertEquals("not_found",assertThrows(PatientIdentityJdbc.Refused.class,()->new PatientIdentityJdbc(scoped(otherFacility,false)).reviewCandidates(otherFacility,a,20)).code());
  var noIndexCap=who(fac,REG);
  assertEquals("permission_denied",assertThrows(PatientLookupIndexer.Refused.class,()->ixr.index(noIndexCap,a)).code());
  var wrongFacilityIndexer=who(fac2,Set.of(PatientLookupIndexer.CAPABILITY));
  assertEquals("not_found",assertThrows(PatientLookupIndexer.Refused.class,()->new PatientLookupIndexer(scoped(wrongFacilityIndexer,true),key).index(wrongFacilityIndexer,a)).code());
 }

 @Test void correctionReplacesTheStaleTokenAndTheRuntimeRoleCannotWriteTheIndex()throws Exception{
  ready();fixtures();
  var reg=who(fac,REG);var idx=who(fac,Set.of(PatientLookupIndexer.CAPABILITY));
  UUID a=register(reg,"Ada Lovelace"),b=register(reg,"Ada Lovelace");
  var ixr=new PatientLookupIndexer(scoped(idx,true),key);
  ixr.index(idx,a);ixr.index(idx,b);
  var svc=new PatientIdentityJdbc(scoped(reg,false));
  assertEquals(1,svc.reviewCandidates(reg,a,20).size());
  var fixed=new RegistrationDraft("Ada King",LocalDate.of(1990,5,17),null,RegistrationDraft.BirthInformation.KNOWN,"en",true,RegistrationDraft.AdministrativeSex.FEMALE);
  svc.changeDemographics(reg,UUID.randomUUID(),b,1,fixed,true,"DATA_ENTRY_ERROR",now);
  ixr.index(idx,b);
  assertEquals(0,svc.reviewCandidates(reg,a,20).size(),"stale token removed, no phantom duplicate");
  assertEquals(1L,count("SELECT count(*) FROM patient_identity_lookup WHERE patient_id=?",b));
  try(Connection c=runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,reg);
   var e=assertThrows(SQLException.class,()->exec(c,"INSERT INTO patient_identity_lookup(tenant_id,facility_id,lookup_hmac,patient_id,candidate_revision) VALUES(?,?,?,?,1)",tenant,fac,new byte[32],a));
   assertEquals("42501",e.getSQLState());
  }
 }
}
