package org.medicuria.registration;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.security.TrustedAccessContext;

/**
 * M01 HTTP adapter for encrypted patient attributes, governed attribute codes and keyed name/birth-date search. Scope comes only from the verified bearer. Search text travels in a POST body, never a URL.
 *   POST /patients/search                          POST /patients/search-index/run
 *   GET|POST /patients/{id}/attributes             POST /patients/attributes/{attributeId}/retire
 *   GET|POST /patients/attribute-codes             POST /patients/attribute-codes/{id}/decision|retire
 *   POST /patients/attribute-codes/defaults        proposes the installation default codes that are missing; another person approves each
 */
public final class PatientAttributeHttpHandler implements HttpHandler {
 /** Runs one index pass as the separate indexing role; a null provider means that role is not configured and the route refuses. */
 public interface IndexRunners { PatientLookupIndexRunner forActor(TrustedAccessContext a); }
 private static final String BASE="/api/v1/clinical/patients",U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 private static final Pattern ROUTE=Pattern.compile("^"+BASE+"(?:/(search)|/(search-index/run)|/(attribute-codes)(?:/("+U+")/(decision|retire))?|/attributes/("+U+")/retire|/("+U+")/attributes|/(attribute-codes/defaults))$");
 public static boolean handles(String rawPath){return rawPath!=null&&ROUTE.matcher(rawPath).matches();}
 private final BearerAdmission bearer;private final Function<TrustedAccessContext,PatientAttributeService> services;private final IndexRunners runners;private final Clock clock;
 public PatientAttributeHttpHandler(BearerAdmission bearer,Function<TrustedAccessContext,PatientAttributeService> services,IndexRunners runners,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.services=Objects.requireNonNull(services);this.runners=runners;this.clock=Objects.requireNonNull(clock);
 }
 private volatile PatientLookupAutoIndex autoIndex;
 /** A search asks for the facility's first catch-up pass, so patients registered before indexing was configured become findable. */
 public PatientAttributeHttpHandler autoIndexing(PatientLookupAutoIndex index){this.autoIndex=index;return this;}
 private static String json(Object o){
  if(o==null)return "null";
  if(o instanceof Map<?,?> m){StringBuilder b=new StringBuilder("{");boolean f=true;for(var e:m.entrySet()){if(!f)b.append(',');f=false;b.append(json(String.valueOf(e.getKey()))).append(':').append(json(e.getValue()));}return b.append('}').toString();}
  if(o instanceof List<?> l){StringBuilder b=new StringBuilder("[");boolean f=true;for(var e:l){if(!f)b.append(',');f=false;b.append(json(e));}return b.append(']').toString();}
  if(o instanceof Number||o instanceof Boolean)return o.toString();
  StringBuilder b=new StringBuilder("\"");String s=o.toString();
  for(int k=0;k<s.length();k++){char c=s.charAt(k);switch(c){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '<','>','&',' ',' '->b.append(String.format("\\u%04x",(int)c));default->{if(c<0x20)b.append(String.format("\\u%04x",(int)c));else b.append(c);}}}
  return b.append('"').toString();
 }
 private static void allow(Map<String,Object> b,String... keys){if(!Set.of(keys).containsAll(b.keySet()))throw new IllegalArgumentException("unknown field");}
 private static String text(Map<String,Object> b,String k){Object v=b.get(k);if(v==null)return null;if(!(v instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static UUID uuid(Map<String,Object> b,String k){String s=text(b,k);if(s==null||!s.matches(U))throw new IllegalArgumentException(k);return UUID.fromString(s);}
 private static int status(String code){
  return switch(code){
   case "permission_denied","forbidden"->403;case "not_found"->404;case "rate_limited"->429;
   case "command_id_reused","conflict","already_decided","maker_checker_same_person","patient_merged","identifier_in_use"->409;
   case "invalid_reason","invalid_value","invalid_lookup","code_not_active","issuer_required","constraint_violation","invalid_limit"->422;
   default->503;
  };
 }
 private static void problem(HttpExchange x,int st,String code,UUID rid)throws IOException{ClinicalResponse.send(x,st,ClinicalResponse.problem(st,code),rid);}
 /** One request: route, method, headers, body bound, bearer, then the service. Unknown body fields are refused; the service checks the permission. */
 @Override public void handle(HttpExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();Matcher m=ROUTE.matcher(uri.getRawPath()==null?"":uri.getRawPath());
   if(uri.getRawFragment()!=null||uri.getRawQuery()!=null||!m.matches()){problem(x,404,"not_found",rid);return;}
   String method=x.getRequestMethod();boolean post=method.equals("POST"),get=method.equals("GET");
   boolean getAllowed=m.group(7)!=null||(m.group(3)!=null&&m.group(4)==null);
   if(!post&&!(get&&getAllowed)){problem(x,405,"method_not_allowed",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
    if(h.containsKey(n)){problem(x,400,"invalid_request",rid);return;}
   if(post){
    var ct=h.get("Content-Type");var len=h.get("Content-Length");
    if(ct==null||ct.size()!=1||!"application/json".equals(ct.get(0).trim().toLowerCase(Locale.ROOT))){problem(x,415,"unsupported_media_type",rid);return;}
    if(len==null||len.size()!=1||!len.get(0).matches("[1-9][0-9]{0,3}")||Integer.parseInt(len.get(0))>4096){problem(x,400,"invalid_request",rid);return;}
   }else if(h.containsKey("Content-Type")||(h.containsKey("Content-Length")&&!"0".equals(h.getFirst("Content-Length")))){problem(x,400,"invalid_request",rid);return;}
   Instant now=clock.instant();
   Optional<TrustedAccessContext> id=bearer.admit(h,now);
   if(id.isEmpty()){problem(x,401,"authentication_required",rid);return;}
   TrustedAccessContext a=id.get();Map<String,Object> b=null;
   if(post){
    byte[] raw=x.getRequestBody().readNBytes(4097);
    if(raw.length!=Integer.parseInt(h.getFirst("Content-Length"))){problem(x,400,"invalid_request",rid);return;}
    try{b=PatientRegistryHttpHandler.parse(raw);}catch(RuntimeException e){problem(x,400,"invalid_request",rid);return;}
   }
   try{
    if(m.group(2)!=null){
     allow(b,"after","limit");
     if(runners==null){problem(x,503,"search_not_configured",rid);return;}
     if(!(b.get("limit") instanceof Long l)||l<1||l>500)throw new IllegalArgumentException("limit");
     String after=text(b,"after");if(after!=null&&!after.matches(U))throw new IllegalArgumentException("after");
     PatientLookupIndexRunner.Pass p;
     try{p=runners.forActor(a).run(a,after==null?null:UUID.fromString(after),l.intValue());}
     catch(PatientLookupIndexer.Refused r){problem(x,status(r.code()),r.code(),rid);return;}
     Map<String,Object> o=new LinkedHashMap<>();o.put("examined",p.examined());o.put("indexed",p.indexed());o.put("notIndexable",p.notIndexable());o.put("nextAfter",p.nextAfter()==null?null:p.nextAfter().toString());
     ClinicalResponse.send(x,200,json(o),rid);return;
    }
    var svc=services.apply(a);
    if(m.group(1)!=null){
     var index=autoIndex;if(index!=null)index.request(a,false);
     allow(b,"legalName","dateOfBirth","phone","recordPrefix","fileNumber","patientNumber");String dob=text(b,"dateOfBirth");
     String phone=text(b,"phone"),prefix=text(b,"recordPrefix"),name=text(b,"legalName"),file=text(b,"fileNumber"),number=text(b,"patientNumber");
     if(number!=null&&(file!=null||phone!=null||prefix!=null||name!=null||dob!=null))throw new IllegalArgumentException("search_mode");
     if(file!=null&&(phone!=null||prefix!=null||name!=null||dob!=null))throw new IllegalArgumentException("search_mode");
     if((phone!=null&&prefix!=null)||(name!=null&&(phone!=null||prefix!=null)))throw new IllegalArgumentException("search_mode");
     // A name alone and a date of birth alone are searches too (the drawn Patients page and duplicate check); both together stay the exact keyed match.
     var items=number!=null?svc.searchByPatientNumber(a,number,now):file!=null?svc.searchByFileNumber(a,file,now):phone!=null?svc.searchByPhone(a,phone,now):prefix!=null?svc.searchByRecordPrefix(a,prefix,now)
      :name!=null&&dob==null?svc.searchByName(a,name,now):name==null&&dob!=null?svc.searchByBirthDate(a,LocalDate.parse(dob),now)
      :svc.search(a,name,dob==null?null:LocalDate.parse(dob),now);
     ClinicalResponse.send(x,200,json(Map.of("items",items)),rid);return;
    }
    if(m.group(8)!=null){
     allow(b,"commandId","reasonCode");
     ClinicalResponse.send(x,200,json(Map.of("proposed",svc.proposeDefaults(a,uuid(b,"commandId"),text(b,"reasonCode"),now))),rid);return;
    }
    if(m.group(3)!=null&&m.group(4)==null){
     if(get){ClinicalResponse.send(x,200,json(Map.of("items",svc.codes(a))),rid);return;}
     allow(b,"commandId","codeKind","code","labelEn","labelFr","issuerRequired","reasonCode");
     codeResult(x,svc.propose(a,uuid(b,"commandId"),text(b,"codeKind"),text(b,"code"),text(b,"labelEn"),text(b,"labelFr"),Boolean.TRUE.equals(b.get("issuerRequired")),text(b,"reasonCode"),now),rid);return;
    }
    if(m.group(4)!=null){
     UUID code=UUID.fromString(m.group(4));
     if(m.group(5).equals("decision")){allow(b,"commandId","approve","reasonCode");if(!(b.get("approve") instanceof Boolean ap))throw new IllegalArgumentException("approve");codeResult(x,svc.decide(a,uuid(b,"commandId"),code,ap,text(b,"reasonCode"),now),rid);return;}
     allow(b,"commandId","reasonCode");codeResult(x,svc.retireCode(a,uuid(b,"commandId"),code,text(b,"reasonCode"),now),rid);return;
    }
    if(m.group(6)!=null){
     allow(b,"commandId","reasonCode");boolean replay=svc.retire(a,uuid(b,"commandId"),UUID.fromString(m.group(6)),text(b,"reasonCode"),now);
     ClinicalResponse.send(x,200,json(Map.of("status","RETIRED","replay",replay)),rid);return;
    }
    UUID patient=UUID.fromString(m.group(7));
    if(get){ClinicalResponse.send(x,200,json(Map.of("items",svc.list(a,patient,now),"family",svc.family(a,patient,now))),rid);return;}
    allow(b,"commandId","kind","code","issuer","value","line1","line2","locality","region","postalCode","country");
    Map<String,String> fields=new LinkedHashMap<>();for(String f:List.of("value","line1","line2","locality","region","postalCode","country")){String v=text(b,f);if(v!=null)fields.put(f,v);}
    var added=svc.add(a,uuid(b,"commandId"),patient,text(b,"kind"),text(b,"code"),text(b,"issuer"),fields,now);
    ClinicalResponse.send(x,added.replayed()?200:201,json(Map.of("attributeId",added.attributeId().toString(),"replay",added.replayed())),rid);
   }catch(PatientIdentityJdbc.Refused r){problem(x,status(r.code()),r.code(),rid);}
   catch(IllegalArgumentException|java.time.DateTimeException e){problem(x,400,"invalid_request",rid);}
  }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);problem(x,503,"unavailable",rid);}
 }
 private static void codeResult(HttpExchange x,PatientAttributeService.CodeResult r,UUID rid)throws IOException{
  ClinicalResponse.send(x,r.replayed()?200:201,json(Map.of("codeId",r.codeId().toString(),"status",r.status(),"replay",r.replayed())),rid);
 }
}
