package org.medicuria.facility;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.http.StrictJson;
import org.medicuria.security.TrustedAccessContext;

/**
 * M04 ward/bed/occupancy HTTP adapter (opt-in; production OIDC/DB wiring is the integration lead's). Scope comes only from the verified bearer.
 *   GET  /api/v1/clinical/wards/occupancy                       POST /api/v1/clinical/wards                     {code,name}
 *   POST /api/v1/clinical/wards/{id}/beds                       {code}          GET  /api/v1/clinical/wards/{id}/beds
 *   POST /api/v1/clinical/beds/{id}/assignments                 {commandId,encounterId,patientId}
 *   POST /api/v1/clinical/beds/{id}/service                     {expectedRevision,inService}
 *   POST /api/v1/clinical/bed-assignments/{id}/release          {commandId,reason[,withoutPayment{basis,reason}]}
 *   POST /api/v1/clinical/encounters/{id}/bed-transfer          {commandId,toBedId,reason}
 *   GET  /api/v1/clinical/encounters/{id}/bed
 *   GET  /api/v1/clinical/wards/{id}/rounds                     POST /api/v1/clinical/wards/{id}/rounds        {commandId,bedId[,encounterId],roundType,check*,painScore,news2Score,escalationNeeded,note}
 *   POST /api/v1/clinical/beds/{id}/meta                        {expectedRevision,evs,iso,cohort,acuity,expectedDischarge}
 * Rounds and bed markers are stored by {@link WardBoardJdbc} (V481/R481).
 */
public final class BedOccupancyHttpHandler implements HttpHandler {
 public interface ScopedConnections { BedOccupancyJdbc.Connections forActor(TrustedAccessContext a); }
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/clinical/(?:(wards)(?:/(occupancy)|/("+U+")/(beds))?|(beds)/("+U+")/(assignments|service)|(bed-assignments)/("+U+")/(release)|(encounters)/("+U+")/(bed-transfer|bed))$");
 /** True when this handler owns the path; the production router dispatches on it. */
 private static final Pattern BOARD=Pattern.compile("^/api/v1/clinical/(?:wards/("+U+")/(rounds)|beds/("+U+")/(meta))$");
 /** V482 ward setup: details, the round-frequency view and proposals, and the second person's decision. */
 private static final Pattern SETUP=Pattern.compile("^/api/v1/clinical/(?:wards/("+U+")/(details|round-frequency|round-frequency/proposals)|ward-round-frequency-proposals/("+U+")/(confirm|withdraw))$");
 public static boolean handles(String rawPath){return rawPath!=null&&(ROUTE.matcher(rawPath).matches()||BOARD.matcher(rawPath).matches()||SETUP.matcher(rawPath).matches());}
 private final BearerAdmission bearer;private final ScopedConnections connections;private final Clock clock;private final BedOccupancyJdbc.PlacementGuard guard;private final BedProjectionStatus projection;
 /** Historical constructor: bed exclusivity only (no ward privilege / consent / encounter-binding checks). Production wiring should use the guarded one. */
 public BedOccupancyHttpHandler(BearerAdmission bearer,ScopedConnections connections,Clock clock){
  this(bearer,connections,clock,BedOccupancyJdbc.PlacementGuard.NONE);
 }
 public BedOccupancyHttpHandler(BearerAdmission bearer,ScopedConnections connections,Clock clock,BedOccupancyJdbc.PlacementGuard guard){
  this(bearer,connections,clock,guard,new BedProjectionStatus(clock));
 }
 /** @param projection reported with every occupancy and bed-board read; the shorter constructors have no worker, so they report NOT_RUNNING */
 public BedOccupancyHttpHandler(BearerAdmission bearer,ScopedConnections connections,Clock clock,BedOccupancyJdbc.PlacementGuard guard,BedProjectionStatus projection){
  this.projection=Objects.requireNonNull(projection);
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);this.guard=Objects.requireNonNull(guard);
 }
 private volatile DischargePaymentClearance billing=DischargePaymentClearance.UNCONFIGURED;
 /** What ends with a stay: the medicine orders and the visit. */
 public BedOccupancyHttpHandler withStayEnding(org.medicuria.facility.api.StayEnding ending){this.stay=Objects.requireNonNull(ending);return this;}
 private volatile org.medicuria.facility.api.StayEnding stay=org.medicuria.facility.api.StayEnding.NONE;
 private volatile org.medicuria.facility.api.StayChecks stayChecks=org.medicuria.facility.api.StayChecks.NONE;
 /** When nursing last recorded a check of the ward round for a stay; the bed board counts it as a round. */
 public BedOccupancyHttpHandler withStayChecks(org.medicuria.facility.api.StayChecks checks){this.stayChecks=Objects.requireNonNull(checks);return this;}
 /** Who answers for billing when a patient leaves the hospital's beds (V1231). */
 public BedOccupancyHttpHandler withDischargePayment(DischargePaymentClearance clearance){this.billing=Objects.requireNonNull(clearance);return this;}
 private static String json(String s){
  if(s==null)return "null";StringBuilder b=new StringBuilder("\"");
  for(int k=0;k<s.length();k++){char c=s.charAt(k);switch(c){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");
   default->{if(c<0x20)b.append(String.format("\\u%04x",(int)c));else b.append(c);}}}
  return b.append('"').toString();
 }
 private static String render(Object o){
  if(o==null)return "null";
  if(o instanceof Map<?,?> m){StringBuilder b=new StringBuilder("{");boolean f=true;for(var e:m.entrySet()){if(!f)b.append(',');f=false;b.append(json(String.valueOf(e.getKey()))).append(':').append(render(e.getValue()));}return b.append('}').toString();}
  if(o instanceof List<?> l){StringBuilder b=new StringBuilder("[");boolean f=true;for(var e:l){if(!f)b.append(',');f=false;b.append(render(e));}return b.append(']').toString();}
  if(o instanceof Number||o instanceof Boolean)return o.toString();
  return json(o.toString());
 }
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static String text(Map<String,Object> b,String k){if(!(b.get(k) instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static void allow(Map<String,Object> b,String... keys){if(!Set.of(keys).equals(b.keySet()))throw new IllegalArgumentException("fields");}
 private static void allowSome(Map<String,Object> b,Set<String> required,Set<String> optional){
  if(!b.keySet().containsAll(required))throw new IllegalArgumentException("fields");
  for(String k:b.keySet())if(!required.contains(k)&&!optional.contains(k))throw new IllegalArgumentException("fields");
 }
 private static Integer score(Object v){if(v==null)return null;if(!(v instanceof Long l)||l<0||l>20)throw new IllegalArgumentException("score");return l.intValue();}
 /** Adds the bed markers and the current stay's last round to each bed of the board. A missing V481 table must not break placement, so an
  *  unavailable extras read leaves the beds as they are (the board then shows default markers). */
 private static List<Map<String,Object>> withExtras(List<Map<String,Object>> beds,WardBoardJdbc board,TrustedAccessContext a,UUID ward,Integer frequencyHours,boolean cleanFirst){
  Map<String,Map<String,Object>> extras;
  try{extras=board.boardExtras(a,ward);}catch(BedOccupancyJdbc.Refused r){return beds;}
  for(var b:beds){
   var e=extras.get(String.valueOf(b.get("bedId")));if(e!=null)b.putAll(e);
   // V482: due from the approved frequency only (last round of this stay, else the start of the stay). Null when none is approved, the bed
   // is free, or the rounds could not be read (never computed from a default).
   Instant due=b.get("assignmentId")==null||e==null?null:WardSetupJdbc.nextRoundDue(instant(b.get("assignedAt")),instant(e.get("lastRoundAt")),frequencyHours);
   b.put("nextRoundDueAt",due==null?null:due.toString());
   // No patient may be put in this free bed yet: the placement refuses it (bed_not_clean) while the ward setting asks for a clean bed.
   b.put("waitsForCleaning",cleanFirst&&b.get("assignmentId")==null&&e!=null&&e.get("meta") instanceof Map<?,?> meta&&meta.get("evs")!=null&&!"CLEAN".equals(meta.get("evs")));
  }
  return beds;
 }
 private static Instant instant(Object v){return v instanceof String s?Instant.parse(s):null;}
 /** The ward's setup for a board read; null fields when the V482 columns cannot be read, so placement never depends on them. */
 private static Map<String,Object> setupOrEmpty(WardSetupJdbc setup,TrustedAccessContext a,UUID ward){
  try{return WardSetupJdbc.fields(setup.setup(a,ward));}
  catch(BedOccupancyJdbc.Refused r){var m=new LinkedHashMap<String,Object>();m.put("wardId",ward.toString());m.put("wardNumber",null);m.put("floor",null);m.put("wing",null);m.put("roundingHours",null);return m;}
 }
 private static int statusFor(String code){
  return switch(code){
   case "permission_denied","ward_privilege_required","second_person_required"->403;case "proposal_open","already_decided"->409;case "not_found","patient_not_found"->404;
   case BedOccupancyJdbc.NOT_A_RELEASE,DischargePaymentCheck.WAITING,DischargePaymentCheck.SILENT,DischargePaymentCheck.NOT_A_TRANSFER,DischargePaymentCheck.NIGHT_CLOSED,DischargePaymentCheck.DEATH_MISSING,"discharge_not_authorized","bed_occupied","bed_reserved","encounter_already_placed","command_id_reused","conflict","stale_revision","already_released","patient_merged","patient_deceased","bed_not_clean","bed_out_of_service","ward_closed","not_placed","bed_occupant_changed","same_bed","no_change","consent_required","encounter_unverified","encounter_patient_mismatch","admission_not_approved","bed_not_proposed","encounter_not_active"->409;
   case "invalid_input","invalid_reason","constraint_violation","note_required"->422;
   default->503;
  };
 }
 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}

 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||uri.getRawPath()==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   var m=ROUTE.matcher(uri.getRawPath());
   var board=BOARD.matcher(uri.getRawPath());
   var setup=SETUP.matcher(uri.getRawPath());
   boolean isBoard=board.matches(),isSetup=!isBoard&&setup.matches();
   if(!isBoard&&!isSetup&&!m.matches()){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   String method=x.getRequestMethod();
   String kind;UUID id=null;
   if(isSetup){
    if(setup.group(1)!=null){id=UUID.fromString(setup.group(1));
     kind=switch(setup.group(2)){case "details"->"ward-details";case "round-frequency"->"ward-setup";default->"propose-frequency";};}
    else{id=UUID.fromString(setup.group(3));kind=setup.group(4).equals("confirm")?"confirm-frequency":"withdraw-frequency";}
   }
   else if(isBoard){
    if(board.group(2)!=null){kind=method.equals("GET")?"rounds":"record-round";id=UUID.fromString(board.group(1));}
    else{kind="markers";id=UUID.fromString(board.group(3));}
   }
   else if(m.group(1)!=null){ if(m.group(2)!=null)kind="occupancy"; else if(m.group(4)!=null){kind=x.getRequestMethod().equals("GET")?"list-beds":"add-bed";id=UUID.fromString(m.group(3));} else kind="create-ward"; }
   else if(m.group(5)!=null){kind=m.group(7).equals("assignments")?"assign":"service";id=UUID.fromString(m.group(6));}
   else if(m.group(8)!=null){kind="release";id=UUID.fromString(m.group(9));}
   else{kind=m.group(13).equals("bed")?"placement":"transfer";id=UUID.fromString(m.group(12));}
   boolean read=kind.equals("occupancy")||kind.equals("placement")||kind.equals("list-beds")||kind.equals("rounds")||kind.equals("ward-setup");
   if(!method.equals(read?"GET":"POST")){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,ClinicalResponse.problem(406,"not_acceptable"),rid);return;}
   if(!read){
    var ct=h.get("Content-Type");var len=h.get("Content-Length");
    if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){send(x,415,ClinicalResponse.problem(415,"unsupported_media_type"),rid);return;}
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,3}")){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }else if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();
   Map<String,Object> body=null;
   if(!read){
    byte[] raw=x.getRequestBody().readNBytes(4097);
    if(raw.length>4096||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    try{body=StrictJson.parse(raw,16,400,Set.of("withoutPayment"));}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }
   var svc=new BedOccupancyJdbc(connections.forActor(a),guard).dischargePayment(billing).stay(stay);
   var boardSvc=new WardBoardJdbc(connections.forActor(a),stayChecks);
   var setupSvc=new WardSetupJdbc(connections.forActor(a));
   try{
    switch(kind){
     case "rounds"->send(x,200,"{\"rounds\":"+render(boardSvc.rounds(a,id))+"}",rid);
     case "record-round"->{
      Set<String> keys=new HashSet<>(List.of("commandId","bedId","roundType","painScore","news2Score","escalationNeeded","note"));keys.addAll(WardBoardJdbc.CHECKS);
      // encounterId: the stay the page showed. A page of an older version does not send it and is still accepted.
      if(body.containsKey("encounterId"))keys.add("encounterId");
      if(!keys.equals(body.keySet()))throw new IllegalArgumentException("fields");
      // Every check is named; null says that nobody was asked.
      Boolean[] checks=new Boolean[WardBoardJdbc.CHECKS.size()];
      for(int k=0;k<checks.length;k++){Object v=body.get(WardBoardJdbc.CHECKS.get(k));if(v!=null&&!(v instanceof Boolean))throw new IllegalArgumentException("check");checks[k]=(Boolean)v;}
      if(!(body.get("escalationNeeded") instanceof Boolean esc))throw new IllegalArgumentException("escalation");
      var round=new WardBoardJdbc.Round(uuid(body.get("commandId")),uuid(body.get("bedId")),body.containsKey("encounterId")?uuid(body.get("encounterId")):null,text(body,"roundType"),checks,score(body.get("painScore")),score(body.get("news2Score")),esc,text(body,"note"));
      var rec=boardSvc.recordRound(a,id,round,now);
      send(x,rec.replayed()?200:201,"{\"roundId\":"+json(rec.roundId().toString())+",\"replay\":"+rec.replayed()+"}",rid);}
     case "markers"->{
      allow(body,"expectedRevision","evs","iso","cohort","acuity","expectedDischarge");
      if(!(body.get("expectedRevision") instanceof Long rev))throw new IllegalArgumentException("revision");
      var mk=new WardBoardJdbc.Markers(rev,text(body,"evs"),text(body,"iso"),text(body,"cohort"),text(body,"acuity"),WardBoardJdbc.date(body.get("expectedDischarge")));
      long next=boardSvc.setMarkers(a,id,mk,now);
      Map<String,Object> meta=new LinkedHashMap<>();meta.put("evs",mk.cleaning());meta.put("iso",mk.isolation());meta.put("cohort",mk.cohort());meta.put("acuity",mk.acuity());
      meta.put("expectedDischarge",mk.expectedDischarge()==null?"":mk.expectedDischarge().toString());
      send(x,200,"{\"bedId\":"+json(id.toString())+",\"metaRevision\":"+next+",\"meta\":"+render(meta)+"}",rid);}
     case "occupancy"->send(x,200,"{\"wards\":"+render(svc.occupancy(a))+",\"asOf\":"+json(now.toString())+",\"bedProjection\":"+render(projection.facility(a,svc))+"}",rid);
     case "placement"->send(x,200,render(svc.placementWithNurses(a,id,now)),rid);
     case "list-beds"->{var ws=setupOrEmpty(setupSvc,a,id);// the ward's own approved frequency, else the approved ward setting "Hours between nursing rounds" (V821)
      Integer hours=ws.get("roundingHours") instanceof Integer freq?freq:svc.approvedRoundHours(a);
      send(x,200,"{\"ward\":"+render(ws)+",\"beds\":"+render(withExtras(svc.bedsOfWard(a,id),boardSvc,a,id,hours,svc.cleanBeforeReuse(a)))+",\"asOf\":"+json(now.toString())+",\"bedProjection\":"+render(projection.facility(a,svc))+"}",rid);}
     case "create-ward"->{
      allowSome(body,Set.of("code","name"),Set.of("floor","wing","wardNumber"));
      UUID w=svc.createWard(a,text(body,"code"),text(body,"name"),WardSetupJdbc.details(body.get("floor"),body.get("wing"),body.get("wardNumber")),now);
      send(x,201,"{\"wardId\":"+json(w.toString())+"}",rid);}
     case "ward-details"->{
      allowSome(body,Set.of("expectedRevision"),Set.of("floor","wing","wardNumber"));
      if(!(body.get("expectedRevision") instanceof Long rev)||rev<1)throw new IllegalArgumentException("revision");
      long next=setupSvc.updateDetails(a,id,rev,WardSetupJdbc.details(body.get("floor"),body.get("wing"),body.get("wardNumber")));
      send(x,200,"{\"wardId\":"+json(id.toString())+",\"revision\":"+next+"}",rid);}
     case "ward-setup"->send(x,200,render(setupSvc.view(a,id)),rid);
     case "propose-frequency"->{
      allow(body,"commandId","hours","reason");
      var p=setupSvc.propose(a,uuid(body.get("commandId")),id,WardSetupJdbc.hours(body.get("hours")),text(body,"reason"),now);
      send(x,p.replayed()?200:201,render(WardSetupJdbc.render(p)),rid);}
     case "confirm-frequency"->{
      allow(body,"commandId");
      var p=setupSvc.confirm(a,uuid(body.get("commandId")),id,now);
      send(x,200,render(WardSetupJdbc.render(p)),rid);}
     case "withdraw-frequency"->{
      allow(body,"commandId");uuid(body.get("commandId"));
      send(x,200,"{\"withdrawn\":"+setupSvc.withdraw(a,id,now)+"}",rid);}
     case "add-bed"->{allow(body,"code");UUID b=svc.addBed(a,id,text(body,"code"),now);send(x,201,"{\"bedId\":"+json(b.toString())+"}",rid);}
     case "assign"->{
      allow(body,"commandId","encounterId","patientId");
      var p=svc.assign(a,uuid(body.get("commandId")),id,uuid(body.get("encounterId")),uuid(body.get("patientId")),now);
      send(x,p.replayed()?200:201,"{\"assignmentId\":"+json(p.assignmentId().toString())+",\"replay\":"+p.replayed()+"}",rid);}
     case "service"->{
      allow(body,"expectedRevision","inService");
      if(!(body.get("expectedRevision") instanceof Long rev)||rev<1||!(body.get("inService") instanceof Boolean in))throw new IllegalArgumentException("fields");
      send(x,200,"{\"revision\":"+svc.setBedService(a,id,rev,in)+"}",rid);}
     case "release"->{
      allowSome(body,Set.of("commandId","reason"),Set.of("withoutPayment"));
      boolean replay=svc.release(a,uuid(body.get("commandId")),id,text(body,"reason"),DischargePaymentCheck.Without.of(body.get("withoutPayment")),now);
      send(x,200,"{\"released\":true,\"replay\":"+replay+"}",rid);}
     default->{
      allow(body,"commandId","toBedId","reason");
      var p=svc.transfer(a,uuid(body.get("commandId")),id,uuid(body.get("toBedId")),text(body,"reason"),now);
      send(x,p.replayed()?200:201,"{\"assignmentId\":"+json(p.assignmentId().toString())+",\"bedId\":"+json(p.bedId().toString())+",\"replay\":"+p.replayed()+"}",rid);}
    }
   }catch(BedOccupancyJdbc.Refused r){
    int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);
   }catch(IllegalArgumentException e){
    send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);
   }
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
