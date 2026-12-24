package org.medicuria.nursing;

import java.time.Clock;
import java.util.*;
import java.util.function.Function;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.safety.ServiceReader;
import org.medicuria.security.TrustedAccessContext;

/**
 * Who leads and who belongs to a hospital department, as the HR service says it (M24, GET /api/v1/hr/department-leads). Heads and assistants are
 * a fact of HR, not a permission, so nothing in the caller's token is trusted for it. An answer that is missing, malformed or about somebody
 * else refuses with department_leads_unavailable: an outage never allows anything.
 */
public interface DepartmentLeads {
 /** One department of a person: role is HEAD, ASSISTANT or MEMBER. */
 record Post(UUID department,String role){boolean leads(){return "HEAD".equals(role)||"ASSISTANT".equals(role);}}
 /** A member of staff: their account (null when they have none) and their departments. */
 record Person(UUID account,List<Post> posts){Optional<Post> in(UUID department){return posts.stream().filter(p->p.department().equals(department)).findFirst();}}
 Person byAccount(TrustedAccessContext caller,UUID account);
 Person byStaff(TrustedAccessContext caller,UUID staff);

 DepartmentLeads UNAVAILABLE=new DepartmentLeads(){
  @Override public Person byAccount(TrustedAccessContext caller,UUID account){throw refused();}
  @Override public Person byStaff(TrustedAccessContext caller,UUID staff){throw refused();}
 };
 private static Refused refused(){return new Refused("department_leads_unavailable");}

 /** The M24 service credential the shift checks already use; its one permission is m24:shift_authority_read. */
 String PREFIX="MEDICURIA_M10_ROSTER_";
 Set<String> PERMISSIONS=Set.of("m24:shift_authority_read");
 static DepartmentLeads configured(Map<String,String> env,UUID cell,UUID tenant,Clock clock){
  if(cell==null||tenant==null||env.keySet().stream().noneMatch(k->k.startsWith(PREFIX)))return UNAVAILABLE;
  try{return over(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock));}
  catch(RuntimeException invalid){
   System.getLogger(DepartmentLeads.class.getName()).log(System.Logger.Level.WARNING,PREFIX+"* is incomplete or invalid: department tasks cannot be directed");
   return UNAVAILABLE;
  }
 }
 static DepartmentLeads over(ServiceReader m24){
  return new DepartmentLeads(){
   @Override public Person byAccount(TrustedAccessContext caller,UUID account){return ask(m24,caller,"actorId",account);}
   @Override public Person byStaff(TrustedAccessContext caller,UUID staff){return ask(m24,caller,"staffId",staff);}
  };
 }
 /** Asks HR about one person. Anything unexpected in the answer is a refusal. */
 private static Person ask(ServiceReader m24,TrustedAccessContext caller,String key,UUID who){
  try{
   // the answer must be the department list and must be about the person asked for
   if(!(m24.get(caller,"/api/v1/hr/department-leads?"+key+"="+who).orElse(null) instanceof Map<?,?> reply)
      ||!"M24_DEPARTMENT_LEADS".equals(reply.get("source"))||!who.toString().equals(reply.get(key))||!(reply.get("items") instanceof List<?> items))throw refused();
   Function<Object,UUID> id=v->UUID.fromString((String)v);
   UUID account=reply.get("actorId")==null?null:id.apply(reply.get("actorId"));
   List<Post> posts=new ArrayList<>();
   for(Object item:items){
    if(!(item instanceof Map<?,?> d)||!(d.get("role") instanceof String role)||!Set.of("HEAD","ASSISTANT","MEMBER").contains(role))throw refused();
    posts.add(new Post(id.apply(d.get("departmentId")),role));
   }
   if(account==null&&!posts.isEmpty())throw refused();
   return new Person(account,List.copyOf(posts));
  }catch(RuntimeException unreadable){throw refused();}
 }
}
