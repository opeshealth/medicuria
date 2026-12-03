package org.medicuria.facility;

import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** M05 attachment references (V045/R045) and professional-authority registry (V046/R046) on a REAL PostgreSQL as the restricted runtime role. Synthetic data only. */
final class AttachmentAndAuthorityPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> ATT=Set.of("attachment:register","attachment:read","attachment:withdraw-consent");
 private static final Set<String> SCANNER=Set.of("attachment:scan-result","attachment:read");
 private static final Set<String> AUTH=Set.of("authority:grant");
 private static final String SHA="a".repeat(64),SHA2="b".repeat(64);
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),tenant2=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),fac3=UUID.randomUUID();
 private final Instant now=Instant.now();
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private String str(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}}}
 private UUID credential(UUID practitioner)throws SQLException{try(Connection c=admin()){return CredentialSeed.verified(c,tenant,fac,practitioner);}}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   for(UUID t:List.of(tenant,tenant2))exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",t,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"A1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"A2-"+fac2);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant2,cell,fac3,"A3-"+fac3);
  }
 }
 private TrustedAccessContext who(UUID t,UUID f,Set<String> caps){return new TrustedAccessContext(t,f,UUID.randomUUID(),caps,Set.of());}
 private BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private AttachmentReferenceJdbc att(TrustedAccessContext a){return new AttachmentReferenceJdbc(scoped(a));}
 private ProfessionalAuthorityJdbc auth(TrustedAccessContext a){return new ProfessionalAuthorityJdbc(scoped(a));}
 private UUID patient()throws Exception{UUID p=UUID.randomUUID();try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);}return p;}
 private static AttachmentReferenceJdbc.Registration reg(UUID note){return new AttachmentReferenceJdbc.Registration(note,"objstore/synthetic/file-0001",SHA,"application/pdf",1024,UUID.randomUUID());}
 private static void refusedA(String code,Runnable r){assertEquals(code,assertThrows(AttachmentReferenceJdbc.Refused.class,r::run).code());}
 private static void refusedP(String code,Runnable r){assertEquals(code,assertThrows(ProfessionalAuthorityJdbc.Refused.class,r::run).code());}

 @Test void anUploadIsPendingAndUnreleasableUntilAnIndependentScannerSaysClean()throws Exception{
  ready();fixtures();var a=who(tenant,fac,ATT);var scanner=who(tenant,fac,SCANNER);UUID enc=UUID.randomUUID(),note=UUID.randomUUID(),p=patient(),cmd=UUID.randomUUID();
  var first=att(a).register(a,cmd,enc,p,reg(note),now);assertFalse(first.replayed());
  assertTrue(att(a).register(a,cmd,enc,p,reg(note),now).replayed());
  assertEquals("PENDING",str("SELECT scan_status FROM note_attachment_refs WHERE attachment_id=?",first.attachmentId()));
  assertFalse(att(a).isReleasable(a,first.attachmentId()),"pending is never released");
  refusedA("command_id_reused",()->att(a).register(a,cmd,enc,p,new AttachmentReferenceJdbc.Registration(note,"objstore/synthetic/other-9999",SHA,"application/pdf",1024,UUID.randomUUID()),now));
  // the registering actor, and anyone without the scanner capability, cannot mark a file clean
  var res=new AttachmentReferenceJdbc.ScanResult("CLEAN","synthetic-engine-1",SHA2);
  refusedA("permission_denied",()->att(a).recordScanResult(a,first.attachmentId(),res,now));
  var selfScan=new TrustedAccessContext(tenant,fac,a.actorId(),SCANNER,Set.of());
  refusedA("self_scan_refused",()->att(selfScan).recordScanResult(selfScan,first.attachmentId(),res,now));
  refusedA("invalid_scan_result",()->att(scanner).recordScanResult(scanner,first.attachmentId(),new AttachmentReferenceJdbc.ScanResult("CLEAN","synthetic-engine-1",null),now));
  refusedA("invalid_scan_result",()->att(scanner).recordScanResult(scanner,first.attachmentId(),new AttachmentReferenceJdbc.ScanResult("PENDING","synthetic-engine-1",SHA2),now));
  assertEquals("PENDING",str("SELECT scan_status FROM note_attachment_refs WHERE attachment_id=?",first.attachmentId()));
  att(scanner).recordScanResult(scanner,first.attachmentId(),res,now);
  assertTrue(att(a).isReleasable(a,first.attachmentId()));
  assertEquals(scanner.actorId().toString(),str("SELECT scanned_by::text FROM note_attachment_refs WHERE attachment_id=?",first.attachmentId()));
  refusedA("scan_already_recorded",()->att(scanner).recordScanResult(scanner,first.attachmentId(),new AttachmentReferenceJdbc.ScanResult("INFECTED","synthetic-engine-1",SHA2),now));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='attachment.scanned'",first.attachmentId()));
 }

 @Test void infectedFailedAndConsentWithdrawnReferencesAreNeverReleased()throws Exception{
  ready();fixtures();var a=who(tenant,fac,ATT);var scanner=who(tenant,fac,SCANNER);UUID enc=UUID.randomUUID(),note=UUID.randomUUID(),p=patient();
  UUID bad=att(a).register(a,UUID.randomUUID(),enc,p,reg(note),now).attachmentId();att(scanner).recordScanResult(scanner,bad,new AttachmentReferenceJdbc.ScanResult("INFECTED","synthetic-engine-1",SHA2),now);
  UUID failed=att(a).register(a,UUID.randomUUID(),enc,p,reg(note),now).attachmentId();att(scanner).recordScanResult(scanner,failed,new AttachmentReferenceJdbc.ScanResult("SCAN_FAILED","synthetic-engine-1",SHA2),now);
  UUID ok=att(a).register(a,UUID.randomUUID(),enc,p,reg(note),now).attachmentId();att(scanner).recordScanResult(scanner,ok,new AttachmentReferenceJdbc.ScanResult("CLEAN","synthetic-engine-1",SHA2),now);
  assertFalse(att(a).isReleasable(a,bad));assertFalse(att(a).isReleasable(a,failed));assertTrue(att(a).isReleasable(a,ok));
  assertFalse(att(a).isReleasable(a,UUID.randomUUID()),"unknown id fails closed");
  assertFalse(att(who(tenant,fac,Set.of())).isReleasable(who(tenant,fac,Set.of()),ok),"no read capability fails closed");
  refusedA("permission_denied",()->att(scanner).withdrawConsent(scanner,ok,now));
  att(a).withdrawConsent(a,ok,now);
  assertFalse(att(a).isReleasable(a,ok),"withdrawn consent blocks release even for a CLEAN file");
  refusedA("already_withdrawn",()->att(a).withdrawConsent(a,ok,now));
  var listed=att(a).listForNote(a,note);assertEquals(3,listed.size());
  for(var m:listed){assertFalse(m.containsKey("storageRef"),"the storage pointer is never listed");}
 }

 @Test void inputsAreValidatedAndScopeAndDatabaseProtectTheLedger()throws Exception{
  ready();fixtures();var a=who(tenant,fac,ATT);UUID enc=UUID.randomUUID(),note=UUID.randomUUID(),p=patient();
  for(var bad:List.of(new AttachmentReferenceJdbc.Registration(note,"../etc/passwd-0001",SHA,"application/pdf",10,UUID.randomUUID()),
    new AttachmentReferenceJdbc.Registration(note,"objstore/synthetic/file-0001","XYZ","application/pdf",10,UUID.randomUUID()),
    new AttachmentReferenceJdbc.Registration(note,"objstore/synthetic/file-0001",SHA,"not a media type",10,UUID.randomUUID()),
    new AttachmentReferenceJdbc.Registration(note,"objstore/synthetic/file-0001",SHA,"application/pdf",0,UUID.randomUUID()),
    new AttachmentReferenceJdbc.Registration(note,"objstore/synthetic/file-0001",SHA,"application/pdf",1,null)))
   refusedA("invalid_attachment",()->att(a).register(a,UUID.randomUUID(),enc,p,bad,now));
  refusedA("not_found",()->att(a).register(a,UUID.randomUUID(),enc,UUID.randomUUID(),reg(note),now));
  var noCap=who(tenant,fac,Set.of("attachment:read"));
  refusedA("permission_denied",()->att(noCap).register(noCap,UUID.randomUUID(),enc,p,reg(note),now));
  UUID id=att(a).register(a,UUID.randomUUID(),enc,p,reg(note),now).attachmentId();
  for(var other:List.of(who(tenant,fac2,ATT),who(tenant2,fac3,ATT))){
   assertTrue(att(other).listForNote(other,note).isEmpty());
   assertFalse(att(other).isReleasable(other,id));
   refusedA("not_found",()->att(other).withdrawConsent(other,id,now));
   refusedA("not_found",()->att(other).register(other,UUID.randomUUID(),enc,p,reg(note),now));
  }
  for(String sql:List.of("DELETE FROM note_attachment_refs","UPDATE note_attachment_refs SET storage_ref='objstore/evil/replaced-1'","UPDATE note_attachment_refs SET scan_status='CLEAN',scan_engine='x1',scan_report_sha256='"+SHA+"',scanned_by=registered_by,scanned_at=now()")){
   try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);assertThrows(SQLException.class,()->{try(Statement st=c.createStatement()){st.execute(sql);}},sql);}
  }
  assertEquals("PENDING",str("SELECT scan_status FROM note_attachment_refs WHERE attachment_id=?",id));
  try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,"UPDATE note_attachment_refs SET storage_ref='objstore/evil/replaced-1' WHERE attachment_id=?",id),"even the owner cannot repoint a reference");}
  // a runtime session cannot attribute a scan to a different actor
  var scanner=who(tenant,fac,SCANNER);
  try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,scanner);
   assertThrows(SQLException.class,()->exec(c,"UPDATE note_attachment_refs SET scan_status='CLEAN',scan_engine='x1',scan_report_sha256=?,scanned_by=?,scanned_at=now() WHERE attachment_id=?",SHA,UUID.randomUUID(),id));}
 }

 @Test void theAuthorityRegistryIsEmptyDeniesByDefaultAndHonoursExpiryAndRevocation()throws Exception{
  ready();fixtures();var granter=who(tenant,fac,AUTH);UUID prac=UUID.randomUUID(),cred=credential(prac);
  var reader=who(tenant,fac,Set.of());
  assertFalse(auth(reader).maySign(reader,prac,"NOTE_SIGN_GENERAL",now),"empty registry denies");
  assertFalse(SigningAuthorityGate.DENY_ALL.maySign(reader,prac,"NOTE_SIGN_GENERAL",now));
  assertEquals(0L,count("SELECT count(*) FROM professional_authority_grants WHERE tenant_id=?",tenant),"no authority is seeded");
  UUID cmd=UUID.randomUUID();
  var g=new ProfessionalAuthorityJdbc.Grant(prac,"NOTE_SIGN_GENERAL","credential-check/synthetic-0001",now.minusSeconds(60),now.plusSeconds(3600),cred);
  var first=auth(granter).grant(granter,cmd,g,now);assertFalse(first.replayed());
  assertTrue(auth(granter).grant(granter,cmd,g,now).replayed());
  refusedP("command_id_reused",()->auth(granter).grant(granter,cmd,new ProfessionalAuthorityJdbc.Grant(prac,"OTHER_PRIVILEGE","credential-check/synthetic-0001",now.minusSeconds(60),null,cred),now));
  assertTrue(auth(reader).maySign(reader,prac,"NOTE_SIGN_GENERAL",now));
  assertFalse(auth(reader).maySign(reader,prac,"NOTE_SIGN_GENERAL",now.plusSeconds(7200)),"expired");
  assertFalse(auth(reader).maySign(reader,prac,"NOTE_SIGN_GENERAL",now.minusSeconds(3600)),"not yet valid");
  assertFalse(auth(reader).maySign(reader,prac,"NOTE_SIGN_OTHER",now),"a different privilege is not implied");
  assertFalse(auth(reader).maySign(reader,UUID.randomUUID(),"NOTE_SIGN_GENERAL",now),"a different practitioner is not implied");
  assertFalse(auth(reader).maySign(reader,prac,"bad code",now));
  for(var other:List.of(who(tenant,fac2,Set.of()),who(tenant2,fac3,Set.of())))assertFalse(auth(other).maySign(other,prac,"NOTE_SIGN_GENERAL",now),"scope isolation");
  refusedP("permission_denied",()->auth(reader).grant(reader,UUID.randomUUID(),g,now));
  var self=new TrustedAccessContext(tenant,fac,prac,AUTH,Set.of());
  refusedP("self_grant_refused",()->auth(self).grant(self,UUID.randomUUID(),g,now));
  refusedP("invalid_grant",()->auth(granter).grant(granter,UUID.randomUUID(),new ProfessionalAuthorityJdbc.Grant(prac,"bad code","credential-check/synthetic-0001",now,null,cred),now));
  refusedP("invalid_grant",()->auth(granter).grant(granter,UUID.randomUUID(),new ProfessionalAuthorityJdbc.Grant(prac,"NOTE_SIGN_GENERAL","x",now,null,cred),now));
  refusedP("invalid_grant",()->auth(granter).grant(granter,UUID.randomUUID(),new ProfessionalAuthorityJdbc.Grant(prac,"NOTE_SIGN_GENERAL","credential-check/synthetic-0001",now,now.minusSeconds(1),cred),now));
  refusedP("permission_denied",()->auth(reader).revoke(reader,first.grantId(),"CREDENTIAL_LAPSED",now));
  refusedP("invalid_reason",()->auth(granter).revoke(granter,first.grantId(),"lapsed",now));
  auth(granter).revoke(granter,first.grantId(),"CREDENTIAL_LAPSED",now);
  assertFalse(auth(reader).maySign(reader,prac,"NOTE_SIGN_GENERAL",now),"revoked");
  refusedP("already_revoked",()->auth(granter).revoke(granter,first.grantId(),"CREDENTIAL_LAPSED",now));
  assertEquals(1L,count("SELECT count(*) FROM professional_authority_grants WHERE practitioner_id=?",prac),"revocation closes, never deletes");
  for(String sql:List.of("DELETE FROM professional_authority_grants","UPDATE professional_authority_grants SET privilege_code='ADMIN_ALL'")){
   try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,granter);assertThrows(SQLException.class,()->{try(Statement st=c.createStatement()){st.execute(sql);}},sql);}
  }
  try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,granter);
   try(Statement st=c.createStatement()){assertEquals(0,st.executeUpdate("UPDATE professional_authority_grants SET revoked_at=NULL,revoked_by=NULL,revoke_reason=NULL"),"a revoked grant is invisible to updates: it cannot be reinstated");}}
  assertEquals(1L,count("SELECT count(*) FROM professional_authority_grants WHERE practitioner_id=? AND revoked_at IS NOT NULL",prac));
  try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,"DELETE FROM professional_authority_grants WHERE practitioner_id=?",prac));}
 }

 @Test void concurrentRegistrationsWithTheSameCommandCreateOneRow()throws Exception{
  ready();fixtures();var a=who(tenant,fac,ATT);UUID enc=UUID.randomUUID(),note=UUID.randomUUID(),p=patient(),cmd=UUID.randomUUID();int n=8;
  var pool=Executors.newFixedThreadPool(n);var go=new CountDownLatch(1);List<Future<Boolean>> fs=new ArrayList<>();
  var r=reg(note);
  for(int i=0;i<n;i++)fs.add(pool.submit(()->{go.await();try{att(a).register(a,cmd,enc,p,r,now);return true;}catch(AttachmentReferenceJdbc.Refused e){return false;}}));
  go.countDown();int ok=0;for(var f:fs)if(f.get(60,TimeUnit.SECONDS))ok++;pool.shutdown();
  assertTrue(ok>=1);assertEquals(1L,count("SELECT count(*) FROM note_attachment_refs WHERE command_id=?",cmd));
 }
}
