package org.medicuria.reliability;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** The failures the server wrote down: what is read, what is shown and when the administrator is told. Needs no database. */
class ServerErrorsTest {
 private static final Instant NOW=Instant.parse("2027-01-02T10:30:00Z");
 private static String line(String hour,String service,long count,String first,String last){
  return String.join("\t",hour,service,"2adff959c001","NullPointerException","BillingApi.open(BillingApi.java:42)",""+count,first,last);
 }
 private static final List<String> FILE=List.of("checked=2027-01-02T10:28:00Z",
  line("2027-01-02T09","operations-core",3,"2027-01-02T09:10:00Z","2027-01-02T09:20:00Z"),
  line("2027-01-02T10","operations-core",9,"2027-01-02T10:01:00Z","2027-01-02T10:20:00Z"),
  line("2027-01-01T08","web",5,"2027-01-01T08:01:00Z","2027-01-01T08:20:00Z"));

 @Test @SuppressWarnings("unchecked") void theSameFailureOfTwoHoursIsOneRowAndAnOldOneIsLeftOut(){
  Map<String,Object> v=ServerErrors.view(ServerErrors.parse(FILE),NOW);
  assertEquals(12L,v.get("count"));assertEquals(true,v.get("running"));
  var rows=(List<Map<String,Object>>)v.get("kinds");
  assertEquals(1,rows.size());assertEquals(12L,rows.getFirst().get("count"));assertEquals("2adff959c001",rows.getFirst().get("version"));
  assertEquals("2027-01-02T09:10:00Z",rows.getFirst().get("firstAt"));assertEquals("2027-01-02T10:20:00Z",rows.getFirst().get("lastAt"));
 }
 @Test void aLineThatIsNotOursIsPassedOver(){
  var seen=ServerErrors.parse(List.of("checked=yesterday","free text about somebody",line("h","web",1,"x","y"),line("2027-01-02T10","Web; drop",1,"2027-01-02T10:01:00Z","2027-01-02T10:01:00Z"),
   "h\tweb\tv\tJean Dupont, 41\tplace\t1\t2027-01-02T10:01:00Z\t2027-01-02T10:01:00Z"));
  assertEquals(List.of(),seen.lines());assertNull(seen.checkedAt());
 }
 @Test void theFileIsFoundInTheFirstPlaceThatHasIt(@TempDir Path dir)throws Exception{
  assertNull(ServerErrors.read(List.of(dir)));
  Files.write(dir.resolve(ServerErrors.FILE),FILE);
  assertEquals(3,ServerErrors.read(List.of(dir.resolve("none"),dir)).lines().size());
 }
 @Test void manyFailuresInOneHourAndAWatchThatStoppedAreTold(){
  var seen=ServerErrors.parse(FILE);
  var told=ServerWatch.failures(seen,NOW,9);
  assertEquals(List.of("errors"),told.stream().map(ServerWatch.Finding::key).toList());
  assertTrue(told.getFirst().title().startsWith("9 failures")&&told.getFirst().title().contains(" / ")&&told.getFirst().title().length()<=200,told.getFirst().title());
  assertEquals(List.of(),ServerWatch.failures(seen,NOW,10));
  assertEquals(List.of(),ServerWatch.failures(seen,NOW,0),"0 switches it off");
  assertEquals(List.of(),ServerWatch.failures(null,NOW,1),"an installation without the watch is not told that it stopped");
  var late=ServerWatch.failures(seen,NOW.plus(Duration.ofHours(3)),10);
  assertEquals("error-watch",late.getFirst().key());assertTrue(late.getFirst().title().length()<=200);
 }
 @Test void memoryIsToldAtTheSecondLookOnly(){
  var w=new ServerWatch(null,null,null,null,(f,c,t,r)->true);
  Map<String,Object> full=Map.of("memoryTotalBytes",1000L,"memoryAvailableBytes",100L),fine=Map.of("memoryTotalBytes",1000L,"memoryAvailableBytes",500L);
  assertFalse(w.memoryFull(full,85));assertTrue(w.memoryFull(full,85));
  assertFalse(w.memoryFull(fine,85));assertFalse(w.memoryFull(full,85));assertFalse(w.memoryFull(Map.of(),85),"not read is no fault");
 }
}
