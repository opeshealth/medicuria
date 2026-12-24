"""The five reviewers of the platform change jobs on the staff phone app (Issuer.java, "a reviewer's change of job on a phone").

Runs Issuer.java in-process with in-memory personas and a fake sign-in service: no network, no real credentials.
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
import java.lang.reflect.*;import java.nio.charset.StandardCharsets;import java.time.Instant;import java.util.*;import java.util.function.*;
public final class SwitchProbe {
 static Method m(String name,Class<?>... t)throws Exception{Method x=Class.forName("Issuer").getDeclaredMethod(name,t);x.setAccessible(true);return x;}
 static void set(String f,Object v)throws Exception{Field x=Class.forName("Issuer").getDeclaredField(f);x.setAccessible(true);x.set(null,v);}
 static String body(String t){return new String(Base64.getUrlDecoder().decode(t.split("\\.")[1]),StandardCharsets.UTF_8);}
 static String c(String t,String name)throws Exception{return (String)m("claim",String.class,String.class).invoke(null,body(t),name);}
 static long n(String t,String name)throws Exception{return (Long)m("number",String.class,String.class).invoke(null,body(t),name);}
 static String sw(String client,String token,String job)throws Exception{
  Map<String,String> f=new HashMap<>();if(client!=null)f.put("client_id",client);if(token!=null)f.put("subject_token",token);if(job!=null)f.put("job",job);
  return (String)m("jobSwitch",Map.class).invoke(null,f);}
 static String[] p={null};
 /** Uses the pass once and keeps the next one, as the app does. */
 static String use(String job)throws Exception{String r=sw("app",p[0],job);if(r.indexOf(' ')<0)return r;String[] x=r.split(" ");p[0]=x[1];return x[0];}
 /** What the token address answers to a form: the status and the body. */
 static final class Ask extends com.sun.net.httpserver.HttpExchange{int code;final java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();final com.sun.net.httpserver.Headers h=new com.sun.net.httpserver.Headers();
  public com.sun.net.httpserver.Headers getRequestHeaders(){return h;}public com.sun.net.httpserver.Headers getResponseHeaders(){return h;}public java.net.URI getRequestURI(){return java.net.URI.create("/token");}public String getRequestMethod(){return "POST";}
  public com.sun.net.httpserver.HttpContext getHttpContext(){return null;}public void close(){}public java.io.InputStream getRequestBody(){return java.io.InputStream.nullInputStream();}public java.io.OutputStream getResponseBody(){return out;}
  public void sendResponseHeaders(int c,long l){code=c;}public java.net.InetSocketAddress getRemoteAddress(){return null;}public int getResponseCode(){return code;}public java.net.InetSocketAddress getLocalAddress(){return null;}public String getProtocol(){return "HTTP/1.1";}
  public Object getAttribute(String n){return null;}public void setAttribute(String n,Object v){}public void setStreams(java.io.InputStream i,java.io.OutputStream o){}public com.sun.net.httpserver.HttpPrincipal getPrincipal(){return null;}}
 static String renew(String client,String secret,String token)throws Exception{var f=new HashMap<String,String>();f.put("client_id",client);f.put("subject_token",token);if(secret!=null)f.put("client_secret",secret);
  Ask x=new Ask();m("renewal",com.sun.net.httpserver.HttpExchange.class,Map.class).invoke(null,x,f);return x.code+":"+x.out.toString(StandardCharsets.UTF_8).replaceAll(".*error\":\"([a-z_]+).*","$1");}
 static String word(String r){return r.indexOf('.')<0?r:"token";}
 static String end(String client,String token)throws Exception{Map<String,String> f=new HashMap<>();f.put("client_id",client);f.put("subject_token",token);f.put("end","1");
  Ask x=new Ask();m("jobSwitch",com.sun.net.httpserver.HttpExchange.class,Map.class).invoke(null,x,f);return x.code+":"+x.out.toString(StandardCharsets.UTF_8).replaceAll("[{}\" ]","");}
 static boolean refused(String token)throws Exception{((Map<?,?>)get("ASKED")).clear();return (Boolean)m("sessionRefused",String.class,String.class).invoke(null,token,"app");}
 static Object get(String f)throws Exception{Field x=Class.forName("Issuer").getDeclaredField(f);x.setAccessible(true);return x.get(null);}
 static final String WRITTEN="{\"recorded\":true,\"opened_by\":true}",OLD="{\"recorded\":true}";
 public static void main(String[] a)throws Exception{
  Class<?> P=Class.forName("Issuer$Persona");var make=P.getDeclaredConstructor(String.class,String.class,String.class,String.class,String.class,String.class,Map.class);make.setAccessible(true);
  Map<String,Object> ps=new LinkedHashMap<>();int i=0;var app=Map.of("gw",List.of("mobile:gateway"));
  for(String k:List.of("hospitalreviewer","hospitalreviewer5","hospitalreviewer6","jobnurse","jobdoctor","wardnurse"))ps.put(k,make.newInstance(k,k,"aaaaaaaa-aaaa-4aaa-8aaa-00000000000"+(i++),"t","f","c",app));
  ps.put("portalpatient",make.newInstance("portalpatient","p","aaaaaaaa-aaaa-4aaa-8aaa-000000000009","t","f","c",Map.of("off",List.of("offline:sync"))));
  var mc=Class.forName("Issuer$MobileClient").getDeclaredConstructor(String.class,String.class,List.class);mc.setAccessible(true);
  set("mobileClients",Map.of("app",mc.newInstance("app","r",List.of("gw","off")),"other",mc.newInstance("other","r",List.of("gw"))));
  set("personas",ps);set("issuer","https://h.test/oidc");set("clientId","web");set("clientSecret","s".repeat(48));set("staffSigninUrl","https://h.test/staff-signin");set("reviewersOnly",true);
  var pair=java.security.KeyPairGenerator.getInstance("RSA");pair.initialize(2048);var keys=pair.generateKeyPair();set("key",keys.getPrivate());set("publicKey",keys.getPublic());set("kid","k");
  String[] answer={"{\"allowed\":true,\"known\":true,\"maxHours\":12}"};List<String> asked=new ArrayList<>();
  set("sessionCheck",(UnaryOperator<String>)f->{asked.add(f);return answer[0];});
  var told=Collections.synchronizedList(new ArrayList<String>());set("openingRecord",(UnaryOperator<String>)f->{told.add(f);return WRITTEN;});
  Method first=m("firstSession",P,String.class,String.class,String.class);
  Method session=m("session",P,String.class,String.class,String.class,long.class,long.class,String.class);
  String own=(String)first.invoke(null,ps.get("hospitalreviewer"),"app",null,"password");
  String pass=sw("app",own,null);
  long left=n(pass,"exp")-Instant.now().getEpochSecond();
  System.out.println("PASS "+word(pass)+" "+c(pass,"sub").equals(c(own,"sub"))+" "+(left>1700&&left<=1800)+" "+m("sessionClaims",String.class,String.class).invoke(null,pass,"app")+" "+m("sessionClaims",String.class,String.class).invoke(null,pass,"web"));
  p[0]=pass;String nurse=use("jobnurse"),doctor=use("jobdoctor"),again=use("jobdoctor"),mine=use("hospitalreviewer");
  System.out.println("SWITCH "+c(nurse,"medicuria_persona")+" "+c(nurse,"medicuria_sign_in")+" "+c(nurse,"sid").equals(c(own,"sid"))+" "+(n(nurse,"exp")-Instant.now().getEpochSecond()<=900)+" "+(n(nurse,"auth_time")==n(own,"auth_time"))+" "+c(doctor,"medicuria_persona")+" "+c(mine,"medicuria_persona")+" "+c(mine,"medicuria_sign_in"));
  System.out.println("RECORD "+told.size()+" "+told.stream().allMatch(x->{try{return x.startsWith("opened_account=")&&!x.contains("user_ref")&&x.contains("&session_id="+c(own,"sid")+"&opened_by="+c(own,"sub")+"&opening_id=");}catch(Exception e){return false;}}));
  System.out.println("ASKED "+asked.stream().allMatch(x->{try{return x.startsWith("user_ref="+c(own,"sub")+"&session_id="+c(own,"sid"));}catch(Exception e){return false;}}));
  System.out.println("ONCE "+sw("app",pass,"jobnurse")+" "+c(again,"medicuria_persona"));pass=p[0];
  System.out.println("RENEWAL "+renew("app",null,nurse)+" "+renew("app","s".repeat(48),nurse)+" "+renew("web","s".repeat(48),nurse)+" "+renew("app",null,pass));
  String staff=(String)first.invoke(null,ps.get("jobnurse"),"app",null,"password"),six=(String)first.invoke(null,ps.get("hospitalreviewer6"),"app",null,"password"),click=(String)first.invoke(null,ps.get("hospitalreviewer"),"app",null,null),opened=(String)first.invoke(null,ps.get("hospitalreviewer"),"app",null,"reviewer");
  System.out.println("OTHERS "+sw("app",staff,null)+" "+sw("app",staff,"jobdoctor")+" "+sw("app",six,null)+" "+sw("app",click,null)+" "+sw("app",opened,null)+" "+sw("app",nurse,"jobdoctor"));
  String web=(String)first.invoke(null,ps.get("hospitalreviewer"),"web",null,"password");
  System.out.println("BAD "+sw(null,pass,"jobnurse")+" "+sw("web",web,null)+" "+sw("other",pass,"jobnurse")+" "+sw("app",web,null)+" "+sw("app",null,"jobnurse")+" "+sw("app",pass.substring(0,pass.length()-6)+"AAAAAA","jobnurse"));
  System.out.println("TARGET "+sw("app",pass,"hospitalreviewer5")+" "+sw("app",pass,"portalpatient")+" "+sw("app",pass,"nobody")+" "+sw("app",pass,"wardnurse"));
  var gate=new java.util.concurrent.CountDownLatch(1);var both=new ArrayList<java.util.concurrent.Future<String>>();String one=pass;
  try(var pool=java.util.concurrent.Executors.newFixedThreadPool(16)){for(int k=0;k<16;k++){String to=k%2==0?"jobnurse":"jobdoctor";both.add(pool.submit(()->{gate.await();return sw("app",one,to);}));}gate.countDown();}
  int opened1=0,refused=0;for(var r:both){if(r.get().indexOf(' ')>0){opened1++;pass=r.get().split(" ")[1];}else if(r.get().equals("invalid_grant"))refused++;}
  System.out.println("TOGETHER "+opened1+" "+refused);
  long old=Instant.now().getEpochSecond()-13*3600;
  System.out.println("ENDED "+sw("app",(String)session.invoke(null,ps.get("hospitalreviewer"),"app",null,"sid0",old,Long.MAX_VALUE,"password"),null));
  answer[0]="{\"allowed\":false,\"known\":true,\"maxHours\":12}";String no=sw("app",pass,"jobnurse");answer[0]=null;String away=sw("app",pass,"jobnurse");answer[0]="{\"allowed\":true,\"known\":false,\"maxHours\":12}";String unknown=sw("app",pass,"jobnurse");
  answer[0]="{\"allowed\":true,\"known\":true,\"maxHours\":12}";String fresh="jobnurse".equals(c(pass,"open"))?"jobdoctor":"jobnurse";set("openingRecord",(UnaryOperator<String>)f->null);String unwritten=sw("app",pass,fresh);set("openingRecord",(UnaryOperator<String>)f->OLD);String older=sw("app",pass,fresh);set("openingRecord",(UnaryOperator<String>)f->WRITTEN);String then=word(sw("app",pass,fresh));
  System.out.println("UNWRITTEN "+unwritten+" "+older+" "+then);
  System.out.println("ACCOUNT "+no+" "+away+" "+unknown);
  answer[0]="{\"allowed\":true,\"known\":true,\"maxHours\":12}";
  String mine2=(String)first.invoke(null,ps.get("hospitalreviewer5"),"app",null,"password"),one1=sw("app",mine2,null);
  System.out.println("FIRST "+word(one1)+" "+sw("app",mine2,null)+" "+sw("app",mine2,"jobnurse"));
  String[] open=sw("app",one1,"jobnurse").split(" ");
  UnaryOperator<String> all=(UnaryOperator<String>)get("sessionCheck");String boss=c(mine2,"sub");boolean before=refused(open[0]);
  set("sessionCheck",(UnaryOperator<String>)f->f.startsWith("user_ref="+boss)?"{\"allowed\":false,\"known\":true,\"maxHours\":12}":answer[0]);
  System.out.println("BLOCKED "+c(open[0],"opened_by").equals(boss)+" "+before+" "+refused(open[0])+" "+refused(nurse)+" "+refused(staff)+" "+(c(mine2,"opened_by")==null));set("sessionCheck",all);
  boolean running=refused(open[0]);
  System.out.println("END "+running+" "+end("app",staff)+" "+end("other",open[1])+" "+end("app","x")+" "+end("app",one1)+" "+sw("app",open[1],"jobdoctor")+" "+sw("app",mine2,null)+" "+refused(open[0])+" "+refused(mine2)+" "+refused(staff)+" "+end("app",open[1]));
  String alone=(String)first.invoke(null,ps.get("hospitalreviewer"),"app",null,"password");System.out.println("ENDOWN "+end("app",alone)+" "+sw("app",alone,null));
  String late=(String)first.invoke(null,ps.get("hospitalreviewer"),"app",null,"password"),lp=sw("app",late,null);set("openingRecord",(UnaryOperator<String>)f->{try{end("app",late);}catch(Exception e){}return WRITTEN;});
  System.out.println("MEANWHILE "+sw("app",lp,"jobnurse"));set("openingRecord",(UnaryOperator<String>)f->WRITTEN);
  var used=(Map<String,Long>)get("USED_PASSES");System.out.println("KEPT "+(used.get(c(one1,"jti"))-n(one1,"exp")));
  set("demoPersonas",false);
  System.out.println("OFF "+sw("app",own,null)+" "+sw("app",pass,"jobnurse"));
 }
}
"""


class JobSwitch(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix="medicuria-issuer-switch-")
        work = Path(cls.temp.name)
        javac = shutil.which("javac", path=str(Path(os.environ["JAVA_HOME"]) / "bin")) if os.environ.get("JAVA_HOME") else None
        javac = javac or shutil.which("javac")
        java = Path(javac).parent / ("java.exe" if os.name == "nt" else "java")
        (work / "SwitchProbe.java").write_text(PROBE, encoding="utf-8")
        subprocess.run([str(javac), "-encoding", "UTF-8", "-d", str(work), str(SOURCE), str(work / "SwitchProbe.java")], check=True, capture_output=True, text=True)
        out = subprocess.check_output([str(java), "-Xmx256m", "-cp", str(work), "SwitchProbe"], text=True, encoding="utf-8")
        cls.lines = dict(line.split(" ", 1) for line in out.strip().splitlines())

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def test_a_reviewers_own_password_gives_a_pass_that_is_no_session(self):
        self.assertEqual(self.lines["PASS"], "token true true null null", "half an hour at most; no service exchange accepts it")

    def test_the_pass_opens_a_job_and_the_reviewers_own_page_again(self):
        self.assertEqual(self.lines["SWITCH"], "jobnurse reviewer true true true jobdoctor hospitalreviewer password", "in the same sign-in, for a short time")

    def test_every_job_opened_is_written_to_the_sign_in_audit_under_the_reviewers_session(self):
        self.assertEqual(self.lines["RECORD"], "2 true")

    def test_a_pass_works_once_and_a_copied_one_opens_nothing(self):
        self.assertEqual(self.lines["ONCE"], "invalid_grant jobdoctor")

    def test_the_ordinary_renewal_makes_no_opened_job_longer(self):
        self.assertEqual(self.lines["RENEWAL"], "401:invalid_client 401:invalid_client 400:invalid_grant 401:invalid_client", "neither from the phone, nor its session through the web server")

    def test_nothing_opens_before_the_audit_has_written_it_down(self):
        self.assertEqual(self.lines["UNWRITTEN"], "temporarily_unavailable temporarily_unavailable token", "no answer, then an older sign-in service that does not name the reviewer; the pass is not lost by it")

    def test_one_sign_in_gives_one_first_pass_and_only_a_pass_opens_a_job(self):
        self.assertEqual(self.lines["FIRST"], "token invalid_grant invalid_grant")

    def test_a_block_of_the_reviewer_ends_the_open_job_at_the_next_exchange(self):
        self.assertEqual(self.lines["BLOCKED"], "true false true false false true", "names the reviewer; before; blocked; another reviewer's job; staff; the reviewer's own session names nobody")

    def test_signing_out_on_the_phone_ends_every_pass_and_the_open_job(self):
        self.assertEqual(self.lines["END"], "false 400:error:invalid_grant 400:error:invalid_grant 400:error:invalid_grant 200:ended:true invalid_grant invalid_grant true true false 200:ended:true",
                         "staff, another client and no token end nothing; a used pass ends its sign-in; staff go on; twice is no error")
        self.assertEqual(self.lines["ENDOWN"], "200:ended:true invalid_grant", "also with the reviewer's own session")

    def test_a_job_asked_for_just_before_signing_out_is_not_given(self):
        self.assertEqual(self.lines["MEANWHILE"], "invalid_grant")

    def test_a_used_pass_is_remembered_past_its_end(self):
        self.assertEqual(self.lines["KEPT"], "60")

    def test_the_reviewers_own_account_is_asked_about_each_time(self):
        self.assertEqual(self.lines["ASKED"], "true")

    def test_nobody_else_gets_a_pass(self):
        self.assertEqual(self.lines["OTHERS"], "access_denied invalid_grant access_denied access_denied access_denied invalid_grant", "staff, staff with a job, unknown reviewer, one click, opened by a reviewer, a job account itself; a job is opened by a pass only")

    def test_a_wrong_client_or_token_opens_nothing(self):
        self.assertEqual(self.lines["BAD"], "invalid_client invalid_client invalid_grant invalid_grant invalid_grant invalid_grant")

    def test_no_other_reviewer_patient_or_unknown_account_is_opened(self):
        self.assertEqual(self.lines["TARGET"], "invalid_target invalid_target invalid_target invalid_target", "the last one is an older account that may use the app")

    def test_a_pass_used_many_times_at_the_same_moment_opens_one_job(self):
        self.assertEqual(self.lines["TOGETHER"], "1 15")

    def test_an_ended_sign_in_a_blocked_account_or_no_answer_opens_nothing(self):
        self.assertEqual(self.lines["ENDED"], "access_denied")
        self.assertEqual(self.lines["ACCOUNT"], "access_denied temporarily_unavailable access_denied")

    def test_a_hospital_without_job_accounts_offers_no_change_of_job(self):
        self.assertEqual(self.lines["OFF"], "access_denied access_denied")


if __name__ == "__main__":
    unittest.main()
