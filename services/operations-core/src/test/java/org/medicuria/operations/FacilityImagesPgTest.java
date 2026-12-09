package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.FacilityImages.*;
import org.medicuria.operations.domain.*;
import tools.jackson.databind.json.JsonMapper;

/** M29 print images on real PostgreSQL through the restricted runtime role (V501). Synthetic bytes only. */
final class FacilityImagesPgTest {
 private static final byte[] PNG={(byte)0x89,'P','N','G',13,10,26,10,0,0,0,13,'I','H','D','R',1,2,3};
 private static final byte[] JPEG={(byte)0xFF,(byte)0xD8,(byte)0xFF,(byte)0xE0,0,16,'J','F','I','F',0,1};
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),admin=UUID.randomUUID();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private final DataSource ds=new DriverManagerDataSource(String.valueOf(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL")),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private FacilityImages images(){
  JsonMapper json=JsonMapper.builder().build();
  return new FacilityImages(new OperationsStore(new JdbcTemplate(ds),json,new DataSourceTransactionManager(ds),"medicuria_operations_runtime"),new JdbcTemplate(ds),json);
 }
 private OperationWorkflow.Actor actor(UUID facility,String...p){return new OperationWorkflow.Actor(admin,cell,facility,Set.of(p));}
 private OperationWorkflow.Actor manager(){return actor(fac,"m29:settings_manage","m29:read");}
 private OperationWorkflow.Actor member(){return actor(fac);}
 private static String b64(byte[] b){return Base64.getEncoder().encodeToString(b);}
 private static void denied(String code,Runnable r){assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());}
 private Long admin(String sql,Object...a){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD"))).queryForObject(sql,Long.class,a);}

 @Test void uploadReplaceRemoveAreVersionedAuditedAndServedToMembers(){
  ready();var s=images();
  assertTrue(s.list(member()).stream().allMatch(m->m.version()==0&&m.mediaType()==null),"nothing shipped");
  denied("not_found",()->s.read(member(),"logo"));
  UUID first=UUID.randomUUID();
  var after=s.replace(manager(),"logo",new Upload(0L,first,"Board approved logo","image/png",b64(PNG)));
  var logo=after.stream().filter(m->m.kind().equals("logo")).findFirst().orElseThrow();
  assertEquals(1,logo.version());assertEquals("image/png",logo.mediaType());assertEquals(PNG.length,logo.byteSize());
  assertEquals(FacilityImages.sha256(PNG),logo.sha256());
  var image=s.read(member(),"logo");
  assertArrayEquals(PNG,image.content());assertEquals("image/png",image.mediaType());
  assertEquals(after,s.replace(manager(),"logo",new Upload(0L,first,"Board approved logo","image/png",b64(PNG))),"same command replays");
  denied("idempotency_collision",()->s.replace(manager(),"logo",new Upload(0L,first,"Other reason here","image/png",b64(PNG))));
  denied("stale_version",()->s.replace(manager(),"logo",new Upload(0L,UUID.randomUUID(),"Second logo try","image/jpeg",b64(JPEG))));
  denied("facility_profile_unchanged",()->s.replace(manager(),"logo",new Upload(1L,UUID.randomUUID(),"Same logo again","image/png",b64(PNG))));
  s.replace(manager(),"logo",new Upload(1L,UUID.randomUUID(),"Sharper logo scan","image/jpeg",b64(JPEG)));
  assertEquals("image/jpeg",s.read(member(),"logo").mediaType());
  var removed=s.remove(manager(),"logo",new Removal(2L,UUID.randomUUID(),"Logo withdrawn by the board"));
  assertEquals(3,removed.getFirst().version());assertNull(removed.getFirst().mediaType());
  denied("not_found",()->s.read(member(),"logo"));
  denied("facility_profile_unchanged",()->s.remove(manager(),"logo",new Removal(3L,UUID.randomUUID(),"Remove twice")));
  assertEquals(3L,admin("SELECT count(*) FROM medicuria_operations.facility_setting_history WHERE facility_id=? AND module_id='M29' AND setting_key='facility_image_logo'",fac));
  assertEquals(0L,admin("SELECT count(*) FROM medicuria_operations.facility_setting_history WHERE facility_id=? AND value::text LIKE '%iVBOR%'",fac),"history never holds the bytes");
 }
 @Test void onlyTheProfilePermissionChangesImagesAndFacilitiesAreIsolated(){
  ready();var s=images();
  denied("capability_denied",()->s.replace(actor(fac,"m29:read"),"seal",new Upload(0L,UUID.randomUUID(),"Seal from stores","image/png",b64(PNG))));
  s.replace(manager(),"watermark",new Upload(0L,UUID.randomUUID(),"Watermark for prints","image/png",b64(PNG)));
  denied("not_found",()->s.read(actor(UUID.randomUUID()),"watermark"));
  denied("invalid_setting_value",()->s.replace(manager(),"seal",new Upload(0L,UUID.randomUUID(),"SVG seal upload","image/png",b64("<svg></svg>....".getBytes()))));
 }
 @Test void bytesCannotBeDeletedOrRewrittenBehindTheService(){
  ready();images().replace(manager(),"seal",new Upload(0L,UUID.randomUUID(),"Official stamp","image/png",b64(PNG)));
  var runtime=new JdbcTemplate(ds);
  assertThrows(DataAccessException.class,()->runtime.update("DELETE FROM medicuria_operations.facility_images"),"the runtime role holds no DELETE");
  var owner=new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
  // even the owner cannot swap the bytes without advancing the version and matching the digest, nor delete them
  for(String sql:List.of("UPDATE medicuria_operations.facility_images SET content='\\x00'::bytea WHERE facility_id=?",
    "UPDATE medicuria_operations.facility_images SET version=version+1,content=content||'\\x00'::bytea,byte_size=byte_size+1 WHERE facility_id=?",
    "DELETE FROM medicuria_operations.facility_images WHERE facility_id=?"))
   assertThrows(DataAccessException.class,()->owner.update(sql,fac));
  assertEquals(1L,admin("SELECT count(*) FROM pg_class WHERE relname='facility_images' AND relrowsecurity AND relforcerowsecurity"));
 }
}
