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
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;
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

 /** Refused both when the owner does not have the record and when it cannot answer, with a different code for each. */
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
  * The same transport serves {@link OwnerReads}: only a 200 answer with a JSON body within the size limit is returned.
  */
 @Component
 final class Https implements OwnerRecords,OwnerReads {
  private static final Duration TIMEOUT=Duration.ofSeconds(2);
  private static final java.util.regex.Pattern UUID_REF=java.util.regex.Pattern.compile("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}");
  static final int MAX_BODY=4*1024*1024;
  private static final JsonMapper JSON=JsonMapper.builder().build();
  private final Map<String,String> env;private final HttpClient http;
  public Https(){this(System.getenv(),HttpClient.newBuilder().connectTimeout(TIMEOUT).followRedirects(HttpClient.Redirect.NEVER).build());}
  Https(Map<String,String> env,HttpClient http){this.env=Map.copyOf(env);this.http=http;}
  static String enc(String v){return URLEncoder.encode(v,StandardCharsets.UTF_8);}
  private record Answered(int status,byte[] body){}
  /** One GET to the owner, or null when the owner is not configured for this facility. The body is read only up to the limit. */
  private Answered get(Actor a,String module,String path,boolean body)throws IOException,InterruptedException{
   String origin=env.get("MEDICURIA_PROGRAMMES_OWNER_"+module+"_ORIGIN"),dir=env.get("MEDICURIA_PROGRAMMES_OWNER_TOKEN_DIR");
   if(origin==null||dir==null||!origin.startsWith("https://"))return null;
   Path file=Path.of(dir).resolve(a.facility()+"."+module+".jwt");
   String token=Files.readString(file,StandardCharsets.US_ASCII).strip();
   if(token.isEmpty()||token.length()>8192||!token.matches("[A-Za-z0-9._-]+"))return null;
   var request=HttpRequest.newBuilder(URI.create(origin.replaceAll("/+$","")+path)).timeout(TIMEOUT).header("Authorization","Bearer "+token)
    .header("Accept","application/json").GET().build();
   if(!body)return new Answered(http.send(request,HttpResponse.BodyHandlers.discarding()).statusCode(),null);
   var r=http.send(request,HttpResponse.BodyHandlers.ofInputStream());
   try(var in=r.body()){
    byte[] b=in.readNBytes(MAX_BODY+1);
    return new Answered(r.statusCode(),b.length>MAX_BODY?null:b);
   }
  }
  @Override public Answer check(Actor a,String kind,String ref,UUID patient){
   String[] read=READS.get(kind);
   if(read==null||ref==null)return Answer.UNAVAILABLE;
   if(read[1].contains("{patient}")&&patient==null)return Answer.UNAVAILABLE;
   // The insurance module numbers its claims with a UUID and answers 400 to anything else: such a claim does not exist, it is not an outage to retry.
   if("M20_CLAIM".equals(kind)&&!UUID_REF.matcher(ref).matches())return Answer.ABSENT;
   try{
    var r=get(a,read[0],read[1].replace("{ref}",enc(ref)).replace("{patient}",patient==null?"":patient.toString()),false);
    if(r==null)return Answer.UNAVAILABLE;
    return r.status()==200?Answer.FOUND:r.status()==404?Answer.ABSENT:Answer.UNAVAILABLE;
   }catch(IOException|IllegalArgumentException|SecurityException e){return Answer.UNAVAILABLE;}
   catch(InterruptedException e){Thread.currentThread().interrupt();return Answer.UNAVAILABLE;}
  }
  @Override public Optional<Object> read(Actor a,String module,String path){
   if(module==null||!module.matches("M[0-9]{2}")||path==null||!path.startsWith("/api/v1/")||path.contains("..")||path.contains("//"))return Optional.empty();
   try{
    var r=get(a,module,path,true);
    if(r==null||r.status()!=200||r.body()==null||r.body().length==0)return Optional.empty();
    return Optional.ofNullable(JSON.readValue(r.body(),Object.class));
   }catch(IOException|IllegalArgumentException|SecurityException|JacksonException e){return Optional.empty();}
   catch(InterruptedException e){Thread.currentThread().interrupt();return Optional.empty();}
  }
 }
}
