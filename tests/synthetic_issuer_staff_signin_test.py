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
  System.out.println("FILED "+filed.contains("\"medicuria_grant_revision\":1,"));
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

    def test_no_good_answer_means_no_access_at_the_next_token(self):
        self.assertEqual(self.lines["LATER"], " ".join(["refused"] * 7))

    def test_a_running_session_is_renewed_as_the_same_sign_in_after_a_new_check(self):
        self.assertEqual(self.lines["RENEWED"], " ".join(["true"] * 6), "sid, sign-in time, menu, persona, end of the shift, a new token")
        self.assertEqual(self.lines["CHECKED"], "true", "the sign-in service hears who, which session and since when")
        self.assertEqual(self.lines["TWICE"], "true", "two tabs may renew the same token")
        self.assertEqual(self.lines["CAPPED"], "true", "no token runs past the hospital's longest sign-in")

    def test_a_session_is_not_renewed_without_a_good_answer(self):
        self.assertEqual(self.lines["NOTRENEWED"], "access_denied access_denied temporarily_unavailable temporarily_unavailable "
                         "button access_denied invalid_grant invalid_grant invalid_grant")

    def test_switched_off_means_no_hand_off(self):
        self.assertEqual(self.lines["OFF"], "null")


if __name__ == "__main__":
    unittest.main()
