package org.medicuria.triage;

import javax.crypto.SecretKey;
import javax.sql.DataSource;
import java.sql.*;
import java.util.*;
import java.util.function.Function;

/** JDBC implementation against the encrypted V017-V019 secure schema. Runs only as a restricted non-owner NOBYPASSRLS role with the R035 runtime-authority overlay and installs transaction-local RLS scope. No clinical or deployment approval is implied. */
public final class TriageJdbcPersistence implements TriagePersistencePort {
 /**
  * One row when a patient is still due for the reassessment booked at a revision: the case is open, no newer priority or reassessment replaced it, and the
  * patient is not with the doctor. Parameters: tenant, facility, patient, case, revision. Kept here because only this class reads the triage case tables.
  */
 static final String REASSESSMENT_WANTED="SELECT 1 FROM medicuria_triage_secure_cases_quarantine k WHERE k.tenant_id=? AND k.facility_id=? AND k.patient_id=? AND k.case_id=? AND k.open_work "
      +"AND NOT EXISTS (SELECT 1 FROM medicuria_triage_secure_events_quarantine n WHERE n.tenant_id=k.tenant_id AND n.facility_id=k.facility_id AND n.patient_id=k.patient_id AND n.case_id=k.case_id "
      +"AND n.revision>? AND n.operation IN ('CLINICIAN_PRIORITY_SET','CLINICIAN_PRIORITY_REVISED','REASSESSMENT_COMPLETED')) "
      +"AND NOT EXISTS (SELECT 1 FROM consultation_queue_entries q WHERE q.tenant_id=k.tenant_id AND q.facility_id=k.facility_id AND q.patient_id=k.patient_id AND q.triage_case_id=k.case_id AND q.state IN ('IN_CONSULTATION','COMPLETED'))";
 public interface KeyResolver { SecretKey activeKey(); SecretKey resolve(String keyId); String activeId(); }
 private final DataSource source;
 private final KeyResolver keys;
 public TriageJdbcPersistence(DataSource source,KeyResolver keys){this.source=Objects.requireNonNull(source);this.keys=Objects.requireNonNull(keys);}
 @Override public <T> T transaction(Function<Unit,T> work){return transactionWithConnection((connection,unit)->work.apply(unit));}
 /**
  * One snapshot, refused by the database for any write. It replaces a shared lock on the case row: such a lock is itself a write, so every patient of
  * every board refresh waited for the disk of both databases, and a nurse saving a case waited for the boards. The case and its ledger still belong together.
  */
 @Override public <T> T reading(Function<Unit,T> work){return run(true,(connection,unit)->work.apply(unit));}
 /** Runs the work in one transaction and commits it. A failure rolls back. The role is checked before the first read. */
 @Override public <T> T transactionWithConnection(java.util.function.BiFunction<Connection,Unit,T> work){return run(false,work);}
 private <T> T run(boolean onlyReads,java.util.function.BiFunction<Connection,Unit,T> work){
  try(Connection c=source.getConnection()){
   if(!c.getAutoCommit())throw new SQLException("connection must not have an active unmanaged transaction");
   c.setAutoCommit(false);c.setTransactionIsolation(Connection.TRANSACTION_READ_COMMITTED);
   // Both limits go to the database in one trip: a facility list opens one transaction per patient, so every trip counts.
   try(var timeout=c.createStatement()){
    timeout.execute((onlyReads?"SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY; ":"")+"SET LOCAL lock_timeout = '3000ms'; SET LOCAL statement_timeout = '10000ms'");
   }
   requireRestricted(c);
   try{JdbcUnit unit=new JdbcUnit(c,onlyReads);T result=work.apply(c,unit);c.commit();unit.committed();return result;}
   catch(RuntimeException | Error failure){try{c.rollback();}catch(SQLException rollback){failure.addSuppressed(rollback);}throw failure;}
   finally{try{c.setAutoCommit(true);}catch(SQLException ignored){ /* Connection closes; never reuse failed transaction. */ }}
  }catch(SQLException e){throw new IllegalStateException("triage transaction unavailable",e);}
 }
 /** Fail closed unless this connection is a restricted, non-owner, non-BYPASSRLS role and FORCE RLS is active on all four secure tables. */
 private static void requireRestricted(Connection c)throws SQLException{
  // The underscores of the name pattern are escaped: unescaped, "_" matches any character and the database read the whole catalogue
  // for every patient of a list; escaped, it uses the catalogue's name index. The tables checked are the same.
  String sql="SELECT (r.rolsuper OR r.rolbypassrls), (SELECT count(*) FROM pg_class k WHERE k.relname IN ('medicuria_triage_secure_cases_quarantine','medicuria_triage_secure_events_quarantine','medicuria_triage_secure_outbox_quarantine','medicuria_triage_secure_receipts_quarantine') AND k.relrowsecurity AND k.relforcerowsecurity), (SELECT count(*) FROM pg_class k WHERE k.relname LIKE 'medicuria\\_triage\\_secure\\_%\\_quarantine' AND k.relowner=r.oid) FROM pg_roles r WHERE r.rolname=current_user";
  try(var ps=c.prepareStatement(sql);var rs=ps.executeQuery()){
   if(!rs.next()||rs.getBoolean(1)||rs.getInt(2)!=4||rs.getInt(3)!=0||rs.next())throw new SecurityException("triage database role is not restricted");
  }
 }
 private static void scope(PreparedStatement s,TriagePersistencePort.Scope sc,int start)throws SQLException{
  s.setObject(start,sc.tenant());s.setObject(start+1,sc.facility());s.setObject(start+2,sc.patient());s.setObject(start+3,sc.caseId());
 }
 private static TriagePersistencePort.Scope of(TriageCase c){return new TriagePersistencePort.Scope(c.tenant(),c.facility(),c.patient(),c.id());}
 private static void updated(PreparedStatement ps,TriageCase c,TriageEnvelopeCrypto.Envelope envelope,int index)throws SQLException{
  ps.setString(index,envelope.keyId());ps.setBytes(index+1,envelope.ciphertext());ps.setString(index+2,TriageAudit.stateDigest(c));ps.setObject(index+3,java.time.OffsetDateTime.now(java.time.ZoneOffset.UTC));
 }
 /** The patient's case ids for one facility, newest first, read under the existing patient-scoped case policy. */
 public List<UUID> caseIds(UUID tenant,UUID facility,UUID patient,int limit){
  try(Connection c=source.getConnection()){
   c.setAutoCommit(false);
   try{
    try(var b=c.prepareStatement("SELECT set_config('app.tenant_id',?,true),set_config('app.facility_id',?,true),set_config('app.patient_id',?,true)")){b.setQueryTimeout(5);b.setString(1,tenant.toString());b.setString(2,facility.toString());b.setString(3,patient.toString());try(var r=b.executeQuery()){if(!r.next())throw new SecurityException("triage scope unavailable");}}
    List<UUID> out=new ArrayList<>();
    try(var s=c.prepareStatement("SELECT case_id FROM medicuria_triage_secure_cases_quarantine WHERE tenant_id=? AND facility_id=? AND patient_id=? ORDER BY updated_at DESC,case_id LIMIT ?")){
     s.setQueryTimeout(5);s.setObject(1,tenant);s.setObject(2,facility);s.setObject(3,patient);s.setInt(4,limit);
     try(var r=s.executeQuery()){while(r.next())out.add(r.getObject(1,UUID.class));}
    }
    return out;
   }finally{c.rollback();}
  }catch(SQLException e){throw new IllegalStateException("triage_unavailable",e);}
 }
 /**
  * The same per-patient lookup for many patients over ONE connection and one read-only transaction: each patient is still read under its own
  * transaction-local patient scope (the RLS policy is unchanged). The scope and the read of a patient are sent together, so a patient costs one
  * trip to the database where it used to cost three (scope, read, rollback); the scope is replaced before each read and ends with the transaction.
  * Returns only patients that have at least one case, in the iteration order of {@code patients}.
  */
 public LinkedHashMap<UUID,List<UUID>> caseIdsByPatient(UUID tenant,UUID facility,Collection<UUID> patients,int limit){return caseIdsByPatient(tenant,facility,patients,limit,false);}
 /** onlyOpen: only cases that can appear on a facility triage list (V219 open_work). */
 public LinkedHashMap<UUID,List<UUID>> caseIdsByPatient(UUID tenant,UUID facility,Collection<UUID> patients,int limit,boolean onlyOpen){
  var found=new LinkedHashMap<UUID,List<UUID>>();
  // A list over the whole facility used to ask the case table one patient at a time, so its cost grew with every registered patient.
  // The open-patient index (V451) names the patients that may have open work; only those are read, each still under its own patient scope.
  // Without the index (not yet migrated) every patient is read as before.
  if(onlyOpen&&patients.size()>INDEX_THRESHOLD){
   Set<UUID> open=openPatients(tenant,facility);
   if(open!=null){var narrowed=new ArrayList<UUID>();for(UUID p:patients)if(open.contains(p))narrowed.add(p);patients=narrowed;}
  }
  try(Connection c=source.getConnection()){
   c.setAutoCommit(false);
   // Two statements in one: the first sets the patient scope, the second reads under it. The database runs them in this order.
   try(var s=c.prepareStatement("SELECT set_config('app.tenant_id',?,true),set_config('app.facility_id',?,true),set_config('app.patient_id',?,true); "
      +"SELECT case_id FROM medicuria_triage_secure_cases_quarantine WHERE tenant_id=? AND facility_id=? AND patient_id=?"+(onlyOpen?" AND open_work":"")+" ORDER BY updated_at DESC,case_id LIMIT ?")){
    s.setQueryTimeout(5);
    for(UUID patient:patients){
     s.setString(1,tenant.toString());s.setString(2,facility.toString());s.setString(3,patient.toString());
     s.setObject(4,tenant);s.setObject(5,facility);s.setObject(6,patient);s.setInt(7,limit);
     if(!s.execute())throw new SecurityException("triage scope unavailable");
     // The scope the database reports must be this patient's before any row is taken.
     try(var r=s.getResultSet()){if(!r.next()||!patient.toString().equals(r.getString(3)))throw new SecurityException("triage scope unavailable");}
     if(!s.getMoreResults())throw new SecurityException("triage scope unavailable");
     List<UUID> out=new ArrayList<>();
     try(var r=s.getResultSet()){while(r.next())out.add(r.getObject(1,UUID.class));}
     if(!out.isEmpty())found.put(patient,out);
    }
   }finally{c.rollback();}
   return found;
  }catch(SQLException e){throw new IllegalStateException("triage_unavailable",e);}
 }
 private static final java.util.concurrent.atomic.AtomicLong WRITES=new java.util.concurrent.atomic.AtomicLong();
 /** Counts triage case writes in this process; list caches are dropped when it changes. A write is counted when it is made and again when it is committed, so a copy read in between is dropped too. */
 static long writes(){return WRITES.get();}
 /** When each user's latest triage write was committed in this process (System.nanoTime), by tenant, facility and user. Only the last few seconds matter. */
 private static final java.util.concurrent.ConcurrentHashMap<String,Long> WROTE=new java.util.concurrent.ConcurrentHashMap<>();
 private static final long REMEMBER_NANOS=60_000_000_000L;
 private static String writer(UUID tenant,UUID facility,UUID actor){return tenant+"|"+facility+"|"+actor;}
 /** Whether this user committed a triage write after the given moment (System.nanoTime). A list copy older than a user's own write is never shown back to them: they must see the step they have just recorded. */
 static boolean wroteSince(UUID tenant,UUID facility,UUID actor,long nanos){
  Long at=WROTE.get(writer(tenant,facility,actor));
  return at!=null&&at-nanos>=0;
 }
 /** Who made the latest change of this case, as its change history records it. */
 private static UUID lastActor(TriageCase c){
  var change=c.changes().isEmpty()?c.genesis():c.changes().get(c.changes().size()-1);
  return change==null?null:change.actor();
 }
 /** Below this many patients one lookup per patient is cheaper than reading the index. */
 private static final int INDEX_THRESHOLD=16;
 /** Patients of this facility that may have open triage work, or null when the index is not available (then the caller reads every patient). */
 private Set<UUID> openPatients(UUID tenant,UUID facility){
  try(Connection c=source.getConnection()){
   c.setAutoCommit(false);
   try(var b=c.prepareStatement("SELECT set_config('app.tenant_id',?,true),set_config('app.facility_id',?,true)");
       var s=c.prepareStatement("SELECT patient_id FROM medicuria_triage_open_patients WHERE tenant_id=? AND facility_id=?")){
    b.setQueryTimeout(5);s.setQueryTimeout(5);
    b.setString(1,tenant.toString());b.setString(2,facility.toString());
    try(var r=b.executeQuery()){if(!r.next())return null;}
    s.setObject(1,tenant);s.setObject(2,facility);
    var out=new HashSet<UUID>();
    try(var r=s.executeQuery()){while(r.next())out.add(r.getObject(1,UUID.class));}
    return out;
   }finally{c.rollback();}
  }catch(SQLException e){return null;}
 }
 /** Marks the patient of this case as possibly holding open work, inside the case transaction (already bound to this patient). */
 private static void markOpen(Connection db,TriageCase c)throws SQLException{
  Savepoint sp=db.setSavepoint();
  try(var ps=db.prepareStatement("INSERT INTO medicuria_triage_open_patients (tenant_id,facility_id,patient_id,updated_at) VALUES (?,?,?,now()) ON CONFLICT (tenant_id,facility_id,patient_id) DO UPDATE SET updated_at=now()")){
   ps.setQueryTimeout(10);ps.setObject(1,c.tenant());ps.setObject(2,c.facility());ps.setObject(3,c.patient());ps.executeUpdate();
  }catch(SQLException e){if(!"42P01".equals(e.getSQLState()))throw e;db.rollback(sp);/* index table not migrated yet: readers read every patient */}
 }
 /** Removes the patient's marker once none of the patient's cases is open, in the same transaction that closed the last one. */
 private static void clearIfSettled(Connection db,UUID tenant,UUID facility,UUID patient)throws SQLException{
  Savepoint sp=db.setSavepoint();
  try(var ps=db.prepareStatement("DELETE FROM medicuria_triage_open_patients o WHERE o.tenant_id=? AND o.facility_id=? AND o.patient_id=? AND NOT EXISTS (SELECT 1 FROM medicuria_triage_secure_cases_quarantine k WHERE k.tenant_id=o.tenant_id AND k.facility_id=o.facility_id AND k.patient_id=o.patient_id AND k.open_work)")){
   ps.setQueryTimeout(10);ps.setObject(1,tenant);ps.setObject(2,facility);ps.setObject(3,patient);ps.executeUpdate();
  }catch(SQLException e){if(!"42P01".equals(e.getSQLState()))throw e;db.rollback(sp);}
 }
 /**
  * Takes finished cases off the open list, each only when it still has the revision that was read.
  * This is housekeeping of the list: it changes no case.
  */
 @Override public void settleOpenWork(Collection<TriageCase> finished){
  try(Connection c=source.getConnection()){
   c.setAutoCommit(false);
   try(var b=c.prepareStatement("SELECT set_config('app.tenant_id',?,true),set_config('app.facility_id',?,true),set_config('app.patient_id',?,true)");
       var u=c.prepareStatement("UPDATE medicuria_triage_secure_cases_quarantine SET open_work=false WHERE tenant_id=? AND facility_id=? AND patient_id=? AND case_id=? AND revision=? AND open_work")){
    b.setQueryTimeout(5);u.setQueryTimeout(5);
    for(TriageCase t:finished){
     if(TriageReadService.openWork(t))continue;
     try{
      b.setString(1,t.tenant().toString());b.setString(2,t.facility().toString());b.setString(3,t.patient().toString());
      try(var r=b.executeQuery()){if(!r.next())throw new SecurityException("triage scope unavailable");}
      scope(u,of(t),1);u.setInt(5,t.revision());u.executeUpdate();
      clearIfSettled(c,t.tenant(),t.facility(),t.patient());
      c.commit();
     }catch(SQLException|RuntimeException e){c.rollback();}
    }
   }
  }catch(SQLException e){throw new IllegalStateException("triage_unavailable",e);}
 }
 private final class JdbcUnit implements Unit {
  private final Connection db;
  private final boolean onlyReads;
  JdbcUnit(Connection db,boolean onlyReads){this.db=db;this.onlyReads=onlyReads;}
  /** The users whose writes this transaction holds; noted for the list caches once it has committed. */
  private final java.util.Set<String> writers=new java.util.HashSet<>();
  private void wrote(TriageCase c){UUID actor=lastActor(c);if(actor!=null)writers.add(writer(c.tenant(),c.facility(),actor));WRITES.incrementAndGet();}
  void committed(){
   if(writers.isEmpty())return;
   long now=System.nanoTime();
   for(String w:writers)WROTE.put(w,now);
   WRITES.incrementAndGet();
   if(WROTE.size()>2000)WROTE.values().removeIf(at->now-at>REMEMBER_NANOS);
  }
  private TriagePersistencePort.Scope bound;
  /** Installs the backend-derived tenant/facility/patient as transaction-local RLS scope; a transaction can never span two patients. */
  private void bind(TriagePersistencePort.Scope sc){
   if(bound!=null){if(!bound.tenant().equals(sc.tenant())||!bound.facility().equals(sc.facility())||!bound.patient().equals(sc.patient()))throw new SecurityException("triage transaction crosses patient scope");return;}
   try(var ps=db.prepareStatement("SELECT set_config('app.tenant_id',?,true),set_config('app.facility_id',?,true),set_config('app.patient_id',?,true)")){
    ps.setString(1,sc.tenant().toString());ps.setString(2,sc.facility().toString());ps.setString(3,sc.patient().toString());
    try(var rs=ps.executeQuery()){if(!rs.next()||!sc.patient().toString().equals(rs.getString(3)))throw new SecurityException("triage scope echo mismatch");}
   }catch(SQLException e){throw new IllegalStateException("triage scope unavailable",e);}
   bound=sc;
  }
  private TriageEnvelopeCrypto.Envelope encrypt(TriageCase c){return TriageEnvelopeCrypto.seal(new TriageEnvelopeCrypto.Scope(c.tenant(),c.facility(),c.patient(),c.id(),c.revision()),keys.activeId(),keys.activeKey(),TriageSnapshotCodec.encode(c));}
  @Override public TriageCase loadLocked(TriagePersistencePort.Scope sc){return load(sc,"FOR UPDATE");}
  /** Projections only. In {@link #reading} the snapshot of the transaction keeps the case and its ledger together; elsewhere FOR SHARE keeps writers out. */
  @Override public TriageCase loadShared(TriagePersistencePort.Scope sc){return load(sc,onlyReads?"":"FOR SHARE");}
  private TriageCase load(TriagePersistencePort.Scope sc,String lock){
   bind(sc);
   String sql="SELECT revision,encryption_key_id,encrypted_snapshot,state_digest FROM medicuria_triage_secure_cases_quarantine WHERE tenant_id=? AND facility_id=? AND patient_id=? AND case_id=? "+lock;
   try(var ps=db.prepareStatement(sql)){
    ps.setQueryTimeout(10);scope(ps,sc,1);
    try(var result=ps.executeQuery()){
     if(!result.next())return null;
     int revision=result.getInt(1);String keyId=result.getString(2);byte[] ciphertext=result.getBytes(3);String state=result.getString(4);
     byte[] raw=TriageEnvelopeCrypto.open(new TriageEnvelopeCrypto.Scope(sc.tenant(),sc.facility(),sc.patient(),sc.caseId(),revision),new TriageEnvelopeCrypto.Envelope(keyId,ciphertext),keys.resolve(keyId));
     TriageCase c;try{c=TriageSnapshotCodec.decode(raw);}finally{Arrays.fill(raw,(byte)0);}
     if(!sc.equals(of(c))||revision!=c.revision()||!TriageAudit.stateDigest(c).equals(state))throw new SecurityException("triage record scope/integrity unavailable");
     if(result.next())throw new SecurityException("ambiguous triage record");
     verifyLedger(db,sc,c);
     return c;
    }
   }catch(SQLException e){throw new IllegalStateException("scoped triage read failed",e);}
  }
  /** Every protected event MUST have matching receipt/outbox evidence; the first is revision-one arrival. */
  private void verifyLedger(Connection connection,TriagePersistencePort.Scope sc,TriageCase c){
   String sql="SELECT e.revision,e.command_id,e.operation,e.previous_digest,e.state_digest,e.event_digest,e.actor_digest,e.occurred_at,"+
      "r.event_digest,o.event_digest FROM medicuria_triage_secure_events_quarantine e "+
      "LEFT JOIN medicuria_triage_secure_receipts_quarantine r ON r.tenant_id=e.tenant_id AND r.facility_id=e.facility_id "+
      "AND r.patient_id=e.patient_id AND r.case_id=e.case_id AND r.command_id=e.command_id AND r.revision=e.revision "+
      "LEFT JOIN medicuria_triage_secure_outbox_quarantine o ON o.tenant_id=e.tenant_id AND o.facility_id=e.facility_id "+
      "AND o.patient_id=e.patient_id AND o.case_id=e.case_id AND o.command_id=e.command_id "+
      "WHERE e.tenant_id=? AND e.facility_id=? AND e.patient_id=? AND e.case_id=? ORDER BY e.revision";
   try(var ps=connection.prepareStatement(sql)){
    ps.setQueryTimeout(10);scope(ps,sc,1);
    var events=new ArrayList<TriageAuditEvidence.Event>();
    try(var rs=ps.executeQuery()){
     while(rs.next()){
      if(events.size()>=30000)throw new SecurityException("triage evidence exceeds supported bound");
      Timestamp timestamp=rs.getTimestamp(8);
      if(timestamp==null)throw new SecurityException("triage event time is missing");
      events.add(new TriageAuditEvidence.Event(rs.getInt(1),(UUID)rs.getObject(2),rs.getString(3),
        rs.getString(4),rs.getString(5),rs.getString(6),rs.getString(7),timestamp.toInstant(),rs.getString(9),rs.getString(10)));
     }
    }
    TriageAuditEvidence.requireFullChain(c,events);
   }catch(SQLException|IllegalArgumentException ex){throw new SecurityException("triage ledger verification unavailable",ex);}
  }
  /** The stored answer of an earlier command, or null. */
  @Override public Receipt receipt(TriagePersistencePort.Scope sc,UUID command){
   bind(sc);
   String sql="SELECT request_digest,revision,event_digest,committed_at FROM medicuria_triage_secure_receipts_quarantine WHERE tenant_id=? AND facility_id=? AND patient_id=? AND case_id=? AND command_id=?";
   try(var ps=db.prepareStatement(sql)){ps.setQueryTimeout(10);scope(ps,sc,1);ps.setObject(5,command);
    try(var rs=ps.executeQuery()){if(!rs.next())return null;var r=new Receipt(command,rs.getString(1),rs.getInt(2),rs.getString(3),rs.getTimestamp(4).toInstant());if(rs.next())throw new SecurityException("ambiguous receipt");return r;}
   }catch(SQLException e){throw new IllegalStateException("idempotency read unavailable",e);}
  }
  /** Saves a new case, encrypted. The open-work flag is the only thing about the visit that can be read without the key. */
  @Override public void create(TriageCase c){
   bind(of(c));
   String sql="INSERT INTO medicuria_triage_secure_cases_quarantine (tenant_id,facility_id,patient_id,case_id,revision,encryption_key_id,encrypted_snapshot,state_digest,updated_at,open_work) VALUES (?,?,?,?,?,?,?,?,?,?)";
   try(var ps=db.prepareStatement(sql)){ps.setQueryTimeout(10);scope(ps,of(c),1);ps.setInt(5,c.revision());updated(ps,c,encrypt(c),6);ps.setBoolean(10,TriageReadService.openWork(c));if(ps.executeUpdate()!=1)throw new IllegalStateException("triage intake was not persisted");if(TriageReadService.openWork(c))markOpen(db,c);emergencyChange(null,c);wrote(c);}
   catch(SQLException e){throw new IllegalStateException("triage creation unavailable",e);}
  }
  /** Saves the next revision, only over the one that was read. A concurrent change is refused. */
  @Override public void update(TriageCase before,TriageCase after){
   if(!of(before).equals(of(after))||before.revision()+1!=after.revision())throw new SecurityException("invalid persisted triage transition");
   bind(of(before));
   String sql="UPDATE medicuria_triage_secure_cases_quarantine SET revision=?,encryption_key_id=?,encrypted_snapshot=?,state_digest=?,updated_at=?,open_work=? WHERE tenant_id=? AND facility_id=? AND patient_id=? AND case_id=? AND revision=?";
   try(var ps=db.prepareStatement(sql)){ps.setQueryTimeout(10);ps.setInt(1,after.revision());updated(ps,after,encrypt(after),2);ps.setBoolean(6,TriageReadService.openWork(after));scope(ps,of(before),7);ps.setInt(11,before.revision());if(ps.executeUpdate()!=1)throw new IllegalStateException("triage optimistic revision conflict");
    if(TriageReadService.openWork(after))markOpen(db,after);else clearIfSettled(db,after.tenant(),after.facility(),after.patient());emergencyChange(before,after);wrote(after);}
   catch(SQLException e){throw new IllegalStateException("triage update unavailable",e);}
  }
  /**
   * Payment before service cannot open the encrypted case, so a change of the emergency mark is also written in plain (V1388).
   */
  private void emergencyChange(TriageCase before,TriageCase after)throws SQLException{
   Boolean is=TriageQueueService.emergencyMark(before,after);
   if(is==null)return;
   try(var ps=db.prepareStatement("INSERT INTO triage_emergency_changes (tenant_id,facility_id,patient_id,case_id,revision,emergency) VALUES (?,?,?,?,?,?)")){
    ps.setQueryTimeout(10);scope(ps,of(after),1);ps.setInt(5,after.revision());ps.setBoolean(6,is);ps.executeUpdate();
   }
  }
  /** Who did this step (V1280): the event itself keeps only a digest of the person. The transaction is told the person first, as the row policy asks. */
  private void auditPerson(TriagePersistencePort.Scope sc,TriageCase.Change event){
   try(var who=db.prepareStatement("SELECT set_config('app.actor_id',?,true)")){who.setQueryTimeout(5);who.setString(1,event.actor().toString());who.execute();}
   catch(SQLException e){throw new IllegalStateException("triage audit write unavailable",e);}
   String sql="INSERT INTO triage_command_audit (tenant_id,facility_id,patient_id,case_id,audit_id,revision,command_id,actor_id,operation,event_digest) VALUES (?,?,?,?,?,?,?,?,?,?)";
   String operation="triage."+event.operation().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_.]","_");
   try(var ps=db.prepareStatement(sql)){
    ps.setQueryTimeout(10);scope(ps,sc,1);ps.setObject(5,UUID.randomUUID());ps.setInt(6,Math.toIntExact(event.revision()));ps.setObject(7,event.commandId());ps.setObject(8,event.actor());
    ps.setString(9,operation.length()>64?operation.substring(0,64):operation);ps.setString(10,event.digest());
    if(ps.executeUpdate()!=1)throw new IllegalStateException("triage audit not appended");
   }catch(SQLException e){throw new IllegalStateException("triage audit write unavailable",e);}
  }
  /** Writes the event and its outbox row after checking that the event is really the last one of the case. */
  @Override public void appendAuditAndOutbox(TriageCase updated,TriageCase.Change event){
   if(event==null||event.revision()!=updated.revision()||!TriageAudit.verify(updated))throw new SecurityException("triage event unavailable");
   if(updated.revision()==1){
    if(updated.genesis()==null || !updated.genesis().equals(event))throw new SecurityException("missing triage arrival proof");
    String state=TriageAudit.stateDigest(updated);
    if(!updated.changes().isEmpty()||!event.operation().equals("ARRIVAL")||!event.previousDigest().equals("0".repeat(64))||!event.stateDigest().equals(state)||
       !event.digest().equals(TriageAudit.eventDigest(updated,event.previousDigest(),state,"ARRIVAL",event.actor(),event.commandId(),event.at(),1)))
       throw new SecurityException("triage genesis event integrity invalid");
   }else if(updated.changes().isEmpty()||!updated.changes().get(updated.changes().size()-1).equals(event))throw new SecurityException("triage event chain mismatch");
   bind(of(updated));
   String sql="INSERT INTO medicuria_triage_secure_events_quarantine (tenant_id,facility_id,patient_id,case_id,revision,command_id,actor_digest,operation,previous_digest,state_digest,event_digest,occurred_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)";
   try(var ps=db.prepareStatement(sql)){ps.setQueryTimeout(10);scope(ps,of(updated),1);ps.setLong(5,event.revision());ps.setObject(6,event.commandId());ps.setString(7,TriageAudit.hash("triage-actor-v1|"+event.actor()));ps.setString(8,event.operation());ps.setString(9,event.previousDigest());ps.setString(10,event.stateDigest());ps.setString(11,event.digest());ps.setTimestamp(12,Timestamp.from(event.at()));if(ps.executeUpdate()!=1)throw new IllegalStateException("triage audit not appended");}
   catch(SQLException e){throw new IllegalStateException("triage audit write unavailable",e);}
   auditPerson(of(updated),event);
   String outbox="INSERT INTO medicuria_triage_secure_outbox_quarantine (event_id,tenant_id,facility_id,patient_id,case_id,command_id,event_digest,event_type,created_at) VALUES (?,?,?,?,?,?,?,?,?)";
   try(var ps=db.prepareStatement(outbox)){ps.setQueryTimeout(10);ps.setObject(1,UUID.randomUUID());scope(ps,of(updated),2);ps.setObject(6,event.commandId());ps.setString(7,event.digest());ps.setString(8,event.operation());ps.setTimestamp(9,Timestamp.from(event.at()));if(ps.executeUpdate()!=1)throw new IllegalStateException("triage outbox not appended");}
   catch(SQLException e){throw new IllegalStateException("triage outbox unavailable",e);}
  }
  /** Keeps the answer of a command, so a retry gets it again instead of a second change. */
  @Override public void saveReceipt(TriagePersistencePort.Scope sc,Receipt receipt){
   bind(sc);
   String sql="INSERT INTO medicuria_triage_secure_receipts_quarantine (tenant_id,facility_id,patient_id,case_id,command_id,request_digest,revision,event_digest,committed_at) VALUES (?,?,?,?,?,?,?,?,?)";
   try(var ps=db.prepareStatement(sql)){ps.setQueryTimeout(10);scope(ps,sc,1);ps.setObject(5,receipt.commandId());ps.setString(6,receipt.fingerprint());ps.setInt(7,receipt.revision());ps.setString(8,receipt.eventDigest());ps.setTimestamp(9,Timestamp.from(receipt.committedAt()));if(ps.executeUpdate()!=1)throw new IllegalStateException("triage idempotency receipt not persisted");}
   catch(SQLException e){throw new IllegalStateException("triage receipt unavailable",e);}
  }
 }
}
