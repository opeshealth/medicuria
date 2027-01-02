package org.medicuria.triage;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.*;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * M03 acuity policy governance HTTP adapter (opt-in; production OIDC/DB wiring is the integration lead's). Scope comes only from the verified bearer.
 *   GET  /api/v1/triage/acuity-policy                 active policy labels (EN/FR) + version history (history needs triage:policy_read);
 *                                                     a PROPOSED version also lists its labels, source and proposer for the reviewer
 *   POST /api/v1/triage/acuity-policy                 {commandId,sourceRef,labels:[{code,rank,labelEn,labelFr,reassessAfterSeconds?}]}  (triage:policy_propose)
 *   POST /api/v1/triage/acuity-policy/{id}/activate   {note?}   (triage:policy_review, a different person than the proposer)
 *   POST /api/v1/triage/acuity-policy/{id}/reject     {note}    (triage:policy_review, a different person than the proposer)
 * While no version is active the answer carries the standard levels with "standard":true and their source, unless the hospital switched them off; then active is null.
 */
public final class TriageAcuityPolicyHttpHandler implements HttpHandler {
 private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^/api/v1/triage/acuity-policy(?:/("+U+")/(activate|reject))?$");
 /** True when this handler owns the path; the production router dispatches on it. */
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 private final BearerAdmission bearer;private final TriageAcuityPolicyJdbc store;private final Clock clock;
 public TriageAcuityPolicyHttpHandler(BearerAdmission bearer,TriageAcuityPolicyJdbc store,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.store=Objects.requireNonNull(store);this.clock=Objects.requireNonNull(clock);
 }
 private static String q(String s){return TriageReadHttpHandler.quoteJson(s);}
 private static int statusFor(String code){
  return switch(code){
   case "permission_denied"->403;case "not_found"->404;
   case "proposal_pending","active_exists","command_id_reused","conflict","policy_not_pending","maker_checker"->409;
   case "invalid_policy","review_note_required","constraint_violation"->422;
   default->503;
  };
 }
 // ---- tiny strict JSON (objects, arrays, strings, non-negative integers, null); depth <= 3, bounded by the 8 KiB body limit ----
 private static final class J {
  final String s;int i=0;J(String s){this.s=s;}
  void ws(){while(i<s.length()&&" \n\r\t".indexOf(s.charAt(i))>=0)i++;}
  boolean eat(char c){ws();if(i<s.length()&&s.charAt(i)==c){i++;return true;}return false;}
  void need(char c){if(!eat(c))throw new IllegalArgumentException("framing");}
  String str(){ws();need('"');StringBuilder b=new StringBuilder();
   while(i<s.length()){char c=s.charAt(i++);if(c=='"')return b.toString();if(c<0x20)throw new IllegalArgumentException("control");
    if(c=='\\'){char e=s.charAt(i++);switch(e){case '"','\\','/'->b.append(e);case 'n'->b.append('\n');case 't'->b.append('\t');default->throw new IllegalArgumentException("escape");}}
    else b.append(c);
    if(b.length()>512)throw new IllegalArgumentException("long");}
   throw new IllegalArgumentException("unterminated");}
  Object val(int depth){ws();if(i>=s.length()||depth>3)throw new IllegalArgumentException("value");
   char c=s.charAt(i);
   if(c=='"')return str();
   if(c=='{'){i++;Map<String,Object> m=new LinkedHashMap<>();if(eat('}'))return m;
    while(true){String k=str();need(':');if(m.containsKey(k)||m.size()>=16)throw new IllegalArgumentException("key");m.put(k,val(depth+1));if(eat('}'))break;need(',');}return m;}
   if(c=='['){i++;List<Object> l=new ArrayList<>();if(eat(']'))return l;
    while(true){if(l.size()>=32)throw new IllegalArgumentException("array");l.add(val(depth+1));if(eat(']'))break;need(',');}return l;}
   if(s.startsWith("null",i)){i+=4;return null;}
   int st=i;while(i<s.length()&&Character.isDigit(s.charAt(i)))i++;
   String n=s.substring(st,i);if(!n.matches("0|[1-9][0-9]{0,8}"))throw new IllegalArgumentException("number");return Integer.parseInt(n);}
  static Map<String,Object> parse(byte[] raw){
   try{String t=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(raw)).toString();
    J j=new J(t);j.ws();if(j.i>=t.length()||t.charAt(j.i)!='{')throw new IllegalArgumentException("object");
    @SuppressWarnings("unchecked") Map<String,Object> m=(Map<String,Object>)j.val(0);j.ws();if(j.i!=t.length())throw new IllegalArgumentException("trailing");return m;
   }catch(CharacterCodingException|IndexOutOfBoundsException e){throw new IllegalArgumentException("json");}}
 }
 private static UUID uuid(Object v){if(!(v instanceof String s)||!s.matches(U))throw new IllegalArgumentException("uuid");return UUID.fromString(s);}
 private static String text(Map<String,Object> m,String k){if(!(m.get(k) instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static void only(Map<String,Object> m,Set<String> allowed){if(!allowed.containsAll(m.keySet()))throw new IllegalArgumentException("fields");}
 private static TriageAcuityPolicyJdbc.Proposal proposal(Map<String,Object> body){
  only(body,Set.of("commandId","sourceRef","labels"));
  if(!(body.get("labels") instanceof List<?> raw))throw new IllegalArgumentException("labels");
  List<TriageAcuityPolicyJdbc.LabelInput> labels=new ArrayList<>();
  for(Object o:raw){
   if(!(o instanceof Map<?,?> mm))throw new IllegalArgumentException("label");
   @SuppressWarnings("unchecked") Map<String,Object> l=(Map<String,Object>)mm;
   only(l,Set.of("code","rank","labelEn","labelFr","reassessAfterSeconds"));
   if(!(l.get("rank") instanceof Integer rank))throw new IllegalArgumentException("rank");
   Integer interval=null;if(l.get("reassessAfterSeconds")!=null){if(!(l.get("reassessAfterSeconds") instanceof Integer iv))throw new IllegalArgumentException("interval");interval=iv;}
   labels.add(new TriageAcuityPolicyJdbc.LabelInput(text(l,"code"),rank,text(l,"labelEn"),text(l,"labelFr"),interval));
  }
  return new TriageAcuityPolicyJdbc.Proposal(text(body,"sourceRef"),labels);
 }
 private static void send(HttpExchange x,int st,String body,UUID id)throws IOException{ClinicalResponse.send(x,st,body,id);}

 /** One request: route, headers, bearer, then read, propose, activate or reject. The store checks the permission. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||uri.getRawPath()==null){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   var m=ROUTE.matcher(uri.getRawPath());
   if(!m.matches()){send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
   boolean item=m.group(1)!=null;String method=x.getRequestMethod();
   boolean read="GET".equals(method)&&!item;
   if(!read&&!"POST".equals(method)){send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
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
    byte[] raw=x.getRequestBody().readNBytes(8193);
    if(raw.length>8192||raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    try{body=J.parse(raw);}catch(RuntimeException e){send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
   }
   try{
    if(read){
     if(!a.capabilities().contains("triage:policy_read")&&!a.capabilities().contains("triage:prioritize"))throw new TriageAcuityPolicyJdbc.Refused("permission_denied");
     var active=store.active(a);
     StringBuilder b=new StringBuilder("{\"active\":");
     if(active.isEmpty())b.append("null");
     else{var p=active.get();b.append("{\"policyId\":").append(q(p.policyId().toString())).append(",\"version\":").append(p.version());
      if(p.standard())b.append(",\"standard\":true,\"sourceRef\":").append(q(StandardAcuity.SOURCE));
      b.append(",\"labels\":[");
      boolean f=true;for(var l:p.labels()){if(!f)b.append(',');f=false;
       b.append("{\"code\":").append(q(l.code())).append(",\"rank\":").append(l.rank()).append(",\"labelEn\":").append(q(l.labelEn())).append(",\"labelFr\":").append(q(l.labelFr()))
        .append(",\"reassessAfterSeconds\":").append(l.reassessAfterSeconds()==null?"null":l.reassessAfterSeconds().toString()).append('}');}
      b.append("]}");}
     b.append(",\"versions\":[");
     if(a.capabilities().contains("triage:policy_read")){boolean f=true;for(var v:store.history(a)){if(!f)b.append(',');f=false;
       b.append("{\"policyId\":").append(q(v.policyId().toString())).append(",\"version\":").append(v.version()).append(",\"status\":").append(q(v.status()));
       // A pending proposal carries what it would activate, its source and its proposer, so the second person reviews the content itself.
       if("PROPOSED".equals(v.status())){
        b.append(",\"sourceRef\":").append(q(v.sourceRef())).append(",\"proposedBy\":").append(q(v.proposedBy().toString())).append(",\"labels\":[");
        boolean g=true;for(var l:store.labelsOf(a,v.policyId())){if(!g)b.append(',');g=false;
         b.append("{\"code\":").append(q(l.code())).append(",\"rank\":").append(l.rank()).append(",\"labelEn\":").append(q(l.labelEn())).append(",\"labelFr\":").append(q(l.labelFr()))
          .append(",\"reassessAfterSeconds\":").append(l.reassessAfterSeconds()==null?"null":l.reassessAfterSeconds().toString()).append('}');}
        b.append(']');
       }
       b.append('}');}}
     b.append("]}");
     send(x,200,b.toString(),rid);
    }else if(!item){
     UUID command=uuid(body.get("commandId"));
     var r=store.propose(a,command,proposal(body),now);
     send(x,r.replayed()?200:201,"{\"policyId\":"+q(r.id().toString())+",\"replay\":"+r.replayed()+"}",rid);
    }else{
     UUID id=UUID.fromString(m.group(1));
     only(body,Set.of("note"));
     String note=body.get("note")==null?null:text(body,"note");
     if(m.group(2).equals("activate"))store.activate(a,id,note,now);else store.reject(a,id,note,now);
     send(x,200,"{\"policyId\":"+q(id.toString())+",\"status\":"+q(m.group(2).equals("activate")?"ACTIVE":"REJECTED")+"}",rid);
    }
   }catch(TriageAcuityPolicyJdbc.Refused r){
    int st=statusFor(r.code());send(x,st,ClinicalResponse.problem(st,r.code()),rid);
   }catch(IllegalArgumentException e){
    send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);
   }
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
 }
}
