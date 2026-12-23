package org.medicuria.medication;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.util.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Reads the independently reviewed, currently ACTIVE M30 medication content of the caller's facility. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * Nothing is cached between decisions and nothing is defaulted: an outage, an unreviewed or withdrawn version, a lapsed approval or a hash that does not match refuses. M30's own expiry sweep is not relied on.
 * New orders use the active version only. An existing order stays on the version it was written against ({@link Session#pinned}).
 * Conventions on top of the M30 schema: a formulary entry states HIGH_ALERT or NOT_HIGH_ALERT in its restrictions, and the rule package lists the codes prescribing may use in codeRefs, each with a kind.
 */
public final class M30Content {
 public static final Set<String> PERMISSIONS=Set.of("m30:activation_read","m30:formulary_read","m30:package_read","m30:terminology_read");
 public static final String PREFIX="MEDICURIA_M08_CONTENT_";
 private static final String API="/api/v1/content/";
 private final ServiceReader reader;private final String packageKey;private final Clock clock;
 public M30Content(ServiceReader reader,String packageKey,Clock clock){
  if(packageKey==null||!packageKey.matches("[A-Za-z0-9._-]{1,64}"))throw new IllegalArgumentException("package key");
  this.reader=Objects.requireNonNull(reader);this.packageKey=packageKey;this.clock=Objects.requireNonNull(clock);
 }
 /** Empty when no setting is present, or when any is invalid: the composition then keeps the refusing adapters. */
 public static Optional<M30Content> configured(Map<String,String> env,UUID cell,UUID tenant,Clock clock){
  if(env.keySet().stream().noneMatch(k->k.startsWith(PREFIX)))return Optional.empty();
  try{return Optional.of(configured(env,PREFIX,PERMISSIONS,cell,tenant,clock));}
  catch(IllegalArgumentException e){
   System.getLogger(M30Content.class.getName()).log(System.Logger.Level.WARNING,"M08 content configuration invalid; prescribing and administration content stay unavailable");
   return Optional.empty();
  }
 }
 /** The same reader for another module's settings, service identity and rule package. Any missing or malformed setting throws. */
 public static M30Content configured(Map<String,String> env,String prefix,Set<String> permissions,UUID cell,UUID tenant,Clock clock){
  return new M30Content(new ServiceReader.Https(env,prefix,permissions,cell,tenant,clock),ServiceReader.Https.required(env,prefix+"PACKAGE_KEY"),clock);
 }
 public String packageKey(){return packageKey;}

 /** controlled: the formulary marks the entry with the restriction CONTROLLED. */
 public record Entry(UUID id,String productCode,String route,String display,boolean highAlert,boolean controlled,ContentPin pin){
  public Entry(UUID id,String productCode,String route,String display,boolean highAlert,ContentPin pin){this(id,productCode,route,display,highAlert,false,pin);}
 }
 /** Exactly one of entry and stop is present. */
 public record Pinned(Entry entry,String stop){}
 public static final String RECALL="FORMULARY_RECALL",RESTRICTION="FORMULARY_SERIOUS_RESTRICTION";
 /** The marker a formulary editor puts in the restrictions of a new version when existing orders must be looked at again. The version goes through the same independent approval as any other. */
 public static final String REASSESS="REASSESS_EXISTING_ORDERS";
 public record Rules(Map<String,Object> definition,ContentPin pin){}
 public Session open(TrustedAccessContext a){
  try{return new Session(a,ContentJson.objects(ContentJson.object(reader.get(a,API+"activations/active").orElseThrow()).get("items")));}
  catch(RuntimeException e){throw new SafetyRefused("formulary_unavailable");}
 }
 private static String sha(String s){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 private static UUID id(Object v){return UUID.fromString((String)v);}
 private static int version(Object v){return ((BigDecimal)v).intValueExact();}
 private static ContentPin pin(String type,String key,UUID subject,int version,Map<String,Object> activation,String hash){
  return new ContentPin(type,key,subject,version,id(activation.get("id")),activation.get("previousId")==null?null:id(activation.get("previousId")),hash);
 }

 /** One decision's view of M30. The activation list is read first, so content ended after that read shows a status that is no longer APPROVED. */
 public final class Session {
  private final TrustedAccessContext a;private final List<Map<String,Object>> active;
  private Session(TrustedAccessContext a,List<Map<String,Object>> active){this.a=a;this.active=active;}

  private Optional<Map<String,Object>> activation(String type,String key){
   var found=active.stream().filter(x->type.equals(x.get("subjectType"))&&key.equals(x.get("subjectKey"))&&"ACTIVE".equals(x.get("status"))).toList();
   if(found.size()>1)throw new IllegalStateException("two active versions");
   return found.stream().findFirst();
  }
  private Entry read(Map<String,Object> e,UUID entryId,long versionNo,Map<String,Object> act){
   var concept=ContentJson.object(reader.get(a,API+"code-system-versions/"+id(e.get("productVersionId"))+"/concepts/"+e.get("productCode")).orElseThrow());
   if(!"ACTIVE".equals(concept.get("status")))return null;
   List<?> restrictions=(List<?>)e.get("restrictions");
   boolean high=restrictions.contains("HIGH_ALERT");
   if(high==restrictions.contains("NOT_HIGH_ALERT"))return null;   // not stated, or contradictory: never assume a medicine is not high-alert
   return new Entry(entryId,(String)e.get("productCode"),(String)e.get("route"),concept.get("displayEn")+" "+e.get("formulation"),high,restrictions.contains("CONTROLLED"),pin(ContentPin.FORMULARY,(String)e.get("entryKey"),entryId,(int)versionNo,act,null));
  }
  private static boolean exactAndIndependent(Map<String,Object> e,UUID entryId,long versionNo){
   return entryId.toString().equals(e.get("id"))&&version(e.get("versionNo"))==versionNo&&e.get("approverId")!=null&&!e.get("approverId").equals(e.get("authorId"));
  }
  /** Every activation of one formulary key, newest first. More than this bound is not a history that can be judged here, so it refuses. */
  private List<Map<String,Object>> history(String key){
   List<Map<String,Object>> out=new ArrayList<>();
   for(int page=0;page<10;page++){
    var answer=ContentJson.object(reader.get(a,API+"activations?subjectKey="+key+"&page="+page+"&size=100").orElseThrow());
    for(var x:ContentJson.objects(answer.get("items")))if("FORMULARY".equals(x.get("subjectType"))&&key.equals(x.get("subjectKey")))out.add(x);
    if((page+1)*100L>=((BigDecimal)answer.get("total")).longValueExact())return out;
   }
   throw new IllegalStateException("activation history too long");
  }
  /**
   * The version an EXISTING order is pinned to. A routine newer version changes nothing for that order. It stops when the version was recalled (withdrawn, rolled back, retired, its product ended, or no version of
   * the entry in force any more), or when a later activated version carries {@link #REASSESS}. A failure to answer refuses; it is never read as "not recalled".
   */
  public Pinned pinned(UUID entryId,long versionNo){
   try{
    var found=reader.get(a,API+"formulary/"+entryId);
    if(found.isEmpty())return new Pinned(null,RECALL);
    var e=ContentJson.object(found.get());String key=(String)e.get("entryKey");
    if(!key.matches("[A-Za-z0-9._-]{1,64}"))throw new IllegalStateException("entry key");
    if(!exactAndIndependent(e,entryId,versionNo)||!Set.of("APPROVED","SUPERSEDED").contains(String.valueOf(e.get("status"))))return new Pinned(null,RECALL);
    var all=history(key);
    int own=-1;
    for(int i=0;i<all.size()&&own<0;i++)if(entryId.toString().equals(all.get(i).get("subjectId")))own=i;
    if(own<0||!Set.of("ACTIVE","SUPERSEDED").contains(String.valueOf(all.get(own).get("status")))||all.stream().noneMatch(x->"ACTIVE".equals(x.get("status"))))return new Pinned(null,RECALL);
    Set<Object> later=new LinkedHashSet<>();
    for(var x:all.subList(0,own))if(Set.of("ACTIVE","SUPERSEDED").contains(String.valueOf(x.get("status"))))later.add(x.get("subjectId"));
    for(Object subject:later){
     var newer=ContentJson.object(reader.get(a,API+"formulary/"+id(subject)).orElseThrow());
     if(version(newer.get("versionNo"))>versionNo&&((List<?>)newer.get("restrictions")).contains(REASSESS))return new Pinned(null,RESTRICTION);
    }
    Entry entry=read(e,entryId,versionNo,all.get(own));
    return entry==null?new Pinned(null,RECALL):new Pinned(entry,null);
   }catch(RuntimeException x){throw new SafetyRefused("formulary_unavailable");}
  }
  /** Empty: M30 answered, and this exact version is not the approved, activated one with an active product. A failure to answer refuses. */
  public Optional<Entry> entry(UUID entryId,long versionNo){
   try{
    var found=reader.get(a,API+"formulary/"+entryId);
    if(found.isEmpty())return Optional.empty();
    var e=ContentJson.object(found.get());String key=(String)e.get("entryKey");
    if(!exactAndIndependent(e,entryId,versionNo)||!"APPROVED".equals(e.get("status")))return Optional.empty();
    var act=activation("FORMULARY",key).filter(x->entryId.toString().equals(x.get("subjectId")));
    if(act.isEmpty())return Optional.empty();
    return Optional.ofNullable(read(e,entryId,versionNo,act.get()));
   }catch(RuntimeException x){throw new SafetyRefused("formulary_unavailable");}
  }
  /** Empty: no version of the configured package is both active and currently approved by an independent CLINICAL and an independent POLICY reviewer. */
  public Optional<Rules> rules(){
   try{
    var act=activation("RULE_PACKAGE",packageKey);
    if(act.isEmpty())return Optional.empty();
    UUID subject=id(act.get().get("subjectId"));Instant now=clock.instant();
    var p=ContentJson.object(reader.get(a,API+"packages/"+subject).orElseThrow());
    String hash=(String)p.get("definitionHash");Object author=p.get("authorId");
    if(!subject.toString().equals(p.get("id"))||!packageKey.equals(p.get("packageKey"))||!"APPROVED".equals(p.get("status"))||!hash.equals(p.get("validatedHash"))||author==null
       ||Instant.parse((String)p.get("effectiveFrom")).isAfter(now)||(p.get("effectiveTo")!=null&&!Instant.parse((String)p.get("effectiveTo")).isAfter(now)))return Optional.empty();
    Map<String,Object> reviewers=new HashMap<>();
    for(var ap:ContentJson.objects(p.get("approvals")))
     if("APPROVE".equals(ap.get("decision"))&&ap.get("revokedAt")==null&&Instant.parse((String)ap.get("expiresAt")).isAfter(now)&&!author.equals(ap.get("reviewerId")))reviewers.put((String)ap.get("role"),ap.get("reviewerId"));
    if(!reviewers.keySet().containsAll(Set.of("CLINICAL","POLICY"))||reviewers.get("CLINICAL").equals(reviewers.get("POLICY")))return Optional.empty();
    var definition=ContentJson.object(p.get("definition"));
    if(!sha(ContentJson.canonical(definition)).equals(hash))throw new IllegalStateException("definition hash");
    return Optional.of(new Rules(definition,pin(ContentPin.RULE_PACKAGE,packageKey,subject,version(p.get("versionNo")),act.get(),hash)));
   }catch(RuntimeException x){throw new SafetyRefused("formulary_unavailable");}
  }
 }
}
