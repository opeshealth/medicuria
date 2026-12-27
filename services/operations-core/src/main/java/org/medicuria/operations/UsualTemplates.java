package org.medicuria.operations;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.api.ApprovalsSource;
import org.medicuria.operations.domain.M31TemplateDefinitions;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.OperationWorkflow.Item;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * The usual document templates of a hospital (certificates, reports, copy of a record), for a new installation that has none.
 * Two presses: one person prepares them all, another person approves and publishes them all. Every template goes through the ordinary steps of
 * OperationsStore, so versions, audit, outbox and the rule "nobody approves their own" are the same as for a template made by hand.
 * The set also brings the code that says how long documents are kept, because no document can be signed without one.
 *
 * <p>Both presses look at what is there first. A press that is repeated, or that lost its answer, therefore changes nothing twice.
 */
@Service
public class UsualTemplates implements ApprovalsSource {
 static final String REF="usual:",KEEP_CODE="PATIENT_DOCUMENTS",KEEP_SETTING="usual_documents_keep_months";
 /** One shipped template; digest is the digest its stored definition must have to be published with the set. */
 record Usual(String code,Map<String,Object> title,Map<String,Object> about,Map<String,Object> definition,String digest){
  String name(){return title.get("en")+" / "+title.get("fr");}
 }
 private record Kept(UUID id,String status,long version,UUID createdBy,String digest,Integer months){}
 private final OperationsStore store;private final JdbcTemplate jdbc;private final List<Usual> usual;
 public UsualTemplates(OperationsStore store,JdbcTemplate jdbc){
  this.store=store;this.jdbc=jdbc;this.usual=shipped(store);
 }
 @SuppressWarnings("unchecked")
 private static List<Usual> shipped(OperationsStore store){
  try(var in=Objects.requireNonNull(UsualTemplates.class.getResourceAsStream("/usual-document-templates.json"))){
   List<Usual> out=new ArrayList<>();
   for(var t:(List<Map<String,Object>>)JsonMapper.builder().build().readValue(in.readAllBytes(),List.class)){
    var definition=(Map<String,Object>)t.get("definition");
    out.add(new Usual((String)t.get("code"),(Map<String,Object>)t.get("title"),(Map<String,Object>)t.get("about"),definition,
     M31TemplateDefinitions.parse(definition,store::encode).contentDigest()));
   }
   return List.copyOf(out);
  }catch(IOException e){throw new UncheckedIOException(e);}
 }
 List<Usual> shipped(){return usual;}

 /** The record that counts for each code: a published one first, then one that waits, then a withdrawn one. A refused one does not count. */
 private Map<String,Kept> kept(Actor a){
  Map<String,Kept> out=new HashMap<>();
  for(var r:jdbc.queryForList("SELECT id,record_type,status,version,created_by,fields->>'templateRef' AS ref,fields->>'contentDigest' AS digest,"+
    "fields->>'retentionPeriodMonths' AS months FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND module_id='M31' AND status<>'REJECTED' "+
    "AND ((record_type='TEMPLATE' AND fields->>'templateRef' LIKE ?) OR (record_type='RETENTION_CODE' AND fields->>'retentionCode'=?)) "+
    "ORDER BY CASE status WHEN 'PUBLISHED' THEN 0 WHEN 'APPROVED' THEN 1 WHEN 'DRAFT' THEN 2 ELSE 3 END,created_at DESC",
    a.cell(),a.facility(),REF+"%",KEEP_CODE))
   out.putIfAbsent("TEMPLATE".equals(r.get("record_type"))?((String)r.get("ref")).substring(REF.length()):KEEP_CODE,
    new Kept((UUID)r.get("id"),(String)r.get("status"),((Number)r.get("version")).longValue(),(UUID)r.get("created_by"),(String)r.get("digest"),
     r.get("months")==null?null:Integer.valueOf((String)r.get("months"))));
  return out;
 }
 private static String state(Kept k){
  return k==null?"MISSING":switch(k.status()){case "PUBLISHED"->"PUBLISHED";case "RETIRED"->"WITHDRAWN";default->"WAITING";};
 }
 private static boolean waits(Kept k){return "WAITING".equals(state(k))&&k!=null;}
 /** A template somebody changed after it was prepared is decided on its own page, where its content is read; it never goes out with the set. */
 private static boolean unchanged(Usual u,Kept k){return u.digest().equals(k.digest());}
 private boolean decides(Actor a){return a.permissions().contains(NativeSigningService.SETTINGS_APPROVE)||a.permissions().contains("m31:approve")&&a.permissions().contains("m31:publish");}

 /** The list with the state of each template, and what this person can do now. Needs m31:read. */
 public Map<String,Object> list(Actor a){
  a.require("m31:read");
  return store.scoped(a,()->view(a));
 }
 private Map<String,Object> view(Actor a){
  var kept=kept(a);boolean missing=kept.get(KEEP_CODE)==null,approvable=approvable(a,kept,KEEP_CODE);
  List<Map<String,Object>> rows=new ArrayList<>();
  for(Usual u:usual){
   var k=kept.get(u.code());
   var m=new LinkedHashMap<String,Object>();
   m.put("code",u.code());m.put("title",u.title());m.put("about",u.about());m.put("state",state(k));m.put("itemId",k==null?null:k.id().toString());
   m.put("changed",waits(k)&&!unchanged(u,k));
   rows.add(m);
   missing|=k==null;approvable|=approvable(a,kept,u.code());
  }
  var keep=kept.get(KEEP_CODE);
  var out=new LinkedHashMap<String,Object>();
  out.put("templates",rows);
  out.put("keep",Map.of("months",keep==null||keep.months()==null?months(a):keep.months(),"state",state(keep)));
  out.put("canPrepare",missing&&a.permissions().contains("m31:create"));
  out.put("canPublish",approvable&&decides(a));
  out.put("onePerson",ownAllowed(a,"")&&ownAllowed(a,KEEP_CODE));
  return out;
 }
 private int months(Actor a){return Math.toIntExact(FacilitySettings.number(jdbc,a.cell(),a.facility(),"M31",KEEP_SETTING));}
 /** The hospital lets one person prepare and approve this one (settings of V1671). */
 private boolean ownAllowed(Actor a,String code){return OperationsStore.ownDecisionAllowed(jdbc,a,"M31",KEEP_CODE.equals(code)?"RETENTION_CODE":"TEMPLATE");}
 private boolean approvable(Actor a,Map<String,Kept> kept,String code){
  var k=kept.get(code);
  if(!waits(k)||a.actor().equals(k.createdBy())&&!ownAllowed(a,code))return false;
  return KEEP_CODE.equals(code)||usual.stream().anyMatch(u->u.code().equals(code)&&unchanged(u,k));
 }
 /** Two people pressing together work one after the other, so nothing is made twice. */
 private void lock(Actor a){
  jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,31))::text","m31|usual-templates|"+a.cell()+"|"+a.facility());
 }
 /** Each step of one press has its own command id, always the same one for the same press. */
 private static UUID part(UUID command,String what){return UUID.nameUUIDFromBytes((command+"|"+what).getBytes(StandardCharsets.UTF_8));}

 /** First press: makes a draft of every usual template that is not there yet, and the code for how long documents are kept. Needs m31:create. */
 public Map<String,Object> prepare(Actor a,UUID command){
  a.require("m31:create");
  if(command==null)throw new WorkflowViolation("idempotency_key_required");
  return store.scoped(a,()->{
   lock(a);
   var kept=kept(a);
   for(Usual u:usual)if(!kept.containsKey(u.code())){
    Item made=store.create(a,"M31",new OperationsApi.NewItem("TEMPLATE",Map.of("title",u.name(),"templateRef",REF+u.code(),"description",u.about().get("en")+" / "+u.about().get("fr")),part(command,"create|"+u.code())));
    store.saveTemplateDefinition(a,made.id(),made.version(),part(command,"define|"+u.code()),u.definition());
   }
   if(!kept.containsKey(KEEP_CODE))store.create(a,"M31",new OperationsApi.NewItem("RETENTION_CODE",Map.of("title","Patient documents / Documents du patient","retentionCode",KEEP_CODE,
    "retentionPeriodMonths",months(a),"reviewBasisRef","setting:"+KEEP_SETTING),part(command,"keep")));
   return view(a);
  });
 }
 /** Second press: approves and publishes everything of the set that waits. Needs m31:settings_approve, or m31:approve and m31:publish, and another person than the one who prepared it, unless the hospital allows the same one. */
 public Map<String,Object> publish(Actor a,UUID command){
  if(!a.permissions().contains(NativeSigningService.SETTINGS_APPROVE)){a.require("m31:approve");a.require("m31:publish");}
  if(command==null)throw new WorkflowViolation("idempotency_key_required");
  return store.scoped(a,()->{
   lock(a);
   var kept=kept(a);
   List<String> codes=new ArrayList<>(usual.stream().map(Usual::code).toList());codes.add(KEEP_CODE);
   // Nothing but one's own drafts waits: say so, instead of answering "done".
   if(codes.stream().noneMatch(c->approvable(a,kept,c))&&codes.stream().anyMatch(c->waits(kept.get(c))&&a.actor().equals(kept.get(c).createdBy())))
    throw new WorkflowViolation("maker_checker_denied");
   for(String code:codes)if(approvable(a,kept,code)){
    var k=kept.get(code);long version=k.version();
    if("DRAFT".equals(k.status()))version=store.transition(a,"M31",k.id(),new OperationsApi.TransitionItem("APPROVE",version,Map.of(),part(command,"approve|"+code))).version();
    store.transition(a,"M31",k.id(),new OperationsApi.TransitionItem("PUBLISH",version,Map.of(),part(command,"publish|"+code)));
   }
   return view(a);
  });
 }

 // ------------------------------------------------------------------ "Waiting for you" of the hospital director
 @Override public String module(){return "M31";}
 /** One line for the whole set, so the second person needs one press. */
 @Override public List<Map<String,Object>> pendingFor(Actor viewer){
  if(!decides(viewer))return List.of();
  return store.scoped(viewer,()->{
   var kept=kept(viewer);
   var names=usual.stream().filter(u->approvable(viewer,kept,u.code())).map(Usual::name).toList();
   boolean keep=approvable(viewer,kept,KEEP_CODE);
   if(names.isEmpty()&&!keep)return List.of();
   var first=names.isEmpty()?kept.get(KEEP_CODE):kept.get(usual.stream().filter(u->approvable(viewer,kept,u.code())).findFirst().orElseThrow().code());
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("source","M31");m.put("kind","DOCUMENT_TEMPLATES");m.put("id","usual-templates");m.put("requestedBy",first.createdBy().toString());
   m.put("title","Usual document templates / Modèles de documents usuels ("+names.size()+")");
   m.put("reason",String.join("; ",names)+(keep?". Kept / Conservés : "+kept.get(KEEP_CODE).months()+" months / mois":""));
   m.put("since",ApprovalsSource.moment(jdbc.queryForObject("SELECT created_at FROM medicuria_operations.items WHERE id=?",java.sql.Timestamp.class,first.id())));
   m.put("decidePermission","m31:publish");
   return List.of(m);
  });
 }
}
