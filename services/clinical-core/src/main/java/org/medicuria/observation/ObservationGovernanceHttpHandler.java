package org.medicuria.observation;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.observation.ObservationPorts.PolicyKind;
import org.medicuria.observation.ObservationPorts.SourceUnavailableException;
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.safety.FacilitySafetySettings;
import org.medicuria.safety.SafetyRefused;
import org.medicuria.security.TrustedAccessContext;

/**
 * M06 reviewed-policy and quarantine HTTP adapter (opt-in; production OIDC/DB/key-custody wiring is the integration lead's, Issue #217).
 * Scope and capabilities come only from the verified bearer. This adapter evaluates nothing and holds no clinical value:
 * it carries clinician-entered policy proposals to the maker-checker store and lets a second person decide a quarantine.
 *   GET  /api/v1/clinical/observation-policies?code={code}            full version history for a code (every status)
 *   GET  /api/v1/clinical/observation-policies?status=PROPOSED        the proposals of every code that wait for a decision, oldest first
 *   POST /api/v1/clinical/observation-policies                        propose {commandId,kind,code,unit,sourceRef[,lower,upper,maxAgeSeconds,maxFutureSkewSeconds,populationNote]}
 *   POST /api/v1/clinical/observation-policies/{id}/activate          {[note]}      (another person than the proposer only when the rule observation.policy_second_person is on)
 *   POST /api/v1/clinical/observation-policies/{id}/reject            {note}
 *   POST /api/v1/clinical/observation-policies/{id}/retire            {}
 *   GET  /api/v1/clinical/observation-quarantine[?afterId=&limit=]    open items, sealed payload never returned
 *   POST /api/v1/clinical/observation-quarantine/{id}/resolve         {release,resolutionCode}   (a different person than the quarantiner)
 *   GET  /api/v1/clinical/observation-quarantine?state=released       released items awaiting re-entry (default state=open)
 *   POST /api/v1/clinical/observation-quarantine/{id}/reenter         {expectedRevision}  records a RELEASED item once under its original command id
 *                                                                     (only when an ObservationReentryService is configured; else 503 reentry_not_configured)
 *   GET  /api/v1/clinical/observation-alerts[?afterId=&limit=|?observationId=]   unresolved alerts of the facility, or the alert of one measurement
 *   POST /api/v1/clinical/observation-alerts/{id}/acknowledge         {commandId,version}   (a different person than the recorder only when the hospital's second-person rule is on)
 *   POST /api/v1/clinical/observation-alerts/{id}/action              {commandId,version,actionCode[,noteId]}
 *   POST /api/v1/clinical/observation-alerts/{id}/escalate            {commandId,version}   sends an open critical alert to the on-duty team
 *   GET  /api/v1/clinical/observation-settings                        the facility's operational alert and scan settings (version 0: defaults)
 *   GET  /api/v1/clinical/observation-device-verification             "Device readings must be verified" (V1061; version 0: default off)
 *   POST /api/v1/clinical/observation-device-verification             {commandId,version,required,reason}   (observation:settings_manage; a proposal when the approval mode is on)
 *   POST /api/v1/clinical/observation-device-verification/mode        {commandId,version,secondPerson,reason}  second-person approval on/off (V1062, default off)
 *   POST /api/v1/clinical/observation-device-verification/proposals/{id}/approve|reject   {}  by a person other than the proposer
 *   GET  /api/v1/clinical/observation-critical-limits/standard        published limits the hospital may still send for approval, with their sources (observation:policy_read)
 *   GET  /api/v1/clinical/observation-critical-limits                 the critical limits in force, for the screens where readings are signed (observation.read)
 *   POST /api/v1/clinical/observation-settings                        {commandId,version,onDutyRole,alertTemplate,reminderMinutes,retryMaxSeconds[,scanMaxAgeSeconds]}
 * Decimal bounds are JSON strings (for example "36.5") so no binary floating point is ever involved.
 */
public final class ObservationGovernanceHttpHandler implements HttpHandler {
 public interface Governance { ObservationGovernanceJdbc forActor(TrustedAccessContext actor); }
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final String BASE="/api/v1/clinical/";
 private static final Pattern ROUTE=Pattern.compile("^"+BASE+"(?:(observation-policies)(?:/("+U+")/(activate|reject|retire))?|(observation-quarantine)(?:/("+U+")/(resolve|reenter))?|(observation-alerts)(?:/("+U+")/(acknowledge|action|escalate))?|(observation-settings)|(observation-corrections)|(observation-device-verification)(?:/(mode)|/proposals/("+U+")/(approve|reject))?|(observation-critical-limits)(/standard)?)$");
 /** True when this handler owns the path; the production router dispatches on it. */
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 private static final Pattern CODE=Pattern.compile("^[A-Za-z0-9._:\\-]{1,128}$");
 private static final Pattern DECIMAL=Pattern.compile("^-?(0|[1-9][0-9]{0,17})(\\.[0-9]{1,12})?$");
 private final BearerAdmission bearer;private final Governance governance;private final Clock clock;private final ObservationReentryService reentry;private final Function<TrustedAccessContext,ObservationAlertJdbc> alerts;
 public ObservationGovernanceHttpHandler(BearerAdmission bearer,Governance governance,Clock clock){this(bearer,governance,clock,null,null);}
 public ObservationGovernanceHttpHandler(BearerAdmission bearer,Governance governance,Clock clock,ObservationReentryService reentry){this(bearer,governance,clock,reentry,null);}
 /** @param alerts the local alert store; null answers 503 alerts_not_configured on its routes */
 public ObservationGovernanceHttpHandler(BearerAdmission bearer,Governance governance,Clock clock,ObservationReentryService reentry,Function<TrustedAccessContext,ObservationAlertJdbc> alerts){
  this.alerts=alerts;
  this.bearer=Objects.requireNonNull(bearer);this.governance=Objects.requireNonNull(governance);this.clock=Objects.requireNonNull(clock);this.reentry=reentry;
 }
 static String json(String s){
  if(s==null)return "null";StringBuilder b=new StringBuilder("\"");
  for(int k=0;k<s.length();k++){char c=s.charAt(k);switch(c){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");
   default->{if(c<0x20)b.append(String.format("\\u%04x",(int)c));else b.append(c);}}}
  return b.append('"').toString();
 }
 private static String num(Object o){return o==null?"null":json(o.toString());}
 private static String policyJson(ObservationGovernanceJdbc.Policy p){
  return "{\"policyId\":"+json(p.policyId().toString())+",\"kind\":"+json(p.kind().name())+",\"code\":"+json(p.code())+",\"unit\":"+json(p.unit())
   +",\"version\":"+p.version()+",\"lower\":"+num(p.lower())+",\"upper\":"+num(p.upper())+",\"maxAgeSeconds\":"+(p.maxAgeSeconds()==null?"null":p.maxAgeSeconds().toString())
   +",\"maxFutureSkewSeconds\":"+(p.maxFutureSkewSeconds()==null?"null":p.maxFutureSkewSeconds().toString())+",\"sourceRef\":"+json(p.sourceRef())
   +",\"status\":"+json(p.status())+",\"proposedBy\":"+json(p.proposedBy()==null?null:p.proposedBy().toString())+",\"reviewedBy\":"+json(p.reviewedBy()==null?null:p.reviewedBy().toString())
   +",\"ageFromMonths\":"+p.fromMonths()+",\"ageToMonths\":"+p.toMonths()+"}";
 }
 private static String quarantineJson(ObservationGovernanceJdbc.QuarantineRow r){
  return "{\"quarantineId\":"+json(r.quarantineId().toString())+",\"patientId\":"+json(r.patient().toString())+",\"encounterId\":"+json(r.encounter()==null?null:r.encounter().toString())
   +",\"operation\":"+json(r.operation())+",\"code\":"+json(r.code())+",\"unit\":"+json(r.unit())+",\"reason\":"+json(r.reason())+",\"status\":"+json(r.status())+",\"at\":"+json(r.at().toString())+"}";
 }
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static String text(Map<String,Object> b,String k){if(!(b.get(k) instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static String optText(Map<String,Object> b,String k){return b.get(k)==null?null:text(b,k);}
 private static BigDecimal dec(Map<String,Object> b,String k){
  Object v=b.get(k);if(v==null)return null;
  if(!(v instanceof String s)||!DECIMAL.matcher(s).matches())throw new IllegalArgumentException(k);
  return new BigDecimal(s);
 }
 private static Integer optInt(Map<String,Object> b,String k){
  Object v=b.get(k);if(v==null)return null;
  if(!(v instanceof Long l)||l<0||l>Integer.MAX_VALUE)throw new IllegalArgumentException(k);
  return (int)(long)l;
 }
 private static void allow(Map<String,Object> b,Set<String> required,Set<String> optional){
  if(!b.keySet().containsAll(required))throw new IllegalArgumentException("missing");
  Set<String> all=new HashSet<>(required);all.addAll(optional);
  if(!all.containsAll(b.keySet()))throw new IllegalArgumentException("fields");
 }
 private static int statusFor(String code){
  return switch(code){
   case "permission_denied","forbidden"->403;case "not_found"->404;
   case "command_id_reused","conflict","proposal_pending","active_exists","maker_checker","policy_not_pending","policy_not_active","quarantine_resolved","patient_merged","quarantine_not_released","already_reentered","stale_version","acknowledger_is_recorder","already_acknowledged","action_already_recorded","alert_resolved","alert_not_critical"->409;
   case "invalid_policy","invalid_quarantine","invalid_resolution","review_note_required","invalid_page","invalid_action","invalid_settings","constraint_violation"->422;
   default->503; // unavailable, seal_unavailable and anything unmapped fail closed
  };
 }
 /** The query as a map. An unknown, repeated, empty or oddly written parameter is refused. */
 private static Map<String,String> query(String raw,Set<String> allowed){
  Map<String,String> out=new HashMap<>();
  if(raw==null)return out;
  for(String part:raw.split("&",-1)){
   int eq=part.indexOf('=');if(eq<1)throw new IllegalArgumentException("query");
   String k=part.substring(0,eq),v=part.substring(eq+1);
   if(!allowed.contains(k)||out.put(k,v)!=null||v.isEmpty()||v.length()>128||!v.matches("[A-Za-z0-9._:\\-]+"))throw new IllegalArgumentException("query");
  }
  return out;
 }
 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}

 private static String id(UUID v){return json(v==null?null:v.toString());}
 private static String when(Instant v){return json(v==null?null:v.toString());}
 private static String alertJson(ObservationAlertJdbc.Alert r){
  return "{\"alertId\":"+id(r.alertId())+",\"patientId\":"+id(r.patient())+",\"encounterId\":"+id(r.encounter())+",\"observationId\":"+id(r.observation())+",\"kind\":"+json(r.kind())+",\"reason\":"+json(r.reasonCode())
   +",\"direction\":"+json(r.direction())+",\"recipientId\":"+id(r.recipient())+",\"route\":"+json(r.route())+",\"raisedAt\":"+when(r.raisedAt())+",\"handoff\":"+json(r.handoff())+",\"handoffAt\":"+when(r.handoffAt())
   +",\"escalatedAt\":"+when(r.escalatedAt())+",\"acknowledgedBy\":"+id(r.acknowledgedBy())+",\"acknowledgedAt\":"+when(r.acknowledgedAt())+",\"actionBy\":"+id(r.actionBy())+",\"actionAt\":"+when(r.actionAt())
   +",\"actionCode\":"+json(r.actionCode())+",\"actionNoteId\":"+id(r.actionNote())+",\"resolved\":"+r.resolved()+",\"version\":"+r.version()+"}";
 }
 /** Lists the open alerts, or runs one of the three commands on an alert. */
 private void alerts(HttpExchange x,TrustedAccessContext a,Map<String,String> q,String id,String action,Map<String,Object> body,Instant now,UUID rid)throws IOException{
  if(alerts==null){send(x,503,ClinicalResponse.problem(503,"alerts_not_configured"),rid);return;}
  var svc=alerts.apply(a);
  if(action==null){
   if(q.containsKey("observationId")&&q.size()>1)throw new IllegalArgumentException("query");
   // Times are kept to the microsecond, as PostgreSQL stores them, so a retry compares equal.
   var page=q.containsKey("observationId")?svc.forObservation(a,uuid(q.get("observationId")))
    :svc.open(a,q.get("afterId")==null?null:uuid(q.get("afterId")),q.get("limit")==null?25:Integer.parseInt(q.get("limit")));
   send(x,200,"{\"items\":["+String.join(",",page.rows().stream().map(ObservationGovernanceHttpHandler::alertJson).toList())+"],\"nextCursor\":"+id(page.nextCursor())+",\"criticalLimitsSet\":"+svc.criticalLimitsSet(a)+"}",rid);
   return;
  }
  boolean act=action.equals("action");
  allow(body,act?Set.of("commandId","version","actionCode"):Set.of("commandId","version"),act?Set.of("noteId"):Set.of());
  if(!(body.get("version") instanceof Long version)||version<1)throw new IllegalArgumentException("version");
  UUID target=UUID.fromString(id),command=uuid(body.get("commandId"));
  Instant at=now.truncatedTo(java.time.temporal.ChronoUnit.MICROS);
  send(x,200,alertJson(switch(action){
   case "acknowledge"->svc.acknowledge(a,target,command,version,at);
   case "escalate"->svc.escalate(a,target,command,version,at);
   default->svc.act(a,target,command,version,text(body,"actionCode"),body.get("noteId")==null?null:uuid(body.get("noteId")),at);
  }),rid);
 }

 private static int whole(Map<String,Object> b,String k){Integer v=optInt(b,k);if(v==null)throw new IllegalArgumentException(k);return v;}
 /** Reads or changes the alert and scan settings. */
 private void settings(HttpExchange x,TrustedAccessContext a,Map<String,Object> body,Instant now,UUID rid)throws IOException{
  if(alerts==null){send(x,503,ClinicalResponse.problem(503,"alerts_not_configured"),rid);return;}
  var svc=alerts.apply(a);FacilitySafetySettings.Current s;
  if(body==null)s=svc.readSettings(a);
  else{
   allow(body,Set.of("commandId","version","onDutyRole","alertTemplate","reminderMinutes","retryMaxSeconds"),Set.of("scanMaxAgeSeconds"));
   s=svc.changeSettings(a,uuid(body.get("commandId")),whole(body,"version"),new FacilitySafetySettings.Values(text(body,"onDutyRole"),text(body,"alertTemplate"),whole(body,"reminderMinutes"),whole(body,"retryMaxSeconds"),optInt(body,"scanMaxAgeSeconds")),
    now.truncatedTo(java.time.temporal.ChronoUnit.MICROS));
  }
  var v=s.values();
  send(x,200,"{\"version\":"+s.version()+",\"onDutyRole\":"+json(v.onDutyRole())+",\"alertTemplate\":"+json(v.alertTemplate())+",\"reminderMinutes\":"+v.reminderMinutes()+",\"retryMaxSeconds\":"+v.retryMaxSeconds()
   +",\"scanMaxAgeSeconds\":"+v.scanMaxAgeSeconds()+",\"changedBy\":"+id(s.changedBy())+",\"changedAt\":"+when(s.changedAt())+"}",rid);
 }

 /** One request: route, headers, query, bearer, body, then the service. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawPath()==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   var m=ROUTE.matcher(uri.getRawPath());
   if(!m.matches()){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   boolean policies=m.group(1)!=null;
   boolean alert=m.group(7)!=null,settings=m.group(10)!=null;
   boolean corrections=m.group(11)!=null,device=m.group(12)!=null,limits=m.group(16)!=null;
   String action=policies?m.group(3):alert?m.group(9):m.group(6);
   String id=policies?m.group(2):alert?m.group(8):m.group(5);
   boolean item=action!=null;
   String method=x.getRequestMethod();
   boolean deviceSub=device&&(m.group(13)!=null||m.group(14)!=null);
   boolean read=!item&&!deviceSub&&method.equals("GET");
   boolean writeOk=method.equals("POST")&&!corrections&&!limits&&(item||policies||settings||device);
   if(!read&&!writeOk){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,ClinicalResponse.problem(406,"not_acceptable"),rid);return;}
   Map<String,String> q;
   try{q=query(uri.getRawQuery(),read?(settings||device||limits?Set.of():corrections?Set.of("limit"):policies?Set.of("code","status"):alert?Set.of("afterId","limit","observationId"):Set.of("afterId","limit","state")):Set.of());}
   catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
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
    try{body=PatientRegistryHttpHandler.parse(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }
   var svc=governance.forActor(a);
   try{
    if(settings){settings(x,a,body,now,rid);return;}
    if(device){
     ObservationGovernanceJdbc.DeviceVerification d;boolean waits=false;
     Instant at=now.truncatedTo(java.time.temporal.ChronoUnit.MICROS);
     if(body==null)d=svc.deviceVerification(a);
     else if(m.group(14)!=null){allow(body,Set.of(),Set.of());d=svc.decideDeviceVerification(a,UUID.fromString(m.group(14)),m.group(15).equals("approve"),at);}
     else if(m.group(13)!=null){
      allow(body,Set.of("commandId","version","secondPerson","reason"),Set.of());
      if(!(body.get("secondPerson") instanceof Boolean on)||!(body.get("version") instanceof Long v)||v<0)throw new IllegalArgumentException("secondPerson");
      d=svc.changeDeviceApprovalMode(a,uuid(body.get("commandId")),v,on,text(body,"reason"),at);
      waits=d.secondPerson()&&!on; // letting one person decide waits for another one, who makes the same change (V1590)
     }else{
      allow(body,Set.of("commandId","version","required","reason"),Set.of());
      if(!(body.get("required") instanceof Boolean on)||!(body.get("version") instanceof Long v)||v<0)throw new IllegalArgumentException("required");
      d=svc.changeDeviceVerification(a,uuid(body.get("commandId")),v,on,text(body,"reason"),at);
     }
     var pd=d.pending();
     String pending=pd==null?"null":"{\"proposalId\":"+id(pd.proposalId())+",\"required\":"+pd.required()+",\"reason\":"+json(pd.reason())+",\"proposedBy\":"+id(pd.proposedBy())+",\"proposedAt\":"+when(pd.proposedAt())+"}";
     send(x,waits?202:200,"{\"version\":"+d.version()+",\"required\":"+d.required()+",\"reason\":"+json(d.reason())+",\"changedBy\":"+id(d.changedBy())+",\"changedAt\":"+when(d.changedAt())
      +",\"secondPerson\":"+d.secondPerson()+",\"modeVersion\":"+d.modeVersion()+",\"pending\":"+pending+"}",rid);
     return;
    }
    if(limits&&m.group(17)!=null){
     var o=svc.standardLimits(a);
     send(x,200,"{\"limits\":["+String.join(",",o.limits().stream().map(l->"{\"code\":"+json(l.code())+",\"unit\":"+json(l.unit())+",\"lower\":"+num(l.lower())+",\"upper\":"+num(l.upper())+",\"ageFromMonths\":"+l.fromMonths()+",\"ageToMonths\":"+l.toMonths()+",\"sourceRef\":"+json(l.sourceRef())+"}").toList())
      +"],\"sources\":["+String.join(",",o.sources().stream().map(s->"{\"sourceRef\":"+json(s.sourceRef())+",\"title\":"+json(s.title())+",\"year\":"+json(s.year())+",\"url\":"+json(s.url())+"}").toList())+"]}",rid);
     return;
    }
    if(limits){
     send(x,200,"{\"limits\":["+String.join(",",svc.criticalLimits(a).stream().map(l->"{\"code\":"+json(l.code())+",\"unit\":"+json(l.unit())+",\"lower\":"+num(l.lower())+",\"upper\":"+num(l.upper())+",\"ageFromMonths\":"+l.fromMonths()+",\"ageToMonths\":"+l.toMonths()+"}").toList())+"]}",rid);return;
    }
    if(corrections){
     int limit=q.get("limit")==null?100:Integer.parseInt(q.get("limit"));
     StringBuilder b=new StringBuilder("{\"items\":[");boolean first=true;
     for(var r:svc.pendingCorrections(a,limit)){if(!first)b.append(',');first=false;
      b.append("{\"correctionId\":").append(json(r.correctionId().toString())).append(",\"priorId\":").append(json(r.priorId().toString()))
       .append(",\"patientId\":").append(json(r.patientId().toString())).append(",\"encounterId\":").append(json(r.encounterId().toString()))
       .append(",\"code\":").append(json(r.code())).append(",\"unit\":").append(json(r.unit())).append(",\"correctedValue\":").append(json(r.correctedValue()))
       .append(",\"measuredAt\":").append(json(r.measuredAt()==null?null:r.measuredAt().toString())).append(",\"status\":").append(json(r.status()))
       .append(",\"recordedBy\":").append(json(r.recordedBy().toString())).append(",\"recordedAt\":").append(json(r.recordedAt().toString())).append('}');}
     send(x,200,b.append("]}").toString(),rid);return;
    }
    if(alert){alerts(x,a,q,id,action,body,now,rid);return;}
    if(policies&&read){
     String code=q.get("code"),status=q.get("status");
     // One question at a time: the versions of one code, or everything that waits for a decision.
     if((code==null)==(status==null)||code!=null&&!CODE.matcher(code).matches()||status!=null&&!status.equals("PROPOSED"))throw new IllegalArgumentException("query");
     StringBuilder b=new StringBuilder("{\"policies\":[");boolean first=true;
     for(var p:code==null?svc.waiting(a):svc.history(a,code)){if(!first)b.append(',');first=false;b.append(policyJson(p));}
     send(x,200,b.append("]}").toString(),rid);
    }else if(!policies&&read){
     UUID after=q.get("afterId")==null?null:uuid(q.get("afterId"));
     int limit=q.get("limit")==null?25:Integer.parseInt(q.get("limit"));
     String state=q.getOrDefault("state","open");
     if(!state.equals("open")&&!state.equals("released"))throw new IllegalArgumentException("state");
     var page=state.equals("open")?svc.listOpen(a,after,limit):svc.listReleased(a,after,limit);
     StringBuilder b=new StringBuilder("{\"items\":[");boolean first=true;
     for(var r:page.rows()){if(!first)b.append(',');first=false;b.append(quarantineJson(r));}
     b.append("],\"nextCursor\":").append(json(page.nextCursor()==null?null:page.nextCursor().toString())).append('}');
     send(x,200,b.toString(),rid);
    }else if(policies&&!item){
     allow(body,Set.of("commandId","kind","code","unit","sourceRef"),Set.of("lower","upper","maxAgeSeconds","maxFutureSkewSeconds","populationNote","ageFromMonths","ageToMonths"));
     PolicyKind kind;try{kind=PolicyKind.valueOf(text(body,"kind"));}catch(IllegalArgumentException e){throw new IllegalArgumentException("kind");}
     var proposal=new ObservationGovernanceJdbc.PolicyProposal(kind,text(body,"code"),text(body,"unit"),dec(body,"lower"),dec(body,"upper"),
      optInt(body,"maxAgeSeconds"),optInt(body,"maxFutureSkewSeconds"),text(body,"sourceRef"),optText(body,"populationNote"),optInt(body,"ageFromMonths"),optInt(body,"ageToMonths"));
     var r=svc.propose(a,uuid(body.get("commandId")),proposal,now);
     send(x,r.replayed()?200:201,"{\"policyId\":"+json(r.id().toString())+",\"status\":\"PROPOSED\",\"replay\":"+r.replayed()+"}",rid);
    }else if(policies){
     UUID pid=UUID.fromString(id);
     switch(action){
      case "activate"->{allow(body,Set.of(),Set.of("note"));svc.activate(a,pid,optText(body,"note"),now);send(x,200,"{\"status\":\"ACTIVE\"}",rid);}
      case "reject"->{allow(body,Set.of("note"),Set.of());svc.reject(a,pid,text(body,"note"),now);send(x,200,"{\"status\":\"REJECTED\"}",rid);}
      default->{allow(body,Set.of(),Set.of());svc.retire(a,pid,now);send(x,200,"{\"status\":\"RETIRED\"}",rid);}
     }
    }else if("reenter".equals(action)){
     if(reentry==null){send(x,503,ClinicalResponse.problem(503,"reentry_not_configured"),rid);return;}
     allow(body,Set.of("expectedRevision"),Set.of());
     if(!(body.get("expectedRevision") instanceof Long rev)||rev<0||rev>Integer.MAX_VALUE)throw new IllegalArgumentException("expectedRevision");
     var out=reentry.reenter(a,UUID.fromString(id),rev,now);
     send(x,200,"{\"revision\":"+out.revision()+",\"auditDigest\":"+json(out.auditDigest())+",\"replay\":"+out.replay()+"}",rid);
    }else{
     allow(body,Set.of("release","resolutionCode"),Set.of());
     if(!(body.get("release") instanceof Boolean release))throw new IllegalArgumentException("release");
     svc.resolve(a,UUID.fromString(id),release,text(body,"resolutionCode"),now);
     send(x,200,"{\"status\":"+json(release?"RELEASED":"DISCARDED")+"}",rid);
    }
   }catch(SafetyRefused r){
    int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);
   }catch(ObservationGovernanceJdbc.Refused r){
    int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);
   }catch(ObservationAdmissionGuard.Refusal e){
    send(x,422,ClinicalResponse.problem(422,e.reason().toLowerCase(Locale.ROOT)),rid);
   }catch(SourceUnavailableException e){org.medicuria.http.FailureLog.logFailure(e);
    send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);
   }catch(SecurityException e){
    send(x,404,ClinicalResponse.problem(404,"not_found"),rid);
   }catch(IllegalArgumentException e){
    send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);
   }catch(IllegalStateException e){
    send(x,409,ClinicalResponse.problem(409,"state_conflict"),rid);
   }
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
