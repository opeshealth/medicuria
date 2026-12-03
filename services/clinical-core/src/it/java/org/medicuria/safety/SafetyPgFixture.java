package org.medicuria.safety;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;

/**
 * Shared test support for the safety platform and M07 PostgreSQL tests. Synthetic identifiers and OBVIOUSLY SYNTHETIC governed configuration only
 * (urn:synthetic:*); none of it is a clinical vocabulary and none of it ships as a default.
 */
public final class SafetyPgFixture {
 public static final String AUTH="SYNTHETIC-AUTH-REF-0001";
 public static final String SUBSTANCES="urn:synthetic:substances",MANIFESTATIONS="urn:synthetic:manifestations";
 public static final Set<String> CONFIG_CAPS=Set.of("safety:config:propose","safety:config:approve");
 public static final Set<String> M07_CAPS=Set.of("allergy:read","allergy:record","allergy:correct","allergy:assess","allergy:reconcile","allergy:reconcile:check","allergy:feed");
 public final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),tenant2=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),fac3=UUID.randomUUID();
 public final Instant now=Instant.now();

 public static String env(String k){return System.getenv(k);}
 public static boolean enabled(){return "1".equals(System.getenv("MEDICURIA_CC_PG_TEST"));}
 public static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 public static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 public static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 public static long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 public static String str(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){return r.next()?r.getString(1):null;}}}

 public void base()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   for(UUID t:List.of(tenant,tenant2))exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",t,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"S1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"S2-"+fac2);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant2,cell,fac3,"S3-"+fac3);
  }
 }
 /** A patient homed at fac (created through the admin connection: the V053 hook creates the inert safety row). */
 public UUID patient()throws SQLException{return patient(tenant,fac);}
 public UUID patient(UUID t,UUID f)throws SQLException{
  UUID p=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",t,p,f);}
  return p;
 }
 public TrustedAccessContext who(UUID t,UUID f,Set<String> caps){return new TrustedAccessContext(t,f,UUID.randomUUID(),caps,Set.of());}
 public TrustedAccessContext who(Set<String> caps){return who(tenant,fac,caps);}
 /** The same session with these patients in its care scope; an empty scope means no patient. */
 public static TrustedAccessContext seeing(TrustedAccessContext a,UUID... patients){return new TrustedAccessContext(a.tenantId(),a.facilityId(),a.actorId(),a.capabilities(),Set.of(patients));}
 public BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 public interface Work<T>{T run(Connection c)throws Exception;}
 /** Runs work in one scoped runtime transaction and commits. */
 public <T> T inTx(TrustedAccessContext a,Work<T> w)throws Exception{
  try(Connection c=scoped(a).open()){
   try{T out=w.run(c);c.commit();return out;}catch(Throwable t){try{c.rollback();}catch(SQLException ignored){}throw t;}
  }
 }

 // ---- synthetic governed configuration, activated through the real maker-checker path
 public static Map<String,Object> registryPayload(){
  return SafetyJson.parseObject("{\"inputs\":[{\"inputId\":\"m07.allergy_status\",\"sourceModule\":\"M07\",\"sourceField\":\"allergy.status\",\"affectsDecisions\":[\"SYNTHETIC_DECISION\"],\"freshnessRuleRef\":null,\"asyncAllowed\":false},"
   +"{\"inputId\":\"m06.synthetic_input\",\"sourceModule\":\"M06\",\"sourceField\":\"synthetic.field\",\"affectsDecisions\":[\"SYNTHETIC_DECISION\"],\"freshnessRuleRef\":\"SYNTHETIC_RULE\",\"asyncAllowed\":false}]}");
 }
 public static Map<String,Object> terminologyPayload(boolean allowUncoded){
  return SafetyJson.parseObject("{\"substanceSystems\":[\""+SUBSTANCES+"\"],\"manifestationSystems\":[\""+MANIFESTATIONS+"\"],\"allowUncodedSubstance\":"+allowUncoded+"}");
 }
 public static Map<String,Object> feedPolicyPayload(){
  return SafetyJson.parseObject("{\"consumer\":\"M26\",\"includeTypes\":[\"allergy\"],\"includeClinicalStatuses\":[\"active\"],\"includeVerificationStatuses\":[\"unconfirmed\",\"presumed\",\"confirmed\"]}");
 }
 public static Map<String,Object> feedMapPayload(){
  return SafetyJson.parseObject("{\"consumer\":\"M26\",\"mappings\":[{\"system\":\""+SUBSTANCES+"\",\"code\":\"S1\",\"feedCode\":\"SYNTH_ONE\"},{\"system\":\""+SUBSTANCES+"\",\"code\":\"S2\",\"feedCode\":\"SYNTH_TWO\"}]}");
 }
 public int activate(String kind,Map<String,Object> payload)throws Exception{
  var maker=who(tenant,fac,CONFIG_CAPS);var checker=who(tenant,fac,CONFIG_CAPS);
  int v=inTx(maker,c->SafetyGovernedConfig.propose(c,maker,kind,payload,"SYNTHETIC-EVIDENCE-0001",AUTH,now));
  inTx(checker,c->{SafetyGovernedConfig.approve(c,checker,kind,v,now);return null;});
  return v;
 }
 public void activateRegistry()throws Exception{activate(SafetyGovernedConfig.REGISTRY,registryPayload());}
 public void activateM07Config(boolean allowUncoded)throws Exception{
  activateRegistry();
  activate(SafetyGovernedConfig.M07_TERMINOLOGY,terminologyPayload(allowUncoded));
  activate(SafetyGovernedConfig.M07_FEED_POLICY,feedPolicyPayload());
  activate(SafetyGovernedConfig.M07_FEED_CODE_MAP,feedMapPayload());
 }
}
