package org.medicuria.nursing;

import com.sun.net.httpserver.HttpServer;
import java.math.BigDecimal;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.regex.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.TrustedSessionAdmission;

/**
 * V507 shared ward round without a database: the answer forms, the worrying-answer evaluation with the install defaults, the settings shape,
 * the single source of the defaults (V507 SQL == registers/facility-settings.d/ward-round.json), and the HTTP boundary of the three ward-round
 * routes (module gate, authentication, permission and validation refusals all happen BEFORE any database access: the connection factory here
 * throws, so a request that reached the database would answer 503 unavailable). Synthetic identities only.
 * Run from services/clinical-core or the repository root: javac -sourcepath src/main/java:src/test/java ...; java org.medicuria.nursing.WardRoundBoundaryTest
 */
public final class WardRoundBoundaryTest {
 static int assertions;
 static void ok(boolean condition,String what){assertions++;if(!condition)throw new AssertionError(what);}
 static void refused(String code,Runnable r){
  try{r.run();}catch(NursingDb.Refused e){ok(code.equals(e.code()),"expected "+code+" got "+e.code());return;}
  throw new AssertionError("expected refusal "+code);
 }
 static Map<String,Object> json(String s){return NursingJson.parseRichObject(s.getBytes(StandardCharsets.UTF_8));}
 /** A repository file, from the repository root or from services/clinical-core. */
 static Path find(String rel){
  for(Path p:List.of(Paths.get(rel),Paths.get("../..",rel),Paths.get(rel.replaceFirst("^services/clinical-core/",""))))if(Files.isRegularFile(p))return p;
  throw new AssertionError("not found: "+rel);
 }

 public static void main(String[] args)throws Exception{
  defaultsHaveOneSource();
  answerForms();
  evaluation();
  settingsShape();
  httpBoundary();
  System.out.println("WardRoundBoundaryTest: "+assertions+" assertions passed");
 }

 static List<WardCheckRules.Rule> defaults;
 /** The install defaults are written once in V507; the settings register shows the same values. */
 static void defaultsHaveOneSource()throws Exception{
  String sql=Files.readString(find("services/clinical-core/db/migration/V507__ward_round_checks.sql"));
  Matcher dc=Pattern.compile("nursing_ward_round_default_diagnosis_checks\\(\\) RETURNS jsonb LANGUAGE sql IMMUTABLE AS \\$d\\$\\s*SELECT '(.*?)'::jsonb",Pattern.DOTALL).matcher(sql);
  Matcher wr=Pattern.compile("nursing_ward_round_default_worrying_rules\\(\\) RETURNS jsonb LANGUAGE sql IMMUTABLE AS \\$d\\$\\s*SELECT '(.*?)'::jsonb",Pattern.DOTALL).matcher(sql);
  ok(dc.find()&&wr.find(),"V507 holds both defaults");
  Object sqlChecks=NursingJson.parse(dc.group(1).getBytes(StandardCharsets.UTF_8),NursingJson.MAX_BYTES,NursingJson.RICH_NODES,NursingJson.RICH_KEYS,true);
  Object sqlRules=NursingJson.parse(wr.group(1).getBytes(StandardCharsets.UTF_8),NursingJson.MAX_BYTES,NursingJson.RICH_NODES,NursingJson.RICH_KEYS,true);
  ok(WardCheckRules.diagnosisChecks(sqlChecks).equals(Map.of("*",List.of("VITALS"))),"default: vital signs for every patient, nothing else");
  defaults=WardCheckRules.rules(sqlRules);
  ok(defaults.size()==13,"13 default rules");
  @SuppressWarnings("unchecked") List<Object> register=(List<Object>)NursingJson.parse(Files.readAllBytes(find("registers/facility-settings.d/ward-round.json")),65536,20000,100,true);
  Map<String,Object> byKey=new HashMap<>();
  for(Object o:register){Map<?,?> m=(Map<?,?>)o;byKey.put(String.valueOf(m.get("key")),m.get("default"));}
  ok(NursingJson.canonical(byKey.get("nursingWardRound.diagnosisChecks")).equals(NursingJson.canonical(sqlChecks)),"register default == V507 diagnosis default");
  ok(NursingJson.canonical(byKey.get("nursingWardRound.worryingAnswers")).equals(NursingJson.canonical(sqlRules)),"register default == V507 worrying default");
 }

 static String wound(String look,String pain,String extra){
  return "{\"site\":\"left leg\",\"kind\":\"SURGICAL\",\"length\":2.5,\"width\":1,\"look\":\""+look+"\",\"exudate\":\"NONE\",\"smell\":\"NO\",\"pain\":"+pain+",\"dressing\":\"dry gauze\",\"nextChange\":\"TOMORROW\""+extra+"}";
 }
 static void answerForms(){
  var a=WardCheckRules.answers("WOUND",json(wound("CLEAN_HEALING","2",",\"depth\":0.50")));
  ok(new BigDecimal("2.5").equals(a.get("length"))&&Long.valueOf(1).equals(a.get("width"))&&new BigDecimal("0.5").equals(a.get("depth")),"numbers are canonical");
  ok(NursingJson.canonical(a).equals(NursingJson.canonical(WardCheckRules.answers("WOUND",json(wound("CLEAN_HEALING","2",",\"depth\":0.5"))))),"same answers, same canonical text");
  refused("invalid_answers",()->WardCheckRules.answers("WOUND",json(wound("CLEAN_HEALING","2",",\"colour\":\"RED\""))));
  refused("invalid_answers",()->WardCheckRules.answers("WOUND",json(wound("PURPLE","2",""))));
  refused("invalid_answers",()->WardCheckRules.answers("WOUND",json(wound("CLEAN_HEALING","11",""))));
  refused("invalid_answers",()->WardCheckRules.answers("WOUND",json(wound("CLEAN_HEALING","2.5",""))));
  refused("invalid_answers",()->WardCheckRules.answers("WOUND",json(wound("CLEAN_HEALING","2",",\"depth\":0.125"))));
  refused("invalid_answers",()->WardCheckRules.answers("WOUND",json(wound("CLEAN_HEALING","2",",\"depth\":-1"))));
  refused("invalid_answers",()->WardCheckRules.answers("DRIP_LINE",json("{\"site\":\"LEFT_HAND\",\"look\":\"HEALTHY\",\"running\":\"YES\"}")));
  refused("invalid_answers",()->WardCheckRules.answers("INCIDENT",json("{\"what\":\"FALL\",\"note\":\"   \"}")));
  refused("invalid_answers",()->WardCheckRules.answers("INCIDENT",json("{\"what\":\"FALL\",\"note\":\"a\\u0007b\"}")));
  refused("invalid_answers",()->WardCheckRules.answers("FALLS_SKIN","not an object"));
  refused("invalid_kind",()->WardCheckRules.answers("VITALS",json("{}")));
  ok(WardCheckRules.answers("INCIDENT",json("{\"what\":\"FALL\",\"note\":\"  found on the floor\\nno injury seen \"}")).get("note").equals("found on the floor\nno injury seen"),"text is trimmed, a line break is kept");
 }

 static void evaluation(){
  var calm=WardCheckRules.evaluate(defaults,"WOUND",WardCheckRules.answers("WOUND",json(wound("CLEAN_HEALING","3",""))));
  ok(!calm.worrying()&&calm.reasons().isEmpty(),"a clean healing wound is not worrying");
  var w=WardCheckRules.evaluate(defaults,"WOUND",WardCheckRules.answers("WOUND",json(wound("YELLOW_GREEN","7",""))));
  ok(w.worrying()&&w.reasons().equals(List.of("WOUND_SIGNS_OF_INFECTION","WOUND_SEVERE_PAIN")),"reasons in rule order: "+w.reasons());
  ok(!WardCheckRules.evaluate(defaults,"WOUND",WardCheckRules.answers("WOUND",json(wound("CLEAN_HEALING","6","")))).worrying(),"pain 6 is below the default 7");
  var drip=WardCheckRules.evaluate(defaults,"DRIP_LINE",json("{\"site\":\"LEFT_HAND\",\"look\":\"LEAKING\",\"running\":\"NO\",\"action\":\"REMOVED\"}"));
  ok(drip.reasons().equals(List.of("DRIP_SITE_INFILTRATION","DRIP_NOT_RUNNING")),"drip: "+drip.reasons());
  var skin=WardCheckRules.evaluate(defaults,"FALLS_SKIN",json("{\"fallRisk\":\"HIGH\",\"skin\":\"RED\",\"mobility\":\"STAYS_IN_BED\",\"protection\":\"TURNED_REGULARLY\"}"));
  ok(skin.reasons().equals(List.of("HIGH_FALL_RISK","PRESSURE_INJURY_RED_SKIN")),"falls/skin: "+skin.reasons());
  ok(!WardCheckRules.evaluate(defaults,"FALLS_SKIN",json("{\"fallRisk\":\"LOW\",\"skin\":\"HEALTHY\",\"mobility\":\"WALKS_ALONE\",\"protection\":\"NONE_NEEDED\"}")).worrying(),"healthy skin, low risk");
  ok(WardCheckRules.evaluate(defaults,"INCIDENT",json("{\"what\":\"FAMILY_CONCERN\",\"note\":\"asked about pain\"}")).reasons().equals(List.of("INCIDENT_REPORTED")),"every incident is worrying by default");
  // a hospital that switches a rule off: the same answers are no longer worrying
  var relaxed=WardCheckRules.rules(List.of(Map.of("kind","WOUND","field","pain","atLeast",new BigDecimal("8.5"),"reason","WOUND_SEVERE_PAIN")));
  ok(!WardCheckRules.evaluate(relaxed,"WOUND",WardCheckRules.answers("WOUND",json(wound("YELLOW_GREEN","8","")))).worrying(),"settings decide, not code");
  var dup=WardCheckRules.rules(List.of(Map.of("kind","INCIDENT","always",true,"reason","SAME_REASON"),Map.of("kind","INCIDENT","field","what","anyOf",List.of("FALL"),"reason","SAME_REASON")));
  ok(WardCheckRules.evaluate(dup,"INCIDENT",json("{\"what\":\"FALL\",\"note\":\"x\"}")).reasons().equals(List.of("SAME_REASON")),"a reason is listed once");
 }

 static void settingsShape(){
  refused("invalid_settings",()->WardCheckRules.rules(List.of(Map.of("kind","WOUND","field","colour","anyOf",List.of("RED"),"reason","X_Y_Z"))));
  refused("invalid_settings",()->WardCheckRules.rules(List.of(Map.of("kind","WOUND","field","look","anyOf",List.of("PURPLE"),"reason","X_Y_Z"))));
  refused("invalid_settings",()->WardCheckRules.rules(List.of(Map.of("kind","WOUND","field","look","atLeast",1L,"reason","X_Y_Z"))));
  refused("invalid_settings",()->WardCheckRules.rules(List.of(Map.of("kind","WOUND","field","pain","atLeast",7L,"anyOf",List.of("A"),"reason","X_Y_Z"))));
  refused("invalid_settings",()->WardCheckRules.rules(List.of(Map.of("kind","INCIDENT","always",false,"reason","X_Y_Z"))));
  refused("invalid_settings",()->WardCheckRules.rules(List.of(Map.of("kind","VITALS","always",true,"reason","X_Y_Z"))));
  refused("invalid_settings",()->WardCheckRules.rules(List.of(Map.of("kind","INCIDENT","always",true,"reason","lower"))));
  refused("invalid_settings",()->WardCheckRules.rules(Map.of()));
  ok(WardCheckRules.diagnosisChecks(Map.of("*",List.of("VITALS"),"ICD-10:E11",List.of("BLOOD_SUGAR","WOUND"))).size()==2,"per-diagnosis checks");
  refused("invalid_settings",()->WardCheckRules.diagnosisChecks(Map.of("ICD-9:250",List.of("BLOOD_SUGAR"))));
  refused("invalid_settings",()->WardCheckRules.diagnosisChecks(Map.of("*",List.of("VITALS","VITALS"))));
  refused("invalid_settings",()->WardCheckRules.diagnosisChecks(Map.of("*",List.of("BREAKFAST"))));
 }

 // ---------------------------------------------------------------- HTTP boundary (no database)
 static final Map<String,String> env=new HashMap<>();
 static final Map<String,Set<String>> caps=new HashMap<>();
 static final Map<String,UUID> actors=new HashMap<>();
 static final UUID tenant=UUID.randomUUID(),facility=UUID.randomUUID();
 static HttpClient client=HttpClient.newHttpClient();static URI base;
 static String tok(String n){return "MEDICURIA_WARD_ROUND_TEST_TOKEN_"+n+"_0123456789";}
 static HttpResponse<String> call(String method,String path,String token,String body)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 static void status(int expected,HttpResponse<String> r,String what){ok(r.statusCode()==expected,what+": expected "+expected+" got "+r.statusCode()+" "+r.body());}
 static void problem(int expected,String code,HttpResponse<String> r,String what){status(expected,r,what);ok(r.body().contains(code),what+": expected "+code+" in "+r.body());}

 static void httpBoundary()throws Exception{
  Instant now=Instant.now();
  for(var e:Map.of("NURSE",Set.of("bed:read","nursing_task:read","nursing_task:write"),"VIEW",Set.of("bed:read","nursing_task:read"),"ADMIN",Set.of("clinical:workflow_rules")).entrySet()){
   actors.put(tok(e.getKey()),UUID.randomUUID());caps.put(tok(e.getKey()),e.getValue());
  }
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,tenant,facility,now.minusSeconds(60),now.plusSeconds(900),true,false));},
   id->{String t=actors.entrySet().stream().filter(x->x.getValue().equals(id.actor())).map(Map.Entry::getKey).findFirst().orElseThrow();return Optional.of(new TrustedSessionAdmission.Privileges(caps.get(t),Set.of(),true,true));},"synthetic-issuer","medicuria-tests");
  NursingHttpHandler.ScopedConnections noDatabase=a->()->{throw new java.sql.SQLException("no database in this test");};
  HttpServer server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new NursingHttpHandler(new BearerAdmission(session),noDatabase,(NursingHttpHandler.ScopedShifts)caller->(actor,at)->Optional.empty(),new NursingModuleGate(env::get),Clock.systemUTC()));
  server.start();
  try{
   base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
   String enc=UUID.randomUUID().toString();
   String checks="/api/v1/clinical/nursing/encounters/"+enc+"/ward-checks",entries="/api/v1/clinical/nursing/encounters/"+enc+"/ward-check-entries",settings="/api/v1/clinical/nursing/ward-round-settings";
   String entry="{\"commandId\":\""+UUID.randomUUID()+"\",\"kind\":\"WOUND\",\"recordedAt\":\""+now+"\",\"answers\":"+wound("CLEAN_HEALING","2","")+"}";
   // module gate first: disabled by default, every route refused
   problem(503,"module_not_authorized",call("GET",checks,tok("NURSE"),null),"gate off");
   problem(503,"module_not_authorized",call("POST",entries,tok("NURSE"),entry),"gate off");
   env.put("MEDICURIA_M10_ENABLED","true");env.put("MEDICURIA_M10_AUTHORIZATION_REF","SYN-TEST-AUTH-0001");
   problem(401,"authentication_required",call("GET",checks,null,null),"no bearer");
   problem(401,"authentication_required",call("POST",entries,tok("NOBODY"),entry),"unknown bearer");
   status(405,call("PUT",checks,tok("NURSE"),"{}"),"wrong method");
   status(405,call("GET",entries,tok("NURSE"),null),"entries are write-only");
   status(404,call("GET",checks+"?limit=5",tok("NURSE"),null),"no query string");
   status(404,call("GET","/api/v1/clinical/nursing/encounters/not-a-uuid/ward-checks",tok("NURSE"),null),"canonical ids only");
   for(String list:List.of("ward-checks","care-plans")){
    String one="/api/v1/clinical/nursing/"+list;
    status(400,call("GET",one,tok("NURSE"),null),"the stays of the list are required");
    status(400,call("GET",one+"?encounters="+enc+"%2C"+enc,tok("NURSE"),null),"the same stay twice");
    status(400,call("GET",one+"?encounters="+enc+"&limit=5",tok("NURSE"),null),"nothing but the stays");
    status(400,call("GET",one+"?encounters="+String.join(",",Collections.nCopies(51,enc.toString())),tok("NURSE"),null),"at most 50 stays");
   }
   // permission before anything else
   problem(403,"permission_denied",call("POST",entries,tok("VIEW"),entry),"read-only role cannot record");
   problem(403,"permission_denied",call("POST",checks,tok("VIEW"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedVersion\":0,\"kind\":\"PAIN\",\"reason\":\"after surgery\"}"),"read-only role cannot add");
   problem(403,"permission_denied",call("GET",checks,tok("ADMIN"),null),"settings administrator does not read patients");
   problem(403,"permission_denied",call("POST",settings,tok("NURSE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedVersion\":0,\"diagnosisChecks\":{\"*\":[\"VITALS\"]},\"worryingRules\":[],\"reasonCode\":\"HOSPITAL_POLICY\"}"),"a nurse cannot change the settings");
   // closed bodies and validation, all before the database
   status(400,call("POST",entries,tok("NURSE"),entry.replace("\"kind\"","\"source\":\"ADDED\",\"kind\"")),"unknown field");
   status(400,call("POST",entries,tok("NURSE"),entry.replace(now.toString(),"yesterday")),"recordedAt must be an instant");
   problem(422,"invalid_kind",call("POST",entries,tok("NURSE"),entry.replace("\"kind\":\"WOUND\"","\"kind\":\"VITALS\"")),"vital signs are observations, not entries");
   problem(422,"invalid_answers",call("POST",entries,tok("NURSE"),entry.replace("CLEAN_HEALING","PURPLE")),"closed answer form");
   problem(422,"invalid_recorded_at",call("POST",entries,tok("NURSE"),entry.replace(now.toString(),now.plusSeconds(3600).toString())),"never dated in the future");
   problem(422,"invalid_reason",call("POST",checks,tok("NURSE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedVersion\":0,\"kind\":\"PAIN\",\"reason\":\"no\"}"),"reason 3-300");
   problem(422,"invalid_reason",call("POST",checks,tok("NURSE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedVersion\":0,\"kind\":\"PAIN\",\"reason\":\""+"x".repeat(301)+"\"}"),"reason 3-300");
   problem(422,"invalid_kind",call("POST",checks,tok("NURSE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedVersion\":0,\"kind\":\"BREAKFAST\",\"reason\":\"why not\"}"),"closed check list");
   status(400,call("POST",checks,tok("NURSE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedVersion\":-1,\"kind\":\"PAIN\",\"reason\":\"after surgery\"}"),"negative version");
   problem(422,"invalid_settings",call("POST",settings,tok("ADMIN"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedVersion\":0,\"diagnosisChecks\":{\"*\":[\"BREAKFAST\"]},\"worryingRules\":[],\"reasonCode\":\"HOSPITAL_POLICY\"}"),"settings shape");
   problem(422,"invalid_reason",call("POST",settings,tok("ADMIN"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedVersion\":0,\"diagnosisChecks\":{},\"worryingRules\":[],\"reasonCode\":\"because\"}"),"settings reason code");
   // a valid request reaches the database, which this test does not have: it fails closed
   problem(503,"unavailable",call("POST",entries,tok("NURSE"),entry),"valid entry reaches the store and fails closed without a database");
   problem(503,"unavailable",call("GET",settings,tok("VIEW"),null),"settings read reaches the store");
  }finally{server.stop(0);}
 }
}
