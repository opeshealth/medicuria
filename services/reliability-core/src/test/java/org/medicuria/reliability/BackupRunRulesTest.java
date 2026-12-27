package org.medicuria.reliability;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import java.nio.file.attribute.FileTime;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** What the backup page is told without a database: why a run failed, and the server's own nightly backup, where unknown stays unknown. */
class BackupRunRulesTest {
 private static BackupDestinations at(Path dir){return new BackupDestinations(null,null,List.of(new BackupDestinations.Destination("host-disk","LOCAL_DISK","Server",dir.toString())));}

 @Test void everyFailureIsSaidInBothLanguagesWithoutItsCode(){
  for(String code:List.of("interrupted","backup_key_unavailable","backup_credentials_unavailable","backup_reader_not_restricted","backup_storage_unavailable","backup_target_unknown","backup_failed","something_new")){
   String[] w=BackupRuns.words(code);
   assertEquals(2,w.length);assertNotEquals(w[0],w[1]);
   for(String s:w)assertTrue(s.endsWith(".")&&!s.contains("_"),s);
  }
  assertTrue(BackupRuns.words("interrupted")[0].contains("restarted"));
 }
 /** A database server without a free place, starting up or not answering is tried again; a refused password or a missing database is not. */
 @Test void onlyWhatPassesByItselfIsTriedAgain(){
  for(String s:List.of("53300","57P03","08001","08006"))assertTrue(LogicalBackupService.passes(s),s);
  for(String s:List.of("28P01","3D000","42501","null"))assertFalse(LogicalBackupService.passes(s),s);
 }
 @Test void aFolderThatCannotBeReadIsUnknownAndAnEmptyOneIsNone(@TempDir Path dir){
  assertEquals("UNKNOWN",at(dir.resolve("missing")).nightly().get("state"));
  assertEquals("UNKNOWN",new BackupDestinations(null,null,List.of()).nightly().get("state"));
  var none=at(dir).nightly();
  assertEquals("NONE",none.get("state"));assertNull(none.get("at"));assertNull(none.get("outsideCopy"));
 }
 @Test void theNewestNightlySetIsToldWithItsTimeAndItsOutsideCopy(@TempDir Path dir)throws Exception{
  Instant old=Instant.parse("2026-12-24T01:10:00Z"),last=Instant.parse("2026-12-25T01:10:00Z");
  Files.setLastModifiedTime(Files.writeString(dir.resolve("medicuria-20261225T010000Z.sha256"),"x"),FileTime.from(last));
  Files.setLastModifiedTime(Files.writeString(dir.resolve("medicuria-20261224T010000Z.sha256"),"x"),FileTime.from(old));
  Files.writeString(dir.resolve("medicuria-20261226T010000Z-clinical.dump.enc"),"a set without its checksum file is not complete");
  Files.writeString(dir.resolve("medicuria-server.status"),"outside-copy=FAILED\n");
  assertEquals(Map.of("state","FOUND","set","medicuria-20261225T010000Z","at",last.toString(),"outsideCopy","FAILED"),at(dir).nightly());
  Files.writeString(dir.resolve("medicuria-server.status"),"outside-copy=perhaps\n");
  assertNull(at(dir).nightly().get("outsideCopy"),"a word nobody knows is not passed on");
 }
}
