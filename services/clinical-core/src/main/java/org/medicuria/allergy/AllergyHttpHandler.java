package org.medicuria.allergy;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.allergy.AllergyModel.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * M07 HTTP adapter. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off] Scope comes only from the verified bearer; bodies are closed JSON.
 * Every route answers 503 {"code":"module_not_authorized"} unless MEDICURIA_M07_ENABLED=true AND MEDICURIA_M07_AUTHORIZATION_REF are configured (checked first, before authentication).
 *   GET   /api/v1/clinical/patients/{id}/allergies                      M07-S01 summary (explicit assessment state, entries)
 *   GET   /api/v1/clinical/allergy-summaries?patients=a,b              the S01 summaries of one list of patients (1 to 50), each read, checked and audited as the single read
 *   POST  /api/v1/clinical/patients/{id}/allergies                      M07-S02 record an entry
 *   GET   /api/v1/clinical/allergies/{id}                               M07-S04 history of one entry
 *   PATCH /api/v1/clinical/allergies/{id}      If-Match: "version"      M07-S05 correction (append-only)
 *   POST  /api/v1/clinical/patients/{id}/allergy-assessments            explicit "no known allergies" / "unknown" act (architecture 26.2)
 *   GET   /api/v1/clinical/patients/{id}/allergy-reconciliations        M07-S03 list
 *   POST  /api/v1/clinical/patients/{id}/allergy-reconciliations        M07-S03 maker step
 *   POST  /api/v1/clinical/allergy-reconciliations/{id}/decision        M07-S03 checker step (CONFIRM|REJECT) or maker CANCEL
 *   GET   /api/v1/clinical/allergy-reconciliations                    M07-S03 checker worklist: this facility's SUBMITTED reconciliations (allergy:reconcile:check + allergy:read)
 *   GET   /api/v1/clinical/patients/{id}/allergy-feed                   M26 AllergyFeed projection (pull)
 *   GET   /api/v1/clinical/safety-config                                every version and its state (facility:view; content only for proposer and approver)
 *   POST  /api/v1/clinical/safety-config/{kind}                         maker: propose a DRAFT of a governed configuration (safety:config:propose)
 *   GET   /api/v1/clinical/safety-config/{kind}/{version}               checker reads a DRAFT before deciding (safety:config:approve)
 *   POST  /api/v1/clinical/safety-config/{kind}/{version}/approve       checker, a different actor (safety:config:approve)
 */
public final class AllergyHttpHandler implements HttpHandler {
 public interface ScopedConnections { BedOccupancyJdbc.Connections forActor(TrustedAccessContext a); }
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/clinical/(?:patients/("+U+")/(allergies|allergy-assessments|allergy-reconciliations|allergy-feed)|allergies/("+U+")|allergy-reconciliations/("+U+")/decision|safety-config/([A-Z0-9_]{4,40})(?:/([1-9][0-9]{0,8})(/approve)?)?|(allergy-reconciliations)|(allergy-summaries)|(safety-config))$");
 /** True when this handler owns the path; the production router dispatches on it. */
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 private static final int MAX_BODY=8192,MAX_CONFIG_BODY=SafetyJson.MAX_BYTES;
 private final BearerAdmission bearer;private final ScopedConnections connections;private final Clock clock;private final ModuleGate gate;
 /** Told after an allergy change is saved, so that the patient's prescriptions can be assessed again. It never undoes the change. */
 public interface AfterChange {void changed(TrustedAccessContext a,UUID command,UUID patient,Instant now);}
 private final AfterChange after;
 public AllergyHttpHandler(BearerAdmission bearer,ScopedConnections connections,Clock clock,ModuleGate gate){this(bearer,connections,clock,gate,(a,command,patient,now)->{});}
 public AllergyHttpHandler(BearerAdmission bearer,ScopedConnections connections,Clock clock,ModuleGate gate,AfterChange after){
  this.after=Objects.requireNonNull(after);
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.clock=Objects.requireNonNull(clock);this.gate=Objects.requireNonNull(gate);
 }
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static String opt(Map<String,Object> b,String k){Object v=b.get(k);if(v==null)return null;if(!(v instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static String req(Map<String,Object> b,String k){String s=opt(b,k);if(s==null)throw new IllegalArgumentException(k);return s;}
 private static void allow(Map<String,Object> b,Set<String> required,Set<String> optional){
  if(!b.keySet().containsAll(required))throw new IllegalArgumentException("missing");
  Set<String> all=new HashSet<>(required);all.addAll(optional);
  if(!all.containsAll(b.keySet()))throw new IllegalArgumentException("fields");
 }
 @SuppressWarnings("unchecked")
 private static Map<String,Object> map(Object o){if(!(o instanceof Map<?,?> m))throw new IllegalArgumentException("object");return (Map<String,Object>)m;}
 @SuppressWarnings("unchecked")
 private static List<Object> list(Object o){if(!(o instanceof List<?> l))throw new IllegalArgumentException("array");return (List<Object>)l;}

 private static final Set<String> ENTRY_KEYS=Set.of("type","verificationStatus","substance","sourceType"),
  ENTRY_OPT=Set.of("category","criticality","clinicalStatus","reactions","onsetOn","sourceRef","reasonCode");
 /** Closed entry body. clinicalStatus defaults to "active" for new entries; the service validates the rest. */
 static Entry entry(Map<String,Object> b,boolean defaultActive){
  allow(b,ENTRY_KEYS,ENTRY_OPT);
  var sub=map(b.get("substance"));allow(sub,Set.of(),Set.of("system","code","version","display","text"));
  List<Reaction> rs=new ArrayList<>();
  if(b.get("reactions")!=null)for(Object o:list(b.get("reactions"))){var r=map(o);allow(r,Set.of("system","code"),Set.of("display","severity"));rs.add(new Reaction(req(r,"system"),req(r,"code"),opt(r,"display"),opt(r,"severity")));}
  String clinical=b.containsKey("clinicalStatus")?opt(b,"clinicalStatus"):(defaultActive?"active":null);
  LocalDate onset=null;
  if(b.get("onsetOn")!=null){try{onset=LocalDate.parse(req(b,"onsetOn"));}catch(RuntimeException e){throw new IllegalArgumentException("onsetOn");}}
  return new Entry(req(b,"type"),opt(b,"category"),opt(b,"criticality"),req(b,"verificationStatus"),clinical,opt(sub,"system"),opt(sub,"code"),opt(sub,"version"),opt(sub,"display"),opt(sub,"text"),rs,onset,req(b,"sourceType"),opt(b,"sourceRef"),opt(b,"reasonCode"));
 }
 private static Map<String,Object> withoutCommand(Map<String,Object> b){Map<String,Object> m=new LinkedHashMap<>(b);m.remove("commandId");return m;}

 private static int statusFor(String code){
  return switch(code){
   case "permission_denied","maker_checker_violation","forbidden"->403;
   case "not_found"->404;
   case "stale_version","stale_revision"->412;
   case "command_id_reused","conflict","duplicate_active_entry","patient_merged","stale_basis","entry_closed","reconciliation_closed","active_entries_exist","declared_state_conflict","config_not_draft"->409;
   case "invalid_entry","invalid_assessment","invalid_reconciliation","invalid_decision","reason_required","no_change","unreviewed_entries","terminology_system_not_allowed","uncoded_substance_not_allowed","invalid_config","constraint_violation","invalid_safety_change"->422;
   default->503;   // module_not_authorized, *_unconfigured, input_not_registered, lock_timeout, serialization_conflict, unavailable, forbidden (database refused)
  };
 }
 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}
 private static String problem(int st,String code){return ClinicalResponse.problem(st,code);}

 /**
  * The order of the checks matters: module gate, path, method, headers, sign-in, body, then the service. A caller who is refused early learns nothing
  * about the patient. Anything unexpected answers 503.
  */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   // Dark by default: before routing, before authentication, for every method and path.
   if(!gate.enabled()){send(x,503,problem(503,ModuleGate.REFUSAL),rid);return;}
   var uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawPath()==null||uri.getRawQuery()!=null&&!uri.getRawPath().endsWith("/allergy-summaries")){send(x,404,problem(404,"not_found"),rid);return;}
   var m=ROUTE.matcher(uri.getRawPath());
   if(!m.matches()){send(x,404,problem(404,"not_found"),rid);return;}
   String method=x.getRequestMethod();
   String kind,key;UUID id;
   if(m.group(10)!=null){id=null;key="config-versions";}
   else if(m.group(9)!=null){id=null;key="summaries";}
   else if(m.group(8)!=null){id=null;key="pending";}
   else if(m.group(5)!=null){id=null;key=m.group(6)==null?"config":m.group(7)==null?"config-draft":"config-approve";}
   else if(m.group(1)!=null){id=UUID.fromString(m.group(1));key=m.group(2);}
   else if(m.group(3)!=null){id=UUID.fromString(m.group(3));key="entry";}
   else{id=UUID.fromString(m.group(4));key="decision";}
   switch(key){
    case "allergies"->kind=method.equals("GET")?"summary":method.equals("POST")?"record":"";
    case "allergy-assessments"->kind=method.equals("POST")?"assess":"";
    case "config"->kind=method.equals("POST")?"config-propose":"";
    case "config-approve"->kind=method.equals("POST")?"config-approve":"";
    case "config-versions"->kind=method.equals("GET")?"config-versions":"";
    case "config-draft"->kind=method.equals("GET")?"config-draft":"";
    case "allergy-reconciliations"->kind=method.equals("GET")?"reconciliations":method.equals("POST")?"prepare":"";
    case "allergy-feed"->kind=method.equals("GET")?"feed":"";
    case "summaries"->kind=method.equals("GET")?"summaries":"";
    case "pending"->kind=method.equals("GET")?"pending":"";
    case "entry"->kind=method.equals("GET")?"history":method.equals("PATCH")?"correct":"";
    default->kind=method.equals("POST")?"decide":"";
   }
   if(kind.isEmpty()){send(x,405,problem(405,"method_not_allowed"),rid);return;}
   int limit=kind.startsWith("config-")?MAX_CONFIG_BODY:MAX_BODY;
   boolean read=method.equals("GET");
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){send(x,400,problem(400,"invalid_request"),rid);return;}
   if(h.containsKey("If-Match")&&!kind.equals("correct")){send(x,400,problem(400,"invalid_request"),rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,problem(406,"not_acceptable"),rid);return;}
   if(!read){
    var ct=h.get("Content-Type");var len=h.get("Content-Length");
    if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){send(x,415,problem(415,"unsupported_media_type"),rid);return;}
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,4}")||Integer.parseInt(len.get(0))>limit){send(x,400,problem(400,"invalid_request"),rid);return;}
   }else if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){send(x,400,problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();
   Map<String,Object> body=null;
   if(!read){
    byte[] raw=x.getRequestBody().readNBytes(limit+1);
    if(raw.length>limit||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,problem(400,"invalid_request"),rid);return;}
    try{body=SafetyJson.parseObject(raw);}catch(RuntimeException e){send(x,400,problem(400,"invalid_request"),rid);return;}
   }
   var svc=new AllergyJdbc(connections.forActor(a),gate);
   try{
    switch(kind){
     case "summary"->send(x,200,SafetyJson.render(svc.summary(a,id,now)),rid);
     case "summaries"->send(x,200,SafetyJson.render(Map.of("items",summaries(svc,a,patients(uri.getRawQuery()),now))),rid);
     case "history"->send(x,200,SafetyJson.render(svc.history(a,id,now)),rid);
     case "reconciliations"->send(x,200,SafetyJson.render(svc.reconciliations(a,id,now)),rid);
     case "feed"->send(x,200,SafetyJson.render(svc.feed(a,id,now)),rid);
     case "pending"->send(x,200,SafetyJson.render(svc.pending(a,now)),rid);
     case "config-versions"->send(x,200,SafetyJson.render(svc.configVersions(a)),rid);
     case "config-draft"->send(x,200,SafetyJson.render(svc.draftConfig(a,m.group(5),Integer.parseInt(m.group(6)),now)),rid);
     case "config-propose"->{
      allow(body,Set.of("commandId","evidenceRef","payload"),Set.of());
      int v=svc.proposeConfig(a,uuid(body.get("commandId")),m.group(5),map(body.get("payload")),req(body,"evidenceRef"),now);
      Map<String,Object> o=new LinkedHashMap<>();o.put("kind",m.group(5));o.put("version",(long)v);o.put("status","DRAFT");
      send(x,201,SafetyJson.render(o),rid);}
     case "config-approve"->{
      allow(body,Set.of("commandId"),Set.of());
      int v=Integer.parseInt(m.group(6));
      svc.approveConfig(a,uuid(body.get("commandId")),m.group(5),v,now);
      Map<String,Object> o=new LinkedHashMap<>();o.put("kind",m.group(5));o.put("version",(long)v);o.put("status","ACTIVE");
      send(x,200,SafetyJson.render(o),rid);}
     case "record"->{
      UUID cmd=uuid(body.get("commandId"));
      var r=svc.record(a,cmd,id,entry(withoutCommand(body),true),now);
      changed(a,cmd,id,now);
      send(x,r.replayed()?200:201,SafetyJson.render(resultMap(r)),rid);}
     case "correct"->{
      String im=h.getFirst("If-Match");
      if(im==null||!im.matches("\"[1-9][0-9]{0,8}\""))throw new IllegalArgumentException("If-Match");
      UUID cmd=uuid(body.get("commandId"));
      var r=svc.correct(a,cmd,id,Long.parseLong(im.substring(1,im.length()-1)),entry(withoutCommand(body),false),now);
      changed(a,cmd,svc.patientOf(a,id),now);
      send(x,200,SafetyJson.render(resultMap(r)),rid);}
     case "assess"->{
      allow(body,Set.of("commandId","kind","sourceType"),Set.of("reasonCode","sourceRef"));
      var r=svc.assess(a,uuid(body.get("commandId")),id,req(body,"kind"),opt(body,"reasonCode"),req(body,"sourceType"),opt(body,"sourceRef"),now);
      changed(a,uuid(body.get("commandId")),id,now);
      Map<String,Object> o=new LinkedHashMap<>();o.put("assessmentId",r.assessmentId().toString());o.put("listVersion",r.listVersion());o.put("safetyRevision",r.safetyRevision());o.put("assessmentState",r.assessmentState());o.put("replay",r.replayed());
      send(x,r.replayed()?200:201,SafetyJson.render(o),rid);}
     case "prepare"->{
      allow(body,Set.of("commandId","contextType","declaredState","sourceType","lines"),Set.of("contextRef","reasonCode","sourceRef"));
      List<Line> lines=new ArrayList<>();
      for(Object o:list(body.get("lines"))){
       var ln=map(o);allow(ln,Set.of("disposition"),Set.of("allergyId","observedVersion","reasonCode","incoming"));
       Object ov=ln.get("observedVersion");
       if(ov!=null&&!(ov instanceof Long))throw new IllegalArgumentException("observedVersion");
       if(ov!=null&&((Long)ov<1||(Long)ov>1000000))throw new IllegalArgumentException("observedVersion");
       lines.add(new Line(req(ln,"disposition"),ln.get("allergyId")==null?null:uuid(ln.get("allergyId")),ov==null?null:((Long)ov).intValue(),opt(ln,"reasonCode"),ln.get("incoming")==null?null:entry(map(ln.get("incoming")),true)));
      }
      var r=svc.prepareReconciliation(a,uuid(body.get("commandId")),id,new ReconInput(req(body,"contextType"),body.get("contextRef")==null?null:uuid(body.get("contextRef")),req(body,"declaredState"),opt(body,"reasonCode"),req(body,"sourceType"),opt(body,"sourceRef"),lines),now);
      Map<String,Object> o=new LinkedHashMap<>();o.put("reconciliationId",r.reconciliationId().toString());o.put("status",r.status());o.put("basisListVersion",r.basisListVersion());o.put("advisories",r.advisories());o.put("replay",r.replayed());
      send(x,r.replayed()?200:201,SafetyJson.render(o),rid);}
     default->{
      allow(body,Set.of("commandId","decision"),Set.of("reasonCode"));
      var r=svc.decideReconciliation(a,uuid(body.get("commandId")),id,req(body,"decision"),opt(body,"reasonCode"),now);
      changed(a,uuid(body.get("commandId")),svc.patientOf(a,id),now);
      Map<String,Object> o=new LinkedHashMap<>();o.put("status",r.status());o.put("listVersion",r.listVersion());o.put("safetyRevision",r.safetyRevision());o.put("replay",r.replayed());
      send(x,200,SafetyJson.render(o),rid);}
    }
   }catch(SafetyRefused r){
    int st=statusFor(r.code());send(x,st,problem(st,r.code()),rid);
   }catch(IllegalArgumentException | ClassCastException | NullPointerException e){
    send(x,400,problem(400,"invalid_request"),rid);
   }
  }catch(org.medicuria.persistence.RecordReasonRequired ask){send(x,409,ask.problem(),rid);
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,problem(503,"unavailable"),rid);}
 }
 private void changed(TrustedAccessContext a,UUID command,UUID patient,Instant now){
  if(patient==null)return;
  try{after.changed(a,command,patient,now);}catch(RuntimeException left){/* the allergy is saved; the prescriptions wait in the doctor's list */}
 }
 static final int PATIENTS_PER_READ=50;
 /** Exactly patients=a,b with 1 to 50 different canonical ids. */
 static List<UUID> patients(String query){
  if(query==null||!query.startsWith("patients="))throw new IllegalArgumentException("patients");
  String[] ids=query.substring("patients=".length()).split(",",-1);
  if(ids.length>PATIENTS_PER_READ)throw new IllegalArgumentException("patients");
  var out=new LinkedHashSet<UUID>();
  for(String id:ids)if(!out.add(uuid(id)))throw new IllegalArgumentException("patients");
  return List.copyOf(out);
 }
 /** One summary for each patient. A patient whose list may not or cannot be read keeps its place with the refusal as its code, never as "no allergies". */
 private static List<Object> summaries(AllergyJdbc svc,TrustedAccessContext a,List<UUID> patients,Instant now){
  List<Object> out=new ArrayList<>();
  for(UUID patient:patients){
   Map<String,Object> m=new LinkedHashMap<>();m.put("patientId",patient.toString());
   // A list of patients never stops for the question of one restricted record (V1332).
   try{m.put("summary",org.medicuria.persistence.RestrictedRecords.withoutAsking(()->svc.summary(a,patient,now)));m.put("code",null);}
   catch(SafetyRefused r){if(r.code().equals("permission_denied")||r.code().equals("module_not_authorized"))throw r;m.put("summary",null);m.put("code",r.code());}
   out.add(m);
  }
  return out;
 }
 private static Map<String,Object> resultMap(AllergyJdbc.Result r){
  Map<String,Object> o=new LinkedHashMap<>();o.put("allergyId",r.allergyId().toString());o.put("version",r.version());o.put("listVersion",r.listVersion());o.put("safetyRevision",r.safetyRevision());o.put("assessmentState",r.assessmentState());o.put("replay",r.replayed());
  return o;
 }
}
