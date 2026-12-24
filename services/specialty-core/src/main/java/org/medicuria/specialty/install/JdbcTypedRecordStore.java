package org.medicuria.specialty.install;

import javax.sql.DataSource;
import java.sql.*;
import java.util.*;
import static org.medicuria.specialty.install.PackageInstaller.*;
import static org.medicuria.specialty.install.TypedRecordService.*;

/** Candidate adapter for a separately commissioned restricted DB role in the existing
 * specialty-core service. Never exposes JDBC or RLS context to a browser. No grants here. */
public final class JdbcTypedRecordStore implements TypedRecordService.Store {
 private static final String ROLE="medicuria_specialty_typed_writer", TABLE="medicuria_specialty.typed_clinical_records";
 private static final String META="id,cell_id,facility_id,actor_id,command_id,binding_id,episode_id,patient_ref,stage,content_revision,definition_sha256,request_sha256,recorded_at";
 private final DataSource source;
 public JdbcTypedRecordStore(DataSource source){this.source=Objects.requireNonNull(source);}
 /**
  * Runs one record step in its own transaction, as the restricted role and with short time limits. If the end of the transaction cannot be confirmed the
  * outcome is "unknown", never a success: the caller repeats the same command.
  */
 @Override public <T>T inScope(Actor actor,TypedRecordService.TxWork<T> work){
  boolean committed=false;
  try(Connection c=source.getConnection()){
   if(!c.getAutoCommit())throw reject("typed_idle_connection_required");
   c.setTransactionIsolation(Connection.TRANSACTION_READ_COMMITTED);c.setAutoCommit(false);
   try{
    try(var s=c.createStatement();var r=s.executeQuery("SELECT current_user='"+ROLE+"' AND session_user='"+ROLE+"' AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND NOT EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=pg_roles.oid) FROM pg_roles WHERE rolname=current_user")){
     if(!r.next()||!r.getBoolean(1))throw reject("typed_db_role_denied");
    }
    try(var s=c.prepareStatement("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true),set_config('lock_timeout','5s',true),set_config('statement_timeout','10s',true),set_config('idle_in_transaction_session_timeout','60s',true)")){
     s.setString(1,actor.scope().cell().toString());s.setString(2,actor.scope().facility().toString());s.execute();
    }
    T result=work.run(new Tx(c,actor));
    try{c.commit();committed=true;}catch(SQLException e){throw reject("typed_outcome_unknown");}
    return result;
   }catch(SQLException e){rollback(c);throw dbError(e);}catch(RuntimeException|Error e){rollback(c);throw e;}
  }catch(SQLException e){throw committed?reject("typed_outcome_unknown"):dbError(e);}
 }
 static void rollback(Connection c){try{c.rollback();}catch(SQLException ignored){}}
 /** Turns a database error into a refusal code that shows no database detail. */
 static Refused dbError(SQLException e){String state=e.getSQLState();
  if("42501".equals(state))return reject("typed_db_permission_denied");
  if(Set.of("23505","23514","23503").contains(state==null?"":state))return reject("typed_integrity_conflict");
  if("55000".equals(state))return reject("typed_write_fenced_or_unavailable");
  if(Set.of("40001","40P01","55P03").contains(state==null?"":state))return reject("typed_conflict_retry_same_command");
  return reject("typed_database_unavailable");
 }
 private static final class Tx implements TypedRecordService.Transaction {
  final Connection c;final Actor a;Tx(Connection c,Actor a){this.c=c;this.a=a;}
  void scope(PreparedStatement s)throws SQLException{s.setObject(1,a.scope().cell());s.setObject(2,a.scope().facility());}
  void lock(String key){try(var s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,17))")){s.setString(1,key);s.execute();}catch(SQLException e){throw dbError(e);}}
  String key(String prefix,String... values){return String.join("|",prefix,a.scope().cell().toString(),a.scope().facility().toString(),String.join("|",values));}
  public void lockCommand(UUID command){lock(key("m17typed-command",a.id().toString(),command.toString()));}
  public void lockStream(UUID episode,String stage){lock(key("m17typed-stream",episode.toString(),stage));}
  TypedRecordService.Receipt row(ResultSet r)throws SQLException{return new TypedRecordService.Receipt(new Scope(r.getObject("cell_id",UUID.class),r.getObject("facility_id",UUID.class)),r.getObject("actor_id",UUID.class),r.getObject("command_id",UUID.class),r.getObject("binding_id",UUID.class),r.getObject("episode_id",UUID.class),r.getObject("patient_ref",UUID.class),r.getObject("id",UUID.class),r.getString("stage"),r.getInt("content_revision"),r.getString("definition_sha256"),r.getString("request_sha256"),r.getTimestamp("recorded_at").toInstant());}
  public Optional<TypedRecordService.Receipt> receipt(UUID command){
   try(var s=c.prepareStatement("SELECT "+META+" FROM "+TABLE+" WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?")){
    scope(s);s.setObject(3,a.id());s.setObject(4,command);try(var r=s.executeQuery()){return r.next()?Optional.of(row(r)):Optional.empty();}
   }catch(SQLException e){throw dbError(e);}
  }
  /** The package version this episode was started with; its records are always checked against that version. Null when there is none. */
  public Binding binding(UUID episode){
   String sql="SELECT b.id,b.episode_id,b.patient_ref,b.package_code,b.definition_revision,b.definition_sha256,b.installation_id,b.activation_ref,d.package_id,d.definition_utf8,e.status FROM medicuria_specialty.typed_episode_bindings b JOIN medicuria_specialty.episodes e ON (e.cell_id,e.facility_id,e.id)=(b.cell_id,b.facility_id,b.episode_id) JOIN medicuria_specialty.compiled_definition_installations d ON (d.cell_id,d.facility_id,d.id)=(b.cell_id,b.facility_id,b.installation_id) WHERE b.cell_id=? AND b.facility_id=? AND b.episode_id=?";
   try(var s=c.prepareStatement(sql)){scope(s);s.setObject(3,episode);try(var r=s.executeQuery()){if(!r.next())return null;return new Binding(a.scope(),r.getObject("id",UUID.class),r.getObject("episode_id",UUID.class),r.getObject("patient_ref",UUID.class),r.getString("package_id"),r.getString("package_code"),r.getInt("definition_revision"),r.getString("definition_sha256"),r.getObject("installation_id",UUID.class),r.getObject("activation_ref",UUID.class),r.getString("status"),r.getString("definition_utf8").getBytes(java.nio.charset.StandardCharsets.UTF_8));}}
   catch(SQLException e){throw dbError(e);}
  }
  public int head(Binding b,String stage){
   try(var s=c.prepareStatement("SELECT coalesce(max(content_revision),0) FROM "+TABLE+" WHERE cell_id=? AND facility_id=? AND binding_id=? AND stage=?")){scope(s);s.setObject(3,b.id());s.setString(4,stage);try(var r=s.executeQuery()){if(!r.next())throw reject("typed_head_unavailable");return r.getInt(1);}}
   catch(SQLException e){throw dbError(e);}
  }
  /** A record can be corrected once: it must belong to this episode and stage and have no newer record in its place. */
  public boolean correctionAvailable(Binding b,String stage,UUID target){
   String sql="SELECT EXISTS(SELECT 1 FROM "+TABLE+" r WHERE r.cell_id=? AND r.facility_id=? AND r.binding_id=? AND r.stage=? AND r.id=? AND NOT EXISTS(SELECT 1 FROM "+TABLE+" newer WHERE (newer.cell_id,newer.facility_id,newer.binding_id,newer.stage,newer.supersedes_id)=(r.cell_id,r.facility_id,r.binding_id,r.stage,r.id)))";
   try(var s=c.prepareStatement(sql)){scope(s);s.setObject(3,b.id());s.setString(4,stage);s.setObject(5,target);try(var r=s.executeQuery()){return r.next()&&r.getBoolean(1);}}
   catch(SQLException e){throw dbError(e);}
  }
  /** Adds one record. A record is never changed; a correction is a new record that names the old one. */
  public TypedRecordService.Receipt append(TypedRecordService.Write w){
   if(!a.equals(w.actor()))throw reject("typed_db_scope_denied");var b=w.binding();var r=w.request();var p=w.proof();
   // Server-issued ID and DB time. No mutable update. Trigger rechecks stream and patient lineage.
   String columns="id,cell_id,facility_id,actor_id,command_id,binding_id,episode_id,patient_ref,stage,content_revision,definition_sha256,request_sha256,request_utf8,supersedes_id,assignment_id,activation_ref,authority_evidence_sha256,authority_checked_at,authority_valid_until,grant_expires_at";
   Object[] values={UUID.randomUUID(),a.scope().cell(),a.scope().facility(),a.id(),r.commandId(),b.id(),b.episode(),b.patient(),r.stage(),r.expectedContentRevision()+1,b.digest(),sha(w.exactRequest()),utf8(w.exactRequest()),r.supersedesId(),p.assignment(),p.activationRef(),p.evidenceDigest(),Timestamp.from(p.checkedAt()),Timestamp.from(p.validUntil()),Timestamp.from(a.grantExpires())};
   try(var s=c.prepareStatement("INSERT INTO "+TABLE+" ("+columns+") VALUES("+String.join(",",Collections.nCopies(values.length,"?"))+") RETURNING "+META)){
    for(int i=0;i<values.length;i++)s.setObject(i+1,values[i]);try(var rs=s.executeQuery()){if(!rs.next())throw reject("typed_outcome_unknown");return row(rs);}
   }catch(SQLException e){throw dbError(e);}
  }
 }
}
