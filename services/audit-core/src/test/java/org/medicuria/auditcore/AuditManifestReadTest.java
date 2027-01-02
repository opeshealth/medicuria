package org.medicuria.auditcore;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.auditcore.Rules.*;

/** Manifest reads are audited in the same transaction; synthetic data only. */
class AuditManifestReadTest {
 private static final UUID CELL=UUID.fromString("34000000-0000-4000-8000-0000000000a1");
 private static final UUID FAC=UUID.fromString("34000000-0000-4000-8000-0000000000a2");
 private static final UUID SOURCE=UUID.fromString("34000000-0000-4000-8000-0000000000a3");
 private static final UUID INGESTOR=UUID.fromString("34000000-0000-4000-8000-0000000000a4");
 private static final UUID REVIEWER=UUID.fromString("34000000-0000-4000-8000-0000000000a5");
 private static final UUID ISSUER=UUID.fromString("34000000-0000-4000-8000-0000000000a6");
 private JdbcTemplate admin;private AuditStore store;
 private static UUID key(){return UUID.randomUUID();}
 private DriverManagerDataSource ds(String user,String password){
  return new DriverManagerDataSource(System.getenv("MEDICURIA_AUDIT_TEST_JDBC_URL"),user,password);
 }
 @SuppressWarnings("unchecked")
 private static Map<String,Object> body(AuditStore.Reply r){return (Map<String,Object>)r.body();}
 @BeforeEach void setup() throws Exception {
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_AUDIT_PG_TEST")));
  var root=ds(System.getenv("MEDICURIA_AUDIT_TEST_ADMIN_USER"),System.getenv("MEDICURIA_AUDIT_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(root);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_audit_runtime') "+
   "THEN CREATE ROLE medicuria_audit_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS "+
   "NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm34-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_audit CASCADE");
  try(Connection c=root.getConnection();Statement s=c.createStatement()){
   for(String f:new String[]{"V001__m34_audit_provenance_evidence.sql",
     "V002__m34_attested_envelope_and_chain_guards.sql","V003__m34_evidence_admission_integrity.sql",
     "V008__m34_local_sealing.sql","V009__m34_activity_log.sql","V012__m34_who_reviews_exports_holds_and_retention.sql"})
    s.execute(Files.readString(Path.of("db","migration",f)));
  }
  var runtime=ds("medicuria_audit_runtime","m34-ci-only");
  store=new AuditStore(new JdbcTemplate(runtime),JsonMapper.builder().build(),
   new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_audit_runtime");
 }
 private Actor actor(UUID id,UUID cell,String permission){return new Actor(id,cell,FAC,Set.of(permission));}
 private UUID approvedExport(){
  UUID stream=key();
  var e=new Ingest(stream,SOURCE,key(),INGESTOR,null,1,"RECORD_SIGNED","SUCCESS","a".repeat(64),key(),
   Instant.now().truncatedTo(ChronoUnit.MICROS));
  admin.update("INSERT INTO medicuria_audit.ingest_attestations(proof_id,cell_id,facility_id,"+
   "source_id,source_event_id,stream_id,sequence,payload_sha256,issuer,approved_by,"+
   "valid_from,valid_until,source_actor,subject_ref,event_action,event_outcome,occurred_at,envelope_sha256) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?,clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '2 hours',?,?,?,?,?,?)",
   e.proofId(),CELL,FAC,e.sourceId(),e.sourceEventId(),e.streamId(),e.sequence(),e.payloadSha256(),
   "synthetic-audit-issuer",ISSUER,e.sourceActor(),e.subjectRef(),e.action(),e.outcome(),
   Timestamp.from(e.occurredAt()),AuditStore.envelope(e));
  store.ingest(actor(INGESTOR,CELL,"m34:ingest"),key(),e);
  var r=store.requestExport(actor(INGESTOR,CELL,"m34:export_request"),key(),
   new ExportRequest(stream,"AUDIT_REVIEW","REGULATOR",1,1,Instant.now().plusSeconds(3600)));
  UUID id=UUID.fromString((String)body(r).get("id"));
  store.reviewExport(actor(REVIEWER,CELL,"m34:export_review"),key(),id,new Decision(1,true,"AUTHORIZED"));
  return id;
 }
 private int reads(UUID export){
  return admin.queryForObject("SELECT count(*) FROM medicuria_audit.audit_actions "+
   "WHERE aggregate_id=? AND action='MANIFEST_READ'",Integer.class,export);
 }
 @Test void manifestReadIsAuditedWithOutboxAndDeniedReadsLeaveNoEvidence(){
  UUID export=approvedExport();
  var reader=actor(REVIEWER,CELL,"m34:manifest_read");
  assertEquals(0,reads(export));
  store.manifest(reader,export);
  store.manifest(reader,export);
  assertEquals(2,reads(export));
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_audit.outbox "+
   "WHERE aggregate_id=? AND event_type='m34.export.MANIFEST_READ'",Integer.class,export));
  assertEquals(admin.queryForObject("SELECT count(*) FROM medicuria_audit.audit_actions",Integer.class),
   admin.queryForObject("SELECT count(*) FROM medicuria_audit.outbox",Integer.class));
  // no permission
  assertEquals("permission_denied",assertThrows(Problem.class,()->
   store.manifest(actor(REVIEWER,CELL,"m34:read"),export)).code());
  // cross-cell and cross-facility actors cannot see or audit-read it
  assertEquals("not_found",assertThrows(Problem.class,()->
   store.manifest(actor(REVIEWER,UUID.randomUUID(),"m34:manifest_read"),export)).code());
  assertEquals("not_found",assertThrows(Problem.class,()->
   store.manifest(new Actor(REVIEWER,CELL,UUID.randomUUID(),Set.of("m34:manifest_read")),export)).code());
  assertEquals(2,reads(export));
  // tampered chain: read is refused and records nothing
  admin.execute("ALTER TABLE medicuria_audit.evidence_events DISABLE TRIGGER evidence_events_immutable");
  try{admin.update("UPDATE medicuria_audit.evidence_events SET action='REWRITTEN'");}
  finally{admin.execute("ALTER TABLE medicuria_audit.evidence_events ENABLE TRIGGER evidence_events_immutable");}
  assertEquals("audit_chain_invalid",assertThrows(Problem.class,()->store.manifest(reader,export)).code());
  assertEquals(2,reads(export));
 }
}
