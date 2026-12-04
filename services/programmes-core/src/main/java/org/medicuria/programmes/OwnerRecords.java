package org.medicuria.programmes;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.Duration;
import java.util.*;
import org.springframework.stereotype.Component;
import org.medicuria.programmes.Domain.*;

/**
 * Whether a record that a programme page links to exists in its owner module, asked through the owner's existing read API. Only FOUND lets a link
 * through: a missing record is refused, and an owner that is not configured, not reachable or answers anything else fails closed. Never called inside
 * a database transaction.
 */
@FunctionalInterface
public interface OwnerRecords {
 enum Answer{FOUND,ABSENT,UNAVAILABLE}
 Answer check(Actor a,String kind,String ref,UUID patient);

 /** Read API of each owner, by record kind. {ref} is the linked reference, {patient} the local patient. */
 Map<String,String[]> READS=Map.ofEntries(
  Map.entry("TRIAGE",new String[]{"M03","/api/v1/triage/patients/{patient}/cases/{ref}"}),
  Map.entry("DIAGNOSIS",new String[]{"M05","/api/v1/clinical/encounters/{ref}/diagnoses"}),
  Map.entry("LAB_ORDER",new String[]{"M11","/api/v1/clinical/lab/orders/{ref}"}),
  Map.entry("PRESCRIPTION",new String[]{"M08","/api/v1/medication/orders/{ref}"}),
  Map.entry("ADMINISTRATION",new String[]{"M09","/api/v1/clinical/medication-administrations/{ref}"}),
  Map.entry("DISPENSE",new String[]{"M13","/api/v1/pharmacy/dispenses/{ref}"}),
  Map.entry("ADMISSION",new String[]{"M04","/api/v1/clinical/patients/{patient}/encounters/{ref}/summary"}),
  Map.entry("DISCHARGE",new String[]{"M04","/api/v1/clinical/patients/{patient}/encounters/{ref}/summary"}),
  Map.entry("REFERRAL",new String[]{"M16","/api/v1/referrals/{ref}"}),
  Map.entry("ANC_EPISODE",new String[]{"M17","/api/v1/specialty/episodes/{ref}"}),
  Map.entry("M19_INVOICE",new String[]{"M19","/api/v1/operations/M19/billing/invoices/{ref}"}),
  Map.entry("M19_PAYMENT",new String[]{"M19","/api/v1/operations/M19/billing/payments/{ref}"}),
  Map.entry("M20_CLAIM",new String[]{"M20","/api/v1/insurance/claims/{ref}"}));

 static void require(OwnerRecords owners,Actor a,String kind,String ref,UUID patient){
  switch(owners.check(a,kind,ref,patient)){
   case FOUND->{}
   case ABSENT->throw new Violation("owner_record_not_found",List.of(kind));
   default->throw new Violation("owner_unavailable",List.of(kind));
  }
 }

 /**
  * HTTPS reads with a facility service token mounted per owner as {@code <token dir>/<facility>.<module>.jwt}. Settings: MEDICURIA_PROGRAMMES_OWNER_TOKEN_DIR
  * and MEDICURIA_PROGRAMMES_OWNER_<MODULE>_ORIGIN (for example ..._M11_ORIGIN). No redirect is followed; 200 is FOUND, 404 is ABSENT, anything else UNAVAILABLE.
  */
 @Component
 final class Https implements OwnerRecords {
  private static final Duration TIMEOUT=Duration.ofSeconds(2);
  private final Map<String,String> env;private final HttpClient http;
  public Https(){this(System.getenv(),HttpClient.newBuilder().connectTimeout(TIMEOUT).followRedirects(HttpClient.Redirect.NEVER).build());}
  Https(Map<String,String> env,HttpClient http){this.env=Map.copyOf(env);this.http=http;}
  static String enc(String v){return URLEncoder.encode(v,StandardCharsets.UTF_8);}
  @Override public Answer check(Actor a,String kind,String ref,UUID patient){
   String[] read=READS.get(kind);
   if(read==null||ref==null)return Answer.UNAVAILABLE;
   if(read[1].contains("{patient}")&&patient==null)return Answer.UNAVAILABLE;
   String origin=env.get("MEDICURIA_PROGRAMMES_OWNER_"+read[0]+"_ORIGIN"),dir=env.get("MEDICURIA_PROGRAMMES_OWNER_TOKEN_DIR");
   if(origin==null||dir==null||!origin.startsWith("https://"))return Answer.UNAVAILABLE;
   try{
    Path file=Path.of(dir).resolve(a.facility()+"."+read[0]+".jwt");
    String token=Files.readString(file,StandardCharsets.US_ASCII).strip();
    if(token.isEmpty()||token.length()>8192||!token.matches("[A-Za-z0-9._-]+"))return Answer.UNAVAILABLE;
    String path=read[1].replace("{ref}",enc(ref)).replace("{patient}",patient==null?"":patient.toString());
    var request=HttpRequest.newBuilder(URI.create(origin.replaceAll("/+$","")+path)).timeout(TIMEOUT).header("Authorization","Bearer "+token)
     .header("Accept","application/json").GET().build();
    int status=http.send(request,HttpResponse.BodyHandlers.discarding()).statusCode();
    return status==200?Answer.FOUND:status==404?Answer.ABSENT:Answer.UNAVAILABLE;
   }catch(IOException|IllegalArgumentException|SecurityException e){return Answer.UNAVAILABLE;}
   catch(InterruptedException e){Thread.currentThread().interrupt();return Answer.UNAVAILABLE;}
  }
 }
}
