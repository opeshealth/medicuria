package org.medicuria.pharmacy;

import java.io.IOException;
import java.math.BigDecimal;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Carries M08 order changes and release stops from clinical_outbox to M13's /feed/orders and /feed/stop-requests (contract section 6). GATED BUILD, Issue #71: does nothing while the M13 gate is closed.
 * Modelled on the M34 audit relay: keyset capture with an overlap into durable state, leased delivery, backoff, and health that reports a failure rather than an empty queue.
 * Unlike M34, events do not form a chain, so one undeliverable event never holds back another. Stops go first and are never given up on, because a stop that does not arrive leaves an unsafe handover possible.
 * The relay stores identifiers, counters, and the patient label and medicine code the pharmacy queue shows. Order content is read from the immutable M08 version row at delivery and is exact: nothing is defaulted, rounded or converted.
 */
public final class FeedRelay {
 @FunctionalInterface public interface Connections{Connection open()throws SQLException;}
 @FunctionalInterface public interface Tokens{String token(Scope scope)throws Exception;}
 /** M08 scopes by tenant and facility, M13 by cell and facility. The pair is deployment configuration. */
 public record Scope(UUID cell,UUID tenant,UUID facility){public Scope{Objects.requireNonNull(cell);Objects.requireNonNull(tenant);Objects.requireNonNull(facility);}}
 public record Policy(Duration captureOverlap,int batch,int leaseSeconds,Duration baseBackoff,Duration maxBackoff){
  public Policy{if(batch<1||batch>1000||leaseSeconds<15||leaseSeconds>600)throw new IllegalArgumentException("relay_policy");}
  /** Delivery mechanics only. No clinical timer lives here. */
  /** Longer than any honest round, also one in which every call runs into its time limit: a relay silent for longer hangs. */
  static final Duration HUNG=Duration.ofSeconds(900);
  public static Policy standard(){return new Policy(Duration.ofSeconds(900),200,60,Duration.ofSeconds(2),Duration.ofSeconds(300));}
 }
 public record Summary(boolean dark,int captured,int delivered,int skipped,int retrying,int blocked){}
 public record ScopeStatus(UUID cell,UUID facility,long pending,long blocked,long delivered,long skipped,Instant oldestUndelivered,String lastError,Instant lastCaptureAt,String lastCaptureError){}
 public enum Result{DELIVERED,RETRY,BLOCKED}
 public record Outcome(Result result,String code){}

 static final String READER_ROLE="medicuria_m13_feed_reader";
 private static final JsonMapper JSON=JsonMapper.builder().build();
 private static final String S="medicuria_pharmacy.",ORDER_EVENT="medication.order.changed",STOP_EVENT="medication.release.stop_requested";
 private static final int MAX_CLAIMS_PER_PASS=20;
 /** An order the department supplies from its own stock (clinical rule medication.ward_orders_from_department_stock): it is noted as left out and never sent, so the queue holds only patients who are not admitted. */
 static final String DEPARTMENT_STOCK_ORDER="DEPARTMENT_STOCK_ORDER";
 /** Whether the prescribing service marked this order event as supplied from department stock. An event without the mark (every one before the rule existed) is the pharmacy's. */
 static boolean fromDepartmentStock(JsonNode orderEvent){return "DEPARTMENT_STOCK".equals(orderEvent.path("supplySource").asString(""));}
 /** How often a refused stop, hold or cancellation of a prescription is sent before a person has to look: about 13 minutes, inside the 15 after which the relay counts as late. */
 static final int CLOSING_TRIES=10;

 private final Connections pharmacyDb,sourceDb;private final List<Scope> scopes;private final Client client;private final PharmacyModuleGate gate;private final Policy policy;private final Clock clock;
 private final UUID worker=UUID.randomUUID();

 public FeedRelay(Connections pharmacyDb,Connections sourceDb,List<Scope> scopes,Client client,PharmacyModuleGate gate,Policy policy,Clock clock){
  if(scopes.isEmpty())throw new IllegalStateException("relay_scopes_not_configured");
  this.pharmacyDb=pharmacyDb;this.sourceDb=sourceDb;this.scopes=List.copyOf(scopes);this.client=Objects.requireNonNull(client);this.gate=Objects.requireNonNull(gate);this.policy=policy;this.clock=clock;
 }

 private PrescriberNotices prescribers;
 /** Who hears of a refused prescription; null: nobody, and it only stands on the lists. Set once, before the first pass. */
 FeedRelay withPrescribers(PrescriberNotices notices){prescribers=notices;return this;}

 interface Work<T>{T run(Connection c)throws SQLException;}
 /** One transaction with two scope values that end with it. Any fault rolls it back. */
 private <T> T scoped(Connections db,String first,String firstValue,String second,String secondValue,Work<T> w)throws SQLException{
  try(Connection c=db.open()){
   c.setAutoCommit(false);
   try(PreparedStatement s=c.prepareStatement("SELECT set_config(?,?,true),set_config(?,?,true)")){s.setString(1,first);s.setString(2,firstValue);s.setString(3,second);s.setString(4,secondValue);s.executeQuery();}
   try{T out=w.run(c);c.commit();return out;}catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){}throw e;}
  }
 }
 <T> T local(Scope s,Work<T> w)throws SQLException{return scoped(pharmacyDb,"medicuria.cell",s.cell().toString(),"medicuria.facility",s.facility().toString(),w);}
 private <T> T source(Scope s,Work<T> w)throws SQLException{return scoped(sourceDb,"app.tenant_id",s.tenant().toString(),"app.facility_id",s.facility().toString(),w);}
 private static void report(Scope s,String code){System.err.println("{\"level\":\"ERROR\",\"event\":\"m13_feed_relay\",\"code\":\""+code+"\",\"cell\":\""+s.cell()+"\",\"facility\":\""+s.facility()+"\"}");}

 /** Wait before the next pass: back to base after a pass that captured or delivered an order, otherwise doubled up to idleMax. */
 static Duration nextPollDelay(Summary pass,Duration current,Duration base,Duration idleMax){
  if(pass.captured()>0||pass.delivered()>0||pass.skipped()>0)return base;
  Duration doubled=current.multipliedBy(2);
  return doubled.compareTo(idleMax)>0?idleMax:doubled;
 }

 private volatile boolean stateKept=true;
 /** Whether the last pass could read and write the relay's own records. A source or a receiver that is away does not count: that is a finished pass. */
 boolean stateKept(){return stateKept;}
 /** One pass over every scope. Checks the gate first. The gate reads the process environment, so revoking it takes effect when the process restarts. */
 public Summary runOnce(){
  stateKept=true;
  if(gate.authorizationRef().isEmpty())return new Summary(true,0,0,0,0,0);
  int captured=0;int[] totals=new int[4];
  for(Scope s:scopes){
   try{captured+=capture(s);markCapture(s,null);}
   catch(SQLException|RuntimeException e){report(s,"SOURCE_CAPTURE_FAILED");markCaptureQuietly(s,"SOURCE_CAPTURE_FAILED");}
   try{
    for(int n=0;n<MAX_CLAIMS_PER_PASS;n++){
     List<Row> rows=claim(s);
     if(rows.isEmpty())break;
     for(Row r:rows){if(gate.authorizationRef().isEmpty())break;deliver(s,r,totals);}
    }
   }catch(SQLException e){stateKept=false;report(s,"RELAY_STATE_UNAVAILABLE");}
   if(prescribers!=null)prescribers.tell(this,s);
  }
  return new Summary(false,captured,totals[0],totals[1],totals[2],totals[3]);
 }

 // ---------------------------------------------------------------- capture
 private record Event(UUID id,String type,Instant at,String payload){}

 /** created_at is the transaction time, so a row can appear behind one already read. Each pass re-reads an overlap window, and the primary key makes that harmless. */
 int capture(Scope s)throws SQLException{
  Instant watermark=local(s,c->{
   try(PreparedStatement p=c.prepareStatement("INSERT INTO "+S+"feed_relay_cursors(cell_id,facility_id) VALUES(?,?) ON CONFLICT DO NOTHING")){p.setObject(1,s.cell());p.setObject(2,s.facility());p.executeUpdate();}
   try(PreparedStatement p=c.prepareStatement("SELECT captured_until FROM "+S+"feed_relay_cursors WHERE cell_id=? AND facility_id=?")){
    p.setObject(1,s.cell());p.setObject(2,s.facility());
    try(ResultSet r=p.executeQuery()){r.next();Timestamp t=r.getTimestamp(1);return t==null?null:t.toInstant();}
   }
  });
  Instant from=watermark==null?Instant.EPOCH:watermark.minus(policy.captureOverlap()),high=watermark,lastAt=from;
  UUID lastId=new UUID(0,0);int total=0;
  while(true){
   Instant pageAt=lastAt;UUID pageId=lastId;
   List<Event> page=source(s,c->read(c,s,pageAt,pageId));
   if(page.isEmpty())break;
   total+=enqueue(s,page);
   Event last=page.getLast();lastAt=last.at();lastId=last.id();
   if(high==null||lastAt.isAfter(high))high=lastAt;
   if(page.size()<policy.batch())break;
  }
  if(high!=null&&!high.equals(watermark)){
   Instant done=high;
   local(s,c->{
    try(PreparedStatement p=c.prepareStatement("UPDATE "+S+"feed_relay_cursors SET captured_until=GREATEST(captured_until,?) WHERE cell_id=? AND facility_id=?")){p.setTimestamp(1,Timestamp.from(done));p.setObject(2,s.cell());p.setObject(3,s.facility());return p.executeUpdate();}
   });
  }
  return total;
 }
 /** The next page of prescription and stop events after the cursor, in the order they were written. */
 private List<Event> read(Connection c,Scope s,Instant after,UUID afterId)throws SQLException{
  List<Event> out=new ArrayList<>();
  try(PreparedStatement p=c.prepareStatement("SELECT event_id,event_type,created_at,payload::text FROM clinical_outbox WHERE tenant_id=? AND facility_id=? AND event_type IN(?,?) AND (created_at,event_id)>(?,?::uuid) ORDER BY created_at,event_id LIMIT ?")){
   p.setQueryTimeout(30);p.setObject(1,s.tenant());p.setObject(2,s.facility());p.setString(3,ORDER_EVENT);p.setString(4,STOP_EVENT);p.setTimestamp(5,Timestamp.from(after));p.setObject(6,afterId);p.setInt(7,policy.batch());
   try(ResultSet r=p.executeQuery()){while(r.next())out.add(new Event(r.getObject(1,UUID.class),r.getString(2),r.getTimestamp(3).toInstant(),r.getString(4)));}
  }
  return out;
 }
 /**
  * Copies events into the delivery table. An event already there is skipped. One that cannot be read is kept as BLOCKED, so that it is seen and not
  * lost.
  */
 private int enqueue(Scope s,List<Event> page)throws SQLException{
  return local(s,c->{
   int added=0;
   try(PreparedStatement p=c.prepareStatement("INSERT INTO "+S+"feed_deliveries(cell_id,facility_id,source_event_id,kind,order_ref,order_version,dispense_id,occurred_at,status,last_error) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING")){
    for(Event e:page){
     boolean stop=STOP_EVENT.equals(e.type());
     UUID order=null,dispense=null;Long version=null;boolean lift=false,ward=false;
     try{
      JsonNode n=JSON.readTree(e.payload());
      if(stop){
       dispense=UUID.fromString(n.path("dispenseId").asString(""));
       // The new check of the order passed: this event ends the stop with that number (V1581). An unreadable number is kept as blocked, and the stop stays.
       lift=n.path("lifted").asBoolean(false);
       if(lift){if(!n.path("stopNumber").isIntegralNumber())throw new IllegalArgumentException();version=n.path("stopNumber").asLong();}
      }
      else{order=UUID.fromString(n.path("orderId").asString(""));if(!n.path("version").isIntegralNumber())throw new IllegalArgumentException();version=n.path("version").asLong();ward=fromDepartmentStock(n);}
     }catch(RuntimeException x){order=null;dispense=null;version=null;ward=false;}
     boolean malformed=stop?dispense==null:order==null;
     int i=1;p.setObject(i++,s.cell());p.setObject(i++,s.facility());p.setObject(i++,e.id());p.setString(i++,lift?"LIFT":stop?"STOP":"ORDER");p.setObject(i++,order);
     if(version==null)p.setNull(i++,Types.BIGINT);else p.setLong(i++,version);
     p.setObject(i++,dispense);p.setTimestamp(i++,Timestamp.from(e.at()));
     // The source stamps the supply on the order when it is written and never changes it, so every version of such an order is left out and none was ever sent.
     p.setString(i++,malformed?"BLOCKED":ward?"SKIPPED":"PENDING");p.setString(i,malformed?"MALFORMED_SOURCE_EVENT":ward?DEPARTMENT_STOCK_ORDER:null);
     added+=p.executeUpdate();
    }
   }
   return added;
  });
 }
 /** Notes when the source was last read, or why it could not be. A failure keeps the time of the last good reading. */
 private void markCapture(Scope s,String error)throws SQLException{
  Instant now=clock.instant();
  local(s,c->{
   try(PreparedStatement p=c.prepareStatement("INSERT INTO "+S+"feed_relay_cursors AS k(cell_id,facility_id,last_capture_at,last_capture_error) VALUES(?,?,?,?) ON CONFLICT (cell_id,facility_id) DO UPDATE SET last_capture_at=COALESCE(EXCLUDED.last_capture_at,k.last_capture_at),last_capture_error=EXCLUDED.last_capture_error")){
    p.setObject(1,s.cell());p.setObject(2,s.facility());p.setTimestamp(3,error==null?Timestamp.from(now):null);p.setString(4,error);return p.executeUpdate();
   }
  });
 }
 private void markCaptureQuietly(Scope s,String error){try{markCapture(s,error);}catch(SQLException e){stateKept=false;report(s,"RELAY_STATE_UNAVAILABLE");}}

 // ---------------------------------------------------------------- delivery
 record Row(UUID eventId,String kind,UUID orderRef,Long orderVersion,UUID dispenseId,int attempts,Instant occurredAt){}
 /** Decodes one claimed delivery. wasNull() is read straight after getLong(4): it reports on the last column read. */
 static Row claimRow(ResultSet r)throws SQLException{UUID event=r.getObject(1,UUID.class);String kind=r.getString(2);UUID ref=r.getObject(3,UUID.class);long v=r.getLong(4);Long version=r.wasNull()?null:v;return new Row(event,kind,ref,version,r.getObject(5,UUID.class),r.getInt(6),r.getTimestamp(7).toInstant());}

 /** Leases due rows. attempts is advanced here and doubles as the fence: a worker whose lease expired can no longer write a result. */
 private List<Row> claim(Scope s)throws SQLException{
  Instant now=clock.instant();
  List<Row> rows=local(s,c->{
   String pick="SELECT cell_id,facility_id,source_event_id FROM "+S+"feed_deliveries WHERE status='PENDING' AND (next_attempt_at IS NULL OR next_attempt_at<=?) AND (lease_until IS NULL OR lease_until<=?) "+
    "ORDER BY (kind='STOP') DESC,occurred_at,source_event_id LIMIT ? FOR UPDATE SKIP LOCKED";
   try(PreparedStatement p=c.prepareStatement("UPDATE "+S+"feed_deliveries d SET lease_owner=?,lease_until=?,attempts=d.attempts+1 FROM ("+pick+") x WHERE d.cell_id=x.cell_id AND d.facility_id=x.facility_id AND d.source_event_id=x.source_event_id "+
     "RETURNING d.source_event_id,d.kind,d.order_ref,d.order_version,d.dispense_id,d.attempts,d.occurred_at")){
    p.setObject(1,worker);p.setTimestamp(2,Timestamp.from(now.plusSeconds(policy.leaseSeconds())));p.setTimestamp(3,Timestamp.from(now));p.setTimestamp(4,Timestamp.from(now));p.setInt(5,policy.batch());
    List<Row> out=new ArrayList<>();
    try(ResultSet r=p.executeQuery()){
     while(r.next())out.add(claimRow(r));
    }
    return out;
   }
  });
  rows.sort(Comparator.comparing((Row r)->!"STOP".equals(r.kind())).thenComparing(Row::occurredAt).thenComparing(Row::eventId));
  return rows;
 }
 /** Sends one event to the pharmacy and records the outcome: delivered, try again, or blocked for a person to look at. A database fault means try again. */
 private void deliver(Scope s,Row r,int[] totals)throws SQLException{
  Outcome o;boolean skipped=false;Map<String,Object> shown=Map.of();
  try{
   if("STOP".equals(r.kind()))o=classifyStop(client.stop(s,r.eventId(),r.dispenseId()));
   else if("LIFT".equals(r.kind()))o=classifyStop(client.lift(s,r.eventId(),r.dispenseId(),r.orderVersion())); // until its stop has arrived it is sent again
   else{
    Feed feed=source(s,c->loadOrder(c,s,r));
    if(feed.shown()!=null)shown=feed.shown();
    if(feed.skip()!=null){o=new Outcome(Result.DELIVERED,feed.skip());skipped=true;}
    else if(feed.refusal()!=null)o=new Outcome(Result.BLOCKED,feed.refusal());
    else o=closingAgain(classifyOrder(client.order(s,r.eventId(),r.orderRef(),feed.body())),feed.body(),r.attempts());
   }
  }catch(SQLException|RuntimeException e){o=new Outcome(Result.RETRY,"SOURCE_UNAVAILABLE");}
  record(s,r,o,skipped,shown);
  switch(o.result()){
   case DELIVERED->totals[skipped?1:0]++;
   case RETRY->totals[2]++;
   case BLOCKED->{totals[3]++;report(s,o.code());}
  }
 }
 /** {@code shown}: what the delivery keeps to name the prescription; the sent order itself, or the patient and medicine of one that is not sent. */
 record Feed(Map<String,Object> body,String skip,String refusal,Map<String,Object> shown){
  Feed(Map<String,Object> body,String skip,String refusal){this(body,skip,refusal,body);}
 }

 /** Reads the order version the event names, so the pharmacy gets that version and not a later one. */
 private Feed loadOrder(Connection c,Scope s,Row r)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT v.status,v.formulary_entry_id,v.priority,v.dispense_quantity_value,v.dispense_unit_system,v.dispense_unit_code,o.patient_id,d.legal_name "+
    "FROM medication_order_versions v JOIN medication_orders o ON o.tenant_id=v.tenant_id AND o.facility_id=v.facility_id AND o.order_id=v.order_id LEFT JOIN patient_registration_demographics d ON d.tenant_id=o.tenant_id AND d.patient_id=o.patient_id WHERE v.tenant_id=? AND v.facility_id=? AND v.order_id=? AND v.version=?")){
   p.setObject(1,s.tenant());p.setObject(2,s.facility());p.setObject(3,r.orderRef());p.setLong(4,r.orderVersion());
   try(ResultSet x=p.executeQuery()){
    if(!x.next())throw new IllegalStateException("source_version_missing"); // written in the same transaction as the event, so this is transient or a wrong scope
    Feed feed=feedOf(r.eventId(),r.orderVersion(),x.getString(1),x.getObject(2,UUID.class),x.getString(3),x.getBigDecimal(4),x.getString(5),x.getString(6),x.getObject(7,UUID.class));
    named(feed,x.getString(8));
    return feed;
   }
  }
 }
 /** The pharmacy queue shows who the order is for: the recorded name of the patient of this order, nothing else. Without one the reference stays. */
 static void named(Feed feed,String legalName){
  if(feed.shown()==null||legalName==null||legalName.isBlank())return;
  String name=legalName.strip();
  feed.shown().put("patientLabel",name.length()>120?name.substring(0,120):name);
 }
 /** A draft never reaches pharmacy, and an order with no dispense quantity cannot be dispensed: it is listed as "quantity missing" (V572) until the doctor writes it. Every other non-active status closes the order at M13, so no new reservation can start. */
 static Feed feedOf(UUID event,long version,String status,UUID formularyEntry,String priority,BigDecimal quantity,String unitSystem,String unitCode,UUID patient){
  if("DRAFT".equals(status))return new Feed(null,"ORDER_DRAFT",null);
  if(quantity==null){
   // Stopped or finished before a quantity was written: nobody has to fill it any more.
   if(!"AUTHORIZED".equals(status))return new Feed(null,"ORDER_CLOSED",null);
   Map<String,Object> who=new LinkedHashMap<>();
   who.put("patientRef",patient);who.put("productCode",formularyEntry.toString().toUpperCase(Locale.ROOT));
   return new Feed(null,"NO_DISPENSE_QUANTITY",null,who);
  }
  BigDecimal exact=quantity.stripTrailingZeros();
  if(exact.scale()<0)exact=exact.setScale(0);
  if(exact.scale()>4||exact.precision()-exact.scale()>14)return new Feed(null,null,"QUANTITY_NOT_REPRESENTABLE");
  Map<String,Object> b=new LinkedHashMap<>();
  b.put("patientRef",patient);
  b.put("patientLabel",patient.toString()); // replaced by the recorded name when there is one, see named()
  b.put("orderVersion",version);
  b.put("productCode",formularyEntry.toString().toUpperCase(Locale.ROOT)); // the M30 formulary reference, carried opaquely; M13 stock is registered against the same code
  b.put("quantity",exact.toPlainString());
  b.put("unit",unitCode);b.put("unitSystem",unitSystem);b.put("unitCode",unitCode);
  b.put("priority",priority);
  b.put("status","AUTHORIZED".equals(status)?"ACTIVE":"CANCELLED");
  b.put("sourceStatus",status); // the prescriber's own word (HELD, CANCELLED, DISCONTINUED, COMPLETED), so the pharmacy can say why the order closed
  b.put("sourceEventId",event);
  return new Feed(b,null,null);
 }

 /** A stop is never given up on: anything but success is retried and shows in health as an ageing backlog. */
 static Outcome classifyStop(Response r){
  if(r.status()==200||r.status()==201)return new Outcome(Result.DELIVERED,null);
  if(r.status()==-1)return new Outcome(Result.RETRY,r.error());
  return new Outcome(Result.RETRY,code(r.status(),r.error()));
 }
 /** Delivery of an older or equal version after a newer one is a success: M13 already holds at least this version. */
 static Outcome classifyOrder(Response r){
  if(r.status()==200||r.status()==201)return new Outcome(Result.DELIVERED,null);
  if(r.status()==409&&"stale_order_version".equals(r.error()))return new Outcome(Result.DELIVERED,null);
  if(r.status()==-1)return new Outcome(Result.RETRY,r.error());
  if(r.status()==401||r.status()==403||r.status()==429||r.status()>=500)return new Outcome(Result.RETRY,code(r.status(),r.error()));
  return new Outcome(Result.BLOCKED,code(r.status(),r.error()));
 }
 /**
  * A version that ends or holds a prescription and is refused leaves the older version open at the pharmacy, where the medicine could still be handed over. So it is sent
  * again by itself, and only after the last try it waits for a person ("Not received by the pharmacy", with the reason and "Send again").
  */
 static Outcome closingAgain(Outcome o,Map<String,Object> body,int attempts){
  return o.result()==Result.BLOCKED&&"CANCELLED".equals(body.get("status"))&&attempts<CLOSING_TRIES?new Outcome(Result.RETRY,o.code()):o;
 }
 private static String code(int status,String error){
  String c=error==null?"HTTP_"+status:error.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9_]","_");
  return c.length()>64?c.substring(0,64):c;
 }
 /** {@code shown}: the order as it was sent. Its patient label and medicine code are kept with the delivery, so the list of prescriptions not received can name them (V569). */
 private void record(Scope s,Row r,Outcome o,boolean skipped,Map<String,Object> shown)throws SQLException{
  Instant now=clock.instant();
  long factor=1L<<Math.min(20,r.attempts()-1);
  Duration wait=policy.baseBackoff().multipliedBy(factor);if(wait.compareTo(policy.maxBackoff())>0)wait=policy.maxBackoff();
  Instant next=now.plus(wait);
  String status=o.result()==Result.DELIVERED?(skipped?"SKIPPED":"DELIVERED"):o.result()==Result.BLOCKED?"BLOCKED":"PENDING";
  boolean retry=o.result()==Result.RETRY,finished=o.result()==Result.DELIVERED;
  local(s,c->{
   try(PreparedStatement p=c.prepareStatement("UPDATE "+S+"feed_deliveries SET status=?,last_error=?,next_attempt_at=?,finished_at=?,patient_label=COALESCE(?,patient_label),product_code=COALESCE(?,product_code),patient_ref=COALESCE(?,patient_ref),lease_owner=NULL,lease_until=NULL WHERE cell_id=? AND facility_id=? AND source_event_id=? AND status='PENDING' AND lease_owner=? AND attempts=?")){
    p.setString(1,status);p.setString(2,o.code());p.setTimestamp(3,retry?Timestamp.from(next):null);p.setTimestamp(4,finished?Timestamp.from(now):null);
    p.setString(5,(String)shown.get("patientLabel"));p.setString(6,(String)shown.get("productCode"));p.setObject(7,shown.get("patientRef"),Types.OTHER);
    p.setObject(8,s.cell());p.setObject(9,s.facility());p.setObject(10,r.eventId());p.setObject(11,worker);p.setInt(12,r.attempts());return p.executeUpdate();
   }
  });
 }

 // ---------------------------------------------------------------- health
 public List<ScopeStatus> status()throws SQLException{
  List<ScopeStatus> out=new ArrayList<>();
  for(Scope s:scopes)out.add(local(s,c->{
   try(PreparedStatement p=c.prepareStatement("SELECT count(*) FILTER(WHERE d.status='PENDING'),count(*) FILTER(WHERE d.status='BLOCKED'),count(*) FILTER(WHERE d.status='DELIVERED'),count(*) FILTER(WHERE d.status='SKIPPED'),"+
     "min(d.captured_at) FILTER(WHERE d.status='PENDING'),(array_agg(d.last_error ORDER BY d.occurred_at) FILTER(WHERE d.status IN('PENDING','BLOCKED') AND d.last_error IS NOT NULL))[1],"+
     "(SELECT last_capture_at FROM "+S+"feed_relay_cursors k WHERE k.cell_id=? AND k.facility_id=?),(SELECT last_capture_error FROM "+S+"feed_relay_cursors k WHERE k.cell_id=? AND k.facility_id=?) "+
     "FROM "+S+"feed_deliveries d WHERE d.cell_id=? AND d.facility_id=?")){
    for(int i=0;i<3;i++){p.setObject(2*i+1,s.cell());p.setObject(2*i+2,s.facility());}
    try(ResultSet r=p.executeQuery()){
     r.next();Timestamp oldest=r.getTimestamp(5),capture=r.getTimestamp(7);
     return new ScopeStatus(s.cell(),s.facility(),r.getLong(1),r.getLong(2),r.getLong(3),r.getLong(4),oldest==null?null:oldest.toInstant(),r.getString(6),capture==null?null:capture.toInstant(),r.getString(8));
    }
   }
  }));
  return out;
 }
 /** Healthy needs a recent successful capture and no event waiting beyond the limit. A prescription the pharmacy refused waits for a person, who sees it on
  *  the pharmacy queue (OrderDeliveryService); it does not make the relay unhealthy for ever. A source that cannot be read is not an empty queue. */
 public static boolean healthy(List<ScopeStatus> scopes,Instant now,Duration maxAge){
  return scopes.stream().allMatch(s->s.lastCaptureError()==null&&s.lastCaptureAt()!=null&&!s.lastCaptureAt().plus(maxAge).isBefore(now)&&(s.oldestUndelivered()==null||!s.oldestUndelivered().plus(maxAge).isBefore(now)));
 }

 /** SQL a clinical-core owner applies once: read-only, only the medication feed events and the columns needed, and still limited to the facility the relay sets. */
 public static String sourceAuthoritySql(){
  String tenantFacility="tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid";
  return "BEGIN;\n"+
   "GRANT SELECT (tenant_id,facility_id,event_id,event_type,payload,created_at) ON clinical_outbox TO "+READER_ROLE+";\n"+
   "GRANT SELECT (tenant_id,facility_id,order_id,patient_id) ON medication_orders TO "+READER_ROLE+";\n"+
   "GRANT SELECT (tenant_id,facility_id,order_id,version,status,formulary_entry_id,priority,dispense_quantity_value,dispense_unit_system,dispense_unit_code) ON medication_order_versions TO "+READER_ROLE+";\n"+
   "GRANT SELECT (tenant_id,facility_id,patient_id,legal_name) ON patient_registration_demographics TO "+READER_ROLE+";\n"+
   "DROP POLICY IF EXISTS m13_feed_read ON patient_registration_demographics;\n"+
   "CREATE POLICY m13_feed_read ON patient_registration_demographics FOR SELECT TO "+READER_ROLE+" USING ("+tenantFacility+" AND EXISTS(SELECT 1 FROM medication_orders m WHERE m.tenant_id=patient_registration_demographics.tenant_id AND m.patient_id=patient_registration_demographics.patient_id));\n"+
   "DROP POLICY IF EXISTS m13_feed_read ON clinical_outbox;\n"+
   "CREATE POLICY m13_feed_read ON clinical_outbox FOR SELECT TO "+READER_ROLE+" USING ("+tenantFacility+" AND event_type IN('"+ORDER_EVENT+"','"+STOP_EVENT+"'));\n"+
   "DROP POLICY IF EXISTS m13_feed_read ON medication_orders;\n"+
   "CREATE POLICY m13_feed_read ON medication_orders FOR SELECT TO "+READER_ROLE+" USING ("+tenantFacility+");\n"+
   "DROP POLICY IF EXISTS m13_feed_read ON medication_order_versions;\n"+
   "CREATE POLICY m13_feed_read ON medication_order_versions FOR SELECT TO "+READER_ROLE+" USING ("+tenantFacility+");\n"+
   "COMMIT;\n";
 }

 // ---------------------------------------------------------------- HTTP
 /** status -1 means no response was received. */
 public record Response(int status,String error){}

 public static final class Client{
  private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
  private final String base;private final Tokens tokens;
  public Client(String baseUrl,Tokens tokens){
   if(baseUrl==null||!baseUrl.matches("https?://.+"))throw new IllegalStateException("relay_pharmacy_endpoint_not_configured");
   this.base=baseUrl.replaceAll("/+$","")+"/api/v1/pharmacy";this.tokens=Objects.requireNonNull(tokens);
  }
  /** The idempotency key derives from the event alone, so a retry after a lost response replays the first result. */
  private static String key(String kind,UUID event){return UUID.nameUUIDFromBytes(("medicuria-m13-feed|"+kind+"|"+event).getBytes(StandardCharsets.UTF_8)).toString();}
  Response stop(Scope s,UUID event,UUID dispense){
   return send(s,"POST","/feed/stop-requests",key("stop",event),Map.of("sourceEventId",event,"dispenseId",dispense));
  }
  Response lift(Scope s,UUID event,UUID dispense,long stopNumber){
   return send(s,"POST","/feed/stop-lifts",key("lift",event),Map.of("sourceEventId",event,"dispenseId",dispense,"stopNumber",stopNumber));
  }
  Response order(Scope s,UUID event,UUID order,Map<String,Object> body){
   return send(s,"PUT","/feed/orders/"+order,key("order",event),body);
  }
  /** One call to the pharmacy. The event id is the idempotency key, so a repeated delivery changes nothing. Status -1 means there was no answer. */
  private Response send(Scope s,String method,String path,String key,Map<String,Object> body){
   String bearer;
   try{bearer=tokens.token(s);}
   catch(InterruptedException x){Thread.currentThread().interrupt();return new Response(-1,"TOKEN_UNAVAILABLE");}
   catch(Exception x){return new Response(-1,"TOKEN_UNAVAILABLE");}
   HttpRequest req=HttpRequest.newBuilder(URI.create(base+path)).timeout(Duration.ofSeconds(10)).header("Authorization","Bearer "+bearer).header("Content-Type","application/json").header("Accept","application/json")
    .header("Idempotency-Key",key).method(method,HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body))).build();
   try{
    HttpResponse<String> r=http.send(req,HttpResponse.BodyHandlers.ofString());
    return new Response(r.statusCode(),errorCode(r.body()));
   }catch(InterruptedException x){Thread.currentThread().interrupt();return new Response(-1,"M13_UNREACHABLE");}
   catch(IOException x){return new Response(-1,"M13_UNREACHABLE");}
  }
  private static String errorCode(String body){
   try{JsonNode n=JSON.readTree(body);return n.hasNonNull("error")?n.get("error").asString():null;}catch(RuntimeException x){return null;}
  }
 }

 /** OAuth2 client credentials, per scope: the M13 feed grant is minted for one cell and facility, by the IdP. */
 public static final class ClientCredentials implements Tokens{
  private record Held(String token,Instant renewAt){}
  private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
  private final URI endpoint;private final String clientId,secret,audience;private final Clock clock;
  private final Map<Scope,Held> held=new ConcurrentHashMap<>();
  public ClientCredentials(String endpoint,String clientId,String secret,String audience,Clock clock){
   if(endpoint==null||!endpoint.startsWith("https://")||clientId==null||clientId.isBlank()||secret==null||secret.isBlank()||audience==null||audience.isBlank())
    throw new IllegalStateException("relay_token_endpoint_not_configured");
   this.endpoint=URI.create(endpoint);this.clientId=clientId;this.secret=secret;this.audience=audience;this.clock=clock;
  }
  @Override public String token(Scope s)throws Exception{
   Held h=held.get(s);Instant now=clock.instant();
   if(h!=null&&now.isBefore(h.renewAt()))return h.token();
   String form="grant_type=client_credentials&audience="+enc(audience)+"&medicuria_cell="+s.cell()+"&medicuria_facility="+s.facility();
   HttpRequest req=HttpRequest.newBuilder(endpoint).timeout(Duration.ofSeconds(10)).header("Content-Type","application/x-www-form-urlencoded")
    .header("Authorization","Basic "+Base64.getEncoder().encodeToString((enc(clientId)+":"+enc(secret)).getBytes(StandardCharsets.UTF_8)))
    .POST(HttpRequest.BodyPublishers.ofString(form)).build();
   HttpResponse<String> r=http.send(req,HttpResponse.BodyHandlers.ofString());
   if(r.statusCode()!=200)throw new IOException("token_endpoint_status");
   JsonNode n=JSON.readTree(r.body());
   if(!n.hasNonNull("access_token"))throw new IOException("token_missing");
   long ttl=n.hasNonNull("expires_in")?n.get("expires_in").asLong():0;
   held.put(s,new Held(n.get("access_token").asString(),now.plusSeconds(Math.max(0,ttl-60))));
   return n.get("access_token").asString();
  }
  private static String enc(String v){return URLEncoder.encode(v,StandardCharsets.UTF_8);}
 }
}
