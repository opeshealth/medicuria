package org.medicuria.medication;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.Clock;
import java.util.*;
import java.util.concurrent.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.http.BearerAdmission;
import org.medicuria.production.PinnedJwksVerifier;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedSessionAdmission;
import static org.medicuria.medication.MedicationPgSupport.*;
import static org.medicuria.safety.SafetyPgFixture.*;

/**
 * TEST-ONLY, in src/it and never shipped: the REAL clinical-core M08 HTTP adapter and services on PostgreSQL, started as its own process so pharmacy-core can be exercised against it over HTTP
 * (ReleaseAuthorityRealM08PgIntegrationTest). The bearer is verified by the production PinnedJwksVerifier. Governed configuration and drug references are the labelled synthetic ones of MedicationPgSupport.
 * Arguments: jwksFile kid thumbprint issuer audience. Prints one READY line with the API and control ports. The control port sets up synthetic fixtures only.
 */
public final class M08ReleaseHarness {
 private M08ReleaseHarness(){}
 private static final Set<UUID> READ_ONLY=ConcurrentHashMap.newKeySet();
 public static void main(String[] args)throws Exception{
  if(args.length!=5||!"1".equals(System.getenv("MEDICURIA_CC_PG_TEST")))throw new IllegalStateException("harness_not_configured");
  Path jwks=Path.of(args[0]);String kid=args[1],thumbprint=args[2],issuer=args[3],audience=args[4];
  Clock clock=Clock.systemUTC();
  var verifier=new PinnedJwksVerifier(issuer,audience,URI.create("https://issuer.synthetic.test/jwks"),Map.of(kid,thumbprint),u->Files.readAllBytes(jwks),clock,java.time.Duration.ofSeconds(300));
  verifier.refresh();
  var session=new TrustedSessionAdmission(verifier,id->Optional.of(new TrustedSessionAdmission.Privileges(READ_ONLY.contains(id.actor())?Set.of("medication:read"):union(CAPS,RELEASE_CAPS),Set.of(),true,true)),issuer,audience);
  Map<String,String> env=new ConcurrentHashMap<>(Map.of("MEDICURIA_M08_ENABLED","true","MEDICURIA_M08_AUTHORIZATION_REF",AUTH));
  var gate=new ModuleGate("M08",env::get);
  var shared=new MedicationPgSupport();
  MedicationHttpHandler.Services services=new MedicationHttpHandler.Services(){
   @Override public MedicationJdbc orders(BedOccupancyJdbc.Connections c){return new MedicationJdbc(c,gate,drugs(shared),shared.evaluator);}
   @Override public MedicationRelease release(BedOccupancyJdbc.Connections c){return new MedicationRelease(c,gate);}
   @Override public MedicationDoses doses(BedOccupancyJdbc.Connections c){return new MedicationDoses(c,gate);}
  };
  var api=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  api.createContext("/",new MedicationHttpHandler(new BearerAdmission(session),a->shared.fx.scoped(a),services,gate,clock));
  api.setExecutor(Executors.newFixedThreadPool(8));
  api.start();
  Map<UUID,MedicationPgSupport> tenants=new ConcurrentHashMap<>();
  var control=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  control.createContext("/tenant",x->answer(x,()->{
   var s=new MedicationPgSupport();
   s.configured();
   s.activate(MedicationConfig.RELEASE_POLICY,policy(Long.parseLong(query(x).get("ttl"))));
   tenants.put(s.fx.tenant,s);
   return Map.of("tenant",s.fx.tenant.toString(),"facility",s.fx.fac.toString(),"facility2",s.fx.fac2.toString());
  }));
  control.createContext("/order",x->answer(x,()->{
   var s=tenants.get(UUID.fromString(query(x).get("tenant")));
   var a=s.prescriber();UUID p=s.fx.patient();s.assessAllergy(a,p);var o=s.authorized(a,p);
   return Map.of("order",o.order().toString(),"version",(long)o.version(),"patient",p.toString());
  }));
  control.createContext("/read-only",x->answer(x,()->{READ_ONLY.add(UUID.fromString(query(x).get("actor")));return Map.of("ok",true);}));
  control.createContext("/gate",x->answer(x,()->{
   if("1".equals(query(x).get("on")))env.put("MEDICURIA_M08_ENABLED","true");else env.remove("MEDICURIA_M08_ENABLED");
   return Map.of("ok",true);
  }));
  control.start();
  System.out.println("READY "+api.getAddress().getPort()+" "+control.getAddress().getPort());
  System.out.flush();
  new CountDownLatch(1).await();
 }
 private interface Step{Map<String,?> run()throws Exception;}
 private static void answer(HttpExchange x,Step step)throws IOException{
  byte[] out;int status=200;
  try{out=SafetyJson.render(new LinkedHashMap<String,Object>(step.run())).getBytes(StandardCharsets.UTF_8);}
  catch(Exception e){status=500;out=e.toString().getBytes(StandardCharsets.UTF_8);}
  x.sendResponseHeaders(status,out.length);
  try(var os=x.getResponseBody()){os.write(out);}
 }
 private static Map<String,String> query(HttpExchange x){
  Map<String,String> m=new HashMap<>();
  String raw=x.getRequestURI().getRawQuery();
  if(raw!=null)for(String kv:raw.split("&")){int i=kv.indexOf('=');m.put(kv.substring(0,i),kv.substring(i+1));}
  return m;
 }
}
