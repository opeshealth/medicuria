"""Hospital mode of the sign-in service (Issuer.java): no job account opens without a password, a test switch beside it refuses the start, tokens say
the truth, and a session signed with the former key is refused. In-process, made-up people, no network."""
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "deploy/synthetic/oidc-issuer/Issuer.java"

PROBE = r"""
import java.lang.reflect.*;import java.nio.charset.StandardCharsets;import java.util.*;
public final class HospitalProbe {
 static Method m(String name,Class<?>... t)throws Exception{Method x=Class.forName("Issuer").getDeclaredMethod(name,t);x.setAccessible(true);return x;}
 static void set(String f,Object v)throws Exception{Field x=Class.forName("Issuer").getDeclaredField(f);x.setAccessible(true);x.set(null,v);}
 static Object get(String f)throws Exception{Field x=Class.forName("Issuer").getDeclaredField(f);x.setAccessible(true);return x.get(null);}
 static String body(String t){return new String(Base64.getUrlDecoder().decode(t.split("\\.")[1]),StandardCharsets.UTF_8);}
 static String why(Map<String,String> env,String kid,boolean pages)throws Exception{return String.valueOf(m("hospitalRefusal",Map.class,String.class,boolean.class).invoke(null,env,kid,pages));}
 static Map<String,String> with(Map<String,String> a,String... kv){var x=new HashMap<>(a);for(int i=0;i<kv.length;i+=2)x.put(kv[i],kv[i+1]);return x;}
 static final class Ask extends com.sun.net.httpserver.HttpExchange{int code;final String method,uri,sent;final java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();final com.sun.net.httpserver.Headers h=new com.sun.net.httpserver.Headers();
  Ask(String m,String u,String s){method=m;uri=u;sent=s;}
  public com.sun.net.httpserver.Headers getRequestHeaders(){return h;}public com.sun.net.httpserver.Headers getResponseHeaders(){return h;}public java.net.URI getRequestURI(){return java.net.URI.create(uri);}public String getRequestMethod(){return method;}
  public com.sun.net.httpserver.HttpContext getHttpContext(){return null;}public void close(){}public java.io.InputStream getRequestBody(){return new java.io.ByteArrayInputStream(sent.getBytes(StandardCharsets.UTF_8));}public java.io.OutputStream getResponseBody(){return out;}
  public void sendResponseHeaders(int c,long l){code=c;}public java.net.InetSocketAddress getRemoteAddress(){return null;}public int getResponseCode(){return code;}public java.net.InetSocketAddress getLocalAddress(){return null;}public String getProtocol(){return "HTTP/1.1";}
  public Object getAttribute(String n){return null;}public void setAttribute(String n,Object v){}public void setStreams(java.io.InputStream i,java.io.OutputStream o){}public com.sun.net.httpserver.HttpPrincipal getPrincipal(){return null;}}
 static int ask(String method,String query,String body)throws Exception{Ask x=new Ask(method,"/authorize"+query,body);m("authorize",com.sun.net.httpserver.HttpExchange.class).invoke(null,x);return x.code;}
 public static void main(String[] a)throws Exception{
  var good=Map.of("MEDICURIA_PROFILE","hospital","MEDICURIA_HOSPITAL_AUTHORIZATION_REF","HOSP/2027/001","MEDICURIA_HOSPITAL_AUTHORIZATION_DATE","2026-12-20","MEDICURIA_HOSPITAL_AUTHORIZATION_JOB","Director");
  String kid="hospital-issuer-0123456789ab";
  System.out.println("GOOD "+why(good,kid,true));
  int bad=0;String[] tests=(String[])get("TEST_SWITCHES");for(String t:tests){String w=why(with(good,t,"true"),kid,true);if(w.contains(t))bad++;}
  System.out.println("SWITCHES "+(bad==tests.length)+" "+why(with(good,"MEDICURIA_DEMO_LOGIN","false"),kid,true));
  System.out.println("LIST "+String.join(",",tests));
  boolean all=true;for(String k:List.of("REF","DATE","JOB"))all&=!why(with(good,"MEDICURIA_HOSPITAL_AUTHORIZATION_"+k,""),kid,true).equals("null");
  System.out.println("MISSING "+all+" "+!why(with(good,"MEDICURIA_HOSPITAL_AUTHORIZATION_REF","SYNTHETIC-CI-NOT-AUTHORIZED"),kid,true).equals("null"));
  System.out.println("KEYS "+!why(good,"synthetic-test-issuer-1",true).equals("null")+" "+!why(good,kid,false).equals("null")+" "+!why(Map.of(),kid,true).equals("null")+" "+why(Map.of(),"synthetic-test-issuer-1",false));
  Class<?> P=Class.forName("Issuer$Persona");var make=P.getDeclaredConstructor(String.class,String.class,String.class,String.class,String.class,String.class,Map.class);make.setAccessible(true);
  Object nurse=make.newInstance("jobnurse","Nurse","aaaaaaaa-aaaa-4aaa-8aaa-000000000001","t","f","c",Map.of("svc-clinical",List.of(),"svc-operations",List.of("m22:read")));
  set("personas",new LinkedHashMap<>(Map.of("jobnurse",nurse)));set("issuer","https://h.test/oidc");set("clientId","web");set("clientSecret","s".repeat(48));set("redirectUri","https://h.test/cb");set("clinicalAudience","svc-clinical");set("staffSigninUrl","https://h.test/staff-signin");
  var gen=java.security.KeyPairGenerator.getInstance("RSA");gen.initialize(2048);var former=gen.generateKeyPair();set("key",former.getPrivate());set("publicKey",former.getPublic());set("kid","synthetic-test-issuer-1");
  String q="client_id=web&redirect_uri=https%3A%2F%2Fh.test%2Fcb&response_type=code&code_challenge_method=S256&code_challenge=c&state=s";
  String demo=ask("GET","?"+q+"&login_hint=jobnurse","")+" "+ask("POST","",q+"&persona=jobnurse");
  Method first=m("firstSession",P,String.class,String.class,String.class),mint=m("mint",P,String.class),read=m("sessionClaims",String.class,String.class);
  String old=(String)first.invoke(null,nurse,"web",null,"password");
  System.out.println("TEST "+demo+" "+body(old).contains("\"synthetic\":true")+" "+(read.invoke(null,old,"web")!=null));
  var fresh=gen.generateKeyPair();set("key",fresh.getPrivate());set("publicKey",fresh.getPublic());set("kid",kid);m("hospitalOn").invoke(null);
  String now=(String)first.invoke(null,nurse,"web",null,"password"),clinical=(String)mint.invoke(null,nurse,"svc-clinical"),ops=(String)mint.invoke(null,nurse,"svc-operations");
  System.out.println("HOSPITAL "+ask("GET","?"+q+"&login_hint=jobnurse","")+" "+ask("POST","",q+"&persona=jobnurse")+" "+ask("GET","?"+q,""));
  System.out.println("FORMER "+(read.invoke(null,old,"web")==null)+" "+(read.invoke(null,now,"web")!=null));
  boolean said=true;for(String t:List.of(now,clinical,ops))said&=!body(t).contains("synthetic\":")&&body(t).endsWith("}")&&!body(t).contains(",}");
  System.out.println("TRUTH "+said+" "+body(clinical).contains("\"mfa\":false"));
  System.out.println("SEED "+m("usableClient",String.class).invoke(null,"medicuria-synthetic-seed-m02")+" "+m("usableClient",String.class).invoke(null,"medicuria-synthetic-m20-ledger"));
 }
}
"""


class HospitalMode(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix="medicuria-issuer-hospital-")
        work = Path(cls.temp.name)
        javac = shutil.which("javac", path=str(Path(os.environ["JAVA_HOME"]) / "bin")) if os.environ.get("JAVA_HOME") else None
        javac = javac or shutil.which("javac")
        java = Path(javac).parent / ("java.exe" if os.name == "nt" else "java")
        (work / "HospitalProbe.java").write_text(PROBE, encoding="utf-8")
        subprocess.run([str(javac), "-encoding", "UTF-8", "-d", str(work), str(SOURCE), str(work / "HospitalProbe.java")], check=True, capture_output=True, text=True)
        out = subprocess.check_output([str(java), "-Xmx256m", "-cp", str(work), "HospitalProbe"], text=True, encoding="utf-8")
        cls.lines = dict(line.split(" ", 1) for line in out.strip().splitlines())

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def test_a_complete_hospital_setting_starts(self):
        self.assertEqual(self.lines["GOOD"], "null")

    def test_every_test_switch_beside_it_refuses_the_start_and_is_named(self):
        self.assertEqual(self.lines["SWITCHES"], "true null")

    def test_the_web_app_and_the_issuer_name_the_same_switches(self):
        text = (ROOT / "apps/web/lib/deployment-mode.mjs").read_text(encoding="utf-8")
        for name in self.lines["LIST"].split(","):
            self.assertIn(f'"{name}"', text)
        self.assertEqual(text.split("TEST_SWITCHES=")[1].split("]")[0].count('"MEDICURIA_'), len(self.lines["LIST"].split(",")))

    def test_a_missing_authorisation_or_the_placeholder_refuses_the_start(self):
        self.assertEqual(self.lines["MISSING"], "true true")

    def test_each_mode_has_a_key_of_its_own_and_hospital_mode_needs_the_staff_pages(self):
        self.assertEqual(self.lines["KEYS"], "true true true null")

    def test_the_demo_still_opens_a_job_account(self):
        self.assertEqual(self.lines["TEST"], "303 303 true true")

    def test_no_job_account_opens_without_a_password(self):
        self.assertEqual(self.lines["HOSPITAL"], "400 400 303", "by name, by button, and the ordinary way to the staff pages")

    def test_a_session_signed_with_the_former_key_is_refused(self):
        self.assertEqual(self.lines["FORMER"], "true true")

    def test_the_tokens_say_no_test_data_and_one_factor(self):
        self.assertEqual(self.lines["TRUTH"], "true true")

    def test_the_logins_of_the_test_seeds_are_closed(self):
        self.assertEqual(self.lines["SEED"], "false true")


if __name__ == "__main__":
    unittest.main()
