package org.medicuria.specialty.install;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import static org.medicuria.specialty.install.StrictJson.*;
import static org.medicuria.specialty.install.TypedSubmissionValidator.*;

/** Synthetic structural fixtures only. This test intentionally does not emit a clinical package. */
public final class TypedClinicalLocalChecks {
 static int passed,fieldsChecked,stagesChecked,packagesChecked,blocked,shapeChecked,unboundChecked;
 static final Set<String> types=new TreeSet<>();
 static final Instant NOW=Instant.parse("2026-12-05T00:00:00Z");
 static final Clock CLOCK=Clock.fixed(NOW,ZoneOffset.UTC);
 static final UUID CELL=UUID.fromString("00000000-0000-4000-8000-000000000001"), FAC=UUID.fromString("00000000-0000-4000-8000-000000000002"), ACTOR=UUID.fromString("00000000-0000-4000-8000-000000000003"), PATIENT=UUID.fromString("00000000-0000-4000-8000-000000000004"), EPISODE=UUID.fromString("00000000-0000-4000-8000-000000000005"), ASSIGNMENT=UUID.fromString("00000000-0000-4000-8000-000000000006"), RECORD=UUID.fromString("00000000-0000-4000-8000-000000000007"), OTHER=UUID.fromString("00000000-0000-4000-8000-000000000008"), CMD=UUID.fromString("00000000-0000-4000-8000-000000000009");
 static final PackageInstaller.Scope SCOPE=new PackageInstaller.Scope(CELL,FAC);
 static Map<String,Object> map(Object... kv){Map<String,Object> m=new LinkedHashMap<>();for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);return m;}
 static String json(Object v){
  if(v==null)return "null";if(v instanceof String s){StringBuilder b=new StringBuilder("\"");for(char c:s.toCharArray())switch(c){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");default->{if(c<32)b.append(String.format("\\u%04x",(int)c));else b.append(c);}}return b.append('"').toString();}
  if(v instanceof Boolean||v instanceof Number)return v.toString();if(v instanceof Map<?,?> m){List<String> p=new ArrayList<>();for(var e:m.entrySet())p.add(json(e.getKey())+":"+json(e.getValue()));return "{"+String.join(",",p)+"}";}if(v instanceof Collection<?> l){List<String> p=new ArrayList<>();for(Object x:l)p.add(json(x));return "["+String.join(",",p)+"]";}throw new AssertionError("unsupported fixture");
 }
 static byte[] bytes(Object x){return json(x).getBytes(StandardCharsets.UTF_8);}static byte[] raw(String x){return x.getBytes(StandardCharsets.UTF_8);}
 static void ok(String name,boolean condition){if(!condition)throw new AssertionError(name);passed++;}
 static void refused(String name,String code,Runnable x){try{x.run();throw new AssertionError("accepted "+name);}catch(PackageInstaller.Refused ex){if(code!=null&&!code.equals(ex.code))throw new AssertionError(name+": expected "+code+", actual "+ex.code);passed++;}}
 static Map<String,Object> textNode(){return map("kind","TEXT","maxLength",128);}
 static Map<String,Object> en(String... vs){return map("kind","ENUM","values",List.of(vs));}
 static Map<String,Object> code(){return map("kind","CODE","system","urn:medicuria:synthetic-only","version","TEST-1");}
 static Map<String,Object> ref(Object modules,String mode){return map("kind","REF","modules",modules,"recordKinds",List.of("TEST_RECORD"),"subjectMode",mode);}
 static Map<String,Object> objectNode(Object... kv){Map<String,Object> ps=map(kv);return map("kind","OBJECT","properties",ps,"required",new ArrayList<>(ps.keySet()));}
 static Map<String,Object> list(Map<String,Object> n){return map("kind","LIST","minItems",1,"maxItems",4,"item",n);}
 static Map<String,Object> shape(Map<String,Object> f){String type=(String)f.get("type");return switch(type){
  case "narrative","restricted","unbound"->textNode();case "catalog"->code();case "laterality"->en("RIGHT","LEFT");
  case "reference"->{var r=ref(f.get("ownerModules"),"PATIENT_EPISODE");yield "multiple".equals(f.get("multiplicity"))?list(r):r;}
  case "structured"->objectNode("syntheticText",textNode(),"syntheticFlag",map("kind","BOOLEAN"),"syntheticNumber",map("kind","DECIMAL","precision",8,"scale",2));
  case "event"->objectNode("occurredAt",map("kind","INSTANT"),"precision",en("INSTANT"));
  case "followup"->objectNode("dueOn",map("kind","DATE"),"purposeCode",code(),"responsibleRef",ref(List.of("M33"),"FACILITY"));
  case "body_map","eye_findings"->list(objectNode("siteCode",code(),"side",en("RIGHT","LEFT"),"finding",textNode(),"occurredAt",map("kind","INSTANT")));
  case "eye_measure"->list(objectNode("side",en("RIGHT","LEFT"),"measureCode",code(),"value",map("kind","DECIMAL","precision",8,"scale",2),"scaleUnit",code(),"method",code(),"occurredAt",map("kind","INSTANT")));
  case "audiogram","series"->objectNode("studyRef",ref(List.of("M06"),"PATIENT_EPISODE"),"qualityEvidenceRef",ref(List.of("M36"),"PATIENT_EPISODE"));
  case "tooth_chart"->list(objectNode("toothCode",code(),"surfaceCodes",list(code()),"finding",textNode(),"occurredAt",map("kind","INSTANT")));
  case "review"->ref(List.of("M17"),"PATIENT_EPISODE");default->throw new AssertionError(type);
 };}
 static Map<String,Object> candidate(byte[] source){Map<String,Object> r=object(parse(source,65536));List<Object> stages=new ArrayList<>();for(Object s:array(r.get("stages"))){Map<String,Object> a=object(s);List<Object> fs=new ArrayList<>();for(Object x:array(a.get("fields"))){Map<String,Object> f=new LinkedHashMap<>(object(x));f.put("required",true);f.put("allowedStates",List.of("KNOWN","UNKNOWN"));f.put("policyRef","synthetic-test-only");f.put("node",shape(f));fs.add(f);}stages.add(map("id",a.get("id"),"stage",a.get("stage"),"fields",fs));}return map("schemaVersion",PackageInstaller.FORMAT,"purpose","CLINICAL_DEFINITION","packageId",r.get("packageId"),"packageCode",r.get("packageCode"),"definitionRevision",r.get("definitionRevision"),"predecessorSha256",r.get("predecessorSha256"),"compilerAbi",TypedDefinition.ABI,"reviewSourceSha256",PackageInstaller.sha(source),"stages",stages);}
 static Object known(Map<String,Object> n){return switch(TypedDefinition.kind(n)){
  case "TEXT"->"Synthetic test only";case "DECIMAL"->new BigDecimal("1.20");case "BOOLEAN"->true;case "ENUM"->array(n.get("values")).getFirst();case "CODE"->map("system",n.get("system"),"version",n.get("version"),"code","TEST_CODE");case "REF"->map("ownerModule",array(n.get("modules")).getFirst(),"recordKind",array(n.get("recordKinds")).getFirst(),"recordRef",("FACILITY".equals(n.get("subjectMode"))?ASSIGNMENT:RECORD).toString(),"revision",1);case "DATE"->"2026-12-06";case "INSTANT"->NOW.minusSeconds(10).toString();case "OBJECT"->{Map<String,Object> v=new LinkedHashMap<>();object(n.get("properties")).forEach((k,p)->v.put(k,known(object(p))));yield v;}case "LIST"->new ArrayList<>(List.of(known(object(n.get("item")))));default->throw new AssertionError();};}
 static final class TestAuthority implements Authority{
  boolean context=true,field=true,code=true;String fault="";int calls;
  public boolean context(Context c,Request r,TypedDefinition.Compiled s,Instant n){return context;}
  public boolean field(Context c,TypedDefinition.Field f,Object a,Instant n){return field;}
  public boolean code(Context c,TypedDefinition.Field f,Code code,Instant n){return this.code&&"TEST_CODE".equals(code.code());}
  public ReferenceProof reference(Context c,TypedDefinition.Field f,Reference r,Instant n){calls++;if(fault.equals("missing"))return null;boolean facility=r.recordId().equals(ASSIGNMENT);return new ReferenceProof(fault.equals("scope")?new PackageInstaller.Scope(CELL,OTHER):SCOPE,fault.equals("version")?new Reference(r.module(),r.kind(),r.recordId(),r.revision()+1):r,facility?null:fault.equals("patient")?OTHER:PATIENT,facility?null:fault.equals("episode")?OTHER:EPISODE,fault.equals("withdrawn")?"WITHDRAWN":"CONFIRMED",fault.equals("stale")?NOW.minusSeconds(31):NOW,fault.equals("expired")?NOW:NOW.plusSeconds(20));}
 }
 static Context ctx(TypedDefinition.Compiled c,String stage){return new Context(SCOPE,ACTOR,PATIENT,EPISODE,ASSIGNMENT,c.code(),c.revision(),c.digest(),stage,0,NOW.plusSeconds(60));}
 static Map<String,Object> submission(TypedDefinition.Compiled c,String stage){Map<String,Object> ans=new LinkedHashMap<>();for(var f:c.stages().get(stage).fields().values())ans.put(f.id(),map("state","KNOWN","value",known(f.node())));return map("commandId",CMD.toString(),"episodeRef",EPISODE.toString(),"patientRef",PATIENT.toString(),"packageCode",c.code(),"definitionRevision",c.revision(),"definitionDigest",c.digest(),"stage",stage,"expectedContentRevision",0,"occurredAt",NOW.minusSeconds(10).toString(),"supersedesId",null,"correctionReason",null,"answers",ans);}
 static void validate(TypedDefinition.Compiled c,String stage,Map<String,Object> r,Authority a){new TypedSubmissionValidator(a,CLOCK).validate(c,ctx(c,stage),bytes(r));}
 static Map<String,Object> firstField(Map<String,Object> d){return object(array(object(array(d.get("stages")).getFirst()).get("fields")).getFirst());}
 static void mutate(Map<String,Object> r,String key,Object v,Runnable work){Object old=r.put(key,v);try{work.run();}finally{r.put(key,old);}}
 public static void main(String[] args)throws Exception{
  Path dir=Path.of(args[0]);byte[] eyeSource=null;TypedDefinition.Compiled eye=null;Map<String,Object> eyeDef=null;
  try(var files=Files.list(dir)){for(Path path:files.filter(p->p.getFileName().toString().matches("M17-P\\d\\d-r\\d+\\.json")).sorted().toList()){
   byte[] source=Files.readAllBytes(path);Map<String,Object> d=candidate(source);boolean unresolved=array(d.get("stages")).stream().flatMap(s->array(object(s).get("fields")).stream()).anyMatch(f->"unbound".equals(object(f).get("type")));
   refused("raw draft",null,()->TypedDefinition.compile(source,source));
   // All inventory fields, including the two packages blocked at package level, are checked structurally.
   for(Object st:array(d.get("stages")))for(Object row:array(object(st).get("fields"))){
    var f=object(parse(bytes(row),65536));String type=(String)f.get("type");
    if(type.equals("unbound")){unboundChecked++;ok("unbound remains without owner",array(f.get("ownerModules")).isEmpty());continue;}
    var field=new TypedDefinition.Field((String)f.get("id"),(String)f.get("stableKey"),type,(String)f.get("labelEn"),(String)f.get("labelFr"),uniqueStrings(f.get("ownerModules"),40,3),(String)f.get("multiplicity"),true,Set.of("KNOWN","UNKNOWN"),"synthetic-test-only",object(f.get("node")));
    TypedDefinition.schema(field.node(),0,new int[]{0});TypedDefinition.shape(field);shapeChecked++;passed++;
   }
   if(unresolved){refused("unresolved owner "+path,"typed_owner_unresolved",()->TypedDefinition.compile(bytes(d),source));blocked++;continue;}
   TypedDefinition.Compiled c=TypedDefinition.compile(bytes(d),source);ok("package compiled",c.stages().size()==3&&c.digest().equals(PackageInstaller.sha(bytes(d))));packagesChecked++;
   for(var stage:c.stages().values()){
    var r=submission(c,stage.name());var a=new TestAuthority();var v=new TypedSubmissionValidator(a,CLOCK).validate(c,ctx(c,stage.name()),bytes(r));ok("known stage",v.checkedAnswers()==stage.fields().size()&&v.status().equals("VALIDATED_NOT_PERSISTED"));stagesChecked++;
    Map<String,Object> answers=object(r.get("answers"));for(var f:stage.fields().values()){
     fieldsChecked++;types.add(f.control());Object old=answers.get(f.id());answers.put(f.id(),map("state","UNKNOWN","reason","Synthetic unknown"));validate(c,stage.name(),r,a);passed++;
     answers.put(f.id(),map("state","UNKNOWN","reason","Synthetic unknown","value",known(f.node())));refused("unknown with value", "typed_keys_mismatch",()->validate(c,stage.name(),r,a));
     answers.put(f.id(),map("state","KNOWN","value",null));refused("null known", "typed_known_value_missing",()->validate(c,stage.name(),r,a));
     answers.remove(f.id());refused("missing required", "typed_required_missing",()->validate(c,stage.name(),r,a));answers.put(f.id(),old);
    }
   }
   if(c.code().equals("OPHTHALMOLOGY")){eye=c;eyeSource=source;eyeDef=d;}
  }}
  ok("18 complete synthetic inventories",packagesChecked==18&&blocked==2);ok("15 implemented control categories",types.size()==15);ok("all inventory groups reconciled",shapeChecked==378&&unboundChecked==3);
  final byte[] source=Objects.requireNonNull(eyeSource);final var c=Objects.requireNonNull(eye);final var d=Objects.requireNonNull(eyeDef);
  byte[] encoded=bytes(d);var req=new PackageInstaller.Request(CMD,c.packageId(),c.code(),c.revision(),c.predecessor(),encoded,raw("fixture"),raw("fixture"),OTHER,ASSIGNMENT);ok("admission exact identity",TypedDefinition.compileForAdmission(req,source).digest().equals(c.digest()));
  byte[] mutated=source.clone();mutated[mutated.length-1]=' ';refused("unreviewed source","typed_unreviewed_inventory",()->TypedDefinition.compile(encoded,mutated));
  mutate(d,"compilerAbi","evil",()->refused("ABI","typed_definition_format",()->TypedDefinition.compile(bytes(d),source)));
  mutate(d,"definitionRevision",2,()->refused("revision","typed_definition_identity",()->TypedDefinition.compile(bytes(d),source)));
  mutate(firstField(d),"type","structured",()->refused("field substitution","typed_field_inventory",()->TypedDefinition.compile(bytes(d),source)));
  mutate(firstField(d),"node",map("kind","TEXT","maxLength",4001),()->refused("length cap","typed_integer_bounds",()->TypedDefinition.compile(bytes(d),source)));
  mutate(firstField(d),"node",map("kind","ENUM","values",List.of("X")),()->refused("shape mismatch","typed_control_shape",()->TypedDefinition.compile(bytes(d),source)));
  mutate(firstField(d),"allowedStates",List.of("UNKNOWN"),()->refused("missing known","typed_states_invalid",()->TypedDefinition.compile(bytes(d),source)));
  mutate(firstField(d),"policyRef"," ",()->refused("missing policy","typed_text_invalid",()->TypedDefinition.compile(bytes(d),source)));
  for(String malformed:List.of("{\"x\":null,\"x\":1}","{\"x\":1,\"\\u0078\":2}","[1,]","{\"x\":1,}","true false","1e2","01","-","\"\\ud800\"","\"\\udc00\"","\"\\uＦＦＦＦ\"","[+1]","[NaN]","[1.]","\"\n\"","[".repeat(22)+"0"+"]".repeat(22)))refused("malformed JSON",null,()->parse(raw(malformed),65536));
  refused("invalid UTF8", "invalid_utf8",()->parse(new byte[]{(byte)0xc3,0x28},65536));ok("unicode surrogate pair",parse(raw("\"\\ud83d\\ude00\""),65536).equals("😀"));
  String stage="ASSESSMENT";Map<String,Object> r=submission(c,stage);var a=new TestAuthority();
  refused("uncommissioned context","typed_context_denied",()->validate(c,stage,r,UNCOMMISSIONED));
  for(String field:List.of("episodeRef","patientRef"))mutate(r,field,OTHER.toString(),()->refused("wrong "+field,"typed_context_denied",()->validate(c,stage,r,a)));
  mutate(r,"definitionDigest","0".repeat(64),()->refused("wrong schema digest","typed_context_denied",()->validate(c,stage,r,a)));
  mutate(r,"expectedContentRevision",1,()->refused("stale version","typed_context_denied",()->validate(c,stage,r,a)));
  mutate(r,"occurredAt",NOW.plusSeconds(1).toString(),()->refused("future record","typed_context_denied",()->validate(c,stage,r,a)));
  mutate(r,"occurredAt","2026-12-05T00:00:00",()->refused("no zone","typed_instant_invalid",()->validate(c,stage,r,a)));
  mutate(r,"supersedesId",OTHER.toString(),()->refused("correction no reason","typed_correction_reason",()->validate(c,stage,r,a)));
  mutate(r,"commandId","00000000-0000-0000-0000-000000000000",()->refused("nil command","typed_uuid_invalid",()->validate(c,stage,r,a)));
  for(String fault:List.of("missing","scope","version","patient","episode","withdrawn","stale","expired")){a.fault=fault;refused("owner proof "+fault,null,()->validate(c,stage,r,a));}a.fault="";
  a.field=false;int priorCalls=a.calls;refused("field permission","typed_field_denied",()->validate(c,stage,r,a));ok("denied field performs no reference lookup",a.calls==priorCalls);a.field=true;a.code=false;refused("code authority","typed_code_denied",()->validate(c,stage,r,a));a.code=true;
  Map<String,Object> answers=object(r.get("answers"));answers.put("unexpected",map("state","UNKNOWN","reason","test"));refused("unexpected field","typed_answer_inventory",()->validate(c,stage,r,a));answers.remove("unexpected");
  Map<String,Object> acuity=object(array(object(answers.get("acuity")).get("value")).getFirst());
  mutate(acuity,"side","BILATERAL",()->refused("paired eye side","typed_enum_invalid",()->validate(c,stage,r,a)));
  mutate(acuity,"value","1.20",()->refused("number coercion","typed_decimal_invalid",()->validate(c,stage,r,a)));
  mutate(acuity,"value",new BigDecimal("1.123"),()->refused("rounding forbidden","typed_decimal_invalid",()->validate(c,stage,r,a)));
  Map<String,Object> unit=object(acuity.get("scaleUnit"));mutate(unit,"version","OTHER",()->refused("wrong unit version","typed_code_version",()->validate(c,stage,r,a)));
  mutate(unit,"code","UNAPPROVED",()->refused("unapproved unit","typed_code_denied",()->validate(c,stage,r,a)));
  mutate(acuity,"occurredAt",NOW.plusSeconds(1).toString(),()->refused("future observation","typed_future_observation",()->validate(c,stage,r,a)));
  mutate(acuity,"value",new BigDecimal("123456789"),()->refused("precision cap","typed_decimal_invalid",()->validate(c,stage,r,a)));
  mutate(object(answers.get("acuity")),"value",List.of(acuity,acuity),()->refused("duplicate measure row","typed_duplicate_item",()->validate(c,stage,r,a)));
  Map<String,Object> equivalent=new LinkedHashMap<>(acuity);equivalent.put("value",new BigDecimal("1.2"));
  mutate(object(answers.get("acuity")),"value",List.of(acuity,equivalent),()->refused("numeric-equivalent duplicate","typed_duplicate_item",()->validate(c,stage,r,a)));
  refused("invalid date","typed_date_invalid",()->TypedSubmissionValidator.date("2026-02-30"));
  refused("year zero","typed_instant_invalid",()->TypedSubmissionValidator.instant("0000-01-01T00:00:00Z"));
  refused("definition cap","typed_json_size",()->TypedDefinition.compile(new byte[65537],source));
  refused("payload cap","typed_submission_size",()->new TypedSubmissionValidator(a,CLOCK).validate(c,ctx(c,stage),raw("x".repeat(32769))));
  ok("final exact receipt",new TypedSubmissionValidator(a,CLOCK).validate(c,ctx(c,stage),bytes(r)).requestDigest().equals(PackageInstaller.sha(bytes(r))));
  System.out.println("{\"passed\":"+passed+",\"failed\":0,\"syntheticPackagesCompiled\":"+packagesChecked+",\"unresolvedPackagesRefused\":"+blocked+",\"syntheticStagesValidated\":"+stagesChecked+",\"syntheticFieldsExercised\":"+fieldsChecked+",\"nonUnboundControlTypes\":"+types.size()+",\"fieldShapesChecked\":"+shapeChecked+",\"unboundFieldsChecked\":"+unboundChecked+"}");
 }
}
