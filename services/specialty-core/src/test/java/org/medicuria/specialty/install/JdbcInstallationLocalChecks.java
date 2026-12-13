package org.medicuria.specialty.install;

import java.lang.reflect.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import javax.sql.DataSource;
import static org.medicuria.specialty.install.PackageInstaller.*;
import static org.medicuria.specialty.install.PackageInstallerLocalChecks.*;

/** Exercises the actual JDBC adapter with a protocol-recording DataSource double.
 * This verifies bindings, transaction ordering and error mapping, NOT PostgreSQL execution. */
public final class JdbcInstallationLocalChecks {
 @SuppressWarnings("unchecked") static <T>T proxy(Class<T> type,InvocationHandler h){return (T)Proxy.newProxyInstance(type.getClassLoader(),new Class<?>[]{type},h);}
 static Object unsupported(Method m){throw new AssertionError("unexpected JDBC method "+m.getName());}
 static final class Fixture {
  boolean role=true,autoCommit=true,commitFail=false,closeFail=false,rollbackCalled=false,committed=false,closed=false,insertFail=false;
  String insertState="23514";boolean legacyPresent=false;String legacyDigest=InstallCatalog.LEGACY.get("CARDIOLOGY");
  Map<String,Object> receipt;Map<String,Object> inserted;List<String> calls=new ArrayList<>();
  ResultSet rows(List<Map<Object,Object>> values){int[] row={-1};return proxy(ResultSet.class,(p,m,args)->switch(m.getName()){
   case "next" -> ++row[0]<values.size();case "close"->null;
   case "getBoolean","getString","getInt","getTimestamp","getObject" -> values.get(row[0]).get(args[0]);default->unsupported(m);
  });}
  PreparedStatement statement(String sql){calls.add(sql);Map<Integer,Object> bound=new HashMap<>();return proxy(PreparedStatement.class,(p,m,args)->switch(m.getName()){
   case "setString","setObject","setBytes"->{bound.put((Integer)args[0],args[1]);yield null;}
   case "close"->null;
   case "execute"->{if(sql.contains("set_config")){check(bound.get(1).equals(ACTOR.scope().cell().toString())&&bound.get(2).equals(ACTOR.scope().facility().toString()));}yield true;}
   case "executeQuery"->{
    if(sql.startsWith("SELECT id,cell_id")){check(bound.get(1).equals(ACTOR.scope().cell())&&bound.get(2).equals(ACTOR.scope().facility())&&bound.get(3).equals(ACTOR.id()));yield receipt==null?rows(List.of()):rows(List.of(new HashMap<>(receipt)));}
    if(sql.startsWith("SELECT definition_revision,definition_sha256")){yield rows(List.of());}
    if(sql.startsWith("SELECT definition_revision,manifest_sha256")){yield legacyPresent?rows(List.of(Map.of(1,1,2,legacyDigest))):rows(List.of());}
    if(sql.startsWith("INSERT INTO ")){
     if(insertFail)throw new SQLException("synthetic SQL failure",insertState);
     int start=sql.indexOf('(')+1,end=sql.indexOf(')');String[] cols=sql.substring(start,end).split(",");check(cols.length==33&&bound.size()==33);
     inserted=new LinkedHashMap<>();for(int i=0;i<cols.length;i++){check(bound.containsKey(i+1));inserted.put(cols[i],bound.get(i+1));}
     inserted.put("installed_at",Timestamp.from(NOW));check(inserted.get("cell_id").equals(ACTOR.scope().cell())&&inserted.get("facility_id").equals(ACTOR.scope().facility())&&inserted.get("actor_id").equals(ACTOR.id()));
     check(inserted.get("release_manifest") instanceof byte[]&&inserted.get("release_signature") instanceof byte[]);
     check(sha(((String)inserted.get("definition_utf8")).getBytes(java.nio.charset.StandardCharsets.UTF_8)).equals(inserted.get("definition_sha256")));
     check(inserted.get("authority_checked_at").equals(Timestamp.from(NOW))&&inserted.get("earliest_evidence_at").equals(Timestamp.from(NOW))&&inserted.get("grant_expires_at").equals(Timestamp.from(ACTOR.grantExpires())));
     yield rows(List.of(new HashMap<>(inserted)));
    }
    throw new AssertionError(sql);
   }
   default -> unsupported(m);
  });}
  DataSource source(){return proxy(DataSource.class,(p,m,a)->{
   if(!m.getName().equals("getConnection"))return unsupported(m);
   return proxy(Connection.class,(q,n,args)->switch(n.getName()){
    case "getAutoCommit"->autoCommit;case "setTransactionIsolation"->{check((int)args[0]==Connection.TRANSACTION_READ_COMMITTED);yield null;}
    case "setAutoCommit"->{check(Boolean.FALSE.equals(args[0]));yield null;}
    case "createStatement"->proxy(Statement.class,(x,y,z)->switch(y.getName()){
      case "executeQuery"->{calls.add((String)z[0]);yield rows(List.of(Map.of(1,role)));}case "close"->null;default->unsupported(y);});
    case "prepareStatement"->statement((String)args[0]);
    case "commit"->{if(commitFail)throw new SQLException("lost commit reply","08006");committed=true;if(inserted!=null)receipt=Map.copyOf(inserted);yield null;}
    case "rollback"->{rollbackCalled=true;inserted=null;yield null;}
    case "close"->{closed=true;if(closeFail)throw new SQLException("lost close reply","08006");yield null;}
    default->unsupported(n);
   });
  });}
  PackageInstaller service(){return new PackageInstaller(new JdbcInstallationStore(source()),PackageInstallerLocalChecks::evidence,CLOCK,PackageInstallerLocalChecks::reviewSource);}
 }
 public static void main(String[] args){
  test("jdbc_scope_and_all_33_parameter_bindings",()->{var f=new Fixture();var r=initial();var o=f.service().install(ACTOR,r);check(o.receipt().requestDigest().equals(fingerprint(ACTOR,r))&&f.committed&&f.closed&&!f.rollbackCalled);check(f.calls.get(2).startsWith("SELECT pg_advisory_xact_lock"));check(f.calls.get(4).startsWith("SELECT pg_advisory_xact_lock"));});
  test("jdbc_replay_no_insert",()->{var f=new Fixture();var r=initial();var first=f.service().install(ACTOR,r);int size=f.calls.size();f.inserted=null;var next=f.service().install(ACTOR,r);check(next.replay()&&first.receipt().equals(next.receipt())&&f.calls.subList(size,f.calls.size()).stream().noneMatch(s->s.startsWith("INSERT")));});
  test("jdbc_role_refused_before_scope",()->{var f=new Fixture();f.role=false;refused("installer_db_role_denied",()->f.service().install(ACTOR,initial()));check(f.rollbackCalled&&!f.committed&&f.calls.size()==1);});
  test("jdbc_nonidle_connection_refused",()->{var f=new Fixture();f.autoCommit=false;refused("dedicated_idle_connection_required",()->f.service().install(ACTOR,initial()));check(f.calls.isEmpty()&&f.closed);});
  test("jdbc_missing_legacy_refused",()->{var f=new Fixture();refused("legacy_definition_missing",()->f.service().install(ACTOR,synthetic("M17-P03","CARDIOLOGY",2,InstallCatalog.LEGACY.get("CARDIOLOGY"))));check(f.rollbackCalled&&!f.committed);});
  test("jdbc_wrong_legacy_refused",()->{var f=new Fixture();f.legacyPresent=true;f.legacyDigest="0".repeat(64);refused("legacy_definition_changed",()->f.service().install(ACTOR,synthetic("M17-P03","CARDIOLOGY",2,InstallCatalog.LEGACY.get("CARDIOLOGY"))));check(f.rollbackCalled&&!f.committed);});
  test("jdbc_exact_legacy_head",()->{var f=new Fixture();f.legacyPresent=true;check(f.service().install(ACTOR,synthetic("M17-P03","CARDIOLOGY",2,f.legacyDigest)).receipt().revision()==2);});
  for(String[] c:new String[][]{{"23514","install_integrity_conflict"},{"23505","install_integrity_conflict"},{"42501","installer_db_permission_denied"},{"55000","install_write_fenced_or_unavailable"},{"55P03","installation_conflict_retry_same_command"},{"08006","installation_database_unavailable"}})test("jdbc_insert_error_"+c[0],()->{var f=new Fixture();f.insertFail=true;f.insertState=c[0];refused(c[1],()->f.service().install(ACTOR,initial()));check(f.rollbackCalled&&!f.committed&&f.closed);});
  test("jdbc_unknown_commit",()->{var f=new Fixture();f.commitFail=true;refused("install_outcome_unknown",()->f.service().install(ACTOR,initial()));check(f.rollbackCalled&&!f.committed);});
  test("jdbc_unknown_close_after_commit",()->{var f=new Fixture();f.closeFail=true;refused("install_outcome_unknown",()->f.service().install(ACTOR,initial()));check(f.committed);});
  System.out.println("TOTAL\t"+passed);
 }
}
