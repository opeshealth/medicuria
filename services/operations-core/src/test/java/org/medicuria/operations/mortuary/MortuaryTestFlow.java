package org.medicuria.operations.mortuary;

import java.util.Set;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.operations.mortuary.MortuaryModels.*;

/**
 * Shared synthetic-data scaffold for the Issue #338 M27 PostgreSQL tests. Every instance owns a fresh random cell and facility, so tests never
 * see each other's rows. Independent authority evidence and workforce grants are inserted with the ADMIN connection (in production only the
 * institutional authority role can write them); the store under test always runs as the restricted NOBYPASSRLS runtime role.
 */
final class MortuaryTestFlow {
 final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID();
 final UUID intake=UUID.randomUUID(),officer=UUID.randomUUID(),receiver=UUID.randomUUID(),reviewer=UUID.randomUUID(),
  approver=UUID.randomUUID(),handover=UUID.randomUUID(),authority=UUID.randomUUID(),issuer=UUID.randomUUID();
 final MortuaryStore store;
 static final String DEATH="DEATH-338",INTAKE_REF="INCOMING-338",LEGAL="RELEASE-AUTH-338",RECIPIENT="RECIPIENT-338";

 static DataSource runtime(){return new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));}
 static JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}

 MortuaryTestFlow(PatientIdentityGate gate){
  var ds=runtime();
  store=gate==null?new MortuaryStore(new JdbcTemplate(ds),new DataSourceTransactionManager(ds),JsonMapper.builder().build(),"medicuria_operations_runtime")
   :new MortuaryStore(new JdbcTemplate(ds),new DataSourceTransactionManager(ds),JsonMapper.builder().build(),"medicuria_operations_runtime",gate);
 }
 MortuaryTestFlow(PatientIdentityGate gate,java.time.Duration maxAge,java.time.Clock clock){
  var ds=runtime();
  store=new MortuaryStore(new JdbcTemplate(ds),new DataSourceTransactionManager(ds),JsonMapper.builder().build(),"medicuria_operations_runtime",gate,maxAge,clock);
 }
 OperationWorkflow.Actor who(UUID id,String...permissions){return new OperationWorkflow.Actor(id,cell,fac,Set.of(permissions));}
 OperationWorkflow.Actor whoElse(UUID facility,UUID id,String...permissions){return new OperationWorkflow.Actor(id,cell,facility,Set.of(permissions));}

 void roster(UUID actor){
  admin().update("INSERT INTO medicuria_operations.workforce_grants (cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,ARRAY['m27:custody_receive']::text[],true,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour',clock_timestamp()+interval '2 hours',?,'signed-workforce-m27-338') "+
   "ON CONFLICT(cell_id,facility_id,actor_id) DO NOTHING",cell,fac,actor,authority);
 }
 void evidence(UUID subject,UUID caseId,String action,long version,String kind,String ref,String storage,String recipient){
  UUID recv=Set.of("STORAGE_SAFE","CUSTODY_ACCEPTED").contains(kind)?receiver:null;
  UUID witness=Set.of("HANDOVER_RECEIPT","BELONGINGS_RELEASED").contains(kind)?receiver:null;
  String boundRecipient="RECIPIENT_VERIFIED".equals(kind)?ref:recipient;
  admin().update("INSERT INTO medicuria_operations.mortuary_authority_evidence (proof_id,cell_id,facility_id,decedent_ref,case_id,for_action,expected_version,proof_kind,external_ref,authority_issuer,approved_by,valid_from,valid_until,digest_sha256,storage_code,receiving_staff_id,witness_staff_id,recipient_ref) "+
   "VALUES(?,?,?,?,?,?,?,?,?,'synthetic-authority-338',?,clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '2 hours',repeat('a',64),?,?,?,?)",
   UUID.randomUUID(),cell,fac,subject,caseId,action,version,kind,ref,issuer,storage,recv,witness,boundRecipient);
 }
 CaseView receive(UUID subject){
  roster(receiver);
  evidence(subject,null,"RECEIVE",0,"DEATH_CONFIRMED",DEATH,null,null);
  evidence(subject,null,"RECEIVE",0,"IDENTITY_ATTESTED",INTAKE_REF,null,null);
  evidence(subject,null,"RECEIVE",0,"INTAKE_AUTHORIZED","INTAKE-AUTH-338",null,null);
  evidence(subject,null,"RECEIVE",0,"BELONGINGS_SEALED","BELONG-SEAL-338",null,null);
  return store.receive(who(intake,"m27:intake"),new Intake(subject,INTAKE_REF,DEATH,"UNIT-338","INTAKE-AUTH-338","BELONG-SEAL-338",receiver,UUID.randomUUID()));
 }
 Change cmd(String action,long v,String proof,String bay,UUID recv,String recipient,String authorityRef){
  boolean move=Set.of("STORE","TRANSFER").contains(action);
  boolean hand=action.equals("HANDOVER");
  return new Change(action,v,UUID.randomUUID(),proof,bay,recv,recipient,authorityRef,move?"CASE-SEAL-338":null,move?"SEALED_OK":null,
   hand?receiver:null,hand?"BELONGINGS-RELEASE-338":null);
 }
 CaseView identify(CaseView c){
  evidence(c.decedentRef(),c.caseId(),"IDENTIFY",c.version(),"IDENTITY_VERIFIED","ID-VERIFIED-338",null,null);
  return store.change(who(officer,"m27:identify"),c.caseId(),cmd("IDENTIFY",c.version(),"ID-VERIFIED-338",null,null,null,null));
 }
 CaseView storeInBay(CaseView c,String bay){
  roster(receiver);
  evidence(c.decedentRef(),c.caseId(),"STORE",c.version(),"STORAGE_SAFE","SAFE-BAY-338",bay,null);
  return store.change(who(officer,"m27:store"),c.caseId(),cmd("STORE",c.version(),"SAFE-BAY-338",bay,receiver,null,null));
 }
 CaseView toStored(UUID subject,String bay){return storeInBay(identify(receive(subject)),bay);}
 void reviewEvidence(CaseView c){
  evidence(c.decedentRef(),c.caseId(),"REVIEW_RELEASE",c.version(),"LEGAL_RELEASE",LEGAL,null,RECIPIENT);
  evidence(c.decedentRef(),c.caseId(),"REVIEW_RELEASE",c.version(),"RECIPIENT_VERIFIED",RECIPIENT,null,null);
 }
 CaseView review(CaseView c){
  reviewEvidence(c);
  return store.change(who(reviewer,"m27:review"),c.caseId(),cmd("REVIEW_RELEASE",c.version(),null,null,null,RECIPIENT,LEGAL));
 }
 void authorizeEvidence(CaseView c){
  evidence(c.decedentRef(),c.caseId(),"AUTHORIZE_RELEASE",c.version(),"RELEASE_AUTHORIZATION",LEGAL,null,RECIPIENT);
  evidence(c.decedentRef(),c.caseId(),"AUTHORIZE_RELEASE",c.version(),"RECIPIENT_VERIFIED",RECIPIENT,null,null);
 }
 CaseView authorize(CaseView c){
  authorizeEvidence(c);
  return store.change(who(approver,"m27:authorize"),c.caseId(),cmd("AUTHORIZE_RELEASE",c.version(),null,null,null,RECIPIENT,LEGAL));
 }
 void handoverEvidence(CaseView c){
  evidence(c.decedentRef(),c.caseId(),"HANDOVER",c.version(),"HANDOVER_RECEIPT","HANDOVER-338",null,RECIPIENT);
  evidence(c.decedentRef(),c.caseId(),"HANDOVER",c.version(),"RECIPIENT_VERIFIED",RECIPIENT,null,null);
  evidence(c.decedentRef(),c.caseId(),"HANDOVER",c.version(),"BELONGINGS_RELEASED","BELONGINGS-RELEASE-338",null,RECIPIENT);
 }
 CaseView handover(CaseView c){
  handoverEvidence(c);
  return store.change(who(handover,"m27:handover"),c.caseId(),cmd("HANDOVER",c.version(),"HANDOVER-338",null,null,RECIPIENT,LEGAL));
 }
 long count(String table,UUID caseId){
  Set<String> allowed=Set.of("mortuary_custody_events","mortuary_release_reviews","mortuary_audit_events","mortuary_outbox","mortuary_cases","mortuary_commands");
  if(!allowed.contains(table))throw new IllegalArgumentException(table);
  String col=table.equals("mortuary_commands")?"case_id":"case_id";
  return admin().queryForObject("SELECT count(*) FROM medicuria_operations."+table+" WHERE "+col+"=?",Long.class,caseId);
 }
}
