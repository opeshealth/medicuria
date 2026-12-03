package org.medicuria.observation;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.observation.ObservationPorts.PolicyKind;
import org.medicuria.observation.ObservationPorts.SourceUnavailableException;
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.security.TrustedAccessContext;

/**
 * M06 reviewed-policy and quarantine HTTP adapter (opt-in; production OIDC/DB/key-custody wiring is the integration lead's, Issue #217).
 * Scope and capabilities come only from the verified bearer. This adapter evaluates nothing and holds no clinical value:
 * it carries clinician-entered policy proposals to the maker-checker store and lets a second person decide a quarantine.
 *   GET  /api/v1/clinical/observation-policies?code={code}            full version history for a code (every status)
 *   POST /api/v1/clinical/observation-policies                        propose {commandId,kind,code,unit,sourceRef[,lower,upper,maxAgeSeconds,maxFutureSkewSeconds,populationNote]}
 *   POST /api/v1/clinical/observation-policies/{id}/activate          {[note]}      (a different person than the proposer)
 *   POST /api/v1/clinical/observation-policies/{id}/reject            {note}
 *   POST /api/v1/clinical/observation-policies/{id}/retire            {}
 *   GET  /api/v1/clinical/observation-quarantine[?afterId=&limit=]    open items, sealed payload never returned
 *   POST /api/v1/clinical/observation-quarantine/{id}/resolve         {release,resolutionCode}   (a different person than the quarantiner)
 *   GET  /api/v1/clinical/observation-quarantine?state=released       released items awaiting re-entry (default state=open)
 *   POST /api/v1/clinical/observation-quarantine/{id}/reenter         {expectedRevision}  records a RELEASED item once under its original command id
 *                                                                     (only when an ObservationReentryService is configured; else 503 reentry_not_configured)
 * Decimal bounds are JSON strings (for example "36.5") so no binary floating point is ever involved.
 */
public final class ObservationGovernanceHttpHandler implements HttpHandler {
 public interface Governance { ObservationGovernanceJdbc forActor(TrustedAccessContext actor); }
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final String BASE="/api/v1/clinical/";
 private static final Pattern ROUTE=Pattern.compile("^"+BASE+"(?:(observation-policies)(?:/("+U+")/(activate|reject|retire))?|(observation-quarantine)(?:/("+U+")/(resolve|reenter))?)$");
 /** True when this handler owns the path; the production router dispatches on it. */
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 private static final Pattern CODE=Pattern.compile("^[A-Za-z0-9._:\\-]{1,128}$");
 private static final Pattern DECIMAL=Pattern.compile("^-?(0|[1-9][0-9]{0,17})(\\.[0-9]{1,12})?$");
 private final BearerAdmission bearer;private final Governance governance;private final Clock clock;private final ObservationReentryService reentry;
 public ObservationGovernanceHttpHandler(BearerAdmission bearer,Governance governance,Clock clock){this(bearer,governance,clock,null);}
 public ObservationGovernanceHttpHandler(BearerAdmission bearer,Governance governance,Clock clock,ObservationReentryService reentry){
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
   +",\"status\":"+json(p.status())+",\"proposedBy\":"+json(p.proposedBy()==null?null:p.proposedBy().toString())+",\"reviewedBy\":"+json(p.reviewedBy()==null?null:p.reviewedBy().toString())+"}";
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
   case "command_id_reused","conflict","proposal_pending","active_exists","maker_checker","policy_not_pending","policy_not_active","quarantine_resolved","patient_merged","quarantine_not_released","already_reentered"->409;
   case "invalid_policy","invalid_quarantine","invalid_resolution","review_note_required","invalid_page","constraint_violation"->422;
   default->503; // unavailable, seal_unavailable and anything unmapped fail closed
  };
 }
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

 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawPath()==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   var m=ROUTE.matcher(uri.getRawPath());
   if(!m.matches()){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   boolean policies=m.group(1)!=null;
   String action=policies?m.group(3):m.group(6);
   String id=policies?m.group(2):m.group(5);
   boolean item=action!=null;
   String method=x.getRequestMethod();
   boolean read=!item&&method.equals("GET");
   boolean writeOk=method.equals("POST")&&(item||policies);
   if(!read&&!writeOk){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,ClinicalResponse.problem(406,"not_acceptable"),rid);return;}
   Map<String,String> q;
   try{q=query(uri.getRawQuery(),read?(policies?Set.of("code"):Set.of("afterId","limit","state")):Set.of());}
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
    if(policies&&read){
     String code=q.get("code");
     if(code==null||!CODE.matcher(code).matches())throw new IllegalArgumentException("code");
     StringBuilder b=new StringBuilder("{\"policies\":[");boolean first=true;
     for(var p:svc.history(a,code)){if(!first)b.append(',');first=false;b.append(policyJson(p));}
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
     allow(body,Set.of("commandId","kind","code","unit","sourceRef"),Set.of("lower","upper","maxAgeSeconds","maxFutureSkewSeconds","populationNote"));
     PolicyKind kind;try{kind=PolicyKind.valueOf(text(body,"kind"));}catch(IllegalArgumentException e){throw new IllegalArgumentException("kind");}
     var proposal=new ObservationGovernanceJdbc.PolicyProposal(kind,text(body,"code"),text(body,"unit"),dec(body,"lower"),dec(body,"upper"),
      optInt(body,"maxAgeSeconds"),optInt(body,"maxFutureSkewSeconds"),text(body,"sourceRef"),optText(body,"populationNote"));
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
   }catch(ObservationGovernanceJdbc.Refused r){
    int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);
   }catch(ObservationAdmissionGuard.Refusal e){
    send(x,422,ClinicalResponse.problem(422,e.reason().toLowerCase(Locale.ROOT)),rid);
   }catch(SourceUnavailableException e){
    send(x,503,ClinicalResponse.problem(503,"critical_escalation_unavailable"),rid);
   }catch(SecurityException e){
    send(x,404,ClinicalResponse.problem(404,"not_found"),rid);
   }catch(IllegalArgumentException e){
    send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);
   }catch(IllegalStateException e){
    send(x,409,ClinicalResponse.problem(409,"state_conflict"),rid);
   }
  }catch(RuntimeException e){send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
