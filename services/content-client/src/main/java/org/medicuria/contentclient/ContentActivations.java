package org.medicuria.contentclient;

import java.net.URI;
import java.net.http.*;
import java.time.*;
import java.util.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Reads what M30 has activated for a facility and pins it to one decision. A pin records which content version a decision
 * used and carries no content itself. Each call asks M30 afresh, so a later activation affects later decisions only and
 * an earlier decision keeps the version it recorded. No answer from M30 means no pin, and the caller must refuse.
 */
public final class ContentActivations {
 public enum SubjectType{RULE_PACKAGE,FORMULARY,CODE_SYSTEM}
 public record Subject(SubjectType type,String key){
  public Subject{Objects.requireNonNull(type);if(key==null||key.isBlank())throw new IllegalArgumentException("content_subject_required");}
 }
 /** Stored with the decision it informed. */
 public record Pin(UUID activationId,SubjectType type,String key,UUID subjectId,long version,Instant pinnedAt){
  public String reference(){return type+":"+key+"@"+activationId+"#"+version;}
 }
 public static final class Refused extends RuntimeException{
  private final String code;
  public Refused(String code){super(code,null,false,false);this.code=code;}
  public String code(){return code;}
 }
 @FunctionalInterface public interface Tokens{String token(UUID cell,UUID facility)throws Exception;}

 private static final JsonMapper JSON=JsonMapper.builder().build();
 private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).followRedirects(HttpClient.Redirect.NEVER).build();
 private final URI active;private final Tokens tokens;private final Clock clock;

 public ContentActivations(String baseUrl,Tokens tokens,Clock clock){
  if(baseUrl==null||!baseUrl.matches("https?://.+")||tokens==null)throw new Refused("content_not_configured");
  this.active=URI.create(baseUrl.replaceAll("/+$","")+"/api/v1/content/activations/active");this.tokens=tokens;this.clock=Objects.requireNonNull(clock);
 }

 /** Pins every subject from one M30 response, so a decision never mixes two points in time. All subjects resolve or none do. */
 public Map<Subject,Pin> pinForDecision(UUID cell,UUID facility,Set<Subject> subjects){
  if(subjects==null||subjects.isEmpty())throw new IllegalArgumentException("content_subject_required");
  JsonNode items=fetch(cell,facility);
  Instant now=clock.instant();
  Map<Subject,Pin> out=new LinkedHashMap<>();
  for(Subject s:subjects){
   Pin found=null;
   for(JsonNode n:items){
    if(!s.type().name().equals(text(n,"subjectType"))||!s.key().equals(text(n,"subjectKey")))continue;
    if(!"ACTIVE".equals(text(n,"status"))||found!=null)throw new Refused("content_unavailable");
    found=pin(n,s,now);
   }
   if(found==null)throw new Refused("no_active_content");
   out.put(s,found);
  }
  return Collections.unmodifiableMap(out);
 }
 private static String text(JsonNode n,String f){JsonNode v=n.get(f);return v==null||v.isNull()?null:v.asString();}
 private static Pin pin(JsonNode n,Subject s,Instant now){
  try{
   long version=n.get("version").asLong();
   if(version<1)throw new Refused("content_unavailable");
   return new Pin(UUID.fromString(text(n,"id")),s.type(),s.key(),UUID.fromString(text(n,"subjectId")),version,now);
  }catch(NullPointerException|IllegalArgumentException x){throw new Refused("content_unavailable");}
 }
 private JsonNode fetch(UUID cell,UUID facility){
  HttpResponse<String> r;
  try{
   r=http.send(HttpRequest.newBuilder(active).timeout(Duration.ofSeconds(3)).header("Authorization","Bearer "+tokens.token(cell,facility)).GET().build(),HttpResponse.BodyHandlers.ofString());
  }catch(InterruptedException x){Thread.currentThread().interrupt();throw new Refused("content_unavailable");}
  catch(Exception x){throw new Refused("content_unavailable");}
  if(r.statusCode()!=200)throw new Refused("content_unavailable");
  JsonNode items;
  try{items=JSON.readTree(r.body()).get("items");}catch(RuntimeException x){throw new Refused("content_unavailable");}
  if(items==null||!items.isArray())throw new Refused("content_unavailable");
  return items;
 }
}
