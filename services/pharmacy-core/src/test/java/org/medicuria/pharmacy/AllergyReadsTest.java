package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import org.junit.jupiter.api.Test;
import org.medicuria.pharmacy.Domain.*;
import org.medicuria.pharmacy.ReleaseAuthority.*;

/** The allergies of the prescription queue: side by side, within one time limit, and never "no allergy" for a patient who was not read. No database. */
class AllergyReadsTest {
 static final Actor PHARMACIST=new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(),UUID.randomUUID(),"synthetic-token");
 static final AllergyRead NONE=new AllergyRead("NO_KNOWN_ALLERGIES",null),SOME=new AllergyRead("HAS_ALLERGIES",Instant.parse("2026-12-01T08:00:00Z"));
 /** Answers the allergy question only; any other call is a mistake. */
 static ReleaseAuthority clinical(Function<UUID,AllergyRead> answer,Collection<Actor> askers){
  return (ReleaseAuthority)java.lang.reflect.Proxy.newProxyInstance(ReleaseAuthority.class.getClassLoader(),new Class<?>[]{ReleaseAuthority.class},(p,m,args)->{
   if(!m.getName().equals("allergyRead"))throw new AssertionError(m.getName());
   askers.add((Actor)args[0]);return answer.apply((UUID)args[1]);});
 }
 static List<UUID> patients(int n){List<UUID> l=new ArrayList<>();for(int i=0;i<n;i++)l.add(UUID.randomUUID());return l;}
 static void pause(long ms){try{Thread.sleep(ms);}catch(InterruptedException e){Thread.currentThread().interrupt();throw new IllegalStateException(e);}}

 @Test void aFewAtATimeAndAllUnderTheSamePerson(){
  AtomicInteger now=new AtomicInteger(),most=new AtomicInteger();Queue<Actor> askers=new ConcurrentLinkedQueue<>();List<UUID> p=patients(24);
  Map<UUID,AllergyRead> got=AllergyReads.read(clinical(x->{most.accumulateAndGet(now.incrementAndGet(),Math::max);pause(40);now.decrementAndGet();return x.equals(p.getFirst())?SOME:NONE;},askers),PHARMACIST,p,10_000);
  assertEquals(24,got.size());assertEquals(SOME,got.get(p.getFirst()));assertEquals(NONE,got.get(p.getLast()));
  assertTrue(most.get()>1,"side by side");assertTrue(most.get()<=AllergyReads.SIDE_BY_SIDE,"never more than the limit: "+most);
  assertEquals(24,askers.size());assertTrue(askers.stream().allMatch(a->a==PHARMACIST),"tenant, facility, person and sign-in go with every read");
 }
 @Test void aPatientOnTheListTwiceIsAskedOnce(){
  Queue<Actor> askers=new ConcurrentLinkedQueue<>();UUID p=UUID.randomUUID();
  assertEquals(Map.of(p,NONE),AllergyReads.read(clinical(x->NONE,askers),PHARMACIST,List.of(p,p),5_000));assertEquals(1,askers.size());
 }
 @Test void whatIsNotReadInTimeIsUnknownAndTheListDoesNotWait(){
  List<UUID> p=patients(30);UUID slow=p.get(1);long start=System.nanoTime();
  Map<UUID,AllergyRead> got=AllergyReads.read(clinical(x->{if(x.equals(slow))pause(60_000);return NONE;},new ConcurrentLinkedQueue<>()),PHARMACIST,p,700);
  assertTrue(System.nanoTime()-start<10_000_000_000L,"one that hangs does not hold the list");
  assertEquals("UNKNOWN",got.get(slow).state());assertEquals(29,got.values().stream().filter(NONE::equals).count(),"the others are read");
 }
 @Test void whenAllHangEveryPatientIsUnknown(){
  long start=System.nanoTime();Map<UUID,AllergyRead> got=AllergyReads.read(clinical(x->{pause(60_000);return NONE;},new ConcurrentLinkedQueue<>()),PHARMACIST,patients(200),300);
  assertTrue(System.nanoTime()-start<10_000_000_000L);assertEquals(200,got.size());assertTrue(got.values().stream().allMatch(AllergyRead.UNKNOWN::equals));
 }
 @Test void aRefusalOrAnEmptyAnswerIsUnknownForThatPatientOnly(){
  List<UUID> p=patients(3);
  Map<UUID,AllergyRead> got=AllergyReads.read(clinical(x->{if(x.equals(p.get(0)))throw new Violation("permission_denied");return x.equals(p.get(1))?null:SOME;},new ConcurrentLinkedQueue<>()),PHARMACIST,p,5_000);
  assertEquals("UNKNOWN",got.get(p.get(0)).state());assertEquals("UNKNOWN",got.get(p.get(1)).state());assertEquals(SOME,got.get(p.get(2)));
 }
 @Test void theTimeIsCountedFromTheStartOfTheQueue(){
  assertEquals(AllergyReads.MOST_MILLIS,AllergyReads.left(0));assertEquals(1_000,AllergyReads.left(AllergyReads.QUEUE_MILLIS-1_000));assertEquals(0,AllergyReads.left(60_000));
  assertTrue(AllergyReads.QUEUE_MILLIS<9_000,"clearly before the web page gives up");
  Queue<Actor> askers=new ConcurrentLinkedQueue<>();UUID p=UUID.randomUUID();
  assertEquals("UNKNOWN",AllergyReads.read(clinical(x->NONE,askers),PHARMACIST,List.of(p),0).get(p).state());assertTrue(askers.isEmpty(),"no time left: nobody is asked");
 }
}
