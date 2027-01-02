package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.hr.StaffPhotoService.*;
import org.medicuria.hr.StaffService.*;
import org.medicuria.hr.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * The photo of a member of staff (V1590) on real PostgreSQL: restricted runtime role, forced row security. Opt-in: MEDICURIA_HR_PG_TEST=1.
 * Every person here is a SYNTHETIC fixture.
 */
class StaffPhotoPgIntegrationTest {
 static final String RUNTIME="medicuria_hr_runtime",RUNTIME_PASSWORD="m24-ci-only";
 JdbcTemplate admin;Db db;StaffPhotoService photos;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 Actor nurse,officer,reader;UUID dept,pos,nurseFile,officerFile;int made;

 @BeforeEach void setUp()throws Exception{
  assumeTrue("1".equals(System.getenv("MEDICURIA_HR_PG_TEST")),"set MEDICURIA_HR_PG_TEST=1 with disposable PostgreSQL");
  String url=System.getenv("MEDICURIA_HR_TEST_JDBC_URL"),adminUrl=System.getenv().getOrDefault("MEDICURIA_HR_TEST_ADMIN_JDBC_URL",url);
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,System.getenv("MEDICURIA_HR_TEST_ADMIN_USER"),System.getenv("MEDICURIA_HR_TEST_ADMIN_PASSWORD"));admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_hr_runtime') THEN CREATE ROLE medicuria_hr_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+RUNTIME_PASSWORD+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_hr CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(x->x.toString().endsWith(".sql")).sorted(Comparator.comparingLong((Path q)->Long.parseLong(q.getFileName().toString().replaceAll("^V([0-9]+)__.*$","$1")))).toList())s.execute(Files.readString(f));
  }
  DriverManagerDataSource rds=new DriverManagerDataSource(url,RUNTIME,RUNTIME_PASSWORD);
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),Clock.systemUTC(),RUNTIME,"UTC");
  photos=new StaffPhotoService(db);var staff=new StaffService(db);
  nurse=a(Perm.SELF_PROFILE,Perm.STAFF_READ);officer=a(Perm.SELF_PROFILE,Perm.STAFF_MANAGE,Perm.STAFF_READ);reader=a(Perm.STAFF_READ);
  dept=id(staff.createDepartment(officer,k(),new DeptRequest("WARD1","Ward 1")).body());
  pos=id(staff.createPosition(officer,k(),new PositionRequest("NURSE","Nurse",dept)).body());
  nurseFile=person(nurse.id());officerFile=person(officer.id());
 }
 Actor a(String...p){return new Actor(UUID.randomUUID(),cell,facility,Set.of(p));}
 UUID person(UUID userRef){
  UUID s=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_hr.staff(id,cell_id,facility_id,user_ref,staff_number,given_name,family_name,status,classification,department_id,position_id,hire_date,last_effective_date,version,created_by,staff_id) VALUES (?,?,?,?,?,'Synthetic','Mistake','ONBOARDING','STANDARD',?,?,?,?,1,?,?)",
   s,cell,facility,userRef,"T-"+s.toString().substring(0,8).toUpperCase(),dept,pos,java.sql.Date.valueOf("2026-12-01"),java.sql.Date.valueOf("2026-12-01"),officer.id(),"STF-90000"+(++made)+"-0");
  return s;
 }
 static UUID k(){return UUID.randomUUID();}
 static UUID id(Object body){return (UUID)((Map<?,?>)body).get("id");}
 static void refused(String code,org.junit.jupiter.api.function.Executable e){assertEquals(code,assertThrows(Violation.class,e).code());}
 static NewPhoto photo()throws Exception{return new NewPhoto(Base64.getEncoder().encodeToString(StaffPictureTest.file(StaffPictureTest.halves(300,400),"jpeg")));}
 void setting(String key,String json){admin.update("INSERT INTO medicuria_hr.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES (?,?,?,?::jsonb,?)",cell,facility,key,json,k());}
 int count(String where){return admin.queryForObject("SELECT count(*)::int FROM medicuria_hr.staff_photos WHERE "+where,Integer.class);}

 @Test void ownPhotoIsShownAtOnceReplacedOnceAndErasedWhenRemoved()throws Exception{
  UUID key=k();var first=photo();
  assertEquals(201,photos.saveMine(nurse,key,first).status());
  photos.saveMine(nurse,key,first);   // the same request again makes no second photo
  assertEquals(1,count("true"));
  assertNotNull(photos.of(reader,nurseFile).get("photo"));
  assertTrue(photos.small(reader,List.of(nurseFile,officerFile)).toString().contains(nurseFile.toString()));
  photos.save(officer,k(),nurseFile,photo());
  assertEquals(1,count("status='CURRENT'"));assertEquals(1,count("status='REPLACED' AND content IS NULL AND thumbnail IS NULL"));
  photos.removeMine(nurse,k());
  assertNull(photos.mine(nurse).get("photo"));assertEquals(0,count("content IS NOT NULL"));
  refused("not_found",()->photos.removeMine(nurse,k()));
  assertEquals(3,admin.queryForObject("SELECT count(*)::int FROM medicuria_hr.audit_events WHERE aggregate_type='STAFFPHOTO'",Integer.class));
 }
 @Test void onlyWhomTheHospitalNamesChangesAPhoto()throws Exception{
  refused("permission_denied",()->photos.save(reader,k(),nurseFile,photo()));
  refused("permission_denied",()->photos.save(nurse,k(),officerFile,photo()));
  setting("staff_photo_changed_by","\"HR\"");
  refused("permission_denied",()->photos.saveMine(nurse,k(),photo()));
  assertEquals(false,photos.mine(nurse).get("mayChange"));
  assertEquals(201,photos.save(officer,k(),nurseFile,photo()).status());
  // An officer's own file is the person's side, not the one of Human Resources.
  refused("permission_denied",()->photos.save(officer,k(),officerFile,photo()));
  // The database holds the same rule.
  assertThrows(DataAccessException.class,()->db.scoped(nurse,()->db.jdbc.update("INSERT INTO medicuria_hr.staff_photos(id,cell_id,facility_id,staff_id,status,content,thumbnail,width,height,received_bytes,max_bytes_setting,self_uploaded,confirmation_required,uploaded_by) "+
   "VALUES(gen_random_uuid(),?,?,?,'CURRENT','x','x',1,1,1,5242880,true,false,?)",cell,facility,nurseFile,nurse.id())));
 }
 @Test void aPhotoWaitsWhereTheHospitalAsksAndNobodyConfirmsTheirOwn()throws Exception{
  photos.save(officer,k(),nurseFile,photo());
  setting("staff_photo_needs_confirmation","1");
  UUID id=id(photos.saveMine(nurse,k(),photo()).body());
  assertNotNull(photos.of(reader,nurseFile).get("photo"));assertNull(photos.of(reader,nurseFile).get("waiting"));
  assertNotNull(photos.of(officer,nurseFile).get("waiting"));
  assertTrue(photos.waiting(officer).toString().contains(nurseFile.toString()));
  refused("permission_denied",()->photos.decide(nurse,k(),nurseFile,new PhotoDecision(id,1,true,null)));
  refused("reason_required",()->photos.decide(officer,k(),nurseFile,new PhotoDecision(id,1,false," ")));
  photos.decide(officer,k(),nurseFile,new PhotoDecision(id,1,true,null));
  assertEquals(1,count("status='CURRENT' AND self_uploaded"));
  refused("stale_version",()->photos.decide(officer,k(),nurseFile,new PhotoDecision(id,1,true,null)));
  UUID own=id(photos.saveMine(officer,k(),photo()).body());
  refused("decider_is_subject",()->photos.decide(officer,k(),officerFile,new PhotoDecision(own,1,true,null)));
  assertFalse(photos.waiting(officer).toString().contains(officerFile.toString()));
  assertThrows(DataAccessException.class,()->db.scoped(officer,()->db.jdbc.update("UPDATE medicuria_hr.staff_photos SET status='CURRENT',decided_by=?,decided_at=now(),version=2 WHERE id=?",officer.id(),own)));
 }
 @Test void aFileAboveTheLimitIsRefusedAndNothingIsEverDeleted()throws Exception{
  setting("staff_photo_max_bytes","102400");
  refused("photo_too_large",()->photos.saveMine(nurse,k(),new NewPhoto(Base64.getEncoder().encodeToString(new byte[102401]))));
  photos.saveMine(nurse,k(),photo());
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.staff_photos"));
  Actor elsewhere=new Actor(k(),cell,k(),Set.of(Perm.STAFF_READ));
  refused("not_found",()->photos.of(elsewhere,nurseFile));
 }
}
