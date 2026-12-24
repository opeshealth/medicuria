package org.medicuria.specialty.install;

import javax.sql.DataSource;
import java.sql.*;
import java.time.*;
import java.util.*;
import static org.medicuria.specialty.install.PackageInstaller.*;

/** Candidate JDBC adapter. A separate restricted installer DataSource is required.
 * It must have verified M39 placement settings from existing deployment wiring; never accepts placement from a request.
 * No endpoint, bean, production datasource, or grants are installed by this patch. */
public final class JdbcInstallationStore implements Store {
 private static final String ROLE="medicuria_specialty_installer";
 private static final String TABLE="medicuria_specialty.compiled_definition_installations";
 private final DataSource source;
 public JdbcInstallationStore(DataSource source){this.source=Objects.requireNonNull(source);}
 /**
  * Runs one installation step in its own transaction, as the restricted installer role and with short time limits. If the end of the transaction cannot
  * be confirmed the outcome is "unknown", never a success: the caller repeats the same command.
  */
 @Override public <T>T inScope(Actor actor,Work<T> work){
  boolean committed=false;
  try(Connection c=source.getConnection()){
   if(!c.getAutoCommit())throw reject("dedicated_idle_connection_required");
   c.setTransactionIsolation(Connection.TRANSACTION_READ_COMMITTED);c.setAutoCommit(false);
   try{
    try(var s=c.createStatement();var r=s.executeQuery("SELECT current_user='"+ROLE+"' AND session_user='"+ROLE+"' AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND NOT EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=pg_roles.oid) FROM pg_roles WHERE rolname=current_user")){
     if(!r.next()||!r.getBoolean(1))throw reject("installer_db_role_denied");
    }
    try(var s=c.prepareStatement("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true),set_config('lock_timeout','5s',true),set_config('statement_timeout','10s',true),set_config('idle_in_transaction_session_timeout','60s',true)")){
     s.setString(1,actor.scope().cell().toString());s.setString(2,actor.scope().facility().toString());s.execute();
    }
    T result=work.run(new Tx(c,actor));
    try{c.commit();committed=true;}catch(SQLException failure){throw reject("install_outcome_unknown");} // lookup/retry SAME command; never report success
    return result;
   }catch(SQLException e){rollback(c);throw dbError(e);}catch(RuntimeException|Error e){rollback(c);throw e;}
  }catch(SQLException e){throw committed?reject("install_outcome_unknown"):dbError(e);}
 }
 private static void rollback(Connection c){try{c.rollback();}catch(SQLException ignored){/* do not turn unknown outcome into success */}}
 /** Turns a database error into a refusal code that shows no database detail. */
 private static Refused dbError(SQLException e){String s=e.getSQLState();
  if("42501".equals(s))return reject("installer_db_permission_denied");
  if("23505".equals(s)||"23514".equals(s)||"23503".equals(s))return reject("install_integrity_conflict");
  if("55000".equals(s))return reject("install_write_fenced_or_unavailable");
  if("40001".equals(s)||"40P01".equals(s)||"55P03".equals(s))return reject("installation_conflict_retry_same_command");
  return reject("installation_database_unavailable");
 }
 private static final class Tx implements Transaction {
  private final Connection c;private final Actor actor;
  Tx(Connection c,Actor a){this.c=c;actor=a;}
  void lock(String prefix,String key){try(var s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,17))")){
   s.setString(1,String.join("|",prefix,actor.scope().cell().toString(),actor.scope().facility().toString(),key));s.execute();
  }catch(SQLException e){throw dbError(e);}}
  @Override public void lockCommand(UUID id){lock("m17install-command",actor.id()+"|"+id);}
  @Override public void lockPackage(String code){lock("m17install-package",code);}
  void scope(PreparedStatement s)throws SQLException{s.setObject(1,actor.scope().cell());s.setObject(2,actor.scope().facility());}
  Receipt receiptRow(ResultSet r)throws SQLException{return new Receipt(r.getObject("id",UUID.class),new Scope(r.getObject("cell_id",UUID.class),r.getObject("facility_id",UUID.class)),r.getObject("actor_id",UUID.class),r.getObject("command_id",UUID.class),r.getString("package_code"),r.getInt("definition_revision"),r.getString("definition_sha256"),r.getString("request_sha256"),r.getTimestamp("installed_at").toInstant());}
  /** The receipt of an earlier run of this command, if there is one. */
  @Override public Optional<Receipt> receipt(UUID who,UUID command){
   try(var s=c.prepareStatement("SELECT id,cell_id,facility_id,actor_id,command_id,package_code,definition_revision,definition_sha256,request_sha256,installed_at FROM "+TABLE+" WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?")){
    scope(s);s.setObject(3,who);s.setObject(4,command);try(var r=s.executeQuery()){return r.next()?Optional.of(receiptRow(r)):Optional.empty();}
   }catch(SQLException e){throw dbError(e);}
  }
  /** The newest installed revision of a package. When nothing is installed yet, the built-in first revision counts, and only if its content is unchanged. */
  @Override public Head head(String code){
   try(var s=c.prepareStatement("SELECT definition_revision,definition_sha256 FROM "+TABLE+" WHERE cell_id=? AND facility_id=? AND package_code=? ORDER BY definition_revision DESC LIMIT 1")){
    scope(s);s.setString(3,code);try(var r=s.executeQuery()){if(r.next())return new Head(r.getInt(1),r.getString(2));}
   }catch(SQLException e){throw dbError(e);}
   String expected=InstallCatalog.LEGACY.get(code);
   try(var s=c.prepareStatement("SELECT definition_revision,manifest_sha256 FROM medicuria_specialty.package_definitions WHERE package_code=? ORDER BY definition_revision DESC LIMIT 1")){
    s.setString(1,code);try(var r=s.executeQuery()){
     if(r.next()){if(expected==null||r.getInt(1)!=1||!expected.equals(r.getString(2)))throw reject("legacy_definition_changed");return new Head(1,expected);}
     if(expected!=null)throw reject("legacy_definition_missing");return new Head(0,"");
    }
   }catch(SQLException e){throw dbError(e);}
  }
  /**
   * Adds the installed package to the register. It is not in use after this: switching it on is another step. The database sets the time and checks the
   * rules again.
   */
  @Override public Receipt appendInactive(Write w){
   if(!actor.equals(w.actor()))throw reject("installation_scope_denied");
   var r=w.request();var p=w.evidence();var g=p.clinical();var o=p.operation();var t=p.trust();var v=p.compilation();
   Instant oldest=Collections.min(List.of(t.checkedAt(),v.checkedAt(),g.checkedAt(),o.checkedAt()));
   // Fixed SQL only. The DB supplies installed_at and disposition, and the guard checks scope, predecessor and all deadlines again.
   String columns="id,cell_id,facility_id,actor_id,command_id,request_sha256,package_id,package_code,definition_revision,predecessor_sha256,definition_utf8,definition_sha256,release_manifest,release_signature,signer_sha256,compiler_evidence_sha256,trust_valid_until,compiler_valid_until,earliest_evidence_at,m30_submission_id,m30_decision_id,m30_author_id,m30_reviewer_id,m30_competency_verifier_id,m30_decision_expires_at,m30_competency_expires_at,operation_id,operation_approval_id,operation_approver_id,operation_initiator_id,operation_expires_at,authority_checked_at,grant_expires_at";
   Object[] args={UUID.randomUUID(),actor.scope().cell(),actor.scope().facility(),actor.id(),r.commandId(),w.requestDigest(),r.packageId(),r.packageCode(),r.revision(),r.predecessor(),PackageInstaller.utf8(r.definition()),r.digest(),r.manifest(),r.signatureFile(),t.fingerprint(),v.evidenceDigest(),Timestamp.from(t.validUntil()),Timestamp.from(v.validUntil()),Timestamp.from(oldest),g.submissionId(),g.decisionId(),g.author(),g.reviewer(),g.competencyVerifier(),Timestamp.from(g.decisionExpires()),Timestamp.from(g.competencyExpires()),o.operationId(),o.approvalId(),o.approver(),o.initiator(),Timestamp.from(o.expiresAt()),Timestamp.from(w.checkedAt()),Timestamp.from(actor.grantExpires())};
   String sql="INSERT INTO "+TABLE+" ("+columns+") VALUES("+String.join(",",Collections.nCopies(args.length,"?"))+") RETURNING *";
   try(var s=c.prepareStatement(sql)){
    for(int i=0;i<args.length;i++)if(args[i] instanceof byte[] b)s.setBytes(i+1,b);else s.setObject(i+1,args[i]);
    try(var result=s.executeQuery()){if(!result.next())throw reject("install_outcome_unknown");return receiptRow(result);}
   }catch(SQLException e){throw dbError(e);}
  }
 }
}
