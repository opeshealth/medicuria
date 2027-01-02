package org.medicuria.longitudinal;

import org.medicuria.http.ClinicalExchange;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.*;
import java.util.*;
import java.util.function.BooleanSupplier;
import java.util.regex.Pattern;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.imaging.api.ImagingOrderReads;
import org.medicuria.laboratory.api.LabOrderReads;
import org.medicuria.medication.api.MedicationOrderReads;
import org.medicuria.security.TrustedAccessContext;

/**
 * GET /api/v1/clinical/orders/search?q=&patient=&kind=&from=&limit= : the doctor's order search. Composes the public reads of M08 (medication orders),
 * M11 (laboratory orders) and M12 (imaging requests) through their api packages, never their tables. Patients are only those in the caller's verified
 * care scope (an empty scope is an empty list); patient= narrows to one of them. Each kind is read only when its module gate is on and the caller holds
 * that module's read capability; a kind that is not read is named in "unavailable" with its reason, never shown as no orders.
 * Contract: contracts/openapi/medicuria-clinical-order-search-v1.json. Read only: no audit row (reads of these lists are not audited by their owners either).
 */
@Controller
@RequestMapping({"/api/v1/clinical/orders/search","/api/v1/clinical/orders/result-reviews","/api/v1/clinical/orders/desk-settings","/api/v1/clinical/orders/open/{patientId}/{encounterId}","/api/v1/clinical/orders/stay-work/{patientId}/{encounterId}"})
public final class OrderSearchHttpHandler {
 /** The raw request paths this endpoint answers; the legacy servlet hands exactly these to Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). */
 public static boolean owns(String rawPath){return handles(rawPath);}
 /** Spring MVC entry for every method except OPTIONS; path, method, header and sign-in checks stay in {@link #handle}, in their existing order. */
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is not matched by a mapping without methods; it reaches {@link #handle} too, which refuses it as before. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}

 public static final String PATH="/api/v1/clinical/orders/search";
 private static final Pattern QUERY=Pattern.compile("^(?:(?:q=[^&]{0,300}|patient=[0-9a-f-]{36}|kind=(?:medication|lab|imaging)|from=[0-9]{4}-[0-9]{2}-[0-9]{2}(?:T[0-9:.]{8,15}Z)?|limit=[0-9]{1,3})(?:&|$))+$");
 static final List<String> FORBIDDEN=List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User");
 private static final int DEFAULT_LIMIT=100,MAX_LIMIT=200,MAX_Q=100;
 /** The module read capabilities; any one of a kind's set lets the caller read that kind. */
 static final Map<String,Set<String>> READ_CAPS=Map.of("medication",Set.of("medication:read"),"lab",Set.of("lab:read","lab:order"),"imaging",Set.of("imaging:read","imaging:request"));
 public record Gates(BooleanSupplier medication,BooleanSupplier lab,BooleanSupplier imaging){
  boolean on(String kind){return switch(kind){case "medication"->medication.getAsBoolean();case "lab"->lab.getAsBoolean();default->imaging.getAsBoolean();};}
 }
 /** The caller's scoped (RLS-bound) connection, opened with auto-commit off. */
 public interface ScopedConnections{Opener forActor(TrustedAccessContext a);}
 public interface Opener{Connection open()throws SQLException;}
 private record Line(String kind,UUID id,UUID patient,String status,String code,String display,Instant at,UUID by){}
 private final BearerAdmission bearer;private final ScopedConnections connections;private final Gates gates;private final Clock clock;

 public OrderSearchHttpHandler(BearerAdmission bearer,ScopedConnections connections,Gates gates,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.connections=Objects.requireNonNull(connections);this.gates=Objects.requireNonNull(gates);this.clock=Objects.requireNonNull(clock);
  this.desk=new DoctorDeskHttpHandler(bearer,connections,gates,clock);
 }
 /** The doctor desk (reviewed results and page settings, V1172/V1173) shares this mount. */
 private final DoctorDeskHttpHandler desk;
 /** What is still open when a stay ends (V1446) shares this mount too. Without the wiring nothing can be listed, and the page says so. */
 private StayOpenWorkHttpHandler stayWork;
 public OrderSearchHttpHandler withStayWork(List<org.medicuria.longitudinal.api.StayWork> works){stayWork=new StayOpenWorkHttpHandler(bearer,new StayOpenWork(works,connections),clock);return this;}
 public static boolean handles(String rawPath){return PATH.equals(rawPath)||DoctorDeskHttpHandler.handles(rawPath)||StayOpenWorkHttpHandler.handles(rawPath);}
 private static void problem(ClinicalExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}
 /** Escapes ILIKE wildcards so the search text is matched literally. */
 static String like(String q){return "%"+q.replace("\\","\\\\").replace("%","\\%").replace("_","\\_")+"%";}
 static String json(String s){
  if(s==null)return "null";
  StringBuilder b=new StringBuilder("\"");
  for(char ch:s.toCharArray()){
   switch(ch){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");
    default->{if(ch<0x20||ch=='<'||ch=='>'||ch=='&'||ch=='\u2028'||ch=='\u2029')b.append(String.format("\\u%04x",(int)ch));else b.append(ch);}}
  }
  return b.append('"').toString();
 }

 /** The order of the checks matters: address, method, headers, query, sign-in, right, then the reads. */
 public void handle(ClinicalExchange x)throws IOException{
  if(DoctorDeskHttpHandler.handles(x.getRequestURI().getRawPath())){desk.handle(x);return;}
  if(StayOpenWorkHttpHandler.handles(x.getRequestURI().getRawPath())){if(stayWork==null)problem(x,503,"unavailable",UUID.randomUUID());else stayWork.handle(x);return;}
  UUID rid=UUID.randomUUID();
  try{
   var uri=x.getRequestURI();
   if(!PATH.equals(uri.getRawPath())||uri.getRawFragment()!=null){problem(x,404,"not_found",rid);return;}
   if(!"GET".equals(x.getRequestMethod())){problem(x,405,"method_not_allowed",rid);return;}
   var h=x.getRequestHeaders();
   for(String n:FORBIDDEN)if(h.containsKey(n)){problem(x,400,"invalid_request",rid);return;}
   String q=null,kind=null;UUID only=null;Instant start=Instant.EPOCH;LocalDate fromDay=null;int limit=DEFAULT_LIMIT;
   String raw=uri.getRawQuery();
   if(raw!=null&&!raw.isEmpty()){
    if(!QUERY.matcher(raw).matches()){problem(x,400,"invalid_request",rid);return;}
    Set<String> seen=new HashSet<>();
    for(String part:raw.split("&")){
     String k=part.substring(0,part.indexOf('=')),v=part.substring(part.indexOf('=')+1);
     if(!seen.add(k)){problem(x,400,"invalid_request",rid);return;}
     try{
      switch(k){
       case "q"->{String t=URLDecoder.decode(v,StandardCharsets.UTF_8).strip();if(t.length()>MAX_Q||t.chars().anyMatch(Character::isISOControl))throw new IllegalArgumentException();q=t.isEmpty()?null:t;}
       case "patient"->{only=UUID.fromString(v);if(!only.toString().equals(v))throw new IllegalArgumentException();}
       case "kind"->kind=v;
       case "from"->{if(v.length()==10)fromDay=LocalDate.parse(v);else start=Instant.parse(v);}
       default->{limit=Integer.parseInt(v);if(limit<1||limit>MAX_LIMIT)throw new IllegalArgumentException();}
      }
     }catch(RuntimeException e){problem(x,400,"invalid_request",rid);return;}
    }
   }
   var id=bearer.admit(h,clock.instant());
   if(id.isEmpty()){problem(x,401,"authentication_required",rid);return;}
   TrustedAccessContext a=id.get();
   // A plain day starts at midnight at the hospital, which is known only with the caller.
   final Instant from=fromDay==null?start:fromDay.atStartOfDay(org.medicuria.safety.HospitalDay.zone(a)).toInstant();
   List<String> kinds=kind==null?List.of("medication","lab","imaging"):List.of(kind);
   if(kinds.stream().noneMatch(k->READ_CAPS.get(k).stream().anyMatch(a.capabilities()::contains))){problem(x,403,"forbidden",rid);return;}
   Set<UUID> patients=only==null?a.permittedPatientIds():a.permittedPatientIds().contains(only)?Set.of(only):Set.of();
   List<Line> lines=new ArrayList<>();
   StringBuilder unavailable=new StringBuilder("[");
   String pattern=q==null?null:like(q);
   try(Connection c=connections.forActor(a).open()){
    for(String k:kinds){
     String why=!gates.on(k)?"module_not_authorized":READ_CAPS.get(k).stream().noneMatch(a.capabilities()::contains)?"forbidden":null;
     if(why!=null){if(unavailable.length()>1)unavailable.append(',');unavailable.append("{\"kind\":\"").append(k).append("\",\"reason\":\"").append(why).append("\"}");continue;}
     switch(k){
      case "medication"->{for(var o:MedicationOrderReads.ordersFor(c,a.tenantId(),a.facilityId(),patients,from,pattern,limit))lines.add(new Line(k,o.orderId(),o.patientId(),o.status(),o.code(),o.display(),o.orderedAt(),o.orderedBy()));}
      case "lab"->{for(var o:LabOrderReads.ordersFor(c,a.tenantId(),a.facilityId(),patients,from,pattern,limit))lines.add(new Line(k,o.orderId(),o.patientId(),o.status(),o.code(),o.display(),o.orderedAt(),o.orderedBy()));}
      default->{for(var o:ImagingOrderReads.ordersFor(c,a.tenantId(),a.facilityId(),patients,from,pattern,limit))lines.add(new Line(k,o.orderId(),o.patientId(),o.status(),o.code(),o.display(),o.orderedAt(),o.orderedBy()));}
     }
    }
    c.rollback();
   }
   lines.sort(Comparator.comparing(Line::at).reversed().thenComparing(l->l.id().toString()));
   var out=new StringBuilder("{\"items\":[");
   int n=0;
   for(Line l:lines){
    if(n==limit)break;
    if(n++>0)out.append(',');
    out.append("{\"kind\":\"").append(l.kind()).append("\",\"orderId\":\"").append(l.id()).append("\",\"patientId\":\"").append(l.patient())
     .append("\",\"status\":").append(json(l.status())).append(",\"code\":").append(json(l.code())).append(",\"display\":").append(json(l.display()))
     .append(",\"orderedAt\":\"").append(l.at()).append("\",\"orderedBy\":").append(l.by()==null?"null":"\""+l.by()+"\"").append('}');
   }
   out.append("],\"truncated\":").append(lines.size()>limit).append(",\"unavailable\":").append(unavailable).append("]}");
   ClinicalResponse.send(x,200,out.toString(),rid);
  }catch(SQLException|RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);problem(x,503,"unavailable",rid);}
 }
}
