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
  var make=persona.getDeclaredConstructors()[0];make.setAccessible(true);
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
  System.out.println("BADCODE "+call("finishStaffSignin",t,"bad",key,redeem));
  System.out.println("UNKNOWNSTATE "+call("finishStaffSignin",t,"good","no-such-state",redeem));
  String key2=((String)call("startStaffSignin",new Class<?>[]{Map.class},q)).replaceAll(".*state=([^&]+).*","$1");
  System.out.println("STRANGER "+call("finishStaffSignin",t,"stranger",key2,redeem));
  String key3=((String)call("startStaffSignin",new Class<?>[]{Map.class},q)).replaceAll(".*state=([^&]+).*","$1");
  System.out.println("GOOD "+call("finishStaffSignin",t,"good",key3,redeem));
  System.out.println("REPLAY "+call("finishStaffSignin",t,"good",key3,redeem));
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

    def test_switched_off_means_no_hand_off(self):
        self.assertEqual(self.lines["OFF"], "null")


if __name__ == "__main__":
    unittest.main()
