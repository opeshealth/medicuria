package org.medicuria.specialty.install;

import java.lang.reflect.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.*;
import java.util.*;
import javax.sql.DataSource;
import static org.medicuria.specialty.install.TypedRecordLocalChecks.*;
import static org.medicuria.specialty.install.TypedClinicalLocalChecks.*;

/** Recording JDBC protocol fixture. Tests the actual adapter, not SQL execution. */
public final class JdbcTypedRecordLocalChecks {
 static <T>T proxy(Class<T> type,InvocationHandler h){return type.cast(Proxy.newProxyInstance(type.getClassLoader(),new Class<?>[]{type},h));}
 static Object unsupported(Method m){throw new AssertionError("Unexpected JDBC call: "+m.getName());}
 static void yes(boolean v){if(!v)throw new AssertionError();}
 static int passed;
 static void run(String label,Runnable r){try{r.run();passed++;System.out.println("PASS\t"+label);}catch(Throwable e){throw new AssertionError(label,e);}}
 static final class Fixture {
  final Gate gate=new Gate();boolean role=true,autoCommit=true,commitFail,closeFail,rollback,committed,closed,missingBinding,correctionAvailable=true;
  String insertFailure;int head;Map<String,Object> durable,inserted;List<String> calls=new ArrayList<>();List<String> locks=new ArrayList<>();
  ResultSet rows(List<Map<Object,Object>> v){int[] i={-1};return proxy(ResultSet.class,(p,m,a)->switch(m.getName()){
   case "next"->++i[0]<v.size();case "close"->null;
   case "getBoolean","getInt","getTimestamp","getObject","getString"->v.get(i[0]).get(a[0]);default->unsupported(m);
  });}
  PreparedStatement statement(String sql){calls.add(sql);Map<Integer,Object> p=new HashMap<>();return proxy(PreparedStatement.class,(self,m,a)->switch(m.getName()){
   case "setString","setObject"->{p.put((Integer)a[0],a[1]);yield null;}
   case "close"->null;
   case "execute"->{if(sql.contains("set_config")){yes(WHO.scope().cell().toString().equals(p.get(1))&&WHO.scope().facility().toString().equals(p.get(2)));}if(sql.contains("pg_advisory_xact_lock"))locks.add((String)p.get(1));yield true;}
   case "executeQuery"->{
    if(sql.startsWith("SELECT id,cell_id")){yes(WHO.scope().cell().equals(p.get(1))&&WHO.scope().facility().equals(p.get(2))&&WHO.id().equals(p.get(3)));yes(!sql.contains("request_utf8"));yield durable!=null&&Objects.equals(durable.get("command_id"),p.get(4))?rows(List.of(new HashMap<>(durable))):rows(List.of());}
    if(sql.startsWith("SELECT b.id")){yes(p.get(3).equals(EPISODE));if(missingBinding)yield rows(List.of());Map<Object,Object> b=new HashMap<>();b.put("id",BIND);b.put("episode_id",EPISODE);b.put("patient_ref",PATIENT);b.put("package_code",compiled.code());b.put("definition_revision",compiled.revision());b.put("definition_sha256",compiled.digest());b.put("installation_id",INSTALL);b.put("activation_ref",ACTIVATION);b.put("package_id",compiled.packageId());b.put("definition_utf8",new String(definition,StandardCharsets.UTF_8));b.put("status","TREATMENT_FOLLOWUP");yield rows(List.of(b));}
    if(sql.startsWith("SELECT coalesce(max(content_revision)")){yes(p.get(3).equals(BIND));yield rows(List.of(Map.of(1,head)));}
    if(sql.startsWith("SELECT EXISTS")){yes(p.get(3).equals(BIND));yield rows(List.of(Map.of(1,correctionAvailable)));}
    if(sql.startsWith("INSERT INTO medicuria_specialty.typed_clinical_records")){
     if(insertFailure!=null)throw new SQLException("synthetic failure",insertFailure);
     String[] cols=sql.substring(sql.indexOf('(')+1,sql.indexOf(')')).split(",");yes(cols.length==20&&p.size()==20&&!sql.contains("RETURNING *"));
     inserted=new LinkedHashMap<>();for(int i=0;i<cols.length;i++){yes(p.containsKey(i+1));inserted.put(cols[i],p.get(i+1));}inserted.put("recorded_at",Timestamp.from(NOW));
     yes(inserted.get("actor_id").equals(WHO.id())&&inserted.get("episode_id").equals(EPISODE)&&inserted.get("binding_id").equals(BIND)&&inserted.get("patient_ref").equals(PATIENT));
     yes(PackageInstaller.sha(((String)inserted.get("request_utf8")).getBytes(StandardCharsets.UTF_8)).equals(inserted.get("request_sha256")));
     yes(inserted.get("authority_checked_at").equals(Timestamp.from(NOW))&&inserted.get("authority_valid_until").equals(Timestamp.from(NOW.plusSeconds(20))));
     yield rows(List.of(new HashMap<>(inserted)));
    }
    throw new AssertionError(sql);
   }default->unsupported(m);
  });}
  DataSource ds(){return proxy(DataSource.class,(p,m,a)->{
   if(!m.getName().equals("getConnection"))return unsupported(m);
   return proxy(Connection.class,(self,n,b)->switch(n.getName()){
    case "getAutoCommit"->autoCommit;
    case "setTransactionIsolation"->{yes((Integer)b[0]==Connection.TRANSACTION_READ_COMMITTED);yield null;}
    case "setAutoCommit"->{yes(Boolean.FALSE.equals(b[0]));yield null;}
    case "createStatement"->proxy(Statement.class,(x,y,z)->switch(y.getName()){
     case "executeQuery"->{calls.add((String)z[0]);yes(((String)z[0]).contains("session_user='medicuria_specialty_typed_writer'"));yield rows(List.of(Map.of(1,role)));}case "close"->null;default->unsupported(y);});
    case "prepareStatement"->statement((String)b[0]);
    case "commit"->{yes(gate.active);if(commitFail)throw new SQLException("synthetic lost reply","08006");committed=true;if(inserted!=null){durable=new HashMap<>(inserted);head=(Integer)durable.get("content_revision");inserted=null;}yield null;}
    case "rollback"->{rollback=true;inserted=null;yield null;}
    case "close"->{closed=true;if(closeFail)throw new SQLException("synthetic close failure","08006");yield null;}
    default->unsupported(n);
   });
  });}
  TypedRecordService service(){return new TypedRecordService(new JdbcTypedRecordStore(ds()),gate,inventory,CLOCK);}
 }
 public static void main(String[] args)throws Exception{
  init(Path.of(args[0]));
  run("jdbc_exact_scope_locks_twenty_bindings_and_commit",()->{Fixture f=new Fixture();var o=f.service().submit(WHO,bytes(request("ASSESSMENT",0)));yes(o.receipt().revision()==1&&f.committed&&f.closed&&!f.rollback&&f.gate.closed==1);yes(f.locks.size()==2&&f.locks.get(0).startsWith("m17typed-command|")&&f.locks.get(1).equals(String.join("|","m17typed-stream",CELL.toString(),FAC.toString(),EPISODE.toString(),"ASSESSMENT")));});
  run("jdbc_replay_never_inserts",()->{Fixture f=new Fixture();var s=f.service();byte[] r=bytes(request("ASSESSMENT",0));var first=s.submit(WHO,r);int prev=f.calls.size();var replay=s.submit(WHO,r);yes(replay.replay()&&first.receipt().equals(replay.receipt()));yes(f.calls.subList(prev,f.calls.size()).stream().noneMatch(x->x.startsWith("INSERT")));});
  run("jdbc_lookup_returns_metadata_only",()->{Fixture f=new Fixture();var s=f.service();var a=s.submit(WHO,bytes(request("ASSESSMENT",0)));int prev=f.calls.size();yes(s.lookup(WHO,EPISODE,a.receipt().command()).isPresent());yes(f.calls.subList(prev,f.calls.size()).stream().noneMatch(x->x.contains("request_utf8")||x.startsWith("INSERT")));});
  run("jdbc_reject_role_before_scope",()->{Fixture f=new Fixture();f.role=false;TypedRecordLocalChecks.refused("typed_db_role_denied",()->f.service().submit(WHO,bytes(request("ASSESSMENT",0))));yes(f.rollback&&f.calls.size()==1&&f.gate.closed==1);});
  run("jdbc_reject_dirty_connection",()->{Fixture f=new Fixture();f.autoCommit=false;TypedRecordLocalChecks.refused("typed_idle_connection_required",()->f.service().submit(WHO,bytes(request("ASSESSMENT",0))));yes(f.calls.isEmpty()&&f.closed);});
  run("jdbc_absent_binding_refused",()->{Fixture f=new Fixture();f.missingBinding=true;TypedRecordLocalChecks.refused("typed_episode_binding_denied",()->f.service().submit(WHO,bytes(request("ASSESSMENT",0))));yes(f.rollback&&!f.committed);});
  run("jdbc_correction_target_refused",()->{Fixture f=new Fixture();f.head=1;f.correctionAvailable=false;TypedRecordLocalChecks.refused("typed_correction_target_denied",()->f.service().submit(WHO,bytes(correct("ASSESSMENT",1,OTHER))));yes(f.rollback&&!f.committed);});
  for(String[] c:new String[][]{{"23505","typed_integrity_conflict"},{"23514","typed_integrity_conflict"},{"23503","typed_integrity_conflict"},{"42501","typed_db_permission_denied"},{"55000","typed_write_fenced_or_unavailable"},{"55P03","typed_conflict_retry_same_command"},{"40001","typed_conflict_retry_same_command"},{"08006","typed_database_unavailable"}})run("jdbc_insert_error_"+c[0],()->{Fixture f=new Fixture();f.insertFailure=c[0];TypedRecordLocalChecks.refused(c[1],()->f.service().submit(WHO,bytes(request("ASSESSMENT",0))));yes(f.rollback&&!f.committed&&f.closed);});
  run("jdbc_unknown_commit",()->{Fixture f=new Fixture();f.commitFail=true;TypedRecordLocalChecks.refused("typed_outcome_unknown",()->f.service().submit(WHO,bytes(request("ASSESSMENT",0))));yes(f.rollback&&!f.committed&&f.closed);});
  run("jdbc_unknown_close_after_commit",()->{Fixture f=new Fixture();f.closeFail=true;TypedRecordLocalChecks.refused("typed_outcome_unknown",()->f.service().submit(WHO,bytes(request("ASSESSMENT",0))));yes(f.committed&&f.durable!=null&&f.gate.closed==1);});
  System.out.println("TOTAL\t"+passed);
 }
}
