package org.medicuria.auditrelay;

import java.sql.*;
import java.time.*;
import java.util.*;

/**
 * Captures source audit rows into a durable per-stream queue, then delivers each stream strictly in order to M34.
 * M34 accepts only the next sequence of a stream, so an undeliverable head stops its stream and stays visible;
 * there is no dead-letter skip, because skipping would break the evidence chain. A source row that cannot be expressed as evidence is treated the
 * same way at capture: the rows before it are queued, capture of that stream stops at it, and the stream reads unhealthy until the row is mappable.
 */
public final class Relay {
 @FunctionalInterface public interface Connections{Connection open()throws SQLException;}
 /** deliveriesPerSecond keeps a large backlog from loading the server: the relay never sends faster than this. */
 public record Policy(Duration captureOverlap,int batch,int leaseSeconds,int maxPerStream,Duration baseBackoff,Duration maxBackoff,int deliveriesPerSecond){
  static final int MAX_RATE=1000;
  public Policy{if(batch<1||batch>1000||leaseSeconds<15||leaseSeconds>600||maxPerStream<1||deliveriesPerSecond<1||deliveriesPerSecond>MAX_RATE)throw new IllegalArgumentException("relay_policy");}
  public Policy(Duration captureOverlap,int batch,int leaseSeconds,int maxPerStream,Duration baseBackoff,Duration maxBackoff){
   this(captureOverlap,batch,leaseSeconds,maxPerStream,baseBackoff,maxBackoff,MAX_RATE);
  }
  public static Policy standard(int deliveriesPerSecond){
   return new Policy(Duration.ofMinutes(5),200,60,500,Duration.ofSeconds(2),Duration.ofMinutes(5),deliveriesPerSecond);
  }
 }
 public record Summary(int captured,int delivered,int retrying,int awaitingAttestation,int blocked){}
 public record StreamStatus(UUID cell,UUID facility,String sourceKey,UUID streamId,long pending,long awaitingAttestation,long blocked,long delivered,
   Instant oldestUndelivered,String lastError,Instant lastSuccessfulPollAt,Instant lastFailedPollAt,boolean pollRequired){}

 private final Connections relayDb;private final Map<String,Connections> sourceDbs;private final List<Registry.Source> sources;
 private final List<Evidence.Scope> scopes;private final Http.AuditClient audit;private final Evidence.Signer signer;
 private final Policy policy;private final Clock clock;private final UUID worker=UUID.randomUUID();

 /** Refuses to start without sources or hospitals, or with a hospital listed twice. */
 public Relay(Connections relayDb,Map<String,Connections> sourceDbs,List<Registry.Source> sources,List<Evidence.Scope> scopes,
   Http.AuditClient audit,Evidence.Signer signer,Policy policy,Clock clock){
  if(sources.isEmpty())throw new IllegalStateException("relay_sources_not_configured");
  if(scopes.size()!=new HashSet<>(scopes).size())throw new IllegalStateException("relay_duplicate_scope");
  if(scopes.isEmpty())throw new IllegalStateException("relay_scopes_not_configured");
  this.relayDb=relayDb;this.sourceDbs=Map.copyOf(sourceDbs);this.sources=List.copyOf(sources);this.scopes=List.copyOf(scopes);
  this.audit=Objects.requireNonNull(audit);this.signer=Objects.requireNonNull(signer);this.policy=policy;this.clock=clock;
 }

 private interface Work<T>{T run(Connection c)throws SQLException;}
 /** Runs work in one transaction limited to one installation and facility by row-level security. */
 private <T> T scoped(Connections db,List<String> settings,UUID first,Evidence.Scope scope,Work<T> w)throws SQLException{
  try(Connection c=db.open()){
   c.setAutoCommit(false);
   try(PreparedStatement s=c.prepareStatement("SELECT set_config(?,?,true),set_config(?,?,true)")){
    s.setString(1,settings.get(0));s.setString(2,first.toString());s.setString(3,settings.get(1));s.setString(4,scope.facility().toString());s.executeQuery();
   }
   try{T out=w.run(c);c.commit();return out;}catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){}throw e;}
  }
 }
 private <T> T relayTx(Evidence.Scope scope,Work<T> w)throws SQLException{return scoped(relayDb,List.of("medicuria.cell","medicuria.facility"),scope.cell(),scope,w);}

 /**
  * Wait before the next pass. A pass that captured or delivered evidence returns to the base interval; an idle pass doubles
  * the wait up to idleMax. Retries keep their own next_attempt_at; the longest extra delay an idle relay adds is idleMax.
  */
 static Duration nextPollDelay(Summary pass,Duration current,Duration base,Duration idleMax){
  if(pass.captured()>0||pass.delivered()>0)return base;
  Duration doubled=current.multipliedBy(2);
  return doubled.compareTo(idleMax)>0?idleMax:doubled;
 }

 private volatile boolean stateKept=true;
 /** Whether the last pass could read and write the relay's own records. A source or a receiver that is away does not count: that is a finished pass. */
 boolean stateKept(){return stateKept;}
 /** One pass: reads new events from every source, then delivers what waits. A source that fails is reported and does not stop the others. */
 public Summary runOnce(){
  stateKept=true;
  int captured=0,delivered=0,retrying=0,awaiting=0,blocked=0;
  for(Evidence.Scope scope:scopes){
   for(Registry.Source s:sources){
    Connections db=sourceDbs.get(s.key());
    if(db==null){report(s,scope,"SOURCE_NOT_CONFIGURED");continue;}
    try{captured+=capture(s,db,scope);}
    catch(SQLException|RuntimeException e){
     report(s,scope,"SOURCE_CAPTURE_FAILED");
     try{recordFailedPoll(s,scope);}catch(SQLException unavailable){stateKept=false;report(s,scope,"RELAY_STATE_UNAVAILABLE");}
    }
   }
   try{
    for(UUID stream:claimable(scope)){
     int[] r=deliver(scope,stream);delivered+=r[0];retrying+=r[1];awaiting+=r[2];blocked+=r[3];
    }
   }catch(SQLException e){stateKept=false;report(null,scope,"RELAY_STATE_UNAVAILABLE");}
  }
  return new Summary(captured,delivered,retrying,awaiting,blocked);
 }
 /** Notes that a source could not be read, so the health check shows it. */
 private void recordFailedPoll(Registry.Source source,Evidence.Scope scope)throws SQLException{
  relayTx(scope,c->{
   try(PreparedStatement p=c.prepareStatement("""
     UPDATE medicuria_audit_relay.streams SET last_failed_poll_at=clock_timestamp()
     WHERE cell_id=? AND facility_id=? AND stream_id=?
     """)){
    p.setObject(1,scope.cell());p.setObject(2,scope.facility());p.setObject(3,Evidence.streamId(source,scope));return p.executeUpdate();
   }
  });
 }
 private static void report(Registry.Source s,Evidence.Scope scope,String code){
  System.err.println("{\"level\":\"ERROR\",\"event\":\"audit_relay\",\"code\":\""+code+"\",\"source\":\""+(s==null?"-":s.key())+"\",\"cell\":\""+scope.cell()+"\",\"facility\":\""+scope.facility()+"\"}");
 }

 // ---------------------------------------------------------------- capture
 /**
  * Timestamps are assigned before commit, so a row can appear behind one already read. Each pass re-reads an overlap
  * window from the last watermark and skips rows already queued, which also makes capture safe to run concurrently.
  */
 int capture(Registry.Source s,Connections source,Evidence.Scope scope)throws SQLException{
  UUID stream=Evidence.streamId(s,scope);
  Instant watermark=relayTx(scope,c->{
   try(PreparedStatement p=c.prepareStatement("INSERT INTO medicuria_audit_relay.streams(cell_id,facility_id,stream_id,source_key) VALUES(?,?,?,?) ON CONFLICT DO NOTHING")){
    p.setObject(1,scope.cell());p.setObject(2,scope.facility());p.setObject(3,stream);p.setString(4,s.key());p.executeUpdate();
   }
   try(PreparedStatement p=c.prepareStatement("SELECT captured_until FROM medicuria_audit_relay.streams WHERE cell_id=? AND facility_id=? AND stream_id=?")){
    p.setObject(1,scope.cell());p.setObject(2,scope.facility());p.setObject(3,stream);
    try(ResultSet r=p.executeQuery()){r.next();Timestamp t=r.getTimestamp(1);return t==null?null:t.toInstant();}
   }
  });
  Instant from=watermark==null?Instant.EPOCH:watermark.minus(policy.captureOverlap());
  int total=0;Instant lastAt=from;UUID lastId=new UUID(0,0);Instant high=watermark;String unusable=null;
  while(true){
   Instant pageAt=lastAt;UUID pageId=lastId;
   List<Evidence.SourceRow> rows=scoped(source,s.scopeSettings(),scope.first(s),scope,c->read(c,s,scope,pageAt,pageId));
   if(rows.isEmpty())break;
   Enqueued done=enqueue(s,scope,stream,rows);total+=done.added();
   if(done.unusableCode()!=null){
    if(done.lastGood()!=null&&(high==null||done.lastGood().isAfter(high)))high=done.lastGood();
    unusable=done.unusableCode();report(s,scope,"SOURCE_ROW_UNUSABLE");
    break;
   }
   Evidence.SourceRow last=rows.getLast();lastAt=last.occurredAt();lastId=last.eventId();
   if(high==null||lastAt.isAfter(high))high=lastAt;
   if(rows.size()<policy.batch())break;
  }
  String blockCode=unusable;
  Instant capturedUntil=high;
  relayTx(scope,c->{
   try(PreparedStatement p=c.prepareStatement("""
     UPDATE medicuria_audit_relay.streams
     SET capture_blocked_code=?, captured_until=GREATEST(captured_until,?),
         last_failed_poll_at=CASE WHEN ? THEN last_failed_poll_at ELSE clock_timestamp() END,
         last_successful_poll_at=CASE WHEN ? THEN clock_timestamp() ELSE last_successful_poll_at END
     WHERE cell_id=? AND facility_id=? AND stream_id=?
     """)){
    p.setString(1,blockCode);p.setTimestamp(2,capturedUntil==null?null:Timestamp.from(capturedUntil));p.setBoolean(3,blockCode==null);
    p.setBoolean(4,blockCode==null);p.setObject(5,scope.cell());p.setObject(6,scope.facility());p.setObject(7,stream);return p.executeUpdate();
   }
  });
  return total;
 }
 /** Reads the next events of a source after a given position, oldest first. Table and column names come from the source list, not from a user. */
 private List<Evidence.SourceRow> read(Connection c,Registry.Source s,Evidence.Scope scope,Instant after,UUID afterId)throws SQLException{
  String action=s.action()==null?"NULL":"t."+s.action()+"::text";
  String subject=s.subject()==null?"NULL::uuid":"t."+s.subject();
  String outcome=s.outcome()==null?"NULL":"t."+s.outcome()+"::text";
  String sql="SELECT t."+s.eventId()+",t."+s.actor()+","+subject+","+action+","+outcome+",t."+s.occurredAt()+",to_jsonb(t)::text,"+(s.setting()==null?"NULL":s.setting().sql())+" FROM "+s.table()+" t "+
   "WHERE t."+s.scopeColumns().get(0)+"=? AND t."+s.scopeColumns().get(1)+"=? AND (t."+s.occurredAt()+",t."+s.eventId()+")>(?,?::uuid) "+
   "ORDER BY t."+s.occurredAt()+",t."+s.eventId()+" LIMIT ?";
  List<Evidence.SourceRow> out=new ArrayList<>();
  try(PreparedStatement p=c.prepareStatement(sql)){
   p.setQueryTimeout(30);p.setObject(1,scope.first(s));p.setObject(2,scope.facility());p.setTimestamp(3,Timestamp.from(after));p.setObject(4,afterId);p.setInt(5,policy.batch());
   try(ResultSet r=p.executeQuery()){
    while(r.next())out.add(new Evidence.SourceRow(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),
     Evidence.settingAction(s,s.fixedAction()!=null?s.fixedAction():r.getString(4),r.getString(8)),r.getString(5),r.getTimestamp(6).toInstant(),r.getString(7)));
   }
  }
  return out;
 }
 private record Enqueued(int added,String unusableCode,Instant lastGood){}
 /** Rows before an unusable one are committed so they reach M34; the unusable row is left uncaptured so the chain cannot pass over it. */
 private Enqueued enqueue(Registry.Source s,Evidence.Scope scope,UUID stream,List<Evidence.SourceRow> rows)throws SQLException{
  return relayTx(scope,c->{
   long next;
   try(PreparedStatement p=c.prepareStatement("SELECT next_sequence FROM medicuria_audit_relay.streams WHERE cell_id=? AND facility_id=? AND stream_id=? FOR UPDATE")){
    p.setObject(1,scope.cell());p.setObject(2,scope.facility());p.setObject(3,stream);
    try(ResultSet r=p.executeQuery()){r.next();next=r.getLong(1);}
   }
   int added=0;String unusable=null;Instant lastGood=null;
   for(Evidence.SourceRow row:rows){
    try(PreparedStatement p=c.prepareStatement("SELECT 1 FROM medicuria_audit_relay.deliveries WHERE cell_id=? AND facility_id=? AND stream_id=? AND source_event_id=?")){
     p.setObject(1,scope.cell());p.setObject(2,scope.facility());p.setObject(3,stream);p.setObject(4,row.eventId());
     try(ResultSet r=p.executeQuery()){if(r.next()){lastGood=row.occurredAt();continue;}}
    }
    String action,outcome;
    try{
     if(row.actor()==null)throw new IllegalArgumentException("source_actor_missing");
     action=Evidence.action(row.action());outcome=Evidence.outcome(s,row.outcome());
    }catch(IllegalArgumentException x){unusable=x.getMessage();break;}
    Evidence.Envelope e=new Evidence.Envelope(stream,s.sourceId(),row.eventId(),row.actor(),row.subject(),next,action,
     outcome,Evidence.sha(row.canonicalJson()),Evidence.proofId(s,row.eventId()),row.occurredAt());
    String envelope=e.sha256();
    try(PreparedStatement p=c.prepareStatement("INSERT INTO medicuria_audit_relay.deliveries(cell_id,facility_id,stream_id,sequence,source_id,source_event_id,source_actor,subject_ref,action,outcome,payload_sha256,proof_id,occurred_at,envelope_sha256,signature_key_id,signature_b64) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")){
     int i=1;p.setObject(i++,scope.cell());p.setObject(i++,scope.facility());p.setObject(i++,stream);p.setLong(i++,next);p.setObject(i++,e.sourceId());
     p.setObject(i++,e.sourceEventId());p.setObject(i++,e.sourceActor());p.setObject(i++,e.subjectRef());p.setString(i++,e.action());p.setString(i++,e.outcome());
     p.setString(i++,e.payloadSha256());p.setObject(i++,e.proofId());p.setTimestamp(i++,Timestamp.from(e.occurredAt()));p.setString(i++,envelope);
     p.setString(i++,signer.keyId());p.setString(i,signer.sign(e.proofId(),envelope));p.executeUpdate();
    }
    next++;added++;lastGood=row.occurredAt();
   }
   try(PreparedStatement p=c.prepareStatement("UPDATE medicuria_audit_relay.streams SET next_sequence=? WHERE cell_id=? AND facility_id=? AND stream_id=?")){
    p.setLong(1,next);p.setObject(2,scope.cell());p.setObject(3,scope.facility());p.setObject(4,stream);p.executeUpdate();
   }
   return new Enqueued(added,unusable,lastGood);
  });
 }

 // ---------------------------------------------------------------- delivery
 private List<UUID> claimable(Evidence.Scope scope)throws SQLException{
  return relayTx(scope,c->{
   List<UUID> out=new ArrayList<>();
   try(PreparedStatement p=c.prepareStatement("SELECT s.stream_id FROM medicuria_audit_relay.streams s WHERE EXISTS(SELECT 1 FROM medicuria_audit_relay.deliveries d "+
     "WHERE d.cell_id=s.cell_id AND d.facility_id=s.facility_id AND d.stream_id=s.stream_id AND d.status<>'DELIVERED')")){
    try(ResultSet r=p.executeQuery()){while(r.next())out.add(r.getObject(1,UUID.class));}
   }
   return out;
  });
 }
 /** Takes or renews the stream lease. The returned fence proves ownership on every later write; null means another worker holds it. */
 private Long lease(Evidence.Scope scope,UUID stream,Long held)throws SQLException{
  Instant now=clock.instant();
  return relayTx(scope,c->{
   String sql=held==null
    ?"UPDATE medicuria_audit_relay.streams SET lease_owner=?,lease_until=?,fence=fence+1 WHERE cell_id=? AND facility_id=? AND stream_id=? AND (lease_until IS NULL OR lease_until<=?) RETURNING fence"
    :"UPDATE medicuria_audit_relay.streams SET lease_owner=?,lease_until=? WHERE cell_id=? AND facility_id=? AND stream_id=? AND lease_owner=? AND fence=? AND lease_until>? RETURNING fence";
   try(PreparedStatement p=c.prepareStatement(sql)){
    p.setObject(1,worker);p.setTimestamp(2,Timestamp.from(now.plusSeconds(policy.leaseSeconds())));p.setObject(3,scope.cell());p.setObject(4,scope.facility());p.setObject(5,stream);
    if(held==null)p.setTimestamp(6,Timestamp.from(now));else{p.setObject(6,worker);p.setLong(7,held);p.setTimestamp(8,Timestamp.from(now));}
    try(ResultSet r=p.executeQuery()){return r.next()?r.getLong(1):null;}
   }
  });
 }
 /** Gives a stream back, only while this worker still holds it. */
 private void release(Evidence.Scope scope,UUID stream,long fence)throws SQLException{
  relayTx(scope,c->{
   try(PreparedStatement p=c.prepareStatement("UPDATE medicuria_audit_relay.streams SET lease_owner=NULL,lease_until=NULL WHERE cell_id=? AND facility_id=? AND stream_id=? AND lease_owner=? AND fence=?")){
    p.setObject(1,scope.cell());p.setObject(2,scope.facility());p.setObject(3,stream);p.setObject(4,worker);p.setLong(5,fence);return p.executeUpdate();
   }
  });
 }
 private record Head(Evidence.Envelope envelope,String keyId,String signature,int attempts){}
 /** The oldest event of a stream that is not delivered. Null when there is none or its next attempt is not due yet. */
 private Head head(Evidence.Scope scope,UUID stream)throws SQLException{
  Instant now=clock.instant();
  return relayTx(scope,c->{
   try(PreparedStatement p=c.prepareStatement("SELECT source_id,source_event_id,source_actor,subject_ref,sequence,action,outcome,payload_sha256,proof_id,occurred_at,signature_key_id,signature_b64,attempts,next_attempt_at "+
     "FROM medicuria_audit_relay.deliveries WHERE cell_id=? AND facility_id=? AND stream_id=? AND status<>'DELIVERED' ORDER BY sequence LIMIT 1")){
    p.setObject(1,scope.cell());p.setObject(2,scope.facility());p.setObject(3,stream);
    try(ResultSet r=p.executeQuery()){
     if(!r.next())return null;
     Timestamp due=r.getTimestamp(14);
     if(due!=null&&due.toInstant().isAfter(now))return null;
     return new Head(new Evidence.Envelope(stream,r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getObject(4,UUID.class),r.getLong(5),
      r.getString(6),r.getString(7),r.getString(8),r.getObject(9,UUID.class),r.getTimestamp(10).toInstant()),r.getString(11),r.getString(12),r.getInt(13));
    }
   }
  });
 }
 /** Delivers one stream strictly in order while this worker holds it. The first event that fails stops the stream: the chain must not have a gap. */
 private int[] deliver(Evidence.Scope scope,UUID stream)throws SQLException{
  int[] out=new int[4];
  Instant taken=clock.instant();
  Long fence=lease(scope,stream,null);
  if(fence==null)return out;
  try{
   for(int n=0;n<policy.maxPerStream();n++){
    Head h=head(scope,stream);
    if(h==null)break;
    // Renewed once half of it is gone. Renewing it before every event made one more write to the disk of both databases for each audit record; record()
    // still refuses a worker whose fence is no longer the current one.
    Instant now=clock.instant();
    if(!now.isBefore(taken.plusSeconds(policy.leaseSeconds()/2))){
     if(lease(scope,stream,fence)==null)break;
     taken=now;
    }
    long started=System.nanoTime();
    Http.Outcome o=audit.send(scope,h.envelope(),h.keyId(),h.signature());
    // Nothing written: another worker holds the stream now. Going on would send the same event again and count it as delivered.
    if(record(scope,stream,fence,h,o)==0)break;
    if(o.result()==Http.Result.DELIVERED){out[0]++;if(!pace(started))break;continue;}
    switch(o.result()){case RETRY->out[1]++;case AWAITING_ATTESTATION->out[2]++;default->{out[3]++;report(null,scope,o.code());}}
    break;
   }
  }finally{release(scope,stream,fence);}
  return out;
 }
 /** Waits out the rest of this delivery's share of a second. False when the relay is asked to stop. */
 private boolean pace(long started){
  long left=1_000_000_000L/policy.deliveriesPerSecond()-(System.nanoTime()-started);
  if(left<=0)return true;
  try{Thread.sleep(Duration.ofNanos(left));return true;}catch(InterruptedException e){Thread.currentThread().interrupt();return false;}
 }

 // ---------------------------------------------------------------- reports for the activity log
 /** The state of every source for the technical health page of IT, and the key of each source id. Codes and counts only. */
 public void reportSources(){
  for(Evidence.Scope scope:scopes)try{
   List<Map<String,Object>> rows=relayTx(scope,c->{
    Map<UUID,Registry.Source> byStream=new HashMap<>();
    for(Registry.Source s:sources)byStream.put(Evidence.streamId(s,scope),s);
    List<Map<String,Object>> out=new ArrayList<>();
    try(PreparedStatement p=c.prepareStatement("SELECT s.stream_id,s.captured_until,s.capture_blocked_code,s.last_successful_poll_at,s.last_failed_poll_at,"+
      "(SELECT count(*) FROM medicuria_audit_relay.deliveries d WHERE d.cell_id=s.cell_id AND d.facility_id=s.facility_id AND d.stream_id=s.stream_id AND d.status<>'DELIVERED'),"+
      "h.status,h.last_error FROM medicuria_audit_relay.streams s LEFT JOIN LATERAL (SELECT d.status,d.last_error FROM medicuria_audit_relay.deliveries d WHERE d.cell_id=s.cell_id "+
      "AND d.facility_id=s.facility_id AND d.stream_id=s.stream_id AND d.status<>'DELIVERED' ORDER BY d.sequence LIMIT 1) h ON true");ResultSet r=p.executeQuery()){
     while(r.next()){
      Registry.Source s=byStream.remove(r.getObject(1,UUID.class));
      if(s==null)continue;
      Timestamp event=r.getTimestamp(2),good=r.getTimestamp(4),bad=r.getTimestamp(5);
      String capture=r.getString(3),error=capture!=null?capture:r.getString(8);
      boolean failing=bad!=null&&(good==null||bad.after(good));
      if(error==null&&failing)error="SOURCE_CAPTURE_FAILED";
      out.add(state(s,event,r.getLong(6),capture!=null||"BLOCKED".equals(r.getString(7)),error,good));
     }
    }
    for(Registry.Source s:byStream.values())out.add(state(s,null,0,false,"SOURCE_NOT_POLLED",null));
    return out;
   });
   String code=audit.report(scope,"sources",Map.of("sources",rows));
   if(code!=null)report(null,scope,code);
  }catch(SQLException e){report(null,scope,"RELAY_STATE_UNAVAILABLE");}
 }
 /** One line of the report on a source. */
 private static Map<String,Object> state(Registry.Source s,Timestamp event,long waiting,boolean blocked,String error,Timestamp polled){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("sourceId",s.sourceId());m.put("source",s.key());m.put("lastEventAt",event==null?null:event.toInstant().toString());m.put("waiting",waiting);
  m.put("blocked",blocked);m.put("lastError",error);m.put("lastPolledAt",polled==null?null:polled.toInstant().toString());
  return m;
 }
 static final String HR_SOURCE="m24.hr",ASSIGNMENT_SOURCE="m33.grants";
 /** Copies the departments of the staff to the log. When either place cannot be read nothing is sent: a half copy would move people out of view. */
 public void reportDepartments(){
  Connections hr=sourceDbs.get(HR_SOURCE),identity=sourceDbs.get(ASSIGNMENT_SOURCE);
  if(hr==null&&identity==null)return;
  List<String> settings=List.of("medicuria.cell","medicuria.facility");
  for(Evidence.Scope scope:scopes)try{
   List<Departments.HrStaff> staff=new ArrayList<>();List<Departments.Transfer> transfers=new ArrayList<>();List<Departments.Head> heads=new ArrayList<>();
   Map<UUID,String> codes=new HashMap<>();
   if(hr!=null)scoped(hr,settings,scope.cell(),scope,c->{
    staff.addAll(Departments.staff(c));transfers.addAll(Departments.transfers(c));heads.addAll(Departments.heads(c));codes.putAll(Departments.codes(c));return null;
   });
   List<Departments.Assignment> assignments=identity==null?List.of():scoped(identity,settings,scope.cell(),scope,Departments::assignments);
   var now=Departments.build(staff,transfers,heads,codes,assignments,clock.instant());
   List<Map<String,Object>> periods=new ArrayList<>(),chiefs=new ArrayList<>();
   for(var p:now.staff()){
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("staffRef",p.staffRef());m.put("departmentCode",p.departmentCode());m.put("from",p.from()==null?null:p.from().toString());m.put("to",p.to()==null?null:p.to().toString());
    periods.add(m);
   }
   for(var h:now.heads())chiefs.add(Map.of("staffRef",h.staffRef(),"departmentCode",h.departmentCode()));
   String code=audit.report(scope,"departments",Map.of("staff",periods,"heads",chiefs));
   if(code!=null)report(null,scope,code);
  }catch(SQLException|RuntimeException e){report(null,scope,"DEPARTMENTS_NOT_READ");}
 }

 /** Written only by the holder of the current fence, so a worker that lost its lease cannot overwrite a newer result. Zero when nothing was written. */
 private int record(Evidence.Scope scope,UUID stream,long fence,Head h,Http.Outcome o)throws SQLException{
  Instant now=clock.instant();
  long factor=1L<<Math.min(20,h.attempts());
  Duration wait=policy.baseBackoff().multipliedBy(factor);if(wait.compareTo(policy.maxBackoff())>0)wait=policy.maxBackoff();
  Instant next=now.plus(wait);
  return relayTx(scope,c->{
   String status=switch(o.result()){case DELIVERED->"DELIVERED";case AWAITING_ATTESTATION->"AWAITING_ATTESTATION";case BLOCKED->"BLOCKED";case RETRY->"PENDING";};
   boolean done=o.result()==Http.Result.DELIVERED;
   try(PreparedStatement p=c.prepareStatement("UPDATE medicuria_audit_relay.deliveries d SET status=?,attempts=attempts+1,last_error=?,next_attempt_at=?,delivered_at=? "+
     "WHERE d.cell_id=? AND d.facility_id=? AND d.stream_id=? AND d.sequence=? AND d.status<>'DELIVERED' AND EXISTS(SELECT 1 FROM medicuria_audit_relay.streams s "+
     "WHERE s.cell_id=d.cell_id AND s.facility_id=d.facility_id AND s.stream_id=d.stream_id AND s.lease_owner=? AND s.fence=?)")){
    p.setString(1,status);p.setString(2,o.code());p.setTimestamp(3,done?null:Timestamp.from(next));p.setTimestamp(4,done?Timestamp.from(now):null);
    p.setObject(5,scope.cell());p.setObject(6,scope.facility());p.setObject(7,stream);p.setLong(8,h.envelope().sequence());p.setObject(9,worker);p.setLong(10,fence);
    return p.executeUpdate();
   }
  });
 }

 /** The state of every stream. A source that was never read is listed as blocked, so it cannot be overlooked. */
 public List<StreamStatus> status()throws SQLException{
  List<StreamStatus> out=new ArrayList<>();
  for(Evidence.Scope scope:scopes)out.addAll(relayTx(scope,c->{
   List<StreamStatus> rows=new ArrayList<>();
   Set<UUID> expectedStreams=new HashSet<>();
   for(Registry.Source source:sources)expectedStreams.add(Evidence.streamId(source,scope));
   try(PreparedStatement p=c.prepareStatement("SELECT s.source_key,s.stream_id,count(*) FILTER(WHERE d.status='PENDING'),count(*) FILTER(WHERE d.status='AWAITING_ATTESTATION'),"+
     "count(*) FILTER(WHERE d.status='BLOCKED'),count(*) FILTER(WHERE d.status='DELIVERED'),min(d.captured_at) FILTER(WHERE d.status<>'DELIVERED'),"+
     "(array_agg(d.last_error ORDER BY d.sequence) FILTER(WHERE d.status<>'DELIVERED'))[1],s.capture_blocked_code,s.last_successful_poll_at,s.last_failed_poll_at "+
     "FROM medicuria_audit_relay.streams s LEFT JOIN medicuria_audit_relay.deliveries d ON d.cell_id=s.cell_id AND d.facility_id=s.facility_id AND d.stream_id=s.stream_id "+
     "GROUP BY s.source_key,s.stream_id,s.capture_blocked_code,s.last_successful_poll_at,s.last_failed_poll_at ORDER BY s.source_key")){
    try(ResultSet r=p.executeQuery()){
     while(r.next()){Timestamp t=r.getTimestamp(7);
      String captureBlocked=r.getString(9);Timestamp poll=r.getTimestamp(10),failure=r.getTimestamp(11);
      rows.add(new StreamStatus(scope.cell(),scope.facility(),r.getString(1),r.getObject(2,UUID.class),r.getLong(3),r.getLong(4),r.getLong(5)+(captureBlocked==null?0:1),r.getLong(6),t==null?null:t.toInstant(),captureBlocked==null?r.getString(8):captureBlocked,poll==null?null:poll.toInstant(),failure==null?null:failure.toInstant(),expectedStreams.contains(r.getObject(2,UUID.class))));}
    }
   }
   Set<UUID> observed=new HashSet<>();
   for(StreamStatus row:rows)observed.add(row.streamId());
   for(Registry.Source source:sources){
    UUID expected=Evidence.streamId(source,scope);
    if(!observed.contains(expected))rows.add(new StreamStatus(scope.cell(),scope.facility(),source.key(),expected,0,0,1,0,null,"SOURCE_NOT_POLLED",null,null,true));
   }
   return rows;
  }));
  return out;
 }
 /** Healthy only when nothing is blocked and nothing has waited longer than the allowed delay. */
 public static boolean healthy(List<StreamStatus> streams,Instant now,Duration maxAge){
  return healthy(streams,now,maxAge,maxAge);
 }
 /** Healthy means nothing is blocked, every source was read recently with success, and nothing waits longer than allowed. */
 public static boolean healthy(List<StreamStatus> streams,Instant now,Duration maxAge,Duration maxPollAge){
  if(maxAge.isNegative()||maxPollAge.isNegative()||maxPollAge.isZero())return false;
  return streams.stream().anyMatch(StreamStatus::pollRequired)&&streams.stream().allMatch(s->s.blocked()==0&&(!s.pollRequired()||s.lastSuccessfulPollAt()!=null&&
   (s.lastFailedPollAt()==null||s.lastSuccessfulPollAt().isAfter(s.lastFailedPollAt()))&&
   !s.lastSuccessfulPollAt().isAfter(now)&&!s.lastSuccessfulPollAt().plus(maxPollAge).isBefore(now))&&(s.oldestUndelivered()==null||!s.oldestUndelivered().plus(maxAge).isBefore(now)));
 }
}
