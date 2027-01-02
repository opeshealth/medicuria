package org.medicuria.medication;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.medication.MedicationModel.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * M08 HTTP adapter. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off] Every request answers 503 module_not_authorized before routing or authentication unless MEDICURIA_M08_ENABLED=true AND
 * MEDICURIA_M08_AUTHORIZATION_REF are set. Scope comes only from the verified bearer; scope headers and fields are refused. Closed JSON bodies, bounded size. Contract: contracts/openapi/medicuria-m08-medication-v1.json.
 * Production OIDC/DB wiring is the integration lead's.
 */
public final class MedicationHttpHandler implements HttpHandler {
 public interface ScopedConnections { BedOccupancyJdbc.Connections forActor(TrustedAccessContext a); }
 public interface Services { MedicationJdbc orders(BedOccupancyJdbc.Connections c); MedicationRelease release(BedOccupancyJdbc.Connections c); MedicationDoses doses(BedOccupancyJdbc.Connections c); }
 /** The shipped factory: M30 and the rule engine refuse until real, reviewed adapters exist. */
 public static Services refusing(ModuleGate gate){return over(gate,MedicationPorts.REFUSING_DRUGS,MedicationPorts.REFUSING_EVALUATOR);}
 public static Services over(ModuleGate gate,MedicationPorts.DrugReferencePort drugs,MedicationPorts.RuleEvaluator evaluator){return over(gate,drugs,evaluator,MedicationPorts.NO_PATIENT_STATE);}
 /** {@code states}: the patient's age, sex and pregnancy for the dose rules and the screens. */
 public static Services over(ModuleGate gate,MedicationPorts.DrugReferencePort drugs,MedicationPorts.RuleEvaluator evaluator,MedicationPorts.PatientStatePort states){
  return new Services(){
   @Override public MedicationJdbc orders(BedOccupancyJdbc.Connections c){return new MedicationJdbc(c,gate,drugs,evaluator,states);}
   @Override public MedicationRelease release(BedOccupancyJdbc.Connections c){return new MedicationRelease(c,gate,states);}
   @Override public MedicationDoses doses(BedOccupancyJdbc.Connections c){return new MedicationDoses(c,gate);}
  };
 }
 private static final int MAX_BODY=16384;
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final String P="^/api/v1/medication/";
 private static final Pattern WORKLIST=Pattern.compile(P+"worklists/(orders|reassessment|review-due)$"),PATIENT_ORDERS=Pattern.compile(P+"patients/("+U+")/orders$"),PATIENT_RECON=Pattern.compile(P+"patients/("+U+")/reconciliations$"),
  ORDERS=Pattern.compile(P+"orders$"),ORDER=Pattern.compile(P+"orders/("+U+")$"),ORDER_CMD=Pattern.compile(P+"orders/("+U+")/(revise|assessments|independent-checks|authorize|reassess|transition|release-tickets|pharmacy-questions|pharmacy-refusals|doses|as-needed-dose)$"),INTERACTIONS=Pattern.compile(P+"orders/("+U+")/interaction-screen$"),IX_REVIEW=Pattern.compile(P+"orders/("+U+")/interaction-reviews$"),
  RECON_DECIDE=Pattern.compile(P+"reconciliations/("+U+")/decision$"),TICKET_CMD=Pattern.compile(P+"release-tickets/("+U+")/(consume|handover-confirmation|stop-resolution|reservation-release)$"),BY_DISPENSE=Pattern.compile(P+"release-decisions/by-dispense/("+U+")$"),ORDER_RX=Pattern.compile(P+"orders/("+U+")/prescription$"),
  REVIEW=Pattern.compile(P+"content-review$"),CONFIG=Pattern.compile(P+"config$"),CONFIG_CMD=Pattern.compile(P+"config/(M08_RULE_PACKAGE|M08_RELEASE_POLICY|M08_INTERACTION_CONTENT)/([1-9][0-9]{0,8})/(approve|retire)$"),INTERACTION_LIST=Pattern.compile(P+"interaction-list$"),REVIEW_SETTINGS=Pattern.compile(P+"review-settings$"),ROUND_TIMES=Pattern.compile(P+"round-times$"),FIRST_DOSE=Pattern.compile(P+"round-times/first-dose/([A-Za-z0-9-]{1,46})$"),WITNESS_LIST=Pattern.compile(P+"witness-list$"),
  ENTRY_ROUTES=Pattern.compile(P+"formulary/("+U+")/versions/([1-9][0-9]{0,8})/routes$"),ALLERGY_CHECK=Pattern.compile(P+"patients/("+U+")/allergy-check$");
 private static final List<String> FORBIDDEN=List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User");
 private final BearerAdmission bearer;private final ScopedConnections connections;private final Services services;private final ModuleGate gate;private final Clock clock;
 public MedicationHttpHandler(BearerAdmission bearer,ScopedConnections connections,Services services,ModuleGate gate,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.services=Objects.requireNonNull(services);this.gate=Objects.requireNonNull(gate);this.clock=Objects.requireNonNull(clock);
 }
 private volatile org.medicuria.workflowrules.ServicePayment.Billing billing=org.medicuria.workflowrules.ServicePayment.UNCONFIGURED;
 /** Billing's answer whether a prescription is paid, shown to the doctor who wrote it. Set once, by the composition root. */
 public MedicationHttpHandler withServicePayment(org.medicuria.workflowrules.ServicePayment.Billing source){billing=Objects.requireNonNull(source);return this;}
 private static void allow(Map<String,Object> b,Set<String> required,Set<String> optional){
  if(!b.keySet().containsAll(required))throw new IllegalArgumentException("missing");
  Set<String> all=new HashSet<>(required);all.addAll(optional);
  if(!all.containsAll(b.keySet()))throw new IllegalArgumentException("fields");
 }
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static UUID optUuid(Map<String,Object> b,String k){return b.get(k)==null?null:uuid(b.get(k));}
 private static String text(Map<String,Object> b,String k){if(!(b.get(k) instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static String optText(Map<String,Object> b,String k){return b.get(k)==null?null:text(b,k);}
 private static List<String> optTexts(Map<String,Object> b,String k){if(b.get(k)==null)return null;if(!(b.get(k) instanceof List<?> l))throw new IllegalArgumentException(k);List<String> out=new ArrayList<>();for(Object o:l){if(!(o instanceof String s))throw new IllegalArgumentException(k);out.add(s);}return out;}
 private static boolean bool(Map<String,Object> b,String k){if(!(b.get(k) instanceof Boolean v))throw new IllegalArgumentException(k);return v;}
 private static int integer(Map<String,Object> b,String k){if(!(b.get(k) instanceof Long v)||v<1||v>Integer.MAX_VALUE)throw new IllegalArgumentException(k);return (int)(long)v;}
 /** Review settings: the version the caller saw; 0 means "none yet" (the default is in force), absent means unchecked. */
 private static Long seenVersion(Map<String,Object> b){Object v=b.get("expectedVersion");if(v==null)return null;if(!(v instanceof Long l)||l<0)throw new IllegalArgumentException("expectedVersion");return l;}
 private static long longer(Map<String,Object> b,String k){if(!(b.get(k) instanceof Long v)||v<1)throw new IllegalArgumentException(k);return v;}
 private static Instant instant(Map<String,Object> b,String k){try{return Instant.parse(text(b,k));}catch(DateTimeParseException e){throw new IllegalArgumentException(k);}}
 private static Instant optInstant(Map<String,Object> b,String k){return b.get(k)==null?null:instant(b,k);}
 @SuppressWarnings("unchecked") private static Map<String,Object> object(Object v){if(!(v instanceof Map<?,?> m))throw new IllegalArgumentException("object");return (Map<String,Object>)m;}
 private static Quantity quantity(Object v){
  if(v==null)return null;
  var m=object(v);allow(m,Set.of("value","unitSystem","unitCode"),Set.of());
  return MedicationModel.quantity(text(m,"value"),text(m,"unitSystem"),text(m,"unitCode"));
 }
 /** The medicine given instead of the prescribed one; only the pharmacy's change of medicine sends it. */
 private static MedicationRelease.ProductGiven productGiven(Object v){
  if(v==null)return null;
  var m=object(v);allow(m,Set.of("medicationDisplay","doseValue","doseUnitCode"),Set.of());
  String dose=text(m,"doseValue");
  if(dose==null||!dose.matches("[0-9]{1,12}([.][0-9]{1,6})?"))throw new IllegalArgumentException("doseValue");
  return new MedicationRelease.ProductGiven(text(m,"medicationDisplay"),new java.math.BigDecimal(dose),text(m,"doseUnitCode"));
 }
 private static Coding coding(Object v){var m=object(v);allow(m,Set.of("system","code"),Set.of());return new Coding(text(m,"system"),text(m,"code"));}
 private static OrderInput order(Map<String,Object> b){
  return new OrderInput(uuid(b.get("patientId")),uuid(b.get("encounterId")),uuid(b.get("formularyEntryId")),longer(b,"formularyVersion"),text(b,"priority"),quantity(b.get("dose")),coding(b.get("route")),coding(b.get("frequency")),bool(b,"asNeeded"),
   quantity(b.get("duration")),quantity(b.get("dispenseQuantity")),optUuid(b,"indicationDiagnosisId"),optText(b,"indicationText"),quantity(b.get("weight")));
 }
 private static final Set<String> ORDER_REQ=Set.of("commandId","patientId","encounterId","formularyEntryId","formularyVersion","priority","dose","route","frequency","asNeeded"),ORDER_OPT=Set.of("duration","dispenseQuantity","indicationDiagnosisId","indicationText","weight");
 /** A configuration proposal. Only the interaction list may be long; every other kind is read again with the limits of all other bodies. */
 static Map<String,Object> configBody(byte[] raw){
  Map<String,Object> b=object(MedicationInteractions.read(raw));
  return MedicationInteractions.KIND.equals(b.get("kind"))?b:SafetyJson.parseObject(raw);
 }
 private static List<ReconLine> lines(Object v){
  if(!(v instanceof List<?> l))throw new IllegalArgumentException("lines");
  List<ReconLine> out=new ArrayList<>();
  for(Object o:l){
   var m=object(o);allow(m,Set.of("sourceType","discrepancy","disposition"),Set.of("sourceRef","formularyEntryId","formularyVersion","reportedText","doseText","lastDoseAt","discrepancyNote"));
   out.add(new ReconLine(text(m,"sourceType"),optText(m,"sourceRef"),optUuid(m,"formularyEntryId"),m.get("formularyVersion")==null?null:longer(m,"formularyVersion"),optText(m,"reportedText"),optText(m,"doseText"),optInstant(m,"lastDoseAt"),bool(m,"discrepancy"),optText(m,"discrepancyNote"),text(m,"disposition")));
  }
  return out;
 }
 /** HTTP status of a refusal code. An unknown code answers 503, so a new code never reads as success. */
 static int statusFor(String code){
  return switch(code){
   case "permission_denied","forbidden","maker_checker_violation"->403;
   case "not_found"->404;
   case "stale_version","stale_revision"->412;
   case "command_id_reused","conflict","patient_merged","patient_deceased","order_not_as_needed","as_needed_too_soon","patient_not_in_bed","illegal_state","not_review_required","safety_inputs_incomplete","rule_rejected","review_required","override_not_permitted","independent_check_required","reconciliation_open","reconciliation_closed","unresolved_lines",
        "allergies_not_acknowledged","allergies_changed","allergy_match_reason_required","dose_not_replaceable","not_given_unconfirmed","gap_reason_required","interaction_screening_not_acknowledged","interaction_contraindicated","interaction_override_required","interaction_review_required",
        "dispense_already_ticketed","order_not_active","order_version_changed","order_review_required","release_quantity_exceeded","ticket_binding_mismatch","ticket_already_decided","no_authorized_decision","no_open_stop"->409;
   case "invalid_order","invalid_reconciliation","invalid_quantity","unit_mismatch","quantity_exceeds_ticket","reason_required","invalid_config","config_not_readable","constraint_violation","invalid_settings","no_round_times","new_time_not_allowed","formulary_entry_not_active","invalid_safety_change"->422;
   case "invalid_request"->400;
   default->503;   // module_not_authorized, *_unconfigured, formulary_unavailable, input_not_registered, lock_timeout, serialization_conflict, evidence_expired, unavailable
  };
 }
 private static void send(HttpExchange x,int status,String body,UUID id)throws IOException{ClinicalResponse.send(x,status,body,id);}
 private static String problem(int st,String code){return ClinicalResponse.problem(st,code);}
 private static void reply(HttpExchange x,Map<String,Object> r,UUID id)throws IOException{send(x,Boolean.TRUE.equals(r.get("replay"))?200:201,SafetyJson.render(r),id);}
 private static void replyOk(HttpExchange x,Map<String,Object> r,UUID id)throws IOException{send(x,200,SafetyJson.render(r),id);}
 private static String items(List<Map<String,Object>> l){return "{\"items\":"+SafetyJson.render(l)+"}";}

 /** One request: gate, route, headers, bearer, body, then the service. The order matters: nothing is parsed or answered about a patient before the module is on and the caller is known. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   if(!gate.enabled()){send(x,503,problem(503,ModuleGate.REFUSAL),rid);return;}
   var uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||uri.getRawPath()==null){send(x,404,problem(404,"not_found"),rid);return;}
   String path=uri.getRawPath(),method=x.getRequestMethod();
   Matcher work=WORKLIST.matcher(path),po=PATIENT_ORDERS.matcher(path),pr=PATIENT_RECON.matcher(path),orders=ORDERS.matcher(path),one=ORDER.matcher(path),cmd=ORDER_CMD.matcher(path),rd=RECON_DECIDE.matcher(path),tc=TICKET_CMD.matcher(path),bd=BY_DISPENSE.matcher(path),rx=ORDER_RX.matcher(path),cf=CONFIG.matcher(path),cc=CONFIG_CMD.matcher(path),ix=INTERACTIONS.matcher(path),ixr=IX_REVIEW.matcher(path),ixl=INTERACTION_LIST.matcher(path),er=ENTRY_ROUTES.matcher(path),ac=ALLERGY_CHECK.matcher(path),fd=FIRST_DOSE.matcher(path);
   boolean isWl=WITNESS_LIST.matcher(path).matches(),isRt=ROUND_TIMES.matcher(path).matches(),isRs=REVIEW_SETTINGS.matcher(path).matches(),isReview=REVIEW.matcher(path).matches(),isWork=work.matches(),isPo=po.matches(),isPr=pr.matches(),isOrders=orders.matches(),isOne=one.matches(),isCmd=cmd.matches(),isRd=rd.matches(),isTc=tc.matches(),isBd=bd.matches(),isRx=rx.matches(),isCf=cf.matches(),isCc=cc.matches(),isIx=ix.matches(),isIxr=ixr.matches(),isIxl=ixl.matches(),isEr=er.matches(),isAc=ac.matches(),isFd=fd.matches();
   if(!(isWl||isRt||isRs||isRx||isReview||isWork||isPo||isPr||isOrders||isOne||isCmd||isRd||isTc||isBd||isCf||isCc||isIx||isIxr||isIxl||isEr||isAc||isFd)){send(x,404,problem(404,"not_found"),rid);return;}
   boolean mayGet=isWl||isRt||isRs||isRx||isWork||isPo||isPr||isOne||isBd||isCf||isIx||isIxl||isEr||isAc||isFd,mayPost=isWl||isRt||isRs||isReview||isPr||isOrders||isCmd||isRd||isTc||isCf||isCc||isIxr;
   boolean read=method.equals("GET")&&mayGet,write=method.equals("POST")&&mayPost;
   if(!read&&!write){send(x,405,problem(405,"method_not_allowed"),rid);return;}
   var h=x.getRequestHeaders();
   for(String n:FORBIDDEN)if(h.containsKey(n)){send(x,400,problem(400,"invalid_request"),rid);return;}
   var accept=h.get("Accept");
   if(accept!=null&&(accept.size()!=1||!Set.of("application/json","*/*").contains(accept.get(0).trim().toLowerCase(Locale.ROOT)))){send(x,406,problem(406,"not_acceptable"),rid);return;}
   if(write){
    var ct=h.get("Content-Type");var len=h.get("Content-Length");
    if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){send(x,415,problem(415,"unsupported_media_type"),rid);return;}
    int limit=isCf?MedicationInteractions.MAX_LIST_BODY:MAX_BODY;   // a proposal may carry the interaction list; configBody holds the other kinds to MAX_BODY
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,6}")||Integer.parseInt(len.get(0))>limit){send(x,400,problem(400,"invalid_request"),rid);return;}
   }else if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){send(x,400,problem(400,"invalid_request"),rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> identity=bearer.admit(h,now);
   if(identity.isEmpty()){send(x,401,problem(401,"authentication_required"),rid);return;}
   TrustedAccessContext a=identity.get();
   Map<String,Object> b=null;
   if(write){
    byte[] raw=x.getRequestBody().readNBytes((isCf?MedicationInteractions.MAX_LIST_BODY:MAX_BODY)+1);
    if(raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,problem(400,"invalid_request"),rid);return;}
    try{b=isCf?configBody(raw):SafetyJson.parseObject(raw);}catch(RuntimeException e){send(x,400,problem(400,"invalid_request"),rid);return;}
   }
   var conn=connections.forActor(a);var svc=services.orders(conn);var rel=services.release(conn);var doses=services.doses(conn);
   try{
    if(read){
     if(isWork)send(x,200,items(work.group(1).equals("orders")?svc.withPayment(a,svc.worklist(a,null),billing):work.group(1).equals("review-due")?svc.reviewDue(a,now):svc.reassessmentQueue(a)),rid);
     else if(isRt)replyOk(x,new MedicationRoundTimes(new MedicationDoses(conn,gate)).settings(a),rid);
     else if(isFd)replyOk(x,new MedicationRoundTimes(new MedicationDoses(conn,gate)).firstDose(a,fd.group(1),now),rid);
     else if(isWl)replyOk(x,new MedicationWitnessList(new MedicationDoses(conn,gate)).settings(a),rid);
     else if(isRs)replyOk(x,svc.reviewSettings(a),rid);
     else if(isPo)send(x,200,items(svc.withPayment(a,svc.worklist(a,UUID.fromString(po.group(1))),billing)),rid);
     else if(isPr)send(x,200,items(svc.reconciliations(a,UUID.fromString(pr.group(1)))),rid);
     else if(isOne)send(x,200,SafetyJson.render(svc.detail(a,UUID.fromString(one.group(1)))),rid);
     else if(isBd)replyOk(x,rel.byDispense(a,UUID.fromString(bd.group(1))),rid);
     else if(isRx)replyOk(x,rel.prescription(a,UUID.fromString(rx.group(1))),rid);
     else if(isIx)replyOk(x,svc.interactionScreen(a,UUID.fromString(ix.group(1))),rid);
     else if(isEr)replyOk(x,svc.entryRoutes(a,UUID.fromString(er.group(1)),Long.parseLong(er.group(2))),rid);
     else if(isAc)replyOk(x,svc.allergyCheck(a,UUID.fromString(ac.group(1))),rid);
     else if(isIxl)replyOk(x,svc.interactionList(a),rid);
     else send(x,200,items(svc.listConfig(a)),rid);
     return;
    }
    if(isRt){allow(b,Set.of("commandId","onceDaily","twiceDaily","threeTimesDaily","fourTimesDaily","bedtime","daysAhead","reasonCode"),Set.of("expectedVersion"));
     reply(x,new MedicationRoundTimes(new MedicationDoses(conn,gate)).change(a,uuid(b.get("commandId")),seenVersion(b),text(b,"onceDaily"),text(b,"twiceDaily"),text(b,"threeTimesDaily"),text(b,"fourTimesDaily"),text(b,"bedtime"),integer(b,"daysAhead"),text(b,"reasonCode"),now),rid);}
    else if(isWl){allow(b,Set.of("commandId","words","reasonCode"),Set.of("expectedVersion"));
     // An emptied list is a choice: only the fixed list of controlled medicines is left.
     if(!(b.get("words") instanceof String words))throw new SafetyRefused("invalid_request");
     reply(x,new MedicationWitnessList(new MedicationDoses(conn,gate)).change(a,uuid(b.get("commandId")),seenVersion(b),words,text(b,"reasonCode"),now),rid);}
    else if(isRs){allow(b,Set.of("commandId","enabled","reviewAfterHours","reasonCode"),Set.of("expectedVersion"));
     reply(x,svc.changeReviewSettings(a,uuid(b.get("commandId")),seenVersion(b),Boolean.TRUE.equals(b.get("enabled")),integer(b,"reviewAfterHours"),text(b,"reasonCode"),now),rid);}
    else if(isReview){allow(b,Set.of("commandId"),Set.of());replyOk(x,svc.contentReview(a,uuid(b.get("commandId")),now),rid);}
    else if(isOrders){Set<String> opt=new HashSet<>(ORDER_OPT);opt.add("category");allow(b,ORDER_REQ,opt);reply(x,svc.draft(a,uuid(b.get("commandId")),order(b),optText(b,"category"),now),rid);}
    else if(isPr){allow(b,Set.of("commandId","encounterId","lines"),Set.of());reply(x,svc.prepareReconciliation(a,uuid(b.get("commandId")),UUID.fromString(pr.group(1)),uuid(b.get("encounterId")),lines(b.get("lines")),now),rid);}
    else if(isRd){allow(b,Set.of("commandId","decision"),Set.of("reasonCode"));replyOk(x,svc.decideReconciliation(a,uuid(b.get("commandId")),UUID.fromString(rd.group(1)),text(b,"decision"),optText(b,"reasonCode"),now),rid);}
    else if(isIxr){allow(b,Set.of("commandId","ifVersion"),Set.of("acknowledgement","overrideReasonCode"));reply(x,svc.reviewInteractions(a,uuid(b.get("commandId")),UUID.fromString(ixr.group(1)),integer(b,"ifVersion"),optText(b,"acknowledgement"),optText(b,"overrideReasonCode"),now),rid);}
    else if(isCmd)orderCommand(x,svc,rel,doses,a,UUID.fromString(cmd.group(1)),cmd.group(2),b,now,rid);
    else if(isTc)ticketCommand(x,rel,a,UUID.fromString(tc.group(1)),tc.group(2),b,now,rid);
    else if(isCf){allow(b,Set.of("kind","payload","evidenceRef"),Set.of());reply(x,svc.proposeConfig(a,text(b,"kind"),object(b.get("payload")),text(b,"evidenceRef"),now),rid);}
    else{
     allow(b,Set.of(),Set.of());int v=Integer.parseInt(cc.group(2));
     replyOk(x,cc.group(3).equals("approve")?svc.approveConfig(a,cc.group(1),v,now):svc.retireConfig(a,cc.group(1),v,now),rid);
    }
   }catch(SafetyRefused r){
    int st=statusFor(r.code());send(x,st,problem(st,r.code()),rid);
   }catch(IllegalArgumentException | ClassCastException | NullPointerException e){
    send(x,400,problem(400,"invalid_request"),rid);
   }
  }catch(org.medicuria.persistence.RecordReasonRequired ask){send(x,409,ask.problem(),rid);
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,problem(503,"unavailable"),rid);}
 }
 /** The commands on one order (/orders/{id}/{verb}). Each verb accepts its own fields only; the last case issues the pharmacy's release ticket. */
 private static void orderCommand(HttpExchange x,MedicationJdbc svc,MedicationRelease rel,MedicationDoses doses,TrustedAccessContext a,UUID id,String verb,Map<String,Object> b,Instant now,UUID rid)throws IOException{
  UUID command=uuid(b.get("commandId"));
  switch(verb){
   case "revise"->{Set<String> req=new HashSet<>(ORDER_REQ);req.add("ifVersion");allow(b,req,ORDER_OPT);replyOk(x,svc.revise(a,command,id,integer(b,"ifVersion"),order(b),now),rid);}
   case "assessments"->{allow(b,Set.of("commandId","ifVersion"),Set.of());reply(x,svc.requestAssessment(a,command,id,integer(b,"ifVersion"),now),rid);}
   case "independent-checks"->{allow(b,Set.of("commandId","ifVersion"),Set.of());reply(x,svc.independentCheck(a,command,id,integer(b,"ifVersion"),now),rid);}
   case "authorize"->{allow(b,Set.of("commandId","ifVersion","basisRevision"),Set.of("overrideReasonCode","interactionAcknowledgement","interactionOverrideReasonCode","allergiesReadDigest","acceptedUnknownInputs","allergyMatchReason"));replyOk(x,svc.authorize(a,command,id,integer(b,"ifVersion"),longer(b,"basisRevision"),optText(b,"overrideReasonCode"),optText(b,"interactionAcknowledgement"),optText(b,"interactionOverrideReasonCode"),optText(b,"allergiesReadDigest"),optTexts(b,"acceptedUnknownInputs"),optText(b,"allergyMatchReason"),now),rid);}
   case "reassess"->{allow(b,Set.of("commandId"),Set.of("allergyMatchReason"));reply(x,svc.reassess(a,command,id,optText(b,"allergyMatchReason"),now),rid);}
   case "transition"->{allow(b,Set.of("commandId","ifVersion","action","reasonCode","effectiveAt"),Set.of());replyOk(x,svc.transition(a,command,id,integer(b,"ifVersion"),text(b,"action"),text(b,"reasonCode"),instant(b,"effectiveAt"),now),rid);}
   case "pharmacy-questions"->{allow(b,Set.of("commandId"),Set.of());reply(x,rel.questionAsked(a,command,id),rid);}
   case "pharmacy-refusals"->{allow(b,Set.of("commandId","orderVersion","reasonCode"),Set.of("outcome"));String outcome=optText(b,"outcome");
    if(outcome!=null&&!outcome.equals("NOT_SUPPLIED"))throw new IllegalArgumentException("outcome");
    reply(x,outcome==null?rel.pharmacyRefused(a,command,id,integer(b,"orderVersion"),text(b,"reasonCode")):rel.notSupplied(a,command,id,integer(b,"orderVersion"),text(b,"reasonCode")),rid);}
   case "as-needed-dose"->{allow(b,Set.of("commandId"),Set.of("earlyReason"));reply(x,doses.issueNow(a,command,id,optText(b,"earlyReason"),now),rid);}
   case "doses"->{allow(b,Set.of("commandId","ifVersion"),Set.of("scheduledTimes","replacesDoseId","notGivenConfirmed","gapReason"));if(!b.containsKey("scheduledTimes")&&!b.containsKey("replacesDoseId")){reply(x,doses.issue(a,command,id,integer(b,"ifVersion"),null,now),rid);return;}if(!(b.get("scheduledTimes") instanceof List<?> l))throw new IllegalArgumentException("times");List<Instant> times=new ArrayList<>();for(Object o:l){if(!(o instanceof String s))throw new IllegalArgumentException("time");try{times.add(Instant.parse(s));}catch(DateTimeParseException e){throw new IllegalArgumentException("time");}}if(b.containsKey("replacesDoseId")){if(times.size()!=1)throw new IllegalArgumentException("times");reply(x,doses.replace(a,command,id,integer(b,"ifVersion"),uuid(b.get("replacesDoseId")),times.getFirst(),Boolean.TRUE.equals(b.get("notGivenConfirmed")),optText(b,"gapReason"),now),rid);return;}if(b.containsKey("notGivenConfirmed")||b.containsKey("gapReason"))throw new IllegalArgumentException("replacesDoseId");reply(x,doses.issue(a,command,id,integer(b,"ifVersion"),times,now),rid);}
   default->{allow(b,Set.of("commandId","dispenseId","orderVersion","patientId","reservationDigest","proposedQuantity"),Set.of());reply(x,rel.issue(a,command,id,uuid(b.get("dispenseId")),integer(b,"orderVersion"),uuid(b.get("patientId")),text(b,"reservationDigest"),quantity(b.get("proposedQuantity")),now),rid);}
  }
 }
 private static void ticketCommand(HttpExchange x,MedicationRelease rel,TrustedAccessContext a,UUID id,String verb,Map<String,Object> b,Instant now,UUID rid)throws IOException{
  UUID command=uuid(b.get("commandId"));UUID dispense=uuid(b.get("dispenseId"));
  switch(verb){
   case "consume"->{allow(b,Set.of("commandId","dispenseId","orderVersion","reservationDigest"),Set.of());replyOk(x,rel.consume(a,command,id,dispense,integer(b,"orderVersion"),text(b,"reservationDigest"),now),rid);}
   case "handover-confirmation"->{allow(b,Set.of("commandId","dispenseId","handedOverBy","occurredAt","dispensedQuantity"),Set.of("productGiven"));replyOk(x,rel.confirmHandover(a,command,id,dispense,uuid(b.get("handedOverBy")),instant(b,"occurredAt"),quantity(b.get("dispensedQuantity")),productGiven(b.get("productGiven")),now),rid);}
   case "reservation-release"->{allow(b,Set.of("commandId","dispenseId"),Set.of());replyOk(x,rel.releaseReservation(a,command,id,dispense,now),rid);}
   default->{allow(b,Set.of("commandId","dispenseId","outcome","resolvedBy"),Set.of());replyOk(x,rel.resolveStop(a,command,id,dispense,text(b,"outcome"),uuid(b.get("resolvedBy")),now),rid);}
  }
 }
}
