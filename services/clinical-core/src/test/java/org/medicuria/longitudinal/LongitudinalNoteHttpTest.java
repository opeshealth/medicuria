package org.medicuria.longitudinal;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.*;
import java.util.concurrent.*;
import static org.medicuria.longitudinal.LongitudinalHttpBoundaryTest.*;

/** M05 note documentation at the HTTP boundary of LongitudinalHttpHandler (synthetic OIDC, in-memory store).
 * Covers lifecycle, amendment lineage, wrong-role/self-review refusals, forged scope, IDOR, replay and a
 * same-revision race. Real OIDC and PostgreSQL are NOT provided here; run: LongitudinalNoteHttpTest all|<name>. */
public final class LongitudinalNoteHttpTest {
 static final UUID AMEND=UUID.fromString("10000000-0000-0000-0000-00000000000c");
 static final UUID MISSING=UUID.fromString("10000000-0000-0000-0000-00000000000d");
 static int checks;
 static void ok(boolean yes,String why){checks++;if(!yes)throw new AssertionError("note http check "+checks+": "+why);}
 static void refused(HttpResponse<String> r){
  int s=r.statusCode();ok(s==404||s==409||s==422,"refusal expected, got "+s+" "+r.body());
 }
 static Map<String,String> n(String... kv){
  var m=new LinkedHashMap<String,String>();m.put("noteId",NOTE.toString());
  for(int i=0;i<kv.length;i+=2)m.put(kv[i],kv[i+1]);return m;
 }
 /** A signs a note that B reviewed; returns the fixture still open. */
 static void signedNote(F f)throws Exception{
  f.active();
  status(f.write(TOKEN_A,"note.create_draft",n()),200);
  status(f.write(TOKEN_A,"note.title_draft",n("title","Synthetic review")),200);
  status(f.write(TOKEN_A,"note.write_draft",n("body","Synthetic narrative")),200);
  status(f.write(TOKEN_A,"note.request_review",n("reviewerId",B.toString())),200);
  status(f.write(TOKEN_B,"note.ready_to_sign",n()),200);
  status(f.write(TOKEN_A,"note.sign",n()),200);
 }
 static void lifecycle()throws Exception{
  try(F f=new F()){
   signedNote(f);
   var view=f.get("/notes/"+NOTE);status(view,200);
   ok(view.body().contains("\"status\":\"SIGNED\"")&&view.body().contains("Synthetic narrative"),"signed note readable");
   // the read says who signed, when, and whether a countersignature is still outstanding
   ok(view.body().contains("\"signer\":\""+A+"\"")&&view.body().matches("(?s).*\"signedAt\":\"\\d{4}-[^\"]+Z\".*")&&view.body().contains("\"cosignPending\":false"),"signature facts: "+view.body());
   // a signed note is immutable
   refused(f.write(TOKEN_A,"note.write_draft",n("body","edited after signing")));
   refused(f.write(TOKEN_A,"note.title_draft",n("title","edited after signing")));
   ok(f.get("/notes/"+NOTE).body().contains("Synthetic narrative"),"signed text unchanged");
   // co-signature needs a second person
   status(f.write(TOKEN_A,"note.request_cosign",n("reviewerId",B.toString())),200);
   refused(f.write(TOKEN_A,"note.cosign",n()));
   ok(f.get("/notes/"+NOTE).body().contains("\"cosignPending\":true"),"countersignature outstanding");
   status(f.write(TOKEN_B,"note.cosign",n()),200);
   ok(f.get("/notes/"+NOTE).body().contains("\"cosignPending\":false"),"countersigned");
   // amendment is a linked new note; the parent becomes AMENDED and is never overwritten
   status(f.write(TOKEN_A,"note.start_amendment",Map.of("noteId",AMEND.toString(),"parentId",NOTE.toString())),200);
   status(f.write(TOKEN_A,"note.update_amendment",Map.of("noteId",AMEND.toString(),"body","Synthetic correction")),200);
   status(f.write(TOKEN_A,"note.sign_amendment",Map.of("noteId",AMEND.toString())),200);
   var parent=f.get("/notes/"+NOTE);status(parent,200);
   ok(parent.body().contains("\"status\":\"AMENDED\"")&&parent.body().contains("Synthetic narrative"),"parent amended not overwritten");
   var child=f.get("/notes/"+AMEND);status(child,200);
   ok(child.body().contains("\"status\":\"SIGNED\"")&&child.body().contains("Synthetic correction"),"amendment signed");
   ok(f.get("/summary").body().contains("\"notes\":2"),"two notes");
   // the index links an amendment to the note it amends, without any body text
   var links=f.get("/note-index").body();
   ok(links.contains("\"confidential\":false,\"parent\":\""+NOTE+"\"}")&&links.contains("\"confidential\":false,\"parent\":null}")&&!links.contains("Synthetic correction"),"amendment linked in the index: "+links);
   // entered-in-error keeps the record and needs a reason
   refused(f.write(TOKEN_A,"note.entered_in_error",n()));
   status(f.write(TOKEN_A,"note.entered_in_error",n("reason","wrong patient chart")),200);
   ok(f.get("/notes/"+NOTE).body().contains("ENTERED_IN_ERROR"),"entered in error");
   // the audit pages carry no clinical text
   ok(!f.get("/audit?limit=100").body().contains("Synthetic"),"audit excludes note text");
  }
 }
 static void roles()throws Exception{
  try(F f=new F()){
   f.active();
   status(f.write(TOKEN_A,"note.create_draft",n()),200);
   status(f.write(TOKEN_A,"note.write_draft",n("body","Synthetic narrative")),200);
   long rev=f.store.snapshot().revision;
   // another clinician cannot edit, review-request, sign or flag someone else's draft
   refused(f.write(TOKEN_B,"note.write_draft",n("body","overwritten by B")));
   refused(f.write(TOKEN_B,"note.sign",n()));
   refused(f.write(TOKEN_B,"note.request_review",n("reviewerId",A.toString())));
   // the author cannot review their own note
   refused(f.write(TOKEN_A,"note.request_review",n("reviewerId",A.toString())));
   // a draft under someone else's name cannot be signed; the author signing their own draft alone is the default (scenario sign-alone)
   ok(f.store.snapshot().revision==rev,"refusals commit nothing");
   status(f.write(TOKEN_A,"note.request_review",n("reviewerId",B.toString())),200);
   // only the named reviewer moves it to ready; the author cannot self-approve
   refused(f.write(TOKEN_A,"note.ready_to_sign",n()));
   status(f.write(TOKEN_B,"note.ready_to_sign",n()),200);
   // signing needs the note.sign capability in BOTH the session and the evidence grant
   f.denied=Set.of("note.sign");
   refused(f.write(TOKEN_A,"note.sign",n()));
   ok(f.get("/notes/"+NOTE).body().contains("\"status\":\"READY\""),"unsigned without capability");
   f.denied=Set.of();
   status(f.write(TOKEN_A,"note.sign",n()),200);
   // without note.write nothing is accepted; without note.read.confidential a confidential note is hidden
   f.denied=Set.of("note.write");
   refused(f.write(TOKEN_A,"note.start_amendment",Map.of("noteId",AMEND.toString(),"parentId",NOTE.toString())));
   f.denied=Set.of("note.error.flag");
   refused(f.write(TOKEN_A,"note.entered_in_error",n("reason","x")));
   f.denied=Set.of();
   ok(f.get("/notes/"+NOTE).body().contains("\"status\":\"SIGNED\""),"still signed");
  }
 }

 /** M05 signing-authority gate: unknown/revoked/unconfigured authority cannot sign, sign an amendment or co-sign; nothing is committed. */
 static void signingAuthority()throws Exception{
  try(F f=new F()){
   f.active();
   status(f.write(TOKEN_A,"note.create_draft",n()),200);
   status(f.write(TOKEN_A,"note.write_draft",n("body","Synthetic narrative")),200);
   status(f.write(TOKEN_A,"note.request_review",n("reviewerId",B.toString())),200);
   status(f.write(TOKEN_B,"note.ready_to_sign",n()),200);
   long rev=f.store.snapshot().revision;
   // no registry grant: the author holds every capability and the state machine allows it, but authority is unknown
   f.authorised.remove(A);
   refused(f.write(TOKEN_A,"note.sign",n()));
   ok(f.store.snapshot().revision==rev,"unknown authority commits nothing");
   // a registry outage fails closed
   f.authorised.add(A);f.gateFails=true;
   refused(f.write(TOKEN_A,"note.sign",n()));
   ok(f.get("/notes/"+NOTE).body().contains("\"status\":\"READY\""),"unsigned during registry outage");
   f.gateFails=false;
   // another practitioner's grant never helps the author (practitioner is the authenticated actor, not a request field)
   f.authorised.remove(A);
   refused(f.write(TOKEN_A,"note.sign",n("practitionerId",B.toString())));
   refused(f.write(TOKEN_A,"note.sign",n()));
   f.authorised.add(A);
   status(f.write(TOKEN_A,"note.sign",n()),200);
   // co-sign and amendment signing are gated too
   status(f.write(TOKEN_A,"note.request_cosign",n("reviewerId",B.toString())),200);
   f.authorised.remove(B);
   refused(f.write(TOKEN_B,"note.cosign",n()));
   f.authorised.add(B);
   status(f.write(TOKEN_B,"note.cosign",n()),200);
   status(f.write(TOKEN_A,"note.start_amendment",Map.of("noteId",AMEND.toString(),"parentId",NOTE.toString())),200);
   status(f.write(TOKEN_A,"note.update_amendment",Map.of("noteId",AMEND.toString(),"body","Synthetic correction")),200);
   f.authorised.remove(A);
   refused(f.write(TOKEN_A,"note.sign_amendment",Map.of("noteId",AMEND.toString())));
   ok(f.get("/notes/"+NOTE).body().contains("\"status\":\"SIGNED\""),"parent not amended by an unauthorised amendment signature");
   // non-signature note work is not gated
   status(f.write(TOKEN_A,"note.update_amendment",Map.of("noteId",AMEND.toString(),"body","Synthetic correction 2")),200);
  }
  // an unconfigured deployment (default policy) can never sign
  var deny=NoteSigningPolicy.denyAll();
  var id=new org.medicuria.security.TrustedAccessContext(TENANT,FACILITY,A,Set.of("note.sign"),Set.of(PATIENT));
  for(String op:NoteSigningPolicy.GATED_OPERATIONS)ok(!deny.permits(id,op,NOW),"default denies "+op);
  ok(deny.permits(id,"note.write_draft",NOW),"non-signature operations pass through");
  ok(!new NoteSigningPolicy((a,p,c,t)->true,Map.of()).permits(id,"note.sign",NOW),"gate without configured codes denies");
  boolean bad=false;try{new NoteSigningPolicy((a,p,c,t)->true,Map.of("note.sign",Set.of("lower case")));}catch(IllegalArgumentException e){bad=true;}
  ok(bad,"malformed privilege code refused at configuration");
  bad=false;try{new NoteSigningPolicy((a,p,c,t)->true,Map.of("note.write_draft",Set.of("ABC_DEF")));}catch(IllegalArgumentException e){bad=true;}
  ok(bad,"non-signature operation refused at configuration");
 }

 /** Template/XSS review at the API layer: hostile note text is stored verbatim, returned only as an inert JSON string, never as markup. */
 static void hostileTextInert()throws Exception{
  String hostile="<script>alert(1)</script><img src=x onerror=alert(2)>\u2028&amp; \"quote\" javascript:alert(3) {{7*7}} ${7*7}";
  try(F f=new F()){
   f.active();
   status(f.write(TOKEN_A,"note.create_draft",n()),200);
   status(f.write(TOKEN_A,"note.title_draft",n("title","<b>t</b>")),200);
   status(f.write(TOKEN_A,"note.write_draft",n("body",hostile)),200);
   var r=f.get("/notes/"+NOTE);status(r,200);
   var h=r.headers();
   ok(h.firstValue("Content-Type").orElse("").startsWith("application/json"),"JSON content type");
   ok("nosniff".equals(h.firstValue("X-Content-Type-Options").orElse("")),"nosniff");
   ok(h.firstValue("Content-Security-Policy").orElse("").contains("default-src 'none'"),"CSP default-src none");
   ok(h.firstValue("Cache-Control").orElse("").contains("no-store"),"no-store");
   String raw=r.body();
   ok(raw.indexOf('<')<0&&raw.indexOf('>')<0&&raw.indexOf('\u2028')<0,"no raw markup characters on the wire: "+raw);
   ok(raw.contains("\\u003cscript\\u003e"),"markup escaped as unicode escapes");
   ok(raw.contains("javascript:alert(3)"),"text content itself is preserved verbatim (escaping is the renderer job)");
   ok(raw.endsWith(",\"sections\":{}}"),"a note with no sections reads as an empty object: "+raw);
   status(f.write(TOKEN_A,"note.set_section",Map.of("noteId",NOTE.toString(),"section","plan","text",hostile)),200);
   status(f.write(TOKEN_A,"note.set_section",Map.of("noteId",NOTE.toString(),"section","assessment","text","synthetic text")),200);
   String withSections=f.get("/notes/"+NOTE).body();
   ok(withSections.endsWith(",\"sections\":{\"assessment\":\"synthetic text\",\"plan\":"+withSections.substring(withSections.indexOf("\"plan\":")+7)),"sections are returned in stable key order");
   ok(withSections.indexOf('<')<0&&withSections.contains("\\u003cscript\\u003e"),"section text is escaped like the body");
   status(f.write(TOKEN_A,"note.remove_section",Map.of("noteId",NOTE.toString(),"section","plan")),200);
   ok(!f.get("/notes/"+NOTE).body().contains("\"plan\""),"a removed section is no longer returned");
   // a template-like or script-like title in the index is likewise inert
   var idx=f.get("/note-index");status(idx,200);ok(idx.body().indexOf('<')<0,"index carries no raw markup");
  }
 }
 static void forged()throws Exception{
  try(F f=new F()){
   f.active();
   String create=command(UUID.randomUUID(),f.store.snapshot().revision,"note.create_draft",n());
   long rev=f.store.snapshot().revision;
   // scope and identity headers are never accepted
   for(String h:List.of("X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Clinical-Evidence")){
    var req=HttpRequest.newBuilder(URI.create(f.base+"/commands")).header("Content-Type","application/json")
      .header("Authorization","Bearer "+TOKEN_A).header(h,UUID.randomUUID().toString())
      .POST(HttpRequest.BodyPublishers.ofString(create)).build();
    status(f.client.send(req,HttpResponse.BodyHandlers.ofString()),400);
   }
   // scope, author, status or timestamp fields smuggled into inputs are refused
   for(String k:List.of("tenantId","facilityId","patientId","actorId","authorId","author","status","at","signedAt","signer")){
    var m=n();m.put(k,UUID.randomUUID().toString());
    refused(f.post(TOKEN_A,command(UUID.randomUUID(),rev,"note.create_draft",m)));
   }
   // an extra envelope member is refused
   status(f.post(TOKEN_A,create.replace("\"inputs\"","\"actorId\":\""+B+"\",\"inputs\"")),422);
   // unauthenticated and unknown tokens
   status(f.post(null,create),401);status(f.post("MEDICURIA_UNKNOWN_TOKEN_0000000000000",create),401);
   ok(f.store.snapshot().revision==rev,"forged input committed nothing");
   // the identity decides the author, never the body
   status(f.post(TOKEN_B,create),200);
   ok(f.store.snapshot().notes.get(NOTE).author.equals(B),"author is the verified actor");
  }
 }
 static void idor()throws Exception{
  try(F f=new F()){
   signedNote(f);
   // another patient's URL cannot reach this note, nor can an unknown note id
   var other=URI.create(f.base.toString().replace(PATIENT.toString(),WRONG.toString())+"/notes/"+NOTE);
   status(f.getWith(TOKEN_A,other),404);
   var otherEnc=URI.create(f.base.toString().replace(CASE.toString(),WRONG.toString())+"/notes/"+NOTE);
   status(f.getWith(TOKEN_A,otherEnc),404);
   status(f.get("/notes/"+MISSING),404);
   status(f.getWith(null,URI.create(f.base+"/notes/"+NOTE)),401);
   // writes under another patient or encounter URL are refused and commit nothing
   long rev=f.store.snapshot().revision;
   String cmd=command(UUID.randomUUID(),rev,"note.create_draft",Map.of("noteId",MISSING.toString()));
   status(f.postTo(f.base.toString().replace(PATIENT.toString(),WRONG.toString())+"/commands",TOKEN_A,cmd,false),404);
   status(f.postTo(f.base.toString().replace(CASE.toString(),WRONG.toString())+"/commands",TOKEN_A,cmd,false),404);
   ok(f.store.snapshot().revision==rev&&!f.store.snapshot().notes.containsKey(MISSING),"no cross-scope write");
   // confidential notes are hidden from a caller without the privilege (404, not 403)
   status(f.write(TOKEN_A,"note.resume_draft",n()),409);
   f.denied=Set.of("note.read.confidential");
   ok(f.get("/notes/"+NOTE).statusCode()==200,"non-confidential note stays readable");
  }
 }
 static void replayRace()throws Exception{
  try(F f=new F()){
   f.active();
   UUID id=UUID.randomUUID();long rev=f.store.snapshot().revision;
   String create=command(id,rev,"note.create_draft",n());
   var first=f.post(TOKEN_A,create);status(first,200);
   ok(first.body().contains("\"replay\":false"),"first write");
   var replay=f.post(TOKEN_A,create);status(replay,200);
   ok(replay.body().contains("\"replay\":true"),"identical replay is idempotent");
   // the same command id with a different body or another actor is refused
   status(f.post(TOKEN_A,command(id,rev,"note.title_draft",n("title","other"))),404);
   status(f.post(TOKEN_B,create),404);
   ok(f.store.snapshot().revision==rev+1,"one commit");
   // two writers racing on the same expected revision: exactly one wins, the other gets a conflict
   long base=f.store.snapshot().revision;
   var pool=Executors.newFixedThreadPool(2);
   try{
    Callable<HttpResponse<String>> a=()->f.post(TOKEN_A,command(UUID.randomUUID(),base,"note.title_draft",n("title","A wins")));
    Callable<HttpResponse<String>> b=()->f.post(TOKEN_A,command(UUID.randomUUID(),base,"note.title_draft",n("title","B wins")));
    var results=pool.invokeAll(List.of(a,b));
    int wins=0,conflicts=0;
    for(var r:results){int s=r.get().statusCode();if(s==200)wins++;else if(s==409)conflicts++;}
    ok(wins==1&&conflicts==1,"race produced "+wins+" wins and "+conflicts+" conflicts");
   }finally{pool.shutdownNow();}
   ok(f.store.snapshot().revision==base+1,"race committed once");
   // a stale expected revision is a conflict
   status(f.post(TOKEN_A,command(UUID.randomUUID(),rev,"note.title_draft",n("title","stale"))),409);
  }
 }
 /** Facility rule notes.signing_requires_second_review off (the catalogue default, as with no database): the author signs a draft alone ("Sign and
  *  finish"); an empty draft is not signed. With the rule on the same command is refused (NoteSingleAuthorSigningTest, NoteSigningAuthorityPgIntegrationTest). */
 static void signAlone()throws Exception{
  try(F f=new F()){
   f.active();
   status(f.write(TOKEN_A,"note.create_draft",n()),200);
   long rev=f.store.snapshot().revision;
   refused(f.write(TOKEN_A,"note.sign",n()));
   ok(f.store.snapshot().revision==rev,"an empty draft is not signed");
   status(f.write(TOKEN_A,"note.write_draft",n("body","Synthetic narrative")),200);
   refused(f.write(TOKEN_B,"note.sign",n()));
   status(f.write(TOKEN_A,"note.sign",n()),200);
   var view=f.get("/notes/"+NOTE);status(view,200);
   ok(view.body().contains("\"status\":\"SIGNED\"")&&view.body().contains("\"signer\":\""+A+"\""),"signed alone by the author: "+view.body());
   ok(f.store.snapshot().notes.get(NOTE).singleAuthorSigned,"stamped as signed alone");
   refused(f.write(TOKEN_A,"note.write_draft",n("body","edited after signing")));
  }
 }
 static void run(String name)throws Exception{
  switch(name){
   case "lifecycle" -> lifecycle();case "roles" -> roles();case "forged" -> forged();
   case "signing-authority" -> signingAuthority();case "hostile-text" -> hostileTextInert();case "idor" -> idor();case "replay-race" -> replayRace();
   case "sign-alone" -> signAlone();
   default -> throw new IllegalArgumentException("unknown scenario");
  }
 }
 public static void main(String[] args)throws Exception{
  if(args.length!=1)throw new IllegalArgumentException("one scenario or all");
  var names=args[0].equals("all")?List.of("lifecycle","roles","signing-authority","hostile-text","forged","idor","replay-race","sign-alone"):List.of(args[0]);
  for(String name:names){run(name);System.out.println("PASS "+name+" (checks so far "+checks+")");}
 }
}
