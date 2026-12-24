package org.medicuria.statistics;

import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyHttpHandler;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * The patient records behind one statistics figure:
 *   GET /api/v1/clinical/statistics/{area}/records?indicator=&breakdown=&from=&to=&zone=&reason=&cursor=&limit=
 * Reached through {@link StatisticsHttpHandler}, which has already checked the method, the refused headers and the bearer.
 *
 * Authorised by the capability statistics:detail alone (statistics:read is not enough). The caller's roster grant lists no patients and is not used to
 * filter rows: the figure is a facility figure, so its records are the facility's records, read on a connection bound to the caller's tenant and
 * facility (row-level security applies) inside a READ ONLY transaction that is always rolled back.
 *
 * Every answer given to a verified caller, released or refused, is written to statistics_record_read_audit (V460) with who asked, which figure, which
 * period, the stated reason and how many rows left; never a row. Rows are sent only after their audit entry is committed: when it cannot be written,
 * nothing is released.
 */
final class StatRecordsEndpoint {
 static final int DEFAULT_LIMIT=50,REASON_MIN=10,REASON_MAX=200,VALUE_MAX=120,BREAKDOWN_MAX=1200,QUERY_MAX=8192;
 private static final Set<String> FIELDS=Set.of("indicator","breakdown","from","to","zone","reason","cursor","limit");
 private static final Pattern AREA=Pattern.compile("^[a-z][a-z0-9_]{1,31}$");
 private static final Pattern INDICATOR=Pattern.compile("^[a-z][a-z0-9_]{1,31}\\.[a-z][a-z0-9_]{0,79}$");
 private static final Pattern ZONE=Pattern.compile("^[A-Za-z][A-Za-z0-9_+/-]{0,63}$");
 private static final Pattern CURSOR=Pattern.compile("^[A-Za-z0-9_.~+/=:-]{1,512}$");
 private static final Pattern LIMIT=Pattern.compile("^[1-9][0-9]{0,2}$");
 private static final Pattern CONTROL=Pattern.compile("[\\x00-\\x1f\\x7f-\\x9f]");
 private static final System.Logger LOG=System.getLogger("org.medicuria.statistics");
 private static final String AUDIT="INSERT INTO statistics_record_read_audit(tenant_id,facility_id,audit_id,request_id,actor_id,occurred_at,outcome,answer_code,area,indicator,breakdown,"
  +"period_from,period_to,zone,reason,continued,total_rows,row_count) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)";

 private final BedOccupancyHttpHandler.ScopedConnections connections;private final Set<String> areas;

 StatRecordsEndpoint(BedOccupancyHttpHandler.ScopedConnections connections,Set<String> areas){
  this.connections=Objects.requireNonNull(connections);this.areas=Set.copyOf(areas);
 }

 /** What was asked, as far as it could be read. Refused requests are audited with the parts that were of the expected shape; the rest stays null. */
 static final class Asked {
  String area,indicator,breakdownJson,zone,reason,cursor,error;
  Map<String,String> breakdown=Map.of();
  StatPeriod period;
  int limit=DEFAULT_LIMIT;
  boolean continued;
 }

 // ------------------------------------------------------------------ reading the request

 /** Spaces tidied, then 10 to 200 characters with no control character and no angle bracket; null otherwise. */
 static String reason(String raw){
  if(raw==null)return null;
  String tidy=raw.replaceAll("\\s+"," ").strip();
  return tidy.length()<REASON_MIN||tidy.length()>REASON_MAX||!storable(tidy)?null:tidy;
 }
 private static boolean storable(String text){return !text.isEmpty()&&text.length()<=REASON_MAX&&!CONTROL.matcher(text).find()&&text.indexOf('<')<0&&text.indexOf('>')<0;}

 /** A strict reader of the one JSON shape accepted here: an object of string values. */
 private static final class Json {
  final String s;int i;
  Json(String s){this.s=s;}
  void ws(){while(i<s.length()&&" \t\r\n".indexOf(s.charAt(i))>=0)i++;}
  boolean eat(char c){ws();if(i<s.length()&&s.charAt(i)==c){i++;return true;}return false;}
  /** The next JSON string, or null when the text is not one. Null makes the caller refuse the whole field. */
  String str(){
   ws();
   if(i>=s.length()||s.charAt(i)!='"')return null;
   i++;
   StringBuilder b=new StringBuilder();
   while(i<s.length()){
    char c=s.charAt(i++);
    if(c=='"')return b.toString();
    if(c<0x20)return null;
    if(c!='\\'){b.append(c);continue;}
    if(i>=s.length())return null;
    char e=s.charAt(i++);
    switch(e){
     case '"','\\','/'->b.append(e);
     case 'b'->b.append('\b');
     case 'f'->b.append('\f');
     case 'n'->b.append('\n');
     case 'r'->b.append('\r');
     case 't'->b.append('\t');
     case 'u'->{
      if(i+4>s.length())return null;
      String hex=s.substring(i,i+4);
      if(!hex.matches("[0-9A-Fa-f]{4}"))return null;
      b.append((char)Integer.parseInt(hex,16));i+=4;
     }
     default->{return null;}
    }
   }
   return null;
  }
 }
 /**
  * A breakdown: a JSON object whose keys are breakdown keys of the contract, each once, each value 1 to 120 characters with no control character.
  * A sex is female or male only (the platform records two sexes; no record is ever in a third group). Sorted by key. Null for anything else.
  */
 static SortedMap<String,String> breakdown(String raw){
  if(raw==null||raw.length()>4000)return null;
  Json j=new Json(raw);
  if(!j.eat('{'))return null;
  TreeMap<String,String> out=new TreeMap<>();
  if(!j.eat('}')){
   do{
    String k=j.str();
    if(k==null||!j.eat(':'))return null;
    String v=j.str();
    if(v==null||!StatDims.KEYS.contains(k)||v.isEmpty()||v.length()>VALUE_MAX||CONTROL.matcher(v).find()||out.putIfAbsent(k,v)!=null)return null;
    if(k.equals("sex")&&!StatDims.SEXES.contains(v))return null;
   }while(j.eat(','));
   if(!j.eat('}'))return null;
  }
  j.ws();
  return j.i==raw.length()?out:null;
 }
 static String json(Map<String,String> m){
  StringBuilder b=new StringBuilder("{");boolean f=true;
  for(var e:m.entrySet()){if(!f)b.append(',');f=false;b.append(StatResult.json(e.getKey())).append(':').append(StatResult.json(e.getValue()));}
  return b.append('}').toString();
 }

 /**
  * Reads every field it can, then sets {@code error} to the first refusal: invalid_request (a field outside the contract, a repeated field, a malformed
  * query), reason_required, invalid_indicator, invalid_breakdown, invalid_period, invalid_zone, invalid_cursor, invalid_limit.
  */
 static Asked parse(String area,String rawQuery,Instant now){
  Asked q=new Asked();
  if(area!=null&&AREA.matcher(area).matches())q.area=area;
  Map<String,String> f=new HashMap<>();
  if(rawQuery!=null&&!rawQuery.isEmpty()){
   if(rawQuery.length()>QUERY_MAX){q.error="invalid_request";return q;}
   for(String part:rawQuery.split("&",-1)){
    int eq=part.indexOf('=');
    String k=eq<1?null:part.substring(0,eq);
    if(k==null||!FIELDS.contains(k)){q.error="invalid_request";continue;}
    String raw=part.substring(eq+1),v;
    try{
     // The reason and the breakdown are form text (a plus is a space). A zone such as Etc/GMT+1 and a cursor keep their plus sign.
     v=k.equals("reason")||k.equals("breakdown")?URLDecoder.decode(raw,StandardCharsets.UTF_8):URLDecoder.decode(raw.replace("+","%2B"),StandardCharsets.UTF_8);
    }catch(IllegalArgumentException e){q.error="invalid_request";continue;}
    if(f.putIfAbsent(k,v)!=null)q.error="invalid_request";
   }
  }
  String error=q.error;

  String typed=f.get("reason"),tidy=typed==null?null:typed.replaceAll("\\s+"," ").strip();
  q.reason=reason(typed);
  if(q.reason==null){
   if(tidy!=null&&storable(tidy))q.reason=tidy;
   if(error==null)error="reason_required";
  }

  String indicator=f.get("indicator");
  if(indicator!=null&&INDICATOR.matcher(indicator).matches())q.indicator=indicator;
  else if(error==null)error="invalid_indicator";

  if(f.containsKey("breakdown")){
   SortedMap<String,String> b=breakdown(f.get("breakdown"));
   String text=b==null?null:json(b);
   if(text==null||text.length()>BREAKDOWN_MAX){if(error==null)error="invalid_breakdown";}
   else{q.breakdown=Collections.unmodifiableSortedMap(b);q.breakdownJson=text;}
  }else q.breakdownJson="{}";

  String zone=f.get("zone");
  if(zone!=null&&ZONE.matcher(zone).matches())q.zone=zone;
  try{
   Map<String,String> period=new HashMap<>();
   for(String k:List.of("from","to","zone"))if(f.containsKey(k))period.put(k,f.get(k));
   q.period=StatisticsHttpHandler.period(period,now);
   q.zone=q.period.zone().getId();
  }catch(StatisticsHttpHandler.Invalid e){
   if(!"invalid_period".equals(e.code))q.zone=null;
   if(error==null)error=e.code;
  }

  String cursor=f.get("cursor");
  if(cursor!=null){
   q.continued=true;
   boolean ok=CURSOR.matcher(cursor).matches();
   if(ok)try{StatRecordsQuery.check(cursor);}catch(IllegalArgumentException e){ok=false;}
   if(ok)q.cursor=cursor;else if(error==null)error="invalid_cursor";
  }

  String limit=f.get("limit");
  if(limit!=null){
   if(LIMIT.matcher(limit).matches()&&Integer.parseInt(limit)<=StatRecordsQuery.MAX_LIMIT)q.limit=Integer.parseInt(limit);
   else if(error==null)error="invalid_limit";
  }
  q.error=error;
  return q;
 }

 // ------------------------------------------------------------------ answering

 private static String problem(int status,String code,String message){
  StringBuilder b=new StringBuilder("{\"status\":").append(status).append(",\"code\":").append(StatResult.json(code)).append(",\"error\":").append(StatResult.json(code));
  if(message!=null)b.append(",\"message\":").append(StatResult.json(message));
  return b.append('}').toString();
 }
 private static final Map<String,String> MESSAGES=Map.of(
  "permission_denied","Reading the patient records behind a figure needs the permission statistics:detail.",
  "reason_required","State why you need these patient records (10 to 200 characters).",
  "unknown_area","There is no statistics area with this name.",
  "restricted_source","Restricted source: the records behind this figure cannot be read facility-wide by this service.",
  "records_not_available","This figure is not counted from individual patient records, so there is no list behind it.",
  "unavailable","The patient records could not be read. Nothing was released.");

 /** Writes the audit entry of a refusal, then the refusal. A refusal releases nothing, so it is sent even when its audit entry cannot be written. */
 private void refuse(HttpExchange x,TrustedAccessContext a,Asked q,int status,String code,String outcome,String message,UUID rid,Instant now)throws IOException{
  try{audit(a,q,outcome,code,null,0,rid,now);}
  catch(SQLException|RuntimeException e){LOG.log(System.Logger.Level.WARNING,"statistics records audit of a refusal failed, request "+rid+", "+state(e));}
  ClinicalResponse.send(x,status,problem(status,code,message!=null?message:MESSAGES.get(code)),rid);
 }
 private static String state(Exception e){return e instanceof SQLException s?"SQLSTATE "+s.getSQLState():e.getClass().getName();}

 /** Lists the records behind one figure, or refuses. The audit row is committed first; without it nothing is sent. */
 void handle(HttpExchange x,TrustedAccessContext a,String area,String rawQuery,Instant now,UUID rid)throws IOException{
  Asked q=parse(area,rawQuery,now);
  if(!a.capabilities().contains(StatisticsHttpHandler.DETAIL)){refuse(x,a,q,403,"permission_denied","DENIED",null,rid,now);return;}
  if(q.error!=null){refuse(x,a,q,400,q.error,"INVALID",null,rid,now);return;}
  if(!areas.contains(area)){refuse(x,a,q,404,"unknown_area","NOT_AVAILABLE",null,rid,now);return;}
  if(!q.indicator.startsWith(area+".")){refuse(x,a,q,404,"records_not_available","NOT_AVAILABLE","This indicator is not a figure of the "+area+" area.",rid,now);return;}
  if(StatRecordsSources.restricted(q.indicator)){refuse(x,a,q,404,"restricted_source","NOT_AVAILABLE",null,rid,now);return;}
  Optional<StatRecordsSources.Source> source=StatRecordsSources.find(q.indicator,q.breakdown.keySet());
  if(source.isEmpty()){
   String why=StatRecordsSources.known(q.indicator)?"This breakdown of the figure does not select individual patient records.":null;
   refuse(x,a,q,404,"records_not_available","NOT_AVAILABLE",why,rid,now);return;
  }
  StatRecordsQuery.Page page;
  try{page=read(a,source.get(),q);}
  catch(SQLException e){
   LOG.log(System.Logger.Level.WARNING,"statistics records "+q.indicator+" failed, request "+rid+", SQLSTATE "+e.getSQLState());
   refuse(x,a,q,503,"unavailable","FAILED",null,rid,now);return;
  }
  try{audit(a,q,"RELEASED","ok",page.total(),page.rows().size(),rid,now);}
  catch(SQLException|RuntimeException e){
   // No audit entry, no release.
   LOG.log(System.Logger.Level.WARNING,"statistics records audit failed, nothing released, request "+rid+", "+state(e));
   ClinicalResponse.send(x,503,problem(503,"unavailable",MESSAGES.get("unavailable")),rid);return;
  }
  ClinicalResponse.send(x,200,body(q,page),rid);
 }

 /** One READ ONLY transaction on the caller's scoped connection, always rolled back. */
 private StatRecordsQuery.Page read(TrustedAccessContext a,StatRecordsSources.Source source,Asked q)throws SQLException{
  try(Connection c=connections.forActor(a).open()){
   if(c.getAutoCommit())throw new SQLException("explicit transaction required");
   try{
    try(Statement s=c.createStatement()){s.execute("SET TRANSACTION READ ONLY");s.execute("SET LOCAL statement_timeout = '15000ms'");}
    return StatRecordsQuery.read(c,source,q.breakdown,q.period,q.cursor,q.limit);
   }finally{try{c.rollback();}catch(SQLException ignored){/* the original failure is the one to report */}}
  }
 }

 /** One audit row in its own transaction on a newly scoped connection (the read's transaction was read-only and is rolled back). */
 private void audit(TrustedAccessContext a,Asked q,String outcome,String code,Long total,int rows,UUID rid,Instant now)throws SQLException{
  boolean released="RELEASED".equals(outcome);
  try(Connection c=connections.forActor(a).open()){
   if(c.getAutoCommit())throw new SQLException("explicit transaction required");
   boolean done=false;
   try(PreparedStatement s=c.prepareStatement(AUDIT)){
    s.setQueryTimeout(5);
    int i=1;
    s.setObject(i++,a.tenantId());s.setObject(i++,a.facilityId());s.setObject(i++,UUID.randomUUID());s.setObject(i++,rid);s.setObject(i++,a.actorId());
    s.setTimestamp(i++,Timestamp.from(now));s.setString(i++,outcome);s.setString(i++,code);
    s.setString(i++,q.area);s.setString(i++,q.indicator);
    s.setString(i++,q.breakdownJson);
    LocalDate from=q.period==null?null:q.period.from(),to=q.period==null?null:q.period.to();
    if(from==null){s.setNull(i++,Types.DATE);s.setNull(i++,Types.DATE);}else{s.setObject(i++,from);s.setObject(i++,to);}
    s.setString(i++,q.zone);s.setString(i++,q.reason);s.setBoolean(i++,q.continued);
    if(released&&total!=null)s.setLong(i++,total);else s.setNull(i++,Types.BIGINT);
    s.setInt(i,released?rows:0);
    s.executeUpdate();
    c.commit();done=true;
   }finally{if(!done)try{c.rollback();}catch(SQLException ignored){/* the original failure is the one to report */}}
  }
 }

 /** The contract's answer. Fields that do not apply to a record are null; an unknown age is null, never zero. */
 static String body(Asked q,StatRecordsQuery.Page page){
  StringBuilder b=new StringBuilder(256+page.rows().size()*256);
  b.append("{\"area\":").append(StatResult.json(q.area)).append(",\"indicator\":").append(StatResult.json(q.indicator)).append(",\"breakdown\":").append(json(q.breakdown))
   .append(",\"from\":").append(StatResult.json(q.period.from().toString())).append(",\"to\":").append(StatResult.json(q.period.to().toString()))
   .append(",\"zone\":").append(StatResult.json(q.period.zone().getId())).append(",\"total\":").append(page.total()).append(",\"rows\":[");
  boolean f=true;
  for(StatRecordsQuery.Row r:page.rows()){
   if(!f)b.append(',');f=false;
   b.append("{\"recordType\":").append(StatResult.json(r.recordType())).append(",\"recordId\":").append(StatResult.json(r.recordId()))
    .append(",\"occurredAt\":").append(StatResult.json(r.occurredAt()==null?null:r.occurredAt().toString()))
    .append(",\"patientId\":").append(StatResult.json(r.patientId()==null?null:r.patientId().toString()))
    .append(",\"healthId\":").append(StatResult.json(r.healthId())).append(",\"patientName\":").append(StatResult.json(r.patientName()))
    .append(",\"sex\":").append(StatResult.json(r.sex())).append(",\"ageYears\":").append(r.ageYears()==null?"null":r.ageYears().toString())
    .append(",\"place\":").append(StatResult.json(r.place())).append(",\"status\":").append(StatResult.json(r.status())).append('}');
  }
  return b.append("],\"nextCursor\":").append(StatResult.json(page.nextCursor())).append('}').toString();
 }
}
