package org.medicuria.statistics;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyHttpHandler;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * Hospital statistician: read-only facility aggregates over clinical-core's own tables (docs/statistics/STATISTICS_CONTRACT.md). Mount it at /api/v1/clinical/statistics.
 *   GET /api/v1/clinical/statistics                                   the area keys
 *   GET /api/v1/clinical/statistics/{area}?from=YYYY-MM-DD&to=YYYY-MM-DD&zone=IANA zone
 *   GET /api/v1/clinical/statistics/{area}/records?indicator=...&reason=...   the patient records behind one figure ({@link StatRecordsEndpoint}, statistics:detail)
 * Needs the capability statistics:read, which never implies a patient-level read. Scope comes only from the verified bearer: the area runs on a connection
 * bound to the caller's tenant and facility, in a READ ONLY transaction that is always rolled back. Scope-bearing headers and any query field other than
 * from, to and zone are refused. An error answer carries a stable code only, never SQL text.
 */
public final class StatisticsHttpHandler implements HttpHandler {
 public static final String PATH="/api/v1/clinical/statistics";
 /** View facility aggregates. */
 public static final String READ="statistics:read";
 /** The patient records behind a figure (the /records route only); audited on every read. */
 public static final String DETAIL="statistics:detail";
 public static final int MAX_DAYS=366;
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/clinical/statistics(?:/([^/]+)(/records)?)?$");
 private static final Pattern DATE=Pattern.compile("^[0-9]{4}-[0-9]{2}-[0-9]{2}$");
 private static final Pattern ZONE=Pattern.compile("^[A-Za-z][A-Za-z0-9_+/-]{0,63}$");
 private static final System.Logger LOG=System.getLogger("org.medicuria.statistics");
 private final BearerAdmission bearer;private final BedOccupancyHttpHandler.ScopedConnections connections;private final Clock clock;private final Map<String,StatArea> areas;private final StatRecordsEndpoint records;

 public StatisticsHttpHandler(BearerAdmission bearer,BedOccupancyHttpHandler.ScopedConnections connections,Clock clock,List<StatArea> areas){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);
  Map<String,StatArea> m=new LinkedHashMap<>();
  for(StatArea a:Objects.requireNonNull(areas)){
   String k=Objects.requireNonNull(a,"area").key();
   if(k==null||!k.matches("[a-z][a-z0-9_]{1,31}")||m.putIfAbsent(k,a)!=null)throw new IllegalArgumentException("statistics area key invalid or repeated: "+k);
  }
  this.areas=Collections.unmodifiableMap(m);
  this.records=new StatRecordsEndpoint(connections,m.keySet());
 }
 public static boolean handles(String rawPath){return rawPath!=null&&(rawPath.equals(PATH)||rawPath.startsWith(PATH+"/"));}

 static final class Invalid extends RuntimeException {
  final String code;
  Invalid(String code){super(code,null,false,false);this.code=code;}
 }
 /** from, to and zone, plus the hospital counting rules of {@link StatisticsAreas.Settings#PARAMETERS}, each at most once and nothing else: a field such as facility or tenant is refused, never ignored. */
 static Map<String,String> query(String raw){
  Map<String,String> q=new HashMap<>();
  if(raw==null||raw.isEmpty())return q;
  if(raw.length()>4000)throw new Invalid("invalid_request");
  for(String part:raw.split("&",-1)){
   int eq=part.indexOf('=');
   if(eq<1)throw new Invalid("invalid_request");
   String k=part.substring(0,eq),v;
   if(!Set.of("from","to","zone").contains(k)&&!StatisticsAreas.Settings.PARAMETERS.contains(k))throw new Invalid("invalid_request");
   // A zone such as Etc/GMT+1 keeps its plus sign; form decoding would turn it into a space.
   try{v=URLDecoder.decode(part.substring(eq+1).replace("+","%2B"),StandardCharsets.UTF_8);}catch(IllegalArgumentException e){throw new Invalid("invalid_request");}
   if(q.putIfAbsent(k,v)!=null)throw new Invalid("invalid_request");
  }
  return q;
 }
 private static LocalDate date(String v){
  if(v==null||!DATE.matcher(v).matches())throw new Invalid("invalid_period");
  try{return LocalDate.parse(v);}catch(DateTimeException e){throw new Invalid("invalid_period");}
 }
 /** Validates from, to and zone per the contract. Throws Invalid with invalid_period or invalid_zone. */
 static StatPeriod period(Map<String,String> q,Instant cutoff){
  ZoneId zone;String z=q.get("zone");
  if(z==null)zone=ZoneId.of("UTC");
  else{
   if(!ZONE.matcher(z).matches()||!ZoneId.getAvailableZoneIds().contains(z))throw new Invalid("invalid_zone");
   try{zone=ZoneId.of(z);}catch(DateTimeException e){throw new Invalid("invalid_zone");}
  }
  LocalDate from=date(q.get("from")),to=date(q.get("to"));
  if(to.isBefore(from))throw new Invalid("invalid_period");
  StatPeriod p=new StatPeriod(from,to,zone,cutoff);
  if(p.days()>MAX_DAYS)throw new Invalid("invalid_period");
  return p;
 }
 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}

 /** One request: route, refused headers, bearer, permission, period and counting rules, then the area. A failure answers a code, never SQL text. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawPath()==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   Matcher m=ROUTE.matcher(uri.getRawPath());
   if(!m.matches()){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   if(!x.getRequestMethod().equals("GET")){x.getResponseHeaders().set("Allow","GET");send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,ClinicalResponse.problem(406,"not_acceptable"),rid);return;}
   if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();
   // The records route has its own permission (statistics:detail), its own fields and its own audit.
   if(m.group(2)!=null){records.handle(x,a,m.group(1),uri.getRawQuery(),now,rid);return;}
   if(!a.capabilities().contains(READ)){send(x,403,ClinicalResponse.problem(403,"permission_denied"),rid);return;}
   String key=m.group(1);
   if(key==null){
    if(uri.getRawQuery()!=null){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    StringBuilder b=new StringBuilder("{\"areas\":[");boolean f=true;
    for(String k:areas.keySet()){if(!f)b.append(',');f=false;b.append(StatResult.json(k));}
    send(x,200,b.append("]}").toString(),rid);return;
   }
   StatArea area=areas.get(key);
   if(area==null){send(x,404,ClinicalResponse.problem(404,"unknown_area"),rid);return;}
   StatPeriod period;Map<String,String> q;
   try{q=query(uri.getRawQuery());period=period(q,now);}catch(Invalid e){send(x,400,ClinicalResponse.problem(400,e.code),rid);return;}
   // The hospital's counting rules arrive with the request (the web tier reads them from the administrator's settings); absent rules keep the standard defaults.
   Map<String,String> rules=new HashMap<>();
   for(String n:StatisticsAreas.Settings.PARAMETERS)if(q.containsKey(n))rules.put(n,q.get(n));
   if(!rules.isEmpty()){
    StatArea ruled=null;
    try{for(StatArea r:StatisticsAreas.all(StatisticsAreas.Settings.fromParameters(rules)))if(key.equals(r.key()))ruled=r;}
    catch(IllegalArgumentException e){send(x,400,ClinicalResponse.problem(400,"invalid_setting"),rid);return;}
    if(ruled!=null)area=ruled;
   }
   String body;
   try{body=run(a,area,period);}
   catch(SQLException e){
    // The state code only: a database message can quote a stored value.
    LOG.log(System.Logger.Level.WARNING,"statistics area "+key+" failed, request "+rid+", SQLSTATE "+e.getSQLState());
    send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);return;
   }
   send(x,200,body,rid);
  }catch(RuntimeException e){
   LOG.log(System.Logger.Level.WARNING,"statistics request "+rid+" failed: "+e.getClass().getName());
   send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);
  }
 }
 /** One READ ONLY transaction on the caller's scoped connection, 15 seconds per statement at most, always rolled back. */
 private String run(TrustedAccessContext a,StatArea area,StatPeriod period)throws SQLException{
  try(Connection c=connections.forActor(a).open()){
   if(c.getAutoCommit())throw new SQLException("explicit transaction required");
   try{
    try(Statement s=c.createStatement()){s.execute("SET TRANSACTION READ ONLY");s.execute("SET LOCAL statement_timeout = '15000ms'");}
    StatResult r=area.compute(c,period);
    if(r==null||!area.key().equals(r.area()))throw new IllegalStateException("statistics area answered for another area");
    return r.toJson();
   }finally{try{c.rollback();}catch(SQLException ignored){/* the original failure is the one to report */}}
  }
 }
}
