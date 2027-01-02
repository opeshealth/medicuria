"""The synthetic issuer hands staff to the staff sign-in pages (spec docs/specs/SPEC-staff-id-and-pin.md, slice 5).

Runs Issuer.java's hand-off steps in-process with in-memory personas and a fake redeem call: no network, no real credentials.
"""
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "deploy/synthetic/oidc-issuer/Issuer.java"

PROBE = r"""
import java.lang.reflect.*;import java.util.*;import java.util.function.*;
public final class HandoffProbe {
 static Object call(String name,Class<?>[] types,Object... args)throws Exception{
  Method m=Class.forName("Issuer").getDeclaredMethod(name,types);m.setAccessible(true);
  try{return m.invoke(null,args);}catch(InvocationTargetException e){throw (Exception)e.getCause();}
 }
 static void set(String field,Object value)throws Exception{Field f=Class.forName("Issuer").getDeclaredField(field);f.setAccessible(true);f.set(null,value);}
 public static void main(String[] args)throws Exception{
  Class<?> persona=Class.forName("Issuer$Persona");
  var make=persona.getDeclaredConstructor(String.class,String.class,String.class,String.class,String.class,String.class,Map.class);make.setAccessible(true);
  Map<String,Object> ps=new LinkedHashMap<>();
  ps.put("clinician",make.newInstance("clinician","SYNTHETIC clinician","aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","t","f","c",Map.of()));
  set("personas",ps);set("issuer","https://app.example.org/oidc");
  set("staffSigninUrl","https://app.example.org/staff-signin");
  Map<String,String> q=new LinkedHashMap<>();q.put("client_id","web");q.put("redirect_uri","https://app.example.org/cb");q.put("state","web-state-1");
  q.put("code_challenge","chal");q.put("code_challenge_method","S256");q.put("response_type","code");q.put("ui_locales","fr");
  String loc=(String)call("startStaffSignin",new Class<?>[]{Map.class},q);
  System.out.println("LOCATION "+loc);
  String key=loc.substring(loc.indexOf("state=")+6,loc.indexOf("&lang="));
  BiFunction<String,String,String> redeem=(code,secret)->code.equals("good")?"{\"staff_id\":\"DEMO-000001-3\",\"user_ref\":\"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa\"}":
   code.equals("stranger")?"{\"staff_id\":\"DEMO-000002-6\",\"user_ref\":\"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb\"}":null;
  Class<?>[] t=new Class<?>[]{String.class,String.class,BiFunction.class};
  // Rights of people who are not in the personas file: the sign-in service's answer, by subject; nothing for anybody else.
  Map<String,String> rights=new HashMap<>();Object[] asked={0};
  set("staffRights",(UnaryOperator<String>)sub->{asked[0]=(Integer)asked[0]+1;String v=rights.get(sub);if("down".equals(v))throw new IllegalStateException("down");return v;});
  System.out.println("BADCODE "+call("finishStaffSignin",t,"bad",key,redeem));
  System.out.println("UNKNOWNSTATE "+call("finishStaffSignin",t,"good","no-such-state",redeem));
  String key2=((String)call("startStaffSignin",new Class<?>[]{Map.class},q)).replaceAll(".*state=([^&]+).*","$1");
  System.out.println("STRANGER "+call("finishStaffSignin",t,"stranger",key2,redeem));
  String key3=((String)call("startStaffSignin",new Class<?>[]{Map.class},q)).replaceAll(".*state=([^&]+).*","$1");
  System.out.println("GOOD "+call("finishStaffSignin",t,"good",key3,redeem));
  System.out.println("REPLAY "+call("finishStaffSignin",t,"good",key3,redeem));
  System.out.println("ASKED "+asked[0]);
  // A staff member added on screen: signs in with the answered rights, and only while the answer is good.
  String nurse="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",ids="|cccccccc-cccc-4ccc-8ccc-cccccccccccc|dddddddd-dddd-4ddd-8ddd-dddddddddddd|eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee|";
  long soon=java.time.Instant.now().getEpochSecond()+300;
  String line="jobnurse|Test Nurse|"+nurse+ids+"svc-clinical=;svc-operations=m22:read,m22:create|7|"+soon;
  var pair=java.security.KeyPairGenerator.getInstance("RSA");pair.initialize(2048);var keys=pair.generateKeyPair();
  set("key",keys.getPrivate());set("publicKey",keys.getPublic());set("kid","k");set("clinicalAudience","svc-clinical");set("clientId","web");
  Class<?>[] one={String.class};
  rights.put(nurse,line);
  String key4=((String)call("startStaffSignin",new Class<?>[]{Map.class},q)).replaceAll(".*state=([^&]+).*","$1");
  System.out.println("STAFF "+call("finishStaffSignin",t,"stranger",key4,redeem));
  Object member=call("person",one,nurse);
  String session=(String)call("session",new Class<?>[]{persona,String.class,String.class},member,"web",null);
  Class<?>[] two={String.class,String.class};
  System.out.println("SESSION "+(call("sessionPersona",two,session,"web")!=null));
  Class<?>[] m={persona,String.class};
  String ops=new String(Base64.getUrlDecoder().decode(((String)call("mint",m,member,"svc-operations")).split("\\.")[1]));
  System.out.println("OPERATIONS "+ops.contains("\"medicuria_permissions\":[\"m22:read\",\"m22:create\"]")+" "+ops.contains("\"medicuria_grant_revision\":7,")+" "+ops.contains("\"medicuria_grant_expires\":"+soon)+" "+ops.contains("\"exp\":"+soon));
  String care=new String(Base64.getUrlDecoder().decode(((String)call("mint",m,member,"svc-clinical")).split("\\.")[1]));
  System.out.println("CLINICAL "+care.contains("permissions")+" "+care.contains("\"exp\":"+soon));
  String filed=new String(Base64.getUrlDecoder().decode(((String)call("mint",m,make.newInstance("k","l","s","t","f","c",Map.of("svc-operations",List.of("m22:read"))),"svc-operations")).split("\\.")[1]));
  // The jobs: only in the tokens of the pharmacy and the clinical service, from the same answer as the rights.
  BiFunction<String,String,String> jobsIn=(whose,aud)->{try{String c=new String(Base64.getUrlDecoder().decode(((String)call("mint",m,call("person",one,whose),aud)).split("\\.")[1]));
   var x=java.util.regex.Pattern.compile("\"medicuria_jobs\":(\\[[^\\]]*\\])").matcher(c);return x.find()?x.group(1):"none";}catch(Exception e){return e.toString();}};
  String wide=line.replace("svc-clinical=;","svc-clinical=;svc-pharmacy=pharmacy.read;");
  rights.put(nurse,wide);StringBuilder jobs=new StringBuilder(jobsIn.apply(nurse,"svc-pharmacy")+" ");
  rights.put(nurse,wide+"|");jobs.append(jobsIn.apply(nurse,"svc-pharmacy")).append(' ');
  rights.put(nurse,wide+"|JOB_NURSE,JOB_PHARMACIST");
  for(String aud:new String[]{"svc-pharmacy","svc-clinical","svc-operations"})jobs.append(jobsIn.apply(nurse,aud)).append(' ');
  System.out.println("JOBS "+jobs.toString().strip());
  StringBuilder wrong=new StringBuilder(),many=new StringBuilder("JOB_0");for(int i=1;i<=20;i++)many.append(",JOB_").append(i);
  for(String bad:new String[]{"job_nurse","JOB_NURSE,","JOB_NURSE,JOB_NURSE","JOB\"X",many.toString(),"JOB_NURSE|more"}){rights.put(nurse,wide+"|"+bad);wrong.append(call("person",one,nurse)==null?"refused ":"ADMITTED ");}
  System.out.println("BADJOBS "+wrong.toString().strip());rights.put(nurse,line);
  var jobFile=java.nio.file.Files.createTempFile("jobs",".txt");
  java.nio.file.Files.writeString(jobFile,"clinician|JOB_DOCTOR\nnobody|JOB_NURSE\nclinician|not a job\n");
  Class<?>[] named={Map.class,java.nio.file.Path.class};Method heldJobs=persona.getDeclaredMethod("jobs");heldJobs.setAccessible(true);
  var withFile=(Map<?,?>)call("withJobs",named,ps,jobFile);java.nio.file.Files.delete(jobFile);
  System.out.println("JOBFILE "+withFile.size()+" "+heldJobs.invoke(withFile.get("clinician"))+" "+heldJobs.invoke(((Map<?,?>)call("withJobs",named,ps,jobFile)).get("clinician")));
  System.out.println("FILED "+filed.contains("\"medicuria_grant_revision\":1,"));
  // How long a token is good for: the rights in it end before the token itself, and the shorter time is told.
  Class<?>[] text={String.class};long at=java.time.Instant.now().getEpochSecond();
  UnaryOperator<String> made=claims->"h."+Base64.getUrlEncoder().withoutPadding().encodeToString(claims.getBytes())+".s";
  long shorter=(Long)call("lasts",text,made.apply("{\"exp\":"+(at+900)+",\"medicuria_grant_expires\":"+(at+600)+"}")),plain=(Long)call("lasts",text,made.apply("{\"exp\":"+(at+900)+"}")),over=(Long)call("lasts",text,made.apply("{\"exp\":"+(at-5)+"}"));
  System.out.println("LASTS "+(shorter>=598&&shorter<=600)+" "+(plain>=898&&plain<=900)+" "+over);
  // The next token asks again: suspended (no answer), service down, somebody else's line, expired, malformed right, short line.
  StringBuilder out=new StringBuilder();
  for(String bad:new String[]{null,"down",line.replace(nurse,"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"),line.replace("|"+soon,"|1000"),line.replace("m22:read","*"),line.substring(0,line.lastIndexOf('|')),"{\"error\":\"unavailable\"}"}){
   rights.put(nurse,bad);out.append(call("sessionPersona",two,session,"web")==null?"refused ":"ADMITTED ");}
  System.out.println("LATER "+out.toString().strip());
  // Renewal of a running session: the sign-in service is asked each time; the next token is of the same sign-in.
  rights.put(nurse,line);
  long signed=java.time.Instant.now().getEpochSecond()-3600;
  Class<?>[] whole={persona,String.class,String.class,String.class,long.class,long.class};
  String running=(String)call("session",whole,ps.get("clinician"),"web","doctor","sign-in-number-one",signed,Long.MAX_VALUE);
  String[] says={"{\"allowed\":true,\"known\":true,\"maxHours\":12}"};Object[] form={null};
  set("sessionCheck",(UnaryOperator<String>)f->{form[0]=f;return says[0];});
  String next=(String)call("renew",two,running,"web"),body=new String(Base64.getUrlDecoder().decode(next.split("\\.")[1]));
  System.out.println("RENEWED "+body.contains("\"sid\":\"sign-in-number-one\"")+" "+body.contains("\"auth_time\":"+signed+",")+" "+body.contains("\"medicuria_role\":\"doctor\"")+" "+body.contains("\"medicuria_persona\":\"clinician\"")
   +" "+body.contains("\"session_end\":"+(signed+43200)+",")+" "+!next.equals(running));
  System.out.println("CHECKED "+form[0].equals("user_ref=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa&session_id=sign-in-number-one&signed_in_at="+signed));
  System.out.println("TWICE "+(((String)call("renew",two,running,"web")).indexOf('.')>0&&((String)call("renew",two,next,"web")).indexOf('.')>0));
  says[0]="{\"allowed\":true,\"known\":true,\"maxHours\":2}";
  String late=(String)call("session",whole,ps.get("clinician"),"web",null,"sign-in-number-two",signed-3500,Long.MAX_VALUE);
  String capped=new String(Base64.getUrlDecoder().decode(((String)call("renew",two,late,"web")).split("\\.")[1]));
  System.out.println("CAPPED "+capped.contains("\"exp\":"+(signed-3500+7200)+","));
  StringBuilder no=new StringBuilder();
  for(String s:new String[]{"{\"allowed\":false,\"known\":true,\"maxHours\":12}","{\"allowed\":true,\"known\":true,\"maxHours\":1}",null,"{}"}){says[0]=s;no.append(call("renew",two,running,"web")).append(' ');}
  says[0]="{\"allowed\":true,\"known\":false,\"maxHours\":12}";
  no.append(((String)call("renew",two,running,"web")).indexOf('.')>0?"button ":"");set("demoPersonas",false);no.append(call("renew",two,running,"web")).append(' ');
  says[0]="{\"allowed\":true,\"known\":true,\"maxHours\":12}";
  no.append(call("renew",two,running.substring(0,running.length()-8)+"AAAAAAAA","web")).append(' ').append(call("renew",two,running,"phone")).append(' ');
  rights.put(nurse,null);no.append(call("renew",two,session,"web"));
  System.out.println("NOTRENEWED "+no);
  // A token that ran out while the device slept: only within the hospital's idle minutes, only with the sign-in service, and never another client's.
  rights.put(nurse,line);StringBuilder rest=new StringBuilder();
  Class<?> me=Class.forName("Issuer");java.lang.reflect.Method signer=null;for(var sm:me.getDeclaredMethods())if(sm.getName().equals("sign")&&sm.getParameterCount()==2)signer=sm;
  signer.setAccessible(true);long nowAt=java.time.Instant.now().getEpochSecond();
  for(long[] rq:new long[][]{{2*3600,300},{4*3600+1200,300},{1200,5},{2*3600,0}}){
   String old=new String(Base64.getUrlDecoder().decode(running.split("\\.")[1])).replaceAll("\"iat\":[0-9]+","\"iat\":"+(nowAt-rq[0])).replaceAll("\"nbf\":[0-9]+","\"nbf\":"+(nowAt-rq[0])).replaceAll("\"exp\":[0-9]+","\"exp\":"+(nowAt-rq[0]+900)).replaceAll("\"auth_time\":[0-9]+","\"auth_time\":"+(nowAt-5*3600));
   String gone=(String)signer.invoke(null,new String(Base64.getUrlDecoder().decode(running.split("\\.")[0])),old);
   says[0]="{\"allowed\":true,\"known\":true,\"maxHours\":12"+(rq[1]==0?"":",\"idleMinutes\":"+rq[1])+"}";
   set("sessionCheck",(UnaryOperator<String>)f->says[0]);
   String got=(String)call("renew",two,gone,"web");rest.append(got.indexOf('.')>0?"on ":got+" ");
   if(rest.length()==3){says[0]="{\"allowed\":false,\"known\":true,\"maxHours\":12,\"idleMinutes\":300}";rest.append(call("renew",two,gone,"web")).append(' ');rest.append(call("renew",two,gone,"phone")).append(' ');says[0]=null;rest.append(call("renew",two,gone,"web")).append(' ');}}
  System.out.println("RESTED "+rest.toString().strip());
  // The same question before a token for a service: a definite no refuses, silence does not, and one answer serves the next few seconds.
  int[] times={0};StringBuilder use=new StringBuilder();int k=0;
  for(String s:new String[]{"{\"allowed\":false,\"known\":true,\"maxHours\":12}","{\"allowed\":true,\"known\":true,\"maxHours\":12}",null,"{}"}){
   String one2=(String)call("session",whole,ps.get("clinician"),"web",null,"service-session-"+(k++),signed,Long.MAX_VALUE);
   set("sessionCheck",(UnaryOperator<String>)f->{times[0]++;return s;});
   use.append(call("sessionRefused",two,one2,"web")).append(' ').append(call("sessionRefused",two,one2,"web")).append(' ');}
  System.out.println("USED "+use+times[0]);
  Class<?>[] dated={persona,String.class,long.class};
  Object both=make.newInstance("k","l","s","t","f","c",Map.of("svc-operations",List.of("m22:read"),"svc-clinical",List.of()));
  String opsAt=new String(Base64.getUrlDecoder().decode(((String)call("mint",dated,both,"svc-operations",signed)).split("\\.")[1])),careAt=new String(Base64.getUrlDecoder().decode(((String)call("mint",dated,both,"svc-clinical",signed)).split("\\.")[1]));
  System.out.println("SIGNEDINAT "+opsAt.contains("\"auth_time\":"+signed+",")+" "+careAt.contains("\"auth_time\":"+signed+",")+(careAt.contains("\"mfa\":false")?" one factor":""));
  // A service signs in for itself: the clinical service gets its own claims with the tenant named in the clients file, the others keep theirs.
  Class<?> client=Class.forName("Issuer$ServiceClient");var register=client.getDeclaredConstructors()[0];register.setAccessible(true);
  String who="99999999-9999-4999-8999-999999999999";
  set("serviceClients",Map.of("choices",register.newInstance("choices","pw","svc-clinical","cell-1","fac-1",List.of("portal.consent.feed"),who,"tenant-1"),
   "sms",register.newInstance("sms","pw","svc-operations","cell-1","fac-1",List.of("m37:consent_feed"),who,null),"nameless",register.newInstance("nameless","pw","svc-clinical","cell-1","fac-1",List.of("x"),who,null)));
  var http=com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1",0),0);
  http.createContext("/token",x->{try{Map<String,String> f=new HashMap<>();for(String p:new String(x.getRequestBody().readAllBytes()).split("&"))f.put(p.split("=")[0],p.split("=")[1]);
   call("clientCredentials",new Class<?>[]{com.sun.net.httpserver.HttpExchange.class,Map.class},x,f);}catch(Exception e){x.sendResponseHeaders(500,-1);x.close();}});
  http.start();
  StringBuilder service=new StringBuilder();
  for(String[] c:new String[][]{{"choices","svc-clinical","fac-1"},{"sms","svc-operations","fac-1"},{"nameless","svc-clinical","fac-1"},{"choices","svc-operations","fac-1"},{"choices","svc-clinical","fac-2"}}){
   var r=java.net.http.HttpClient.newHttpClient().send(java.net.http.HttpRequest.newBuilder(java.net.URI.create("http://127.0.0.1:"+http.getAddress().getPort()+"/token"))
    .header("Authorization","Basic "+Base64.getEncoder().encodeToString((c[0]+":pw").getBytes()))
    .POST(java.net.http.HttpRequest.BodyPublishers.ofString("audience="+c[1]+"&medicuria_facility="+c[2])).build(),java.net.http.HttpResponse.BodyHandlers.ofString());
   if(r.statusCode()!=200){service.append(r.statusCode()).append(' ');continue;}
   String claims=new String(Base64.getUrlDecoder().decode(r.body().replaceAll(".*\"access_token\":\"([^\"]+)\".*","$1").split("\\.")[1]));
   service.append(c[0]).append(claims.contains("\"sub\":\""+who+"\"")).append(claims.contains("\"tenant_id\":\"tenant-1\",\"facility_id\":\"fac-1\"")).append(claims.contains("\"aud\":\"")).append(claims.contains("medicuria_permissions")).append(' ');
  }
  http.stop(0);System.out.println("SERVICE "+service.toString().strip());
  // Far more unfinished sign-ins than any hospital has: the newest still works and the memory stays small.
  String last=null;for(int i=0;i<5100;i++)last=(String)call("startStaffSignin",new Class<?>[]{Map.class},q);
  Field waiting=Class.forName("Issuer").getDeclaredField("PENDING");waiting.setAccessible(true);
  System.out.println("WAITING "+((Map<?,?>)waiting.get(null)).size()+" "+call("finishStaffSignin",t,"good",last.replaceAll(".*state=([^&]+).*","$1"),redeem));
  set("staffSigninUrl",null);
  System.out.println("OFF "+call("startStaffSignin",new Class<?>[]{Map.class},q));
 }
}
"""


class StaffSigninHandoff(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix="medicuria-issuer-handoff-")
        work = Path(cls.temp.name)
        home = os.environ.get("JAVA_HOME", "")
        javac = Path(home) / ("bin/javac.exe" if os.name == "nt" else "bin/javac") if home else None
        if not javac or not javac.is_file():
            javac = shutil.which("javac")
        java = Path(javac).parent / ("java.exe" if os.name == "nt" else "java")
        (work / "HandoffProbe.java").write_text(PROBE, encoding="utf-8")
        subprocess.run([str(javac), "-encoding", "UTF-8", "-d", str(work), str(SOURCE), str(work / "HandoffProbe.java")], check=True, capture_output=True, text=True)
        out = subprocess.check_output([str(java), "-cp", str(work), "HandoffProbe"], text=True, encoding="utf-8")
        cls.lines = dict(line.split(" ", 1) for line in out.strip().splitlines())

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def test_the_jobs_stand_only_in_the_tokens_of_the_pharmacy_and_the_clinical_service(self):
        both = '["JOB_NURSE","JOB_PHARMACIST"]'
        self.assertEqual(self.lines["JOBS"], f"none none {both} {both} none", "an older sign-in service names none, and the other services never see them")
        self.assertEqual(self.lines["BADJOBS"], "refused refused refused refused refused refused")
        self.assertEqual(self.lines["JOBFILE"], "1 [JOB_DOCTOR] []", "a demo job account names its job; without the file nobody does")

    def test_authorize_sends_the_person_to_the_sign_in_pages_with_an_opaque_key(self):
        loc = self.lines["LOCATION"]
        self.assertTrue(loc.startswith("https://app.example.org/staff-signin/start?state="), loc)
        self.assertTrue(loc.endswith("&lang=fr"), "the web's language choice carries over")
        self.assertNotIn("web-state-1", loc, "the web's own state never leaves the issuer")
        self.assertNotIn("chal", loc)

    def test_a_good_code_becomes_a_code_for_the_matching_persona_once(self):
        self.assertEqual(self.lines["GOOD"], "GRANT clinician https://app.example.org/cb web-state-1")
        self.assertEqual(self.lines["REPLAY"], "REFUSED expired", "a sign-in return works once")

    def test_refusals(self):
        self.assertEqual(self.lines["BADCODE"], "REFUSED code")
        self.assertEqual(self.lines["UNKNOWNSTATE"], "REFUSED expired")
        self.assertEqual(self.lines["STRANGER"], "REFUSED no_access", "a staff account with no Medicuria persona gets nothing")

    def test_a_persona_of_the_file_never_asks_for_rights(self):
        self.assertEqual(self.lines["ASKED"], "1", "only the stranger was looked up")
        self.assertEqual(self.lines["FILED"], "true", "the file's personas keep revision 1")

    def test_a_staff_member_gets_the_rights_of_the_approved_jobs(self):
        self.assertEqual(self.lines["STAFF"], "GRANT jobnurse https://app.example.org/cb web-state-1")
        self.assertEqual(self.lines["SESSION"], "true")
        self.assertEqual(self.lines["OPERATIONS"], "true true true true", "permissions, revision, and an end no later than the job's")
        self.assertEqual(self.lines["CLINICAL"], "false true", "the clinical token carries no permission, as for a persona")

    def test_a_service_token_says_how_long_its_rights_last(self):
        self.assertEqual(self.lines["LASTS"], "true true 0", "the shorter of the token and its rights; never below zero")

    def test_no_good_answer_means_no_access_at_the_next_token(self):
        self.assertEqual(self.lines["LATER"], " ".join(["refused"] * 7))

    def test_a_running_session_is_renewed_as_the_same_sign_in_after_a_new_check(self):
        self.assertEqual(self.lines["RENEWED"], " ".join(["true"] * 6), "sid, sign-in time, menu, persona, end of the shift, a new token")
        self.assertEqual(self.lines["CHECKED"], "true", "the sign-in service hears who, which session and since when")
        self.assertEqual(self.lines["TWICE"], "true", "two tabs may renew the same token")
        self.assertEqual(self.lines["RESTED"], "on access_denied invalid_grant temporarily_unavailable on access_denied access_denied",
                         "a sleep within the idle time goes on; a refused account, another client, no answer, a longer sleep and an unknown idle time do not")
        self.assertEqual(self.lines["CAPPED"], "true", "no token runs past the hospital's longest sign-in")

    def test_a_session_is_not_renewed_without_a_good_answer(self):
        self.assertEqual(self.lines["NOTRENEWED"], "access_denied access_denied temporarily_unavailable temporarily_unavailable "
                         "button access_denied invalid_grant invalid_grant invalid_grant")

    def test_a_session_that_may_not_go_on_gets_no_service_token(self):
        self.assertEqual(self.lines["USED"], "true true false false false false false false 4", "only a clear no refuses; each session was asked about once")

    def test_services_hear_when_the_person_signed_in(self):
        self.assertEqual(self.lines["SIGNEDINAT"], "true true one factor", "every service hears the real time, and one factor is not called two")

    def test_a_service_signs_in_with_the_claims_its_receiver_expects(self):
        self.assertEqual(self.lines["SERVICE"], "choicestruetruetruefalse smstruefalsefalsetrue 400 400 400",
                         "the clinical service reads a tenant and no permission; without a tenant, or for another service or hospital, nothing is given")

    def test_unfinished_sign_ins_never_fill_the_memory_or_stop_the_next_person(self):
        self.assertEqual(self.lines["WAITING"], "5000 GRANT clinician https://app.example.org/cb web-state-1")

    def test_switched_off_means_no_hand_off(self):
        self.assertEqual(self.lines["OFF"], "null")


# The one-click job sign-in for reviewers only (MEDICURIA_DEMO_LOGIN_FOR), asked of /authorize itself, as somebody who goes round the web server would.
REVIEWERS_PROBE = r"""
import com.sun.net.httpserver.*;import java.io.*;import java.lang.reflect.*;import java.net.*;import java.nio.charset.StandardCharsets;import java.util.*;import java.util.function.*;
public final class ReviewersProbe {
 static final class Ask extends HttpExchange {
  final Headers in=new Headers(),out=new Headers();final String method;final URI uri;final InputStream body;final ByteArrayOutputStream answer=new ByteArrayOutputStream();int code;
  Ask(String method,String query,String form){this.method=method;uri=URI.create("/authorize?"+query);body=new ByteArrayInputStream(form.getBytes(StandardCharsets.UTF_8));}
  public Headers getRequestHeaders(){return in;} public Headers getResponseHeaders(){return out;} public URI getRequestURI(){return uri;} public String getRequestMethod(){return method;}
  public HttpContext getHttpContext(){return null;} public void close(){} public InputStream getRequestBody(){return body;} public OutputStream getResponseBody(){return answer;}
  public void sendResponseHeaders(int c,long n){code=c;} public InetSocketAddress getRemoteAddress(){return null;} public int getResponseCode(){return code;} public InetSocketAddress getLocalAddress(){return null;}
  public String getProtocol(){return "HTTP/1.1";} public Object getAttribute(String n){return null;} public void setAttribute(String n,Object v){} public void setStreams(InputStream i,OutputStream o){} public HttpPrincipal getPrincipal(){return null;}
 }
 static Method m(String name,Class<?>... t)throws Exception{Method x=Class.forName("Issuer").getDeclaredMethod(name,t);x.setAccessible(true);return x;}
 static void set(String f,Object v)throws Exception{Field x=Class.forName("Issuer").getDeclaredField(f);x.setAccessible(true);x.set(null,v);}
 static String ask(String method,String query,String form)throws Exception{
  Ask a=new Ask(method,query,form);m("authorize",HttpExchange.class).invoke(null,a);
  String to=a.out.getFirst("Location");return a.code+(to==null?"":to.contains("?code=")?"-code":"-staff-pages");}
 /** The claim of the session token behind the last code. */
 @SuppressWarnings("unchecked") static String how()throws Exception{
  Field f=Class.forName("Issuer").getDeclaredField("CODES");f.setAccessible(true);var codes=(Map<String,Object>)f.get(null);Object g=codes.values().iterator().next();codes.clear();
  Method how=g.getClass().getDeclaredMethod("how");how.setAccessible(true);return String.valueOf(how.invoke(g));}
 public static void main(String[] a)throws Exception{
  Class<?> persona=Class.forName("Issuer$Persona");var make=persona.getDeclaredConstructor(String.class,String.class,String.class,String.class,String.class,String.class,Map.class);make.setAccessible(true);
  Map<String,Object> ps=new LinkedHashMap<>();String sub="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  for(String k:List.of("jobnurse","hospitalreviewer2"))ps.put(k,make.newInstance(k,k,sub,"t","f","c",Map.of()));
  set("personas",ps);set("issuer","https://h.test/oidc");set("clientId","web");set("clientSecret",a[0]);set("redirectUri","https://h.test/cb");set("staffSigninUrl","https://h.test/staff-signin");
  String base="response_type=code&client_id=web&redirect_uri=https%3A%2F%2Fh.test%2Fcb&state=st&code_challenge=ch&code_challenge_method=S256",nurse=base+"&login_hint=jobnurse&demo_role=job-nurse",form="persona=jobnurse&client_id=web&redirect_uri=https%3A%2F%2Fh.test%2Fcb&state=st&code_challenge=ch";
  Method mode=m("reviewersOnly",String.class);
  System.out.println("MODES "+mode.invoke(null,(Object)null)+" "+mode.invoke(null,"everyone")+" "+mode.invoke(null,"reviewers")+" "+mode.invoke(null,"Everyone")+" "+mode.invoke(null,""));
  System.out.println("EVERYONE "+ask("GET",nurse,"")+" "+how()+" "+ask("POST","",form)+" "+how()+" "+ask("GET",base,""));
  set("reviewersOnly",true);String t="&demo_ticket=";
  System.out.println("STRANGER "+ask("GET",nurse,"")+" "+ask("GET",base+"&login_hint=hospitalreviewer2","")+" "+ask("POST","",form)+" "+ask("GET",base,""));
  System.out.println("FORGED "+ask("GET",nurse+t+a[2],"")+" "+ask("GET",nurse+t+a[1].substring(0,a[1].length()-4)+"AAAA","")+" "+ask("GET",nurse+t+a[3],"")+" "+ask("GET",nurse.replace("jobnurse","hospitalreviewer2")+t+a[1],"")+" "+ask("GET",nurse.replace("state=st","state=other")+t+a[1],"")+" "+ask("GET",nurse.replace("code_challenge=ch","code_challenge=mine")+t+a[1],""));
  System.out.println("TICKET "+ask("GET",nurse+t+a[1],"")+" "+how());
  var pair=java.security.KeyPairGenerator.getInstance("RSA");pair.initialize(2048);var keys=pair.generateKeyPair();set("key",keys.getPrivate());set("publicKey",keys.getPublic());set("kid","k");
  set("sessionCheck",(UnaryOperator<String>)f->"{\"allowed\":true,\"known\":true,\"maxHours\":12}");
  StringBuilder out=new StringBuilder();
  for(String how:new String[]{null,"password","reviewer"}){
   String s=(String)m("firstSession",persona,String.class,String.class,String.class).invoke(null,ps.get("jobnurse"),"web",null,how),next=(String)m("renew",String.class,String.class).invoke(null,s,"web");
   out.append(next.indexOf('.')<0?next:new String(Base64.getUrlDecoder().decode(next.split("\\.")[1])).contains("\"medicuria_sign_in\":\""+how+"\"")).append(' ');}
  System.out.println("RENEW "+out.toString().strip());
  // One click and no sign-in pages: the sign-in service is told, again when it did not answer; a sign-in by password is written down by the pages themselves.
  var told=Collections.synchronizedList(new ArrayList<String>());
  set("oneClickRecord",(Predicate<String>)f->{told.add(f);return told.size()>1;});
  Method issue=m("issueCode",HttpExchange.class,persona,String.class,String.class,String.class,String.class,String.class,String.class),challenge=m("challenge",String.class);
  Field cf=Class.forName("Issuer").getDeclaredField("CODES");cf.setAccessible(true);
  StringBuilder record=new StringBuilder();
  for(String how:new String[]{"password","reviewer"}){
   ((Map<?,?>)cf.get(null)).clear();
   issue.invoke(null,new Ask("GET",base,""),ps.get("jobnurse"),challenge.invoke(null,"verifier-1"),"https://h.test/cb","st","web",null,how);
   Ask t2=new Ask("POST","","grant_type=authorization_code&client_id=web&redirect_uri=https%3A%2F%2Fh.test%2Fcb&code_verifier=verifier-1&code="+((Map<?,?>)cf.get(null)).keySet().iterator().next());
   m("token",HttpExchange.class).invoke(null,t2);
   for(int i=0;i<60&&how.equals("reviewer")&&told.size()<2;i++)Thread.sleep(100);
   record.append(t2.code).append(' ').append(told.size()).append(' ');}
  System.out.println("RECORD "+record.toString()+(told.size()==2&&told.get(0).equals(told.get(1))&&told.get(0).matches("user_ref="+sub+"&session_id=[0-9a-f]{32}")));
 }
}
"""


class ReviewersOnly(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix="medicuria-issuer-reviewers-")
        work = Path(cls.temp.name)
        javac = shutil.which("javac", path=str(Path(os.environ["JAVA_HOME"]) / "bin")) if os.environ.get("JAVA_HOME") else None
        javac = javac or shutil.which("javac")
        java = Path(javac).parent / ("java.exe" if os.name == "nt" else "java")
        (work / "ReviewersProbe.java").write_text(REVIEWERS_PROBE, encoding="utf-8")
        subprocess.run([str(javac), "-encoding", "UTF-8", "-d", str(work), str(SOURCE), str(work / "ReviewersProbe.java")], check=True, capture_output=True, text=True)
        # The tickets come from the web server's own code, so both sides are proven to agree.
        secret = "s" * 48
        script = ("import {demoTicket} from " + repr((ROOT / "apps/web/lib/app-shell/reviewer-proof.mjs").as_uri()) + ";"
                  "const e={login_hint:'jobnurse',demo_role:'job-nurse',client_id:'web',redirect_uri:'https://h.test/cb',state:'st',code_challenge:'ch'},s='s'.repeat(48);"
                  "console.log([demoTicket(s,e),demoTicket('x'.repeat(48),e),demoTicket(s,e,Date.now()-200000)].join(' '));")
        tickets = subprocess.check_output([shutil.which("node"), "--input-type=module", "-e", script], text=True).split()
        env = {k: v for k, v in os.environ.items() if k != "MEDICURIA_DEMO_LOGIN_FOR"}
        out = subprocess.check_output([str(java), "-cp", str(work), "ReviewersProbe", secret, *tickets], text=True, encoding="utf-8", env=env)
        cls.lines = dict(line.split(" ", 1) for line in out.strip().splitlines())

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def test_only_nothing_or_the_exact_word_everyone_leaves_it_open(self):
        self.assertEqual(self.lines["MODES"], "false false true true true")

    def test_the_default_is_as_before_and_such_a_sign_in_never_counts_as_a_password(self):
        self.assertEqual(self.lines["EVERYONE"], "303-code null 303-code null 303-staff-pages")

    def test_calling_the_issuer_directly_opens_nothing(self):
        self.assertEqual(self.lines["STRANGER"], "403 403 403 303-staff-pages", "a hint, a reviewer's account as hint, an account button; the staff pages stay open")

    def test_a_made_up_old_or_moved_ticket_opens_nothing(self):
        self.assertEqual(self.lines["FORGED"], " ".join(["403"] * 6), "other key, changed, old, other account, other attempt, other challenge")

    def test_a_one_click_sign_in_is_told_to_the_sign_in_audit(self):
        self.assertEqual(self.lines["RECORD"], "200 0 200 2 true", "never for a password sign-in; repeated with the same session until it is written")

    def test_the_web_servers_ticket_opens_the_job_marked_as_a_reviewers(self):
        self.assertEqual(self.lines["TICKET"], "303-code reviewer")

    def test_a_job_opened_by_anybody_before_the_change_is_not_renewed(self):
        self.assertEqual(self.lines["RENEW"], "access_denied true true")


if __name__ == "__main__":
    unittest.main()
