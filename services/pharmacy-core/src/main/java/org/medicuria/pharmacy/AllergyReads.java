package org.medicuria.pharmacy;

import java.util.*;
import java.util.concurrent.*;
import org.medicuria.pharmacy.Domain.Actor;
import org.medicuria.pharmacy.ReleaseAuthority.AllergyRead;

/**
 * The allergies shown on the prescription queue. Asked one patient after the other, a long list took longer than the page waits, and the pharmacy lost
 * its whole list. Now a few patients are asked side by side, and one time limit holds for all of them together.
 * Display only: preparing a medicine reads the allergies of that patient again and refuses or warns as before.
 */
final class AllergyReads {
 private AllergyReads(){}
 /** How many patients are asked at the same time: few, because the clinical service answers every ward with the same database connections. */
 static final int SIDE_BY_SIDE=4;
 /** The most the allergies may take, in milliseconds. */
 static final long MOST_MILLIS=4_000;
 /** By this time after the queue was asked for, the allergies are finished: the web page stops waiting after 9 seconds. */
 static final long QUEUE_MILLIS=6_000;

 /** How long the allergies may still take when the queue has already used this much time (stock, payments). Never below 0. */
 static long left(long usedMillis){return Math.max(0,Math.min(MOST_MILLIS,QUEUE_MILLIS-usedMillis));}

 /**
  * One answer for every patient, in the order given (what waits first is asked first). Not answered in time, refused or failed: UNKNOWN, never
  * "no allergy". The person who asks goes with each question, so the clinical service judges and writes down each read under that person's own rights.
  */
 static Map<UUID,AllergyRead> read(ReleaseAuthority authority,Actor actor,Collection<UUID> asked,long withinMillis){
  List<UUID> patients=List.copyOf(new LinkedHashSet<>(asked));
  Map<UUID,AllergyRead> out=new HashMap<>();
  for(UUID p:patients)out.put(p,AllergyRead.UNKNOWN);
  if(patients.isEmpty()||withinMillis<=0)return out;
  ExecutorService pool=Executors.newFixedThreadPool(SIDE_BY_SIDE,Thread.ofVirtual().name("queue-allergy-",0).factory());
  try{
   List<Callable<AllergyRead>> questions=new ArrayList<>();
   for(UUID p:patients)questions.add(()->authority.allergyRead(actor,p));
   // What is not finished in time is cancelled; its answer is not waited for.
   List<Future<AllergyRead>> answers=pool.invokeAll(questions,withinMillis,TimeUnit.MILLISECONDS);
   for(int i=0;i<patients.size();i++){
    try{AllergyRead a=answers.get(i).get();if(a!=null)out.put(patients.get(i),a);}
    catch(ExecutionException|CancellationException e){/* stays UNKNOWN */}
   }
  }catch(InterruptedException e){Thread.currentThread().interrupt();}
  finally{pool.shutdownNow();} // never close(): that would wait for a read that hangs
  return out;
 }
}
