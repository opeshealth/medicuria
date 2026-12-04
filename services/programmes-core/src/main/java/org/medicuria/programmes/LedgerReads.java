package org.medicuria.programmes;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.Duration;
import java.util.*;
import org.springframework.stereotype.Component;
import org.medicuria.programmes.Domain.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The M19 ledger as its existing read API returns it (FIN-F-P13): the trial balance by account and the facility's currencies. Nothing is posted to M19.
 * An M19 that is not configured, not reachable or answers anything but 200 with the expected shape gives null, and the caller refuses (fail closed).
 * Never called inside a database transaction.
 */
public interface LedgerReads {
 /** One trial-balance row of M19 GET /api/v1/operations/M19/billing/ledger/trial-balance. Amounts are minor units, cumulative to the time of the read. */
 record Account(String accountCode,String accountType,long debitMinor,long creditMinor){}
 record Ledger(List<Account> accounts,List<String> activeCurrencies){}
 Ledger read(Actor a);

 /** HTTPS read with the facility service token of M19, configured like {@link OwnerRecords.Https}: MEDICURIA_PROGRAMMES_OWNER_M19_ORIGIN and the token directory. */
 @Component
 final class Https implements LedgerReads {
  private static final Duration TIMEOUT=Duration.ofSeconds(5);
  private static final JsonMapper JSON=JsonMapper.builder().build();
  private final Map<String,String> env;private final HttpClient http;
  public Https(){this(System.getenv(),HttpClient.newBuilder().connectTimeout(TIMEOUT).followRedirects(HttpClient.Redirect.NEVER).build());}
  Https(Map<String,String> env,HttpClient http){this.env=Map.copyOf(env);this.http=http;}
  @Override public Ledger read(Actor a){
   String origin=env.get("MEDICURIA_PROGRAMMES_OWNER_M19_ORIGIN"),dir=env.get("MEDICURIA_PROGRAMMES_OWNER_TOKEN_DIR");
   if(origin==null||dir==null||!origin.startsWith("https://"))return null;
   try{
    String token=Files.readString(Path.of(dir).resolve(a.facility()+".M19.jwt"),StandardCharsets.US_ASCII).strip();
    if(token.isEmpty()||token.length()>8192||!token.matches("[A-Za-z0-9._-]+"))return null;
    String base=origin.replaceAll("/+$","")+"/api/v1/operations/M19/billing";
    JsonNode balance=get(base+"/ledger/trial-balance",token),currencies=get(base+"/config/currencies",token);
    if(balance==null||currencies==null||!balance.isArray()||!currencies.isArray())return null;
    return parse(balance,currencies);
   }catch(IOException|IllegalArgumentException|SecurityException e){return null;}
   catch(InterruptedException e){Thread.currentThread().interrupt();return null;}
  }
  private JsonNode get(String url,String token)throws IOException,InterruptedException{
   var r=http.send(HttpRequest.newBuilder(URI.create(url)).timeout(TIMEOUT).header("Authorization","Bearer "+token).header("Accept","application/json").GET().build(),
    HttpResponse.BodyHandlers.ofString());
   return r.statusCode()==200?JSON.readTree(r.body()):null;
  }
  /** Rows that do not have the documented shape make the whole read unusable: a partial ledger is never reported as complete. */
  static Ledger parse(JsonNode balance,JsonNode currencies){
   var accounts=new ArrayList<Account>();
   for(JsonNode n:balance){
    if(!n.path("accountCode").isString()||!n.path("accountType").isString()||!n.path("debitMinor").isIntegralNumber()||!n.path("creditMinor").isIntegralNumber())return null;
    accounts.add(new Account(n.get("accountCode").asString(),n.get("accountType").asString(),n.get("debitMinor").asLong(),n.get("creditMinor").asLong()));
   }
   var active=new ArrayList<String>();
   for(JsonNode n:currencies)if("ACTIVE".equals(n.path("status").asString(""))&&n.path("code").isString())active.add(n.get("code").asString().strip());
   return new Ledger(List.copyOf(accounts),List.copyOf(active));
  }
 }
}
