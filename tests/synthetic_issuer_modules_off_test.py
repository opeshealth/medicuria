"""Modules the hospital switched off leave every person's service token (Issuer.java, "modules the hospital switched off").

Runs Issuer.java in-process with in-memory people and a fake sign-in service: no network, no real credentials.
"""
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "deploy/synthetic/oidc-issuer/Issuer.java"
CATALOG = ROOT / "services/staff-signin/src/main/resources/module-permissions.json"

PROBE = r"""
import java.lang.reflect.*;import java.nio.charset.StandardCharsets;import java.util.*;import java.util.function.*;
public final class ModulesProbe {
 static Method m(String name,Class<?>... t)throws Exception{Method x=Class.forName("Issuer").getDeclaredMethod(name,t);x.setAccessible(true);return x;}
 static Field f(String n)throws Exception{Field x=Class.forName("Issuer").getDeclaredField(n);x.setAccessible(true);return x;}
 static void set(String n,Object v)throws Exception{f(n).set(null,v);}
 static Object make(String type,Object... a)throws Exception{for(var c:Class.forName("Issuer$"+type).getDeclaredConstructors())if(c.getParameterCount()==a.length){c.setAccessible(true);return c.newInstance(a);}throw new IllegalStateException(type);}
 static final class Ask extends com.sun.net.httpserver.HttpExchange{int code;final java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();final com.sun.net.httpserver.Headers h=new com.sun.net.httpserver.Headers();
  public com.sun.net.httpserver.Headers getRequestHeaders(){return h;}public com.sun.net.httpserver.Headers getResponseHeaders(){return h;}public java.net.URI getRequestURI(){return java.net.URI.create("/token");}public String getRequestMethod(){return "POST";}
  public com.sun.net.httpserver.HttpContext getHttpContext(){return null;}public void close(){}public java.io.InputStream getRequestBody(){return java.io.InputStream.nullInputStream();}public java.io.OutputStream getResponseBody(){return out;}
  public void sendResponseHeaders(int c,long l){code=c;}public java.net.InetSocketAddress getRemoteAddress(){return null;}public int getResponseCode(){return code;}public java.net.InetSocketAddress getLocalAddress(){return null;}public String getProtocol(){return "";}
  public Object getAttribute(String n){return null;}public void setAttribute(String n,Object v){}public void setStreams(java.io.InputStream i,java.io.OutputStream o){}public com.sun.net.httpserver.HttpPrincipal getPrincipal(){return null;}}
 /** The claims of the token answered, or the status and the refusal. */
 static String claims(String method,Map<String,String> form)throws Exception{Ask x=new Ask();m(method,com.sun.net.httpserver.HttpExchange.class,Map.class).invoke(null,x,form);
  String b=x.out.toString(StandardCharsets.UTF_8);if(x.code!=200)return x.code+b;made=b.replaceAll(".*\\]?\"modules_version\":([0-9]+).*","$1");if(made.equals(b))made="none";String t=b.replaceAll(".*\"access_token\":\"([^\"]+)\".*","$1");last=t;return new String(Base64.getUrlDecoder().decode(t.split("\\.")[1]),StandardCharsets.UTF_8);}
 static String last,made;
 static String rights(String c){var x=java.util.regex.Pattern.compile("\"medicuria_permissions\":\\[([^\\]]*)\\]").matcher(c);return x.find()?"["+x.group(1).replace("\"","")+"]":c;}
 static String clinical(String c){var x=java.util.regex.Pattern.compile("\"medicuria_modules_off\":\"([^\"]*)\"").matcher(c);return x.find()?x.group(1):"none";}
 static String session;
 static String web(String aud,String... more)throws Exception{var f=new HashMap<>(Map.of("client_id","web","client_secret","s".repeat(48),"subject_token_type","urn:ietf:params:oauth:token-type:access_token","subject_token",session,"audience",aud));
  for(int i=0;i<more.length;i+=2)f.put(more[i],more[i+1]);return claims("exchange",f);}
 static void later()throws Exception{Object a=f("modulesAsked").get(null);if(a==null)return;var at=a.getClass().getDeclaredMethod("at");at.setAccessible(true);var ok=a.getClass().getDeclaredMethod("answered");ok.setAccessible(true);
  set("modulesAsked",make("AskedModules",(Long)at.invoke(a)-6_000_000_000L,ok.invoke(a)));}
 static String list(long v,String off,String prefixes,String kept){return "{\"version\":"+v+",\"off\":["+off+"],\"prefixes\":{"+prefixes+"},\"kept\":{"+kept+"}}";}
 public static void main(String[] a)throws Exception{
  String C="medicuria-synthetic-clinical",O="medicuria-synthetic-operations",P="medicuria-synthetic-pharmacy",I="medicuria-synthetic-integration";
  var rights=Map.of(C,List.of(),O,List.of("m21:read","m29:read"),P,List.of("pharmacy.read","medication:release"),I,List.of("m35:read"));
  Object person=make("Persona","p","P","aaaaaaaa-aaaa-4aaa-8aaa-000000000001","t","f","c",rights);
  set("personas",Map.of("p",person));set("issuer","https://h.test/oidc");set("clientId","web");set("clientSecret","s".repeat(48));set("clinicalAudience",C);set("kid","k");
  var pair=java.security.KeyPairGenerator.getInstance("RSA");pair.initialize(2048);var keys=pair.generateKeyPair();set("key",keys.getPrivate());set("publicKey",keys.getPublic());
  set("mobileClients",Map.of("app",make("MobileClient","app","r",List.of(O))));set("exchangeClients",Map.of("m13",make("ExchangeClient","m13","x".repeat(32),P,List.of(C))));
  set("serviceClients",Map.of("feed",make("ServiceClient","feed","y".repeat(32),O,"c","f",List.of("m21:feed"),null,null),"peer",make("ServiceClient","peer","z".repeat(32),C,"c","f",List.of("lab:order"),null,"t")));
  int[] asked={0};String[] answer={list(0,"","","")};set("modulesQuestion",(Supplier<String>)()->{asked[0]++;return answer[0];});
  session=(String)m("firstSession",person.getClass(),String.class,String.class,String.class).invoke(null,person,"web",null,"password");
  System.out.println("ALONE "+rights(web(O))+" "+asked[0]);
  set("staffSigninInternalUrl","http://signin.test");
  System.out.println("ALLON "+rights(web(O))+" "+clinical(web(C))+" "+asked[0]);
  String off="\"M08\",\"M11\",\"M21\",\"M35\"",pre="\"clinical\":[\"medication:\",\"lab:\"],\"integrations\":[\"m35:\"],\"operations\":[\"m21:\"]",kept="\"clinical\":[\"medication:administer\"]";
  answer[0]=list(4,off,pre,kept);
  System.out.println("KEPT5S "+rights(web(O))+" "+asked[0]);
  System.out.println("VERSION "+rights(web(O,"modules_version","4"))+" "+asked[0]+" "+rights(web(O,"modules_version","4"))+" "+asked[0]);
  System.out.println("PHARMACY "+rights(web(P)));String pharmacist=last;
  System.out.println("EMPTY "+rights(web(I)));
  System.out.println("CLINICAL "+clinical(web(C)));
  var phone=new HashMap<>(Map.of("client_id","app","subject_token_type","urn:ietf:params:oauth:token-type:access_token","audience",O,"modules_version","99"));
  phone.put("subject_token",(String)m("firstSession",person.getClass(),String.class,String.class,String.class).invoke(null,person,"app",null,"password"));
  System.out.println("PHONE "+rights(claims("exchange",phone))+" "+asked[0]);
  System.out.println("SERVICE "+clinical(claims("exchange",new HashMap<>(Map.of("client_id","m13","client_secret","x".repeat(32),"subject_token_type","urn:ietf:params:oauth:token-type:access_token","subject_token",pharmacist,"audience",C)))));
  answer[0]=list(6,off,pre,kept);int seen=asked[0];
  System.out.println("GATEWAY "+clinical(claims("exchange",new HashMap<>(Map.of("client_id","m13","client_secret","x".repeat(32),"subject_token_type","urn:ietf:params:oauth:token-type:access_token","subject_token",pharmacist,"audience",C,"modules_version","6"))))+" "+(asked[0]-seen));
  System.out.println("WORKER "+rights(claims("clientCredentials",new HashMap<>(Map.of("client_id","feed","client_secret","y".repeat(32),"audience",O,"medicuria_facility","f"))))
   +" "+clinical(claims("clientCredentials",new HashMap<>(Map.of("client_id","peer","client_secret","z".repeat(32),"audience",C,"medicuria_facility","f")))));
  answer[0]=null;later();int before=asked[0];String away=rights(web(O));String again=rights(web(O,"modules_version","9"));
  System.out.println("AWAY "+away+" "+again+" "+(asked[0]-before));
  String older=made;web(O);System.out.println("MADEWITH "+older+" "+made);
  answer[0]=list(9,"\"M21\"","\"operations\":[\"m21:\"]","").replace("m21:","*");later();System.out.println("BROKEN "+rights(web(O)));
  answer[0]=list(5,"","","");later();
  System.out.println("ONAGAIN "+rights(web(O))+" "+clinical(web(C)));
  // Every module that can be off is off at once: the longest answer there is.
  answer[0]=new String(java.nio.file.Files.readAllBytes(java.nio.file.Path.of(a[0])),StandardCharsets.UTF_8);later();
  System.out.println("ALLOFF "+rights(web(O))+" "+rights(web(P))+" "+clinical(web(C)));
  // A question that takes its time, and thirty exchanges that all want the newer version.
  int start=asked[0];set("modulesQuestion",(Supplier<String>)()->{asked[0]++;try{Thread.sleep(300);}catch(InterruptedException e){}return null;});
  long t=System.nanoTime();try(var pool=java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()){for(int i=0;i<30;i++)pool.submit(()->web(O,"modules_version","500"));}
  System.out.println("CROWD "+(asked[0]-start)+" "+((System.nanoTime()-t)<2_000_000_000L));
 }
}
"""


class ModulesOff(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix="medicuria-issuer-modules-")
        work = Path(cls.temp.name)
        javac = shutil.which("javac", path=str(Path(os.environ["JAVA_HOME"]) / "bin")) if os.environ.get("JAVA_HOME") else None
        javac = javac or shutil.which("javac")
        java = Path(javac).parent / ("java.exe" if os.name == "nt" else "java")
        (work / "ModulesProbe.java").write_text(PROBE, encoding="utf-8")
        subprocess.run([str(javac), "-encoding", "UTF-8", "-d", str(work), str(SOURCE), str(work / "ModulesProbe.java")], check=True, capture_output=True, text=True)
        off = [m for m in json.loads(CATALOG.read_text(encoding="utf-8"))["modules"] if not m["alwaysOn"]]
        prefixes = {}
        for m in off:
            prefixes.setdefault(m["service"], []).extend(m["permissionPrefixes"])
        cls.clinical = prefixes["clinical"]
        answer = {"version": 60, "off": [m["id"] for m in off], "prefixes": prefixes, "kept": {}}
        (work / "alloff.json").write_text(json.dumps(answer, separators=(",", ":")), encoding="utf-8")
        out = subprocess.check_output([str(java), "-Xmx256m", "-cp", str(work), "ModulesProbe", str(work / "alloff.json")], text=True, encoding="utf-8", stderr=subprocess.DEVNULL)
        cls.lines = dict(line.split(" ", 1) for line in out.strip().splitlines())

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def test_with_every_module_on_the_tokens_are_as_before(self):
        self.assertEqual(self.lines["ALONE"], "[m21:read,m29:read] 0", "a stack without the sign-in service never asks")
        self.assertEqual(self.lines["ALLON"], "[m21:read,m29:read] none 1", "the clinical token has no new claim, and one question serves both")

    def test_a_list_is_used_for_five_seconds_unless_the_web_server_has_seen_a_newer_one(self):
        self.assertEqual(self.lines["KEPT5S"], "[m21:read,m29:read] 1")
        self.assertEqual(self.lines["VERSION"], "[m29:read] 2 [m29:read] 2")

    def test_only_the_rights_of_the_module_in_that_service_go(self):
        self.assertEqual(self.lines["PHARMACY"], "[pharmacy.read,medication:release]", "medication: is off in the clinical service, not in the pharmacy")
        self.assertEqual(self.lines["EMPTY"], "[]", "a person without a right left still gets a token")

    def test_the_clinical_token_names_what_to_take_away(self):
        self.assertEqual(self.lines["CLINICAL"], "medication: lab: !medication:administer")
        self.assertEqual(self.lines["SERVICE"], self.lines["CLINICAL"], "also when the pharmacy asks for the person")

    def test_the_phone_gets_the_same_and_cannot_force_a_question(self):
        self.assertEqual(self.lines["PHONE"], "[m29:read] 2")

    def test_the_gateway_of_the_staff_phones_follows_at_once(self):
        self.assertEqual(self.lines["GATEWAY"], self.lines["CLINICAL"] + " 1", "it has a secret, so the version it has seen is believed")

    def test_background_services_keep_their_rights(self):
        self.assertEqual(self.lines["WORKER"], "[m21:feed] none")

    def test_without_a_good_answer_the_last_known_list_stays(self):
        self.assertEqual(self.lines["AWAY"], "[m29:read] [m29:read] 1", "asked once, not again for five seconds")
        self.assertEqual(self.lines["BROKEN"], "[m29:read]")

    def test_the_answer_says_which_list_the_token_was_made_with(self):
        self.assertEqual(self.lines["MADEWITH"], "6 none", "9 was asked for; and who names no version gets the answer as before")

    def test_switched_on_again_everything_is_back(self):
        self.assertEqual(self.lines["ONAGAIN"], "[m21:read,m29:read] none")

    def test_the_longest_list_is_read(self):
        self.assertEqual(self.lines["ALLOFF"], "[m29:read] [] " + " ".join(self.clinical))

    def test_a_crowd_waits_for_one_question(self):
        asked, quick = self.lines["CROWD"].split(" ")
        self.assertEqual(asked, "1")
        self.assertEqual(quick, "true")


if __name__ == "__main__":
    unittest.main()
