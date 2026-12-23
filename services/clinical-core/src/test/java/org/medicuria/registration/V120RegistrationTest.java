package org.medicuria.registration;
import java.lang.reflect.*;import java.sql.*;import java.time.*;import java.util.*;
import org.medicuria.security.TrustedAccessContext;
/** Unit test using JDBC proxies; does not exercise PostgreSQL grants or RLS. */
public final class V120RegistrationTest {
 static int checks=0;static void ok(boolean b){if(!b)throw new AssertionError("Registration check "+checks);checks++;}
 static Object def(Class<?> t){if(t==boolean.class)return false;if(t==int.class)return 0;if(t==long.class)return 0L;return null;}
 @SuppressWarnings("unchecked")static <T>T proxy(Class<T> t,InvocationHandler h){return (T)Proxy.newProxyInstance(t.getClassLoader(),new Class<?>[]{t},h);}
 static class FakeDb {
  boolean auto=false,readOnly=false,committed=false,rolled=false,closed=false,failCommit=false,sexRequired=true;int failAt=0,count=0;UUID claimedPatient=null,numbered=null;byte[] claimedFingerprint=null;List<String> sql=new ArrayList<>();
  Connection open(){return proxy(Connection.class,(self,m,a)->switch(m.getName()){
   case "getAutoCommit"->auto;case "isReadOnly"->readOnly;
   case "prepareStatement"->{sql.add((String)a[0]);yield statement((String)a[0]);}
   case "commit"->{if(failCommit)throw new SQLException("commit");committed=true;yield null;}
   case "rollback"->{rolled=true;yield null;}case "close"->{closed=true;yield null;}
   default->def(m.getReturnType());});}
  PreparedStatement statement(String q){return proxy(PreparedStatement.class,(self,m,a)->switch(m.getName()){
   case "setObject","setString","setTimestamp","setDate","setBytes","setQueryTimeout","close"->null;
   case "executeUpdate"->{count++;if(count==failAt)throw new SQLException("injected write failure");yield 1;}
   case "executeQuery"->q.contains("patient_registration_command_claim")?claim():q.contains("patient_hospital_numbers")?number():rule();
   default->def(m.getReturnType());});}
  /** An earlier claim of the same command id (none unless the test sets one). */
  ResultSet claim(){boolean[] read={false};return proxy(ResultSet.class,(self,m,a)->switch(m.getName()){case "next"->{boolean has=claimedPatient!=null&&!read[0];read[0]=true;yield has;}case "getObject"->claimedPatient;case "getBytes"->claimedFingerprint.clone();default->def(m.getReturnType());});}
  /** The hospital patient number the database issued with the record (V1380): one row for the patient the test names. */
  ResultSet number(){boolean[] read={false};return proxy(ResultSet.class,(self,m,a)->switch(m.getName()){case "next"->{boolean has=numbered!=null&&!read[0];read[0]=true;yield has;}case "getObject"->numbered;case "getString"->"SPH-0000123";default->def(m.getReturnType());});}
  /** The facility rule registration.sex_required as SELECT clinical_workflow_rule_on(...) answers it. */
  ResultSet rule(){return proxy(ResultSet.class,(self,m,a)->switch(m.getName()){case "next"->true;case "getBoolean"->sexRequired;default->def(m.getReturnType());});}
 }
 static void bad(Runnable fn){try{fn.run();throw new AssertionError("Should reject");}catch(IllegalArgumentException e){checks++;}}
 public static void main(String[] unused){
  Instant now=Instant.parse("2026-10-30T00:00:00Z");UUID tenant=UUID.randomUUID(),facility=UUID.randomUUID();
  var actor=new TrustedAccessContext(tenant,facility,UUID.randomUUID(),Set.of("patient:register","patient:identity-review"),Set.of());
  var draft=new RegistrationDraft(null,null,null,RegistrationDraft.BirthInformation.UNKNOWN,"en",true,RegistrationDraft.AdministrativeSex.FEMALE);
  ok(draft.legalName()==null&&draft.plausibleAt(LocalDate.parse("2026-10-30")));
  // Emergency intake may not know the language: null is "not recorded" and is kept null, never guessed; any other value is still refused.
  var noLang=new RegistrationDraft(null,null,null,RegistrationDraft.BirthInformation.UNKNOWN,null,false);
  ok(noLang.language()==null);
  byte[] fpKey=new byte[32];for(int i=0;i<32;i++)fpKey[i]=(byte)(i+1);
  ok(!RegistrationFingerprint.same(RegistrationFingerprint.sign(fpKey,tenant,facility,noLang),
   RegistrationFingerprint.sign(fpKey,tenant,facility,new RegistrationDraft(null,null,null,RegistrationDraft.BirthInformation.UNKNOWN,"en",false))));
  for(String l:List.of("de","EN","","english"))bad(()->new RegistrationDraft(null,null,null,RegistrationDraft.BirthInformation.UNKNOWN,l,false));
  bad(()->new RegistrationDraft("",null,null,RegistrationDraft.BirthInformation.UNKNOWN,"en",true));
  bad(()->new RegistrationDraft("A",LocalDate.now(),5,RegistrationDraft.BirthInformation.KNOWN,"en",true));
  bad(()->new RegistrationDraft(null,null,131,RegistrationDraft.BirthInformation.ESTIMATED_AGE,"en",true));
  bad(()->new RegistrationDraft(null,null,null,RegistrationDraft.BirthInformation.KNOWN,"en",true));
  ok(!new RegistrationDraft(null,LocalDate.parse("2027-01-01"),null,RegistrationDraft.BirthInformation.KNOWN,"en",true).plausibleAt(LocalDate.parse("2026-10-30")));
  ok(DuplicateReviewGate.decide(false,false,false)==DuplicateReviewGate.Decision.REVIEW_REQUIRED);
  ok(DuplicateReviewGate.decide(true,true,false)==DuplicateReviewGate.Decision.REVIEW_REQUIRED);
  ok(DuplicateReviewGate.decide(true,false,true)==DuplicateReviewGate.Decision.BLOCK_AUTOMERGE);
  ok(DuplicateReviewGate.decide(true,false,false)==DuplicateReviewGate.Decision.ALLOW_PROVISIONAL);
  ok(RegistrationAuthorization.canRegister(actor,facility,true,true,true));
  ok(!RegistrationAuthorization.canRegister(actor,UUID.randomUUID(),true,true,true));
  ok(!RegistrationAuthorization.canRegister(actor,facility,false,true,true));
  ok(!RegistrationAuthorization.canRegister(actor,facility,true,false,true));
  ok(!RegistrationAuthorization.canRegister(actor,facility,true,true,false));
  var noRights=new TrustedAccessContext(tenant,facility,UUID.randomUUID(),Set.of("patient:register"),Set.of());
  ok(!RegistrationAuthorization.canRegister(noRights,facility,true,true,true));
  var cmd=new RegistrationCommand(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),new byte[32],draft,now);
  ok(RegistrationRequestPolicy.allowed(actor,cmd,true,true,true,false,false,now));
  ok(!RegistrationRequestPolicy.allowed(actor,cmd,true,true,true,true,false,now));
  ok(!RegistrationRequestPolicy.allowed(actor,cmd,true,true,true,false,true,now));
  ok(!RegistrationRequestPolicy.allowed(actor,cmd,true,true,true,false,false,now.plusSeconds(301)));
  byte[] fingerprint=cmd.fingerprintHmac();fingerprint[0]=12;ok(cmd.fingerprintHmac()[0]==0);
  bad(()->new RegistrationCommand(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),new byte[31],draft,now));
  FakeDb good=new FakeDb();good.numbered=cmd.patientId();var result=new RegistrationJdbc(good::open).create(actor,cmd,true,true,true,false,now);
  ok(result.state()==RegistrationJdbc.State.COMMITTED&&cmd.patientId().equals(result.patientId()));
  ok("SPH-0000123".equals(result.patientNumber()));
  ok(good.committed&&!good.rolled&&good.closed&&good.count==5);
  ok(good.sql.stream().anyMatch(s->s.contains("patient_master_index")));
  ok(good.sql.stream().anyMatch(s->s.contains("patient_registration_audit")));
  ok(good.sql.stream().anyMatch(s->s.contains("clinical_outbox")));
  ok(good.sql.stream().anyMatch(s->s.contains("patient_registration_command_claim")));
  for(int i=1;i<=5;i++){FakeDb fail=new FakeDb();fail.failAt=i;ok(new RegistrationJdbc(fail::open).create(actor,cmd,true,true,true,false,now).state()==RegistrationJdbc.State.UNAVAILABLE&&fail.rolled&&!fail.committed);}
  FakeDb commit=new FakeDb();commit.failCommit=true;ok(new RegistrationJdbc(commit::open).create(actor,cmd,true,true,true,false,now).state()==RegistrationJdbc.State.UNAVAILABLE&&commit.rolled);
  FakeDb auto=new FakeDb();auto.auto=true;ok(new RegistrationJdbc(auto::open).create(actor,cmd,true,true,true,false,now).state()==RegistrationJdbc.State.UNAVAILABLE&&!auto.committed);
  FakeDb readOnly=new FakeDb();readOnly.readOnly=true;ok(new RegistrationJdbc(readOnly::open).create(actor,cmd,true,true,true,false,now).state()==RegistrationJdbc.State.UNAVAILABLE&&!readOnly.committed);
  // A repeated command (a retry after a lost reply) answers with the patient it first created and writes nothing; the same command id
  // with different details is a conflict, never a second patient.
  FakeDb again=new FakeDb();UUID first=UUID.randomUUID();again.claimedPatient=first;again.numbered=first;again.claimedFingerprint=cmd.fingerprintHmac();
  var replay=new RegistrationJdbc(again::open).create(actor,cmd,true,true,true,false,now);
  ok(replay.state()==RegistrationJdbc.State.REPLAYED&&first.equals(replay.patientId())&&"SPH-0000123".equals(replay.patientNumber())&&again.count==0&&!again.committed&&again.closed);
  FakeDb reused=new FakeDb();reused.claimedPatient=first;reused.claimedFingerprint=new byte[32];reused.claimedFingerprint[0]=1;
  var conflict=new RegistrationJdbc(reused::open).create(actor,cmd,true,true,true,false,now);
  ok(conflict.state()==RegistrationJdbc.State.CONFLICT&&conflict.patientId()==null&&reused.count==0&&!reused.committed);
  FakeDb deny=new FakeDb();ok(new RegistrationJdbc(deny::open).create(actor,cmd,true,true,true,true,now).state()==RegistrationJdbc.State.REJECTED&&deny.count==0);
  // Two sexes only (owner decision 2026-12-13): male or female, or nothing recorded (null). Nothing else is accepted or invented.
  ok(List.of(RegistrationDraft.AdministrativeSex.values()).equals(List.of(RegistrationDraft.AdministrativeSex.MALE,RegistrationDraft.AdministrativeSex.FEMALE)));
  ok(RegistrationDraft.AdministrativeSex.fromCode("male")==RegistrationDraft.AdministrativeSex.MALE&&RegistrationDraft.AdministrativeSex.fromCode("female")==RegistrationDraft.AdministrativeSex.FEMALE);
  for(String refused:List.of("other","unknown","intersex","U","X","O","M","F","","Male"))bad(()->RegistrationDraft.AdministrativeSex.fromCode(refused));
  ok(RegistrationDraft.AdministrativeSex.fromCode(null)==null&&RegistrationDraft.AdministrativeSex.codeOf(null)==null);
  ok("".equals(RegistrationDraft.AdministrativeSex.dicomOf(null))&&"M".equals(RegistrationDraft.AdministrativeSex.dicomOf(RegistrationDraft.AdministrativeSex.MALE))&&"F".equals(RegistrationDraft.AdministrativeSex.dicomOf(RegistrationDraft.AdministrativeSex.FEMALE)));
  ok(RegistrationDraft.AdministrativeSex.recordedOrNull("unknown")==null&&RegistrationDraft.AdministrativeSex.recordedOrNull("other")==null&&RegistrationDraft.AdministrativeSex.recordedOrNull(null)==null&&"male".equals(RegistrationDraft.AdministrativeSex.recordedOrNull("male")));
  var noSex=new RegistrationCommand(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),new byte[32],new RegistrationDraft(null,null,null,RegistrationDraft.BirthInformation.UNKNOWN,"en",true),now);
  ok(noSex.draft().administrativeSex()==null);
  // Facility rule on (default): refused, nothing written, rolled back.
  FakeDb required=new FakeDb();ok(new RegistrationJdbc(required::open).create(actor,noSex,true,true,true,false,now).state()==RegistrationJdbc.State.SEX_REQUIRED&&required.count==0&&!required.committed&&required.rolled);
  ok(required.sql.stream().anyMatch(q->q.contains("clinical_workflow_rule_on")));
  ok(RegistrationOutcomeEnvelope.from(new RegistrationJdbc.Result(RegistrationJdbc.State.SEX_REQUIRED,null),false).status()==RegistrationOutcomeEnvelope.Status.REJECTED);
  // Facility rule off: registered with no sex recorded.
  FakeDb optional=new FakeDb();optional.sexRequired=false;ok(new RegistrationJdbc(optional::open).create(actor,noSex,true,true,true,false,now).state()==RegistrationJdbc.State.COMMITTED&&optional.count==5&&optional.committed);
  // A recorded sex never asks the rule.
  ok(good.sql.stream().noneMatch(q->q.contains("clinical_workflow_rule_on")));
  System.out.println("PASS v0.12.0 registration: "+checks+" policy/atomicity assertions (mock JDBC only)");
 }
}
