package org.medicuria.specialty.install;

import java.util.*;
import static org.medicuria.specialty.install.StrictJson.*;
import static org.medicuria.specialty.install.PackageInstaller.reject;

/** Structural compiler, not clinical approval. The initial reviewed inventory is pinned by
 * digest. Any new field inventory requires a separately reviewed catalogue revision. */
public final class TypedDefinition {
 public static final String ABI="m17-typed-v1";
 public static final Set<String> STATES=Set.of("KNOWN","UNKNOWN","NOT_ASKED","NOT_MEASURED","DECLINED","NOT_APPLICABLE");
 public static final Set<String> CONTROLS=Set.of("narrative","restricted","catalog","structured","event","followup","body_map","laterality","eye_measure","eye_findings","audiogram","series","tooth_chart","review","reference","unbound");
 static final List<String> STAGES=List.of("ASSESSMENT","TREATMENT","FOLLOWUP");
 static final Set<String> SIDES=Set.of("RIGHT","LEFT","BILATERAL","MIDLINE","NOT_APPLICABLE");
 public record Field(String id,String key,String control,String labelEn,String labelFr,Set<String> owners,String multiplicity,boolean required,Set<String> states,String policyRef,Map<String,Object> node){}
 public record Stage(String id,String name,Map<String,Field> fields){}
 public static final class Compiled {
  private final String packageId,code,digest,predecessor,sourceDigest; private final int revision; private final Map<String,Stage> stages;
  private Compiled(String id,String code,int rev,String digest,String predecessor,String source,Map<String,Stage> stages){this.packageId=id;this.code=code;revision=rev;this.digest=digest;this.predecessor=predecessor;sourceDigest=source;this.stages=Map.copyOf(stages);}
  public String packageId(){return packageId;} public String code(){return code;} public int revision(){return revision;} public String digest(){return digest;} public String predecessor(){return predecessor;} public String sourceDigest(){return sourceDigest;} public Map<String,Stage> stages(){return stages;}
 }
 /**
  * Checks a package definition against its reviewed source and turns it into the forms the service uses. Every field must be the reviewed one, with the
  * same labels, type and owner; anything extra or missing is refused.
  */
 public static Compiled compile(byte[] exactDefinition,byte[] exactReviewSource){
  if(exactDefinition==null||exactReviewSource==null)throw reject("typed_definition_missing");
  if(exactDefinition.length==0||exactReviewSource.length==0||exactDefinition.length>PackageInstaller.MAX_DEFINITION||exactReviewSource.length>PackageInstaller.MAX_DEFINITION)throw reject("typed_json_size");
  byte[] definition=exactDefinition.clone(),source=exactReviewSource.clone();
  String sourceDigest=PackageInstaller.sha(source);
  if(!InstallCatalog.REVIEW_ONLY_DIGESTS.contains(sourceDigest))throw reject("typed_unreviewed_inventory");
  Map<String,Object> d=keys(parse(definition,PackageInstaller.MAX_DEFINITION),"schemaVersion","purpose","packageId","packageCode","definitionRevision","predecessorSha256","compilerAbi","reviewSourceSha256","stages");
  Map<String,Object> r=object(parse(source,PackageInstaller.MAX_DEFINITION));
  if(!PackageInstaller.FORMAT.equals(d.get("schemaVersion"))||!"CLINICAL_DEFINITION".equals(d.get("purpose"))||!ABI.equals(d.get("compilerAbi"))||!sourceDigest.equals(d.get("reviewSourceSha256")))throw reject("typed_definition_format");
  String id=text(d.get("packageId"),12),code=text(d.get("packageCode"),40);int rev=integer(d.get("definitionRevision"),1,1_000_000);Object pred=d.get("predecessorSha256");
  if(!InstallCatalog.matches(id,code)||!id.equals(r.get("packageId"))||!code.equals(r.get("packageCode"))||!d.get("definitionRevision").equals(r.get("definitionRevision"))||!(pred instanceof String predecessor)||!pred.equals(r.get("predecessorSha256")))throw reject("typed_definition_identity");
  List<Object> stages=array(d.get("stages")),rs=array(r.get("stages"));if(stages.size()!=3||rs.size()!=3)throw reject("typed_stage_count");
  Map<String,Stage> out=new LinkedHashMap<>();int[] nodes={0};
  for(int i=0;i<3;i++){
   Map<String,Object> s=keys(stages.get(i),"id","stage","fields"),rr=object(rs.get(i));String stage=STAGES.get(i),sid=id+"-S0"+(i+1);
   if(!stage.equals(s.get("stage"))||!sid.equals(s.get("id"))||!sid.equals(rr.get("id")))throw reject("typed_stage_identity");
   List<Object> fs=array(s.get("fields")),rf=array(rr.get("fields"));if(fs.size()!=rf.size()||fs.isEmpty()||fs.size()>32)throw reject("typed_field_inventory");
   Map<String,Field> fields=new LinkedHashMap<>();
   for(int j=0;j<fs.size();j++){
    Map<String,Object> f=keys(fs.get(j),"id","stableKey","labelEn","labelFr","type","ownerModules","multiplicity","required","allowedStates","policyRef","node");Map<String,Object> base=object(rf.get(j));
    for(String k:List.of("id","stableKey","labelEn","labelFr","type","ownerModules","multiplicity"))if(!Objects.equals(f.get(k),base.get(k)))throw reject("typed_field_inventory");
    String fid=text(f.get("id"),64),control=text(f.get("type"),32);if(!CONTROLS.contains(control)||"unbound".equals(control))throw reject("typed_owner_unresolved");
    Set<String> owners=uniqueStrings(f.get("ownerModules"),40,3),states=uniqueStrings(f.get("allowedStates"),6,20);if(!STATES.containsAll(states)||!states.contains("KNOWN"))throw reject("typed_states_invalid");
    String policy=identifier(f.get("policyRef"),160);Map<String,Object> node=object(f.get("node"));schema(node,0,nodes);
    Field field=new Field(fid,text(f.get("stableKey"),120),control,text(f.get("labelEn"),160),text(f.get("labelFr"),160),owners,text(f.get("multiplicity"),8),flag(f.get("required")),states,policy,node);
    shape(field);if(fields.put(fid,field)!=null)throw reject("typed_duplicate_field");
   }
   out.put(stage,new Stage(sid,stage,Collections.unmodifiableMap(fields)));
  }
  return new Compiled(id,code,rev,PackageInstaller.sha(definition),predecessor,sourceDigest,out);
 }
 public static Compiled compileForAdmission(PackageInstaller.Request request,byte[] reviewSource){
  Compiled c=compile(request.definition(),reviewSource);
  if(!c.digest().equals(request.digest())||!c.packageId().equals(request.packageId())||!c.code().equals(request.packageCode())||c.revision()!=request.revision()||!c.predecessor().equals(request.predecessor()))throw reject("typed_admission_identity");return c;
 }
 static String identifier(Object v,int max){String s=text(v,max);if(s.codePoints().anyMatch(c->Character.isWhitespace(c)))throw reject("typed_identifier_invalid");return s;}
 static String kind(Map<String,Object> n){return text(n.get("kind"),20);}
 static boolean module(String m){return m.matches("M(?:0[1-9]|[1-3][0-9]|40)");}
 /** Checks the shape of one field and what lies inside it, with limits on depth and number of parts. */
 static void schema(Map<String,Object> n,int depth,int[] count){
  if(depth>5||++count[0]>1024)throw reject("typed_schema_complexity");String k=kind(n);
  switch(k){
   case "TEXT"->{keys(n,"kind","maxLength");integer(n.get("maxLength"),1,4000);}
   case "DECIMAL"->{keys(n,"kind","precision","scale");int p=integer(n.get("precision"),1,18);integer(n.get("scale"),0,Math.min(9,p));}
   case "DATE","INSTANT","BOOLEAN"->keys(n,"kind");
   case "ENUM"->{keys(n,"kind","values");Set<String> vals=uniqueStrings(n.get("values"),64,80);for(String v:vals)identifier(v,80);}
   case "CODE"->{keys(n,"kind","system","version");identifier(n.get("system"),240);identifier(n.get("version"),100);}
   case "REF"->{keys(n,"kind","modules","recordKinds","subjectMode");Set<String> modules=uniqueStrings(n.get("modules"),40,3);if(modules.stream().anyMatch(m->!module(m)))throw reject("typed_ref_module");for(String v:uniqueStrings(n.get("recordKinds"),32,64))identifier(v,64);if(!Set.of("PATIENT_EPISODE","PATIENT","FACILITY").contains(n.get("subjectMode")))throw reject("typed_ref_scope");}
   case "OBJECT"->{keys(n,"kind","properties","required");Map<String,Object> p=object(n.get("properties"));if(p.isEmpty()||p.size()>24)throw reject("typed_object_bounds");Set<String> req=uniqueStrings(n.get("required"),24,64);if(!p.keySet().containsAll(req))throw reject("typed_required_invalid");for(var e:p.entrySet()){if(!e.getKey().matches("[A-Za-z][A-Za-z0-9_]{0,63}"))throw reject("typed_property_invalid");schema(object(e.getValue()),depth+1,count);}}
   case "LIST"->{keys(n,"kind","minItems","maxItems","item");int min=integer(n.get("minItems"),1,64);integer(n.get("maxItems"),min,64);schema(object(n.get("item")),depth+1,count);}
   default->throw reject("typed_node_unsupported");
  }
 }
 static void expect(Map<String,Object> n,String... ks){if(!Set.of(ks).contains(kind(n)))throw reject("typed_control_shape");}
 static Map<String,Object> property(Map<String,Object> n,String name,String... ks){expect(n,"OBJECT");Map<String,Object> props=object(n.get("properties"));if(!array(n.get("required")).contains(name)||!props.containsKey(name))throw reject("typed_control_shape");Map<String,Object> p=object(props.get(name));expect(p,ks);return p;}
 static Map<String,Object> item(Map<String,Object> n,String... ks){expect(n,"LIST");Map<String,Object> i=object(n.get("item"));expect(i,ks);return i;}
 static void sides(Map<String,Object> n,Set<String> permitted){expect(n,"ENUM");if(!permitted.containsAll(uniqueStrings(n.get("values"),64,80)))throw reject("typed_laterality_invalid");}
 static void onlyProps(Map<String,Object> n,Set<String> allowed){if(!allowed.containsAll(object(n.get("properties")).keySet()))throw reject("typed_control_shape");}
 /** Each kind of control has one allowed shape, so the screen and the stored value cannot differ. */
 static void shape(Field f){Map<String,Object> n=f.node();
  if(!"reference".equals(f.control())&&!"single".equals(f.multiplicity()))throw reject("typed_control_multiplicity");
  switch(f.control()){
   case "narrative","restricted"->expect(n,"TEXT");
   case "catalog"->expect(n,"CODE");
   case "structured"->expect(n,"OBJECT");
   case "laterality"->sides(n,SIDES);
   case "reference"->{Map<String,Object> ref="multiple".equals(f.multiplicity())?item(n,"REF"):n;expect(ref,"REF");if(!uniqueStrings(ref.get("modules"),40,3).equals(f.owners()))throw reject("typed_owner_mismatch");}
   case "event"->{expect(n,"OBJECT");onlyProps(n,Set.of("occurredAt","precision","source","reason"));Map<String,Object> when=property(n,"occurredAt","DATE","INSTANT");Map<String,Object> p=property(n,"precision","ENUM");if(!uniqueStrings(p.get("values"),64,80).equals(Set.of("DATE".equals(kind(when))?"DAY":"INSTANT")))throw reject("typed_event_precision");optional(n,"source","REF");optional(n,"reason","TEXT");}
   case "followup"->{expect(n,"OBJECT");onlyProps(n,Set.of("dueOn","purposeCode","responsibleRef"));property(n,"dueOn","DATE");property(n,"purposeCode","CODE");property(n,"responsibleRef","REF");}
   case "body_map","eye_findings"->{Map<String,Object> i=item(n,"OBJECT");onlyProps(i,Set.of("siteCode","side","finding","occurredAt","method","source"));property(i,"siteCode","CODE");sides(property(i,"side","ENUM"),"eye_findings".equals(f.control())?Set.of("RIGHT","LEFT"):SIDES);property(i,"finding","TEXT","CODE");property(i,"occurredAt","INSTANT");optional(i,"method","CODE");optional(i,"source","REF");}
   case "eye_measure"->{Map<String,Object> i=item(n,"OBJECT");onlyProps(i,Set.of("side","measureCode","value","scaleUnit","method","occurredAt","correction","source"));sides(property(i,"side","ENUM"),Set.of("RIGHT","LEFT"));property(i,"measureCode","CODE");property(i,"value","DECIMAL","TEXT");property(i,"scaleUnit","CODE");property(i,"method","CODE");property(i,"occurredAt","INSTANT");optional(i,"correction","CODE");optional(i,"source","REF");}
   case "audiogram","series"->{expect(n,"OBJECT");onlyProps(n,Set.of("studyRef","qualityEvidenceRef"));property(n,"studyRef","REF");property(n,"qualityEvidenceRef","REF");}
   case "tooth_chart"->{Map<String,Object> i=item(n,"OBJECT");onlyProps(i,Set.of("toothCode","surfaceCodes","finding","occurredAt"));property(i,"toothCode","CODE");item(property(i,"surfaceCodes","LIST"),"CODE");property(i,"finding","TEXT","CODE");property(i,"occurredAt","INSTANT");}
   case "review"->{expect(n,"REF");if(!Set.of("PATIENT_EPISODE","PATIENT").contains(n.get("subjectMode")))throw reject("typed_review_scope");}
   default->throw reject("typed_control_unsupported");
  }
 }
 static void optional(Map<String,Object> n,String name,String... kinds){Map<String,Object> props=object(n.get("properties"));if(props.containsKey(name))expect(object(props.get(name)),kinds);}
}
