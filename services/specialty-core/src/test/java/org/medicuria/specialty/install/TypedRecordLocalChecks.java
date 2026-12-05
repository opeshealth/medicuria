package org.medicuria.specialty.install;

import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import static org.medicuria.specialty.install.TypedClinicalLocalChecks.*;
import static org.medicuria.specialty.install.TypedRecordService.*;
import static org.medicuria.specialty.install.TypedSubmissionValidator.*;

/** Synthetic authority and transaction fixture only, no database or real clinical approval. */
public final class TypedRecordLocalChecks {
 static final PackageInstaller.Actor WHO=new PackageInstaller.Actor(SCOPE,ACTOR,Set.of(WRITE,RECEIPT),NOW.plusSeconds(60));
 static final UUID BIND=UUID.randomUUID(),INSTALL=UUID.randomUUID(),ACTIVATION=UUID.randomUUID();
 static byte[] source,definition;static TypedDefinition.Compiled compiled;static Binding binding;
 static int count;
 static void check(boolean v){if(!v)throw new AssertionError();}
 static void test(String name,Runnable r){try{r.run();System.out.println("PASS\t"+name);count++;}catch(Throwable e){throw new AssertionError(name,e);}}
 static void refused(String code,Runnable r){try{r.run();throw new AssertionError("expected refusal: "+code);}catch(PackageInstaller.Refused e){if(!code.equals(e.code))throw new AssertionError("expected "+code+" got "+e.code,e);}}
 static void init(Path drafts)throws Exception{
  source=Files.readAllBytes(drafts.resolve("M17-P03-r2.json"));definition=bytes(candidate(source));compiled=TypedDefinition.compile(definition,source);
  binding=new Binding(SCOPE,BIND,EPISODE,PATIENT,compiled.packageId(),compiled.code(),compiled.revision(),compiled.digest(),INSTALL,ACTIVATION,"TREATMENT_FOLLOWUP",definition);
 }
 static PackageInstaller.ReviewInventory inventory=(id,rev)->source.clone();
 static Map<String,Object> request(String stage,int rev){var r=submission(compiled,stage);r.put("commandId",UUID.randomUUID().toString());r.put("expectedContentRevision",rev);return r;}
 static Map<String,Object> correct(String stage,int rev,UUID target){var r=request(stage,rev);r.put("supersedesId",target.toString());r.put("correctionReason","Synthetic correction");return r;}
 static final class Gate implements AuthorityPort {
  String fault="";int opened,closed,fields;boolean read=true,active;
  public synchronized Lease open(PackageInstaller.Actor actor,UUID episode,Purpose purpose,Instant now){
   if(fault.equals("unavailable"))return null;
   // Tests use serialized writes in the store; counters are synchronized for concurrent cases.
   opened++;active=true;
   return new Lease(){
    public Context contextFor(PackageInstaller.Actor a,Binding b,Request r,int head,Instant n){return new Context(a.scope(),fault.equals("actor")?OTHER:a.id(),b.patient(),b.episode(),ASSIGNMENT,b.packageCode(),b.revision(),b.digest(),r.stage(),head,n.plusSeconds(40));}
    public boolean mayReadReceipt(PackageInstaller.Actor a,Receipt r,Instant n){return read&&!fault.equals("revoked");}
    public boolean context(Context c,Request r,TypedDefinition.Compiled s,Instant n){return !Set.of("context","revoked").contains(fault);}
    public boolean field(Context c,TypedDefinition.Field f,Object a,Instant n){fields++;return !fault.equals("field");}
    public boolean code(Context c,TypedDefinition.Field f,Code v,Instant n){return !fault.equals("code")&&v.code().equals("TEST_CODE");}
    public ReferenceProof reference(Context c,TypedDefinition.Field f,Reference v,Instant n){return fault.equals("reference")?null:new TestAuthority().reference(c,f,v,n);}
    public CommitProof prepareCommit(PackageInstaller.Actor a,Binding b,Request r,Context c,Validation v,Instant n){return new CommitProof(fault.equals("scope")?new PackageInstaller.Scope(CELL,OTHER):a.scope(),a.id(),ASSIGNMENT,b.id(),b.episode(),b.patient(),fault.equals("activation")?OTHER:b.activationRef(),r.stage(),r.expectedContentRevision(),b.digest(),fault.equals("digest")?"0".repeat(64):v.requestDigest(),"a".repeat(64),fault.equals("stale")?n.minusSeconds(31):n,fault.equals("expired")?n:fault.equals("too_long")?n.plusSeconds(31):n.plusSeconds(20));}
    public void close(){synchronized(Gate.this){closed++;active=closed<opened;}}
   };
  }
 }
 static final class Memory implements Store {
  record Entry(Receipt receipt,UUID supersedes){}
  final List<Entry> rows=new ArrayList<>();Binding b=binding;Gate gate;boolean rollback,loseReply,badReceipt;int writes;
  Memory(Gate g){gate=g;}
  public synchronized <T>T inScope(PackageInstaller.Actor a,TxWork<T> work){
   var backup=new ArrayList<>(rows);int prev=writes;T value;
   try{
    check(gate.active);value=work.run(new Transaction(){
     boolean cmd,stream;UUID command;String stage;
     public void lockCommand(UUID id){cmd=true;command=id;}
     public Optional<Receipt> receipt(UUID id){check(cmd&&id.equals(command));return rows.stream().map(Entry::receipt).filter(r->r.scope().equals(a.scope())&&r.actor().equals(a.id())&&r.command().equals(id)).findFirst();}
     public void lockStream(UUID episode,String s){check(cmd);stream=true;stage=s;}
     public Binding binding(UUID episode){check(stream);return b;}
     public int head(Binding binding,String s){check(stream&&stage.equals(s));return rows.stream().map(Entry::receipt).filter(r->r.binding().equals(binding.id())&&r.stage().equals(s)&&r.scope().equals(a.scope())).mapToInt(Receipt::revision).max().orElse(0);}
     public boolean correctionAvailable(Binding b,String s,UUID id){check(stream);return rows.stream().map(Entry::receipt).anyMatch(r->r.binding().equals(b.id())&&r.stage().equals(s)&&r.record().equals(id)&&r.scope().equals(a.scope()))&&rows.stream().noneMatch(r->id.equals(r.supersedes));}
     public Receipt append(Write w){check(stream&&gate.active&&w.actor().equals(a));var r=w.request();Receipt row=new Receipt(a.scope(),a.id(),r.commandId(),w.binding().id(),w.binding().episode(),w.binding().patient(),UUID.randomUUID(),r.stage(),r.expectedContentRevision()+1,w.binding().digest(),w.proof().requestDigest(),NOW);rows.add(new Entry(row,r.supersedesId()));writes++;if(badReceipt)return null;return row;}
    });check(gate.active);if(rollback)throw PackageInstaller.reject("synthetic_rollback");
   }catch(RuntimeException|Error e){rows.clear();rows.addAll(backup);writes=prev;throw e;}
   if(loseReply){loseReply=false;throw PackageInstaller.reject("typed_outcome_unknown");}return value;
  }
 }
 static TypedRecordService service(Memory m){return new TypedRecordService(m,m.gate,inventory,CLOCK);}
 public static void main(String[] args)throws Exception{
  init(Path.of(args[0]));
  test("append_all_three_stages",()->{Gate g=new Gate();Memory m=new Memory(g);var svc=service(m);for(String stage:TypedDefinition.STAGES){var o=svc.submit(WHO,bytes(request(stage,0)));check(!o.replay()&&o.receipt().status().equals("RECORDED")&&o.receipt().revision()==1);}check(m.writes==3&&g.opened==g.closed);});
  test("missing_authority_refused",()->{Gate g=new Gate();Memory m=new Memory(g);refused("typed_authority_not_commissioned",()->new TypedRecordService(m,UNCOMMISSIONED_RECORDS,inventory,CLOCK).submit(WHO,bytes(request("ASSESSMENT",0))));check(m.writes==0);});
  test("missing_inventory_refused",()->{Gate g=new Gate();Memory m=new Memory(g);refused("typed_inventory_not_commissioned",()->new TypedRecordService(m,g,PackageInstaller.NO_INVENTORY,CLOCK).submit(WHO,bytes(request("ASSESSMENT",0))));check(m.writes==0&&g.opened==g.closed);});
  test("exact_replay_is_not_a_second_write",()->{Gate g=new Gate();Memory m=new Memory(g);var svc=service(m);var r=bytes(request("ASSESSMENT",0));var first=svc.submit(WHO,r);var replay=svc.submit(WHO,r);check(replay.replay()&&first.receipt().equals(replay.receipt())&&m.writes==1);});
  test("same_command_changed_bytes",()->{Gate g=new Gate();Memory m=new Memory(g);var svc=service(m);byte[] r=bytes(request("ASSESSMENT",0));svc.submit(WHO,r);byte[] changed=raw(new String(r,java.nio.charset.StandardCharsets.UTF_8)+" ");refused("typed_idempotency_collision",()->svc.submit(WHO,changed));check(m.writes==1);});
  test("lookup_confirmed_and_absent",()->{Gate g=new Gate();Memory m=new Memory(g);var svc=service(m);var o=svc.submit(WHO,bytes(request("ASSESSMENT",0)));check(svc.lookup(WHO,EPISODE,o.receipt().command()).orElseThrow().equals(o.receipt()));check(svc.lookup(WHO,EPISODE,OTHER).isEmpty());check(m.writes==1);});
  test("receipt_revocation_blocks_replay_and_lookup",()->{Gate g=new Gate();Memory m=new Memory(g);var svc=service(m);byte[] r=bytes(request("ASSESSMENT",0));var o=svc.submit(WHO,r);g.read=false;refused("typed_receipt_denied",()->svc.submit(WHO,r));refused("typed_receipt_denied",()->svc.lookup(WHO,EPISODE,o.receipt().command()));check(m.writes==1);});
  test("lookup_wrong_episode_denied",()->{Gate g=new Gate();Memory m=new Memory(g);var svc=service(m);var o=svc.submit(WHO,bytes(request("ASSESSMENT",0)));refused("typed_receipt_denied",()->svc.lookup(WHO,OTHER,o.receipt().command()));});
  test("no_write_permission",()->{Gate g=new Gate();Memory m=new Memory(g);refused("typed_permission_denied",()->service(m).submit(new PackageInstaller.Actor(SCOPE,ACTOR,Set.of(RECEIPT),NOW.plusSeconds(60)),bytes(request("ASSESSMENT",0))));check(g.opened==0);});
  test("no_lookup_permission",()->{Gate g=new Gate();Memory m=new Memory(g);refused("typed_permission_denied",()->service(m).lookup(new PackageInstaller.Actor(SCOPE,ACTOR,Set.of(WRITE),NOW.plusSeconds(60)),EPISODE,CMD));check(g.opened==0);});
  test("expired_grant",()->{Gate g=new Gate();Memory m=new Memory(g);refused("typed_permission_denied",()->service(m).submit(new PackageInstaller.Actor(SCOPE,ACTOR,WHO.grants(),NOW),bytes(request("ASSESSMENT",0))));check(g.opened==0);});
  test("missing_binding_denied",()->{Gate g=new Gate();Memory m=new Memory(g);m.b=null;refused("typed_episode_binding_denied",()->service(m).submit(WHO,bytes(request("ASSESSMENT",0))));});
  test("wrong_patient_and_digest",()->{Gate g=new Gate();Memory m=new Memory(g);for(String k:List.of("patientRef","definitionDigest","episodeRef","packageCode","definitionRevision")){var r=request("ASSESSMENT",0);r.put(k,switch(k){case "definitionDigest"->"0".repeat(64);case "packageCode"->"DENTISTRY";case "definitionRevision"->1;default->OTHER.toString();});refused("typed_episode_binding_denied",()->service(m).submit(WHO,bytes(r)));}check(m.writes==0);});
  test("different_facility_denied",()->{Gate g=new Gate();Memory m=new Memory(g);refused("typed_episode_binding_denied",()->service(m).submit(new PackageInstaller.Actor(new PackageInstaller.Scope(CELL,OTHER),ACTOR,WHO.grants(),NOW.plusSeconds(60)),bytes(request("ASSESSMENT",0))));});
  for(String state:List.of("CLOSED","CANCELLED","REGISTERED"))test("episode_stage_denied_"+state,()->{Gate g=new Gate();Memory m=new Memory(g);m.b=new Binding(SCOPE,BIND,EPISODE,PATIENT,compiled.packageId(),compiled.code(),compiled.revision(),compiled.digest(),INSTALL,ACTIVATION,state,definition);refused("typed_episode_stage_denied",()->service(m).submit(WHO,bytes(request("ASSESSMENT",0))));});
  test("assessed_allows_assessment_not_treatment",()->{Gate g=new Gate();Memory m=new Memory(g);m.b=new Binding(SCOPE,BIND,EPISODE,PATIENT,compiled.packageId(),compiled.code(),compiled.revision(),compiled.digest(),INSTALL,ACTIVATION,"ASSESSED",definition);check(service(m).submit(WHO,bytes(request("ASSESSMENT",0))).receipt().revision()==1);refused("typed_episode_stage_denied",()->service(m).submit(WHO,bytes(request("TREATMENT",0))));});
  test("stale_stream_revision",()->{Gate g=new Gate();Memory m=new Memory(g);var svc=service(m);svc.submit(WHO,bytes(request("ASSESSMENT",0)));refused("typed_stale_content_revision",()->svc.submit(WHO,bytes(request("ASSESSMENT",0))));check(m.writes==1);});
  test("append_revision_and_correct_immutable_history",()->{Gate g=new Gate();Memory m=new Memory(g);var svc=service(m);var first=svc.submit(WHO,bytes(request("ASSESSMENT",0))).receipt();var second=svc.submit(WHO,bytes(request("ASSESSMENT",1))).receipt();var third=svc.submit(WHO,bytes(correct("ASSESSMENT",2,first.record()))).receipt();check(third.revision()==3&&second.revision()==2&&m.rows.getFirst().receipt.equals(first));refused("typed_correction_target_denied",()->svc.submit(WHO,bytes(correct("ASSESSMENT",3,first.record()))));check(m.writes==3);});
  test("correction_wrong_stream_or_missing_target",()->{Gate g=new Gate();Memory m=new Memory(g);var svc=service(m);var a=svc.submit(WHO,bytes(request("ASSESSMENT",0))).receipt();svc.submit(WHO,bytes(request("TREATMENT",0)));refused("typed_correction_target_denied",()->svc.submit(WHO,bytes(correct("TREATMENT",1,a.record()))));refused("typed_correction_target_denied",()->svc.submit(WHO,bytes(correct("TREATMENT",1,OTHER))));});
  for(String[] f:new String[][]{{"actor","typed_authority_context_denied"},{"context","typed_context_denied"},{"revoked","typed_context_denied"},{"field","typed_field_denied"},{"code","typed_code_denied"},{"reference","typed_reference_denied"},{"scope","typed_commit_authority_denied"},{"activation","typed_commit_authority_denied"},{"digest","typed_commit_authority_denied"},{"stale","typed_commit_authority_denied"},{"expired","typed_commit_authority_denied"},{"too_long","typed_commit_authority_denied"},{"unavailable","typed_authority_not_commissioned"}})test("authority_refusal_"+f[0],()->{Gate g=new Gate();Memory m=new Memory(g);g.fault=f[0];refused(f[1],()->service(m).submit(WHO,bytes(request(f[0].equals("code")?"FOLLOWUP":"ASSESSMENT",0))));check(m.writes==0&&g.opened==g.closed);});
  test("rollback_before_commit",()->{Gate g=new Gate();Memory m=new Memory(g);m.rollback=true;var svc=service(m);byte[] r=bytes(request("ASSESSMENT",0));refused("synthetic_rollback",()->svc.submit(WHO,r));check(m.writes==0);m.rollback=false;check(!svc.submit(WHO,r).replay());});
  test("unknown_commit_recover_original_command",()->{Gate g=new Gate();Memory m=new Memory(g);m.loseReply=true;var svc=service(m);var r=request("ASSESSMENT",0);refused("typed_outcome_unknown",()->svc.submit(WHO,bytes(r)));check(svc.lookup(WHO,EPISODE,UUID.fromString((String)r.get("commandId"))).isPresent());check(svc.submit(WHO,bytes(r)).replay()&&m.writes==1);});
  test("malformed_receipt_rolls_back",()->{Gate g=new Gate();Memory m=new Memory(g);m.badReceipt=true;refused("typed_invalid_record_receipt",()->service(m).submit(WHO,bytes(request("ASSESSMENT",0))));check(m.writes==0);});
  test("concurrent_identical_commands",()->{Gate g=new Gate();Memory m=new Memory(g);var svc=service(m);byte[] r=bytes(request("ASSESSMENT",0));var pool=Executors.newFixedThreadPool(8);try{List<Future<Outcome>> all=new ArrayList<>();for(int i=0;i<24;i++)all.add(pool.submit(()->svc.submit(WHO,r)));Set<UUID> ids=new HashSet<>();int created=0;for(var f:all){var o=f.get(10,TimeUnit.SECONDS);ids.add(o.receipt().record());if(!o.replay())created++;}check(ids.size()==1&&created==1&&m.writes==1&&g.opened==g.closed);}catch(Exception e){throw new AssertionError(e);}finally{pool.shutdownNow();}});
  test("concurrent_distinct_commands_same_stream_revision",()->{Gate g=new Gate();Memory m=new Memory(g);var svc=service(m);var pool=Executors.newFixedThreadPool(8);try{List<Future<String>> all=new ArrayList<>();for(int i=0;i<16;i++)all.add(pool.submit(()->{try{svc.submit(WHO,bytes(request("ASSESSMENT",0)));return "created";}catch(PackageInstaller.Refused e){return e.code;}}));int fresh=0;for(var f:all){String x=f.get(10,TimeUnit.SECONDS);if("created".equals(x))fresh++;else check("typed_stale_content_revision".equals(x));}check(fresh==1&&m.writes==1);}catch(Exception e){throw new AssertionError(e);}finally{pool.shutdownNow();}});
  System.out.println("TOTAL\t"+count);
 }
}
