package org.medicuria.operations.domain;

import java.math.BigDecimal;
import java.util.*;
import java.util.regex.Pattern;

/**
 * The shared rules of a record of modules M21, M22, M23, M25, M29, M31 and M37: who may create it, which step may follow and what fields it may
 * hold. Pure: OperationsStore reads and writes the database around it. Holds {@link Actor}, the admitted person every service here receives.
 */
public final class OperationWorkflow {
 private OperationWorkflow(){}
 private static final Pattern CODE=Pattern.compile("[a-zA-Z0-9_.:/-]{1,160}");
 /** The staff page a message is about (routingRef "page:..."): an address inside the staff pages, never another site, and no query except the record number of one result, order or triage case. */
 private static final Pattern STAFF_PAGE=Pattern.compile("/workforce(/[A-Za-z0-9_-]{1,64}){1,6}(\\?(result|order|record|case)=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?");
 public static boolean staffPage(String link){return link!=null&&link.length()<=155&&STAFF_PAGE.matcher(link).matches();}
 /**
  * The person who acts, with their cell, facility and current rights. Made only by an admission class from a verified token, never from a request
  * body, or by server code for a service account that holds only the rights of its task.
  */
 public record Actor(UUID actor,UUID cell,UUID facility,Set<String> permissions) {
  public Actor {Objects.requireNonNull(actor);Objects.requireNonNull(cell);Objects.requireNonNull(facility);
   permissions=Set.copyOf(Objects.requireNonNull(permissions));}
  public void require(String permission) {
   if(!permissions.contains(permission))throw new WorkflowViolation("capability_denied");
  }
  /** One of these rights is enough. Used where a right that opens more has a narrower one beside it, for the settings alone. */
  public void requireAny(String... any) {
   for(String permission:any)if(permissions.contains(permission))return;
   throw new WorkflowViolation("capability_denied");
  }
 }
 /** Filled ONLY by reviewed trusted integrations, never from HTTP request body. */
 public record TrustedEvidence(Set<String> verified) {
  public TrustedEvidence {verified=Set.copyOf(Objects.requireNonNull(verified));}
  public static TrustedEvidence none(){return new TrustedEvidence(Set.of());}
  public boolean proves(String requirement){return requirement.isEmpty()||verified.contains(requirement);}
 }
 public record Item(UUID id,UUID cell,UUID facility,String module,String recordType,String status,
                    long version,UUID createdBy,UUID lastActor,Map<String,Object> fields) {
  public Item {fields=Map.copyOf(fields);}
 }
 public record Next(Item item,ModuleCatalog.Step step){}
 /** A new record in its first state. Needs the module's create right. */
 public static Item create(String moduleId,String type,UUID id,Actor actor,Map<String,Object> fields){
  actor.require(moduleId.toLowerCase(Locale.ROOT)+":create");
  return createChecked(moduleId,type,id,actor,fields);
 }
 /**
  * A record created by another module through that module's api package (module to module), for example a system message M37 sends
  * when governance asks a requester for information. No user permission of the target module is checked or added: the calling module
  * has already checked its own permission, and the record names the person it acts for (created_by) and the calling module (in its fields).
  */
 public static Item createForModule(String moduleId,String type,UUID id,Actor onBehalfOf,Map<String,Object> fields){
  return createChecked(moduleId,type,id,onBehalfOf,fields);
 }
 private static Item createChecked(String moduleId,String type,UUID id,Actor actor,Map<String,Object> fields){
  ModuleCatalog.Module spec=ModuleCatalog.require(moduleId);
  fields=proseOnOneLine(fields);
  validateFields(spec,fields);
  OperationalRules.noteOnlyWithDecision(moduleId,"CREATE",fields);
  OperationalRules.validateNew(moduleId,type,fields);
  return new Item(Objects.requireNonNull(id),actor.cell,actor.facility,moduleId,type,
   spec.initial(type),1L,actor.actor,actor.actor,fields);
 }
 /** Capability then maker-checker. Callers run this before any evidence lookup, so an unauthorized caller learns nothing about evidence state. */
 public static void authorize(Item current,ModuleCatalog.Step step,Actor actor){authorize(current,step,actor,false);}
 /** ownAllowed: the hospital lets the person who wrote this record also decide it (read from its settings by the caller). */
 public static void authorize(Item current,ModuleCatalog.Step step,Actor actor,boolean ownAllowed){
  // Approving a template or a retention period is a setting; m31:approve also opens the signing keys and the signatures of others.
  if(Set.of("m31:approve","m31:publish").contains(step.permission()))actor.requireAny(step.permission(),"m31:settings_approve");else actor.require(step.permission());
  if(step.makerChecker()&&!ownAllowed&&actor.actor.equals(current.createdBy))
   throw new WorkflowViolation("maker_checker_denied");
 }
 /**
  * One step of a record. Refuses, in this order: another facility, a version another person changed, a step the state does not allow, a missing
  * right or second person, a missing proof, and fields that are not allowed or not complete.
  */
 public static Next advance(Item current,String action,long expectedVersion,Actor actor,
                             TrustedEvidence evidence,Map<String,Object> changedFields){
  return advance(current,action,expectedVersion,actor,evidence,changedFields,false);
 }
 /** The same step; ownAllowed as in {@link #authorize(Item,ModuleCatalog.Step,Actor,boolean)}. */
 public static Next advance(Item current,String action,long expectedVersion,Actor actor,
                             TrustedEvidence evidence,Map<String,Object> changedFields,boolean ownAllowed){
  Objects.requireNonNull(current);Objects.requireNonNull(actor);Objects.requireNonNull(evidence);
  if(!actor.cell.equals(current.cell)||!actor.facility.equals(current.facility))
   throw new WorkflowViolation("scope_denied");
  if(expectedVersion!=current.version)throw new WorkflowViolation("stale_version");
  ModuleCatalog.Module spec=ModuleCatalog.require(current.module);
  var step=spec.transition(current.status,action);
  authorize(current,step,actor,ownAllowed);
  if(!evidence.proves(step.evidence()))throw new WorkflowViolation("trusted_evidence_required");
  changedFields=proseOnOneLine(changedFields);
  validateFields(spec,changedFields);
  OperationalRules.noteOnlyWithDecision(current.module,action,changedFields);
  var nextFields=new LinkedHashMap<>(current.fields);
  nextFields.putAll(changedFields);
  validateFields(spec,nextFields);
  OperationalRules.requireFields(current.module,current.recordType,action,nextFields);
  var next=new Item(current.id,current.cell,current.facility,current.module,current.recordType,
   step.to(),current.version+1,current.createdBy,actor.actor,nextFields);
  return new Next(next,step);
 }
 /** Text typed on several lines becomes one line, because stored notes hold no control characters. Any other control character stays refused. */
 public static String oneLine(String text){return text==null?null:text.replaceAll("[ ]*[\\r\\n]+[ ]*"," ");}
 /** The fields people write sentences in; a line break in a name or a code is still a mistake and refused. */
 private static Map<String,Object> proseOnOneLine(Map<String,Object> fields){
  if(fields==null)return null;
  var out=new LinkedHashMap<>(fields);
  for(String prose:List.of("description","decisionNote","vehicleOverrideReason"))out.computeIfPresent(prose,(k,v)->v instanceof String s?oneLine(s):v);
  return out;
 }
 /** Allows only the module's own fields, with short text, references without spaces and no negative number, so no free structure is ever stored. */
 public static void validateFields(ModuleCatalog.Module module,Map<String,Object> fields){
  if(fields==null||fields.size()>24)throw new WorkflowViolation("invalid_fields");
  if("M22".equals(module.id()))StockClassGuard.check(fields,false);
  for(var e:fields.entrySet()){
   if(!module.allowedFields().contains(e.getKey())||e.getValue()==null)
    throw new WorkflowViolation("field_not_allowed");
   Object v=e.getValue();
   if(v instanceof String s){
    if(s.isBlank()||s.length()>2048||s.chars().anyMatch(c->c<32))
     throw new WorkflowViolation("invalid_field_value");
    if(e.getKey().endsWith("Ref")||e.getKey().equals("sku")||e.getKey().equals("currency")||
       e.getKey().equals("schemaVersion")||e.getKey().equals("serviceCode")){
     boolean page=e.getKey().equals("routingRef")&&s.startsWith("page:")&&staffPage(s.substring(5));
     if(!page&&!CODE.matcher(s).matches())throw new WorkflowViolation("invalid_reference");
    }
    if(e.getKey().equals("currency")&&!s.matches("[A-Z]{3}"))
      throw new WorkflowViolation("invalid_currency");
   }else if(v instanceof Integer n){
    if(n<0)throw new WorkflowViolation("negative_quantity");
   }else if(v instanceof Long n){
    if(n<0)throw new WorkflowViolation("negative_amount");
   }else if(v instanceof BigDecimal n){
    if(n.signum()<0||n.scale()>4||n.precision()>16)throw new WorkflowViolation("invalid_amount");
   }else if(v instanceof Boolean && e.getKey().equals("medication")){
    // only the (refused-unless-false) medication flag may be boolean
   }else throw new WorkflowViolation("untrusted_value_type");
   if(Set.of("quantity","amountMinor").contains(e.getKey())&& !(v instanceof Number))
    throw new WorkflowViolation("amount_type_denied");
  }
 }
}
