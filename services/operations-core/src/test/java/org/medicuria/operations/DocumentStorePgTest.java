package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.medicuria.operations.domain.*;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/**
 * V1140 document store on real PostgreSQL through the restricted runtime role: add-only rows, FORCE RLS between facilities, the size and
 * type limits checked by Java and by the database, a retry with the same command id makes no duplicate, a retraction with no file, and
 * audit and outbox rows in the same transaction. Files go to a temporary folder standing in for the backup drive. Synthetic values only.
 */
final class DocumentStorePgTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),other=UUID.randomUUID(),nurse=UUID.randomUUID();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private final DataSource ds=new DriverManagerDataSource(String.valueOf(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL")),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 @TempDir Path backup;
 private DocumentStore store(){return new DocumentStore(new JdbcTemplate(ds),new DataSourceTransactionManager(ds),JsonMapper.builder().build(),
  new DocumentFiles(backup.toString()),"medicuria_operations_runtime");}
 private OperationWorkflow.Actor as(UUID facility,String...p){return new OperationWorkflow.Actor(nurse,cell,facility,Set.of(p));}
 private static void denied(String code,Runnable r){assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());}
 private JdbcTemplate admin(){
  var one=new SingleConnectionDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),
   System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD"),true);
  var j=new JdbcTemplate(one);
  j.queryForObject("SELECT set_config('medicuria.cell',?,false)||set_config('medicuria.facility',?,false)",String.class,cell.toString(),fac.toString());
  return j;
 }
 private static DocumentStore.NewDocument file(UUID cmd,String subject,String type,byte[] b){
  return new DocumentStore.NewDocument(cmd,"incident",subject,"photo.jpg",type,Base64.getEncoder().encodeToString(b),null,null,null);
 }
 private final byte[] photo="\u00ff\u00d8\u00ff synthetic jpeg bytes".getBytes(StandardCharsets.ISO_8859_1);

 @Test void storesOnceWritesAuditAndOutboxAndServesTheSameBytes(){
  ready();UUID cmd=UUID.randomUUID();var a=as(fac,"documents:attach","documents:read","documents:kind_incident");
  var v=store().store(a,file(cmd,"INC-1","image/jpeg",photo));
  assertFalse(v.replayed());
  assertTrue(store().store(a,file(cmd,"INC-1","image/jpeg",photo)).replayed(),"a retry after a lost reply makes no duplicate");
  denied("idempotency_collision",()->store().store(a,file(cmd,"INC-2","image/jpeg",photo)));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.stored_documents WHERE document_id=?",Long.class,v.documentId()));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.stored_document_audit WHERE document_id=? AND action='DOCUMENT_STORED'",Long.class,v.documentId()));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.stored_document_outbox WHERE subject_id=?",Long.class,v.documentId()));
  assertArrayEquals(photo,store().file(a,v.documentId()).content());
  assertEquals(1,store().list(a,"incident","INC-1").documents().size());
 }

 @Test void theWrongPermissionOrFacilitySeesNothing(){
  ready();var v=store().store(as(fac,"documents:attach","documents:kind_incident"),file(UUID.randomUUID(),"INC-3","image/jpeg",photo));
  denied("capability_denied",()->store().file(as(fac),v.documentId()));
  denied("not_found",()->store().file(as(other,"documents:read","documents:kind_incident"),v.documentId()));
  assertTrue(store().list(as(other,"documents:read","documents:kind_incident"),"incident","INC-3").documents().isEmpty(),"row-level security hides another facility's rows");
 }

 @Test void aJobLimitedToSomeKindsReadsAndStoresOnlyThose(){
  assertFalse(DocumentStore.mayUse(Set.of("documents:read"),"incident"),"no kind named: no file");
  assertTrue(DocumentStore.mayUse(Set.of("documents:kind_ward_record"),"ward-record"));
  assertFalse(DocumentStore.mayUse(Set.of("documents:kind_ward_record"),"incident"));
  ready();var v=store().store(as(fac,"documents:attach","documents:kind_incident"),file(UUID.randomUUID(),"INC-9","image/jpeg",photo));
  var imaging=as(fac,"documents:read","documents:attach","documents:kind_imaging_study");
  denied("not_found",()->store().file(imaging,v.documentId()));
  denied("capability_denied",()->store().list(imaging,"incident","INC-9"));
  denied("capability_denied",()->store().store(imaging,file(UUID.randomUUID(),"INC-9","image/jpeg",photo)));
  assertArrayEquals(photo,store().file(as(fac,"documents:read","documents:kind_incident"),v.documentId()).content());
 }

 @Test void sizeAndTypeLimitsAreRefusedByJavaAndByTheDatabase(){
  ready();
  denied("document_type_refused",()->store().store(as(fac,"documents:attach","documents:kind_incident"),file(UUID.randomUUID(),"INC-4","application/x-msdownload",photo)));
  denied("document_type_refused",()->store().store(as(fac,"documents:attach","documents:kind_incident"),file(UUID.randomUUID(),"INC-4","image/jpeg","<html>not a photo".getBytes(StandardCharsets.UTF_8))));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M31','document_store_max_bytes','1024'::jsonb,?)",
   cell,fac,UUID.randomUUID());
  denied("document_too_large",()->store().store(as(fac,"documents:attach","documents:kind_incident"),file(UUID.randomUUID(),"INC-4","image/jpeg",new byte[2048])));
  // The database refuses a row whose size is above, or whose type is outside, the values stamped on it.
  assertThrows(DataAccessException.class,()->admin().update("INSERT INTO medicuria_operations.stored_documents(document_id,cell_id,facility_id,owner_module,subject_ref,"+
   "file_name,media_type,size_bytes,max_bytes_setting,media_types_setting,sha256,uploaded_by,command_id,request_hash) VALUES(?,?,?,'incident','INC-4','a.jpg','image/jpeg',2048,1024,"+
   "'{image/jpeg}',?,?,?,?)",UUID.randomUUID(),cell,fac,"a".repeat(64),nurse,UUID.randomUUID(),"b".repeat(64)));
  assertThrows(DataAccessException.class,()->admin().update("INSERT INTO medicuria_operations.stored_documents(document_id,cell_id,facility_id,owner_module,subject_ref,"+
   "file_name,media_type,size_bytes,max_bytes_setting,media_types_setting,sha256,uploaded_by,command_id,request_hash) VALUES(?,?,?,'incident','INC-4','a.exe','application/x-msdownload',10,1024,"+
   "'{image/jpeg}',?,?,?,?)",UUID.randomUUID(),cell,fac,"a".repeat(64),nurse,UUID.randomUUID(),"b".repeat(64)));
 }

 /** V1392: opening a file leaves one line that names the reader, and the patient where one is known. A refused opening leaves none. */
 @Test void openingAFileLeavesALineWithTheReaderAndThePatient(){
  ready();var a=as(fac,"documents:attach","documents:read","documents:kind_incident");UUID patient=UUID.randomUUID();
  var v=store().store(a,file(UUID.randomUUID(),"INC-7","image/jpeg",photo));
  String mine="SELECT count(*) FROM medicuria_operations.stored_document_reads WHERE document_id=? AND actor_id=?";
  denied("not_found",()->store().file(as(fac,"documents:read","documents:kind_imaging_study"),v.documentId()));
  store().list(a,"incident","INC-7");
  assertEquals(0L,admin().queryForObject(mine,Long.class,v.documentId(),nurse),"a refusal and the list open nothing");
  store().file(a,v.documentId());
  assertEquals(1L,admin().queryForObject(mine+" AND patient_ref IS NULL AND owner_module='incident'",Long.class,v.documentId(),nurse));
  var knows=store();knows.patients((c,f,owner,subject)->"INC-7".equals(subject)?Optional.of(patient):Optional.empty());
  knows.file(a,v.documentId());
  assertEquals(1L,admin().queryForObject(mine+" AND patient_ref=?",Long.class,v.documentId(),nurse,patient));
  assertThrows(DataAccessException.class,()->admin().update("DELETE FROM medicuria_operations.stored_document_reads WHERE document_id=?",v.documentId()));
  assertThrows(DataAccessException.class,()->admin().update("UPDATE medicuria_operations.stored_document_reads SET patient_ref=NULL WHERE document_id=?",v.documentId()));
 }

 @Test void rowsAreNeverChangedOrDeletedAndARetractionNeedsNoFile(){
  ready();var a=as(fac,"documents:attach","documents:read","documents:kind_incident");
  var v=store().store(a,file(UUID.randomUUID(),"INC-5","image/jpeg",photo));
  assertThrows(DataAccessException.class,()->admin().update("UPDATE medicuria_operations.stored_documents SET file_name='x.jpg' WHERE document_id=?",v.documentId()));
  assertThrows(DataAccessException.class,()->admin().update("DELETE FROM medicuria_operations.stored_documents WHERE document_id=?",v.documentId()));
  denied("reason_required",()->store().store(a,new DocumentStore.NewDocument(UUID.randomUUID(),"incident","INC-5",null,null,null,null,v.documentId(),"no")));
  var r=store().store(a,new DocumentStore.NewDocument(UUID.randomUUID(),"incident","INC-5",null,null,null,null,v.documentId(),"Wrong patient's photo"));
  assertNull(r.fileName());assertNull(r.sha256());
  assertTrue(store().list(a,"incident","INC-5").documents().stream().anyMatch(d->d.documentId().equals(v.documentId())&&d.retracted()));
  assertArrayEquals(photo,store().file(a,v.documentId()).content(),"the retracted file is kept");
  denied("not_found",()->store().file(a,r.documentId()));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.stored_document_audit WHERE document_id=? AND action='DOCUMENT_RETRACTED'",Long.class,r.documentId()));
 }
}
