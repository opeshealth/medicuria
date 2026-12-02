import com.sun.net.httpserver.*;
import javax.net.ssl.*;
import java.net.*;
import java.nio.file.*;
import java.util.*;
import java.time.*;
import java.security.*;
import java.util.concurrent.atomic.*;
import org.medicuria.nursing.*;
import org.medicuria.security.TrustedAccessContext;

public class M10RosterProjectionProbe {
 public static void main(String[] args)throws Exception {
  var env=System.getenv();var dir=Path.of("/fixtures");
  var keys=KeyStore.getInstance("PKCS12");
  try(var in=Files.newInputStream(dir.resolve("tls.p12"))){keys.load(in,"test-only".toCharArray());}
  var trust=KeyStore.getInstance("PKCS12");trust.load(null,null);trust.setCertificateEntry("fixture",keys.getCertificate("tls"));
  var t=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());t.init(trust);
  var k=KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());k.init(keys,"test-only".toCharArray());
  var ctx=SSLContext.getInstance("TLS");ctx.init(k.getKeyManagers(),t.getTrustManagers(),null);SSLContext.setDefault(ctx);
  var received=new AtomicInteger();var uri=URI.create(env.get("MEDICURIA_M10_ROSTER_ORIGIN"));
  var peer=HttpsServer.create(new InetSocketAddress("127.0.0.1",uri.getPort()<0?443:uri.getPort()),0);
  peer.setHttpsConfigurator(new HttpsConfigurator(ctx));
  var cell=UUID.fromString(env.get("MEDICURIA_CELL_ID"));var tenant=UUID.fromString(env.get("MEDICURIA_CELL_TENANT_ID"));
  var facility=UUID.fromString(args[0]);var second=UUID.fromString(args[1]);var employee=UUID.randomUUID();var shift=UUID.randomUUID();
  peer.createContext("/api/v1/hr/shift-authority",x->{try(x){
   String token=Files.readString(dir.resolve("expected"));
   if(!"GET".equals(x.getRequestMethod())||!("Bearer "+token).equals(x.getRequestHeaders().getFirst("Authorization"))){x.sendResponseHeaders(403,-1);return;}
   received.incrementAndGet();var now=Instant.now();
   var row=Map.of("actor_id",employee.toString(),"shift_id",shift.toString(),"starts_at",now.minusSeconds(60).toString(),"ends_at",now.plusSeconds(60).toString(),"approved_by",UUID.randomUUID().toString(),"approved_at",now.minusSeconds(100).toString());
   var body=NursingJson.render(Map.of("source","M24_PUBLISHED_ROSTER","carriesPermissions",false,"generatedAt",now.toString(),"validForSeconds",300,"shifts",List.of(row),"withheld",List.of())).getBytes(java.nio.charset.StandardCharsets.UTF_8);
   x.getResponseHeaders().set("Content-Type","application/json");x.sendResponseHeaders(200,body.length);x.getResponseBody().write(body);
  }});
  peer.start();try{
   var provider=M24PublishedRoster.configured(env,cell,tenant,Clock.systemUTC());
   var a=new TrustedAccessContext(tenant,facility,employee,Set.of(),Set.of());
   if(!shift.equals(provider.forActor(a).covering(employee,Instant.now()).orElseThrow().shiftId()))throw new AssertionError("unresolved current shift");
   var b=new TrustedAccessContext(tenant,second,employee,Set.of(),Set.of());
   try{provider.forActor(b).covering(employee,Instant.now());throw new AssertionError("wrong facility accepted");}
   catch(NursingDb.Refused refusal){if(!"shift_authority_unavailable".equals(refusal.code()))throw refusal;}
   if(received.get()!=1)throw new AssertionError("wrong facility reached network");
   System.out.println("actual consumer: rendered positive facility resolved through HTTPS; copied credential for another facility denied before HTTP");
  }finally{peer.stop(0);}
 }
}
