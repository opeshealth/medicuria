package org.medicuria.reliability;

import static org.junit.jupiter.api.Assertions.*;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;

/**
 * When the server watch warns: silent services, a full disk, the certificate and the nightly backup; one notice per
 * subject and day. Needs no database.
 */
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
 @Test void aStoppedWorkerIsNamedByWhatStopsForTheHospital(){
  var w=watch((f,c,t,r)->true);
  w.services(List.of(probe("m13-feed-relay",true)));w.services(List.of(probe("m13-feed-relay",false)));
  String title=w.services(List.of(probe("m13-feed-relay",false))).getFirst().title();
  assertTrue(title.startsWith("Prescriptions no longer reach the pharmacy")&&!title.contains("m13"),title);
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
  assertEquals("nightly-unseen",ServerWatch.nightly(null,NOW,30).getFirst().key(),"a backup nobody can see is told, or a failed one stays unknown");
  assertTrue(ServerWatch.nightly(null,NOW,0).isEmpty());
  assertTrue(ServerWatch.nightly(NOW.minus(Duration.ofHours(29)),NOW,30).isEmpty());
  assertEquals(1,ServerWatch.nightly(NOW.minus(Duration.ofHours(31)),NOW,30).size());
  assertEquals(1,ServerWatch.nightly(Instant.EPOCH,NOW,30).size());
  assertTrue(ServerWatch.nightly(Instant.EPOCH,NOW,0).isEmpty(),"0 switches it off");
 }
 @Test void aFailedNightAndACopyThatIsNotMadeAreReported(){
  assertEquals(1,ServerWatch.lastNight("FAILED").size());assertTrue(ServerWatch.lastNight("OK").isEmpty());assertTrue(ServerWatch.lastNight(null).isEmpty());
  assertTrue(ServerWatch.copyPlace("offsite","OFFSITE",true,false).isEmpty());
  for(String kind:List.of("LOCAL_DISK","NETWORK_SHARE","OFFSITE",""))for(boolean connected:new boolean[]{true,false}){
   var f=ServerWatch.copyPlace("place",kind,connected,true);
   assertEquals("copy-place",f.getFirst().key());assertTrue(f.getFirst().title().length()<=200&&f.getFirst().title().contains(" / "),f.getFirst().title());
  }
  for(var f:List.of(ServerWatch.lastNight("FAILED"),ServerWatch.nightly(null,NOW,30)))assertTrue(f.getFirst().title().length()<=200&&f.getFirst().title().contains(" / "),f.getFirst().title());
 }
 @Test void aCopyThatDidNotLeaveTheServerAndThePublicCertificateAreReported(){
  assertTrue(ServerWatch.outsideCopy("OK").isEmpty());
  assertTrue(ServerWatch.outsideCopy("NOT_WANTED").isEmpty(),"the hospital chose this in writing");
  assertTrue(ServerWatch.outsideCopy(null).isEmpty(),"the nightly script never ran: its own notice says so");
  assertEquals(1,ServerWatch.outsideCopy("FAILED").size());assertEquals(1,ServerWatch.outsideCopy("NONE").size());
  assertTrue(ServerWatch.publicCertificate(null,NOW,30).isEmpty());assertTrue(ServerWatch.publicCertificate("not a date",NOW,30).isEmpty());
  assertTrue(ServerWatch.publicCertificate("2027-03-01T00:00:00Z",NOW,30).isEmpty());
  assertTrue(ServerWatch.publicCertificate("2027-01-05T00:00:00Z",NOW,30).getFirst().title().contains("2027-01-05"));
  for(var f:List.of(ServerWatch.outsideCopy("FAILED"),ServerWatch.outsideCopy("NONE"),ServerWatch.publicCertificate("2027-01-05T00:00:00Z",NOW,30),
    ServerWatch.certificate(NOW,NOW,30),ServerWatch.nightly(Instant.EPOCH,NOW,30),ServerWatch.nightly(NOW.minus(Duration.ofDays(40)),NOW,720)))
   assertTrue(f.getFirst().title().length()<=200&&f.getFirst().title().contains(" / "),f.getFirst().title());
 }
 @Test void theStatusFileOfTheNightlyScriptIsRead(@org.junit.jupiter.api.io.TempDir java.nio.file.Path dir)throws Exception{
  java.nio.file.Files.writeString(dir.resolve("medicuria-server.status"),"outside-copy=FAILED\npublic-certificate-ends=2027-01-05T00:00:00Z\n");
  var places=new BackupDestinations(null,null,List.of(new BackupDestinations.Destination("host-disk","LOCAL_DISK","Server",dir.toString())));
  var w=new ServerWatch(null,null,null,places,(f,c,t,r)->true);
  assertEquals(Map.of("outside-copy","FAILED","public-certificate-ends","2027-01-05T00:00:00Z"),w.serverStatus());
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
