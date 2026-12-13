package org.medicuria.longitudinal;

import java.util.*;
import org.medicuria.workflowrules.WorkflowRule;
import static org.medicuria.longitudinal.ClinicalCaseCore.*;

/**
 * M05 facility rule notes.signing_requires_second_review (V509). Off, the default: the author signs their own draft alone and the note records that
 * it was signed alone. On: a draft cannot be signed; the review path (request_review, ready_to_sign, sign) works in both. Synthetic data only;
 * the rule is read from PostgreSQL in NoteSigningAuthorityPgIntegrationTest. Run: java -ea ... NoteSingleAuthorSigningTest
 */
public final class NoteSingleAuthorSigningTest {
 static int checks;
 static void ok(boolean yes,String what){checks++;if(!yes)throw new AssertionError(what);}
 static void refused(Class<? extends RuntimeException> type,Runnable r,String what){checks++;
  try{r.run();}catch(RuntimeException e){if(type.isInstance(e))return;throw new AssertionError(what+": wrong refusal "+e,e);}
  throw new AssertionError(what+": accepted");}
 static final UUID N=ClinicalVerticalBatchTest.N,P=ClinicalVerticalBatchTest.P,A=ClinicalVerticalBatchTest.A,B=ClinicalVerticalBatchTest.B;
 static final NoteActions.SigningRule ON=tx->true,OFF=tx->false;
 static Map<String,String> n(UUID id){return Map.of("noteId",id.toString());}
 static Result run(ClinicalVerticalBatchTest.F f,Actor who,String op,Map<String,String> in,NoteActions.SigningRule rule){
  return NoteActions.run(f.core,f.s,who,f.cmd(),op,in,tx->{},rule);
 }
 static ClinicalVerticalBatchTest.F drafted(){var f=new ClinicalVerticalBatchTest.F();f.active();f.draft();f.body();return f;}

 static void defaultIsOff(){
  ok(!WorkflowRule.NOTES_SIGNING_REQUIRES_SECOND_REVIEW.defaultOn(),"catalogue default is off");
  ok(WorkflowRule.of("notes.signing_requires_second_review").orElseThrow()==WorkflowRule.NOTES_SIGNING_REQUIRES_SECOND_REVIEW,"key");
  ok(!NoteActions.CATALOGUE_DEFAULT.secondReviewRequired(null),"unit-test default");
 }
 static void authorSignsDraftAloneWhenOff(){
  var f=drafted();long before=f.state().revision;
  // The public entry point uses the catalogue default (off).
  f.n("note.sign",n(N));
  Note note=f.state().notes.get(N);
  ok(f.state().revision==before+1,"one revision");
  ok(note.status==Note.Status.SIGNED&&A.equals(note.signer)&&note.signedAt!=null,"signed by the author");
  ok(note.singleAuthorSigned&&note.reviewer==null,"stamped as signed alone");
  ok(auditValid(f.state()),"audit chain");
  ok(NoteSignatureWorklistIndex.kind(note)==null,"nothing left to sign");
  refused(IllegalStateException.class,()->f.n("note.write_draft",Map.of("noteId",N.toString(),"body","Overwrite")),"signed note is immutable");
  refused(IllegalStateException.class,()->f.n("note.sign",n(N)),"signed only once");
  // Countersignature and amendment still work after a signature made alone.
  f.n("note.request_cosign",Map.of("noteId",N.toString(),"reviewerId",B.toString()));
  f.nWith(f.b,"note.cosign",n(N));
  ok(B.equals(f.state().notes.get(N).cosigner),"cosigned");
  f.n("note.start_amendment",Map.of("noteId",P.toString(),"parentId",N.toString()));
  f.n("note.update_amendment",Map.of("noteId",P.toString(),"body","Synthetic linked correction"));
  refused(IllegalStateException.class,()->run(f,f.a,"note.sign",n(P),OFF),"a draft amendment is signed by note.sign_amendment, never note.sign");
  f.n("note.sign_amendment",n(P));
  ok(f.state().notes.get(N).status==Note.Status.AMENDED&&!f.state().notes.get(P).singleAuthorSigned,"amendment path unchanged");
  ok(auditValid(f.state()),"audit chain after amendment");
 }
 static void draftSignRefusalsWhenOff(){
  var blank=new ClinicalVerticalBatchTest.F();blank.active();blank.draft();
  refused(IllegalStateException.class,()->run(blank,blank.a,"note.sign",n(N),OFF),"an empty draft is not signed");
  var other=drafted();
  refused(IllegalStateException.class,()->run(other,other.b,"note.sign",n(N),OFF),"only the author signs");
  var noCap=drafted();
  refused(SecurityException.class,()->run(noCap,new Actor(A,Set.of("note.write")),"note.sign",n(N),OFF),"signing needs note.sign");
  ok(noCap.state().notes.get(N).status==Note.Status.DRAFT&&other.state().notes.get(N).status==Note.Status.DRAFT,"refusals change nothing");
  var inReview=drafted();
  inReview.n("note.request_review",Map.of("noteId",N.toString(),"reviewerId",B.toString()));
  refused(IllegalStateException.class,()->run(inReview,inReview.a,"note.sign",n(N),OFF),"a note under review waits for the reviewer");
 }
 static void draftSignRefusedWhenOn(){
  var f=drafted();long before=f.state().revision;
  refused(IllegalStateException.class,()->run(f,f.a,"note.sign",n(N),ON),"a second review is required");
  ok(f.state().revision==before&&f.state().notes.get(N).status==Note.Status.DRAFT,"refusal commits nothing");
  run(f,f.a,"note.request_review",Map.of("noteId",N.toString(),"reviewerId",B.toString()),ON);
  run(f,f.b,"note.ready_to_sign",n(N),ON);
  refused(IllegalStateException.class,()->run(f,f.b,"note.sign",n(N),ON),"the reviewer does not sign");
  run(f,f.a,"note.sign",n(N),ON);
  Note note=f.state().notes.get(N);
  ok(note.status==Note.Status.SIGNED&&A.equals(note.signer)&&!note.singleAuthorSigned&&B.equals(note.reviewer),"reviewed signature");
  ok(auditValid(f.state()),"audit chain");
 }
 static void reviewPathWhenOff(){
  var f=new ClinicalVerticalBatchTest.F();f.active();f.signed();
  Note note=f.state().notes.get(N);
  ok(note.status==Note.Status.SIGNED&&!note.singleAuthorSigned,"review path still signs and is not stamped as alone");
 }
 static void ruleReadOnlyForADraftSignature(){
  // The rule is consulted only where it decides: a signature from a draft. Other commands never read it.
  var f=drafted();int[] reads={0};
  NoteActions.SigningRule counting=tx->{reads[0]++;return false;};
  run(f,f.a,"note.title_draft",Map.of("noteId",N.toString(),"title","Consultation"),counting);
  ok(reads[0]==0,"not read for a draft edit");
  run(f,f.a,"note.sign",n(N),counting);
  ok(reads[0]==1,"read once for the signature");
  // A replay of the same command returns the stored result without reading the rule again.
  var g=drafted();var cmd=g.cmd();
  NoteActions.run(g.core,g.s,g.a,cmd,"note.sign",n(N),tx->{},counting);
  Result replay=NoteActions.run(g.core,g.s,g.a,cmd,"note.sign",n(N),tx->{},ON);
  ok(replay.replay()&&reads[0]==2,"a replay is not decided again");
 }
 static void stampSurvivesStorageAndCannotBeForged(){
  var f=drafted();f.n("note.sign",n(N));State signed=f.state();
  byte[] v2=LongitudinalSnapshotCodec.encode(signed);
  State back=LongitudinalSnapshotCodec.decode(v2);
  ok(back.notes.get(N).singleAuthorSigned&&auditValid(back),"stamp kept");
  ok(Arrays.equals(v2,LongitudinalSnapshotCodec.encode(back)),"deterministic");
  // A snapshot written before V509 (version 1, no stamp byte) is still read, with the stamp false. Build one from a reviewed signature: removing
  // exactly one byte (the stamp) and writing version 1 must give a valid snapshot that re-encodes to the same version 2 bytes.
  var r=new ClinicalVerticalBatchTest.F();r.active();r.signed();
  byte[] current=LongitudinalSnapshotCodec.encode(r.state());
  int found=-1;
  for(int i=8;i<current.length&&found<0;i++){
   if(current[i]!=0)continue;
   byte[] legacy=new byte[current.length-1];
   System.arraycopy(current,0,legacy,0,i);System.arraycopy(current,i+1,legacy,i,current.length-i-1);
   legacy[7]=1;
   try{State old=LongitudinalSnapshotCodec.decode(legacy);
    if(Arrays.equals(LongitudinalSnapshotCodec.encode(old),current)&&!old.notes.get(N).singleAuthorSigned)found=i;}
   catch(SecurityException notThisByte){/* keep looking */}
  }
  ok(found>0,"a version 1 snapshot is still read");
  // The stamp is inside the audited state digest: setting it on a reviewed signature breaks the snapshot's integrity.
  byte[] forged=current.clone();forged[found]=1;
  refused(SecurityException.class,()->LongitudinalSnapshotCodec.decode(forged),"a forged stamp is refused");
  byte[] unknown=current.clone();unknown[7]=3;
  refused(SecurityException.class,()->LongitudinalSnapshotCodec.decode(unknown),"an unknown version is refused");
 }

 public static void main(String[] args){
  defaultIsOff();authorSignsDraftAloneWhenOff();draftSignRefusalsWhenOff();draftSignRefusedWhenOn();reviewPathWhenOff();
  ruleReadOnlyForADraftSignature();stampSurvivesStorageAndCannotBeForged();
  System.out.println("PASS "+checks+" M05 single-author signing assertions");
 }
}
