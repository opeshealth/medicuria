package org.medicuria.reliability;

import static org.junit.jupiter.api.Assertions.*;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;

class ServerWatchTest {
 private static final Instant NOW=Instant.parse("2026-12-22T20:00:00Z");
 private static ServerWatch watch(BackupAlerts.Sink sink){return new ServerWatch(null,null,null,null,sink);}
 private static Map<String,Object> probe(String name,boolean up){return Map.of("name",name,"up",up);}

 @Test void aServiceIsReportedAfterTwoMissedAnswersAndOnlyWhenItEverAnswered(){
  var w=watch((f,c,t,r)->true);
  assertTrue(w.services(List.of(probe("operations-core",true),probe("nutrition-core",false))).isEmpty());
  assertTrue(w.services(List.of(probe("operations-core",false),probe("nutrition-core",false))).isEmpty(),"one missed answer may be a restart");
  assertEquals(List.of("service-operations-core"),w.services(List.of(probe("operations-core",false),probe("nutrition-core",false))).stream().map(ServerWatch.Finding::key).toList());
 }
 @Test void aNearlyFullDiskIsReportedAndAnUnreadableOneIsNot(){
  Map<String,Object> unread=new HashMap<>();unread.put("name","backups");unread.put("totalBytes",null);unread.put("freeBytes",null);
  var host=Map.<String,Object>of("disks",List.of(unread,Map.of("name","server","totalBytes",1000L,"freeBytes",199L)));
  assertEquals(List.of("disk-server"),ServerWatch.disks(host,20).stream().map(ServerWatch.Finding::key).toList());
  assertTrue(ServerWatch.disks(host,10).isEmpty());
 }
 @Test void theCertificateAndTheNightlySetHaveTheirLimits(){
  assertTrue(ServerWatch.certificate(null,NOW,30).isEmpty());
  assertTrue(ServerWatch.certificate(NOW.plus(Duration.ofDays(31)),NOW,30).isEmpty());
  assertTrue(ServerWatch.certificate(NOW.plus(Duration.ofDays(29)),NOW,30).getFirst().title().contains("2027-01-20"));
  assertTrue(ServerWatch.nightly(null,NOW,30).isEmpty(),"a folder that cannot be read says nothing");
  assertTrue(ServerWatch.nightly(NOW.minus(Duration.ofHours(29)),NOW,30).isEmpty());
  assertEquals(1,ServerWatch.nightly(NOW.minus(Duration.ofHours(31)),NOW,30).size());
  assertEquals(1,ServerWatch.nightly(Instant.EPOCH,NOW,30).size());
  assertTrue(ServerWatch.nightly(Instant.EPOCH,NOW,0).isEmpty(),"0 switches it off");
 }
 @Test void oneNoticePerSubjectAndDayAndARefusedOneIsTriedAgain(){
  UUID facility=UUID.randomUUID();var sent=new ArrayList<UUID>();boolean[] works={false};
  var w=watch((f,c,t,r)->{sent.add(c);return works[0];});
  var found=List.of(new ServerWatch.Finding("certificate","ends"));LocalDate day=LocalDate.of(2026,12,22);
  assertEquals(0,w.tell(facility,found,day));works[0]=true;
  assertEquals(1,w.tell(facility,found,day));assertEquals(0,w.tell(facility,found,day));
  assertEquals(2,sent.size());assertEquals(sent.get(0),sent.get(1),"the same command id, so a lost answer gives no second message");
  assertEquals(1,w.tell(facility,found,day.plusDays(1)));assertNotEquals(sent.get(1),sent.get(2));
 }
}
