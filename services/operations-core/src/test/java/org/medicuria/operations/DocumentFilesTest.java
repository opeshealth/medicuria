package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.medicuria.operations.domain.WorkflowViolation;

/** The document store's files on the backup drive (V1140): hash path, atomic write, hash check on read, no fixed root, nothing deleted. */
class DocumentFilesTest {
 private static String code(Runnable r){return assertThrows(WorkflowViolation.class,r::run).getMessage();}

 @Test void noRootMeansNotConfigured(){
  var f=new DocumentFiles("");
  assertFalse(f.ready());
  byte[] b="x".getBytes(StandardCharsets.UTF_8);
  assertEquals("document_store_not_configured",code(()->f.write(AdminRecordStore.sha256(b),b)));
  assertEquals("document_store_not_configured",code(()->f.read(AdminRecordStore.sha256(b))));
 }

 @Test void missingFolderIsUnavailable(@TempDir Path dir){
  var f=new DocumentFiles(dir.resolve("not-mounted").toString());
  assertFalse(f.ready());
  byte[] b="x".getBytes(StandardCharsets.UTF_8);
  assertEquals("document_store_unavailable",code(()->f.write(AdminRecordStore.sha256(b),b)));
 }

 @Test void writesUnderHashPathAndReadsBack(@TempDir Path dir)throws Exception{
  var f=new DocumentFiles(dir.toString());
  assertTrue(f.ready());
  byte[] b="a photo".getBytes(StandardCharsets.UTF_8);
  String sha=AdminRecordStore.sha256(b);
  f.write(sha,b);
  Path p=dir.resolve("sha256").resolve(sha.substring(0,2)).resolve(sha.substring(2,4)).resolve(sha);
  assertArrayEquals(b,Files.readAllBytes(p));
  assertArrayEquals(b,f.read(sha));
  f.write(sha,b); // the same bytes again: kept once, no error
  try(var s=Files.list(p.getParent())){assertEquals(1,s.count(),"no temporary file is left behind");}
 }

 @Test void refusesBytesThatDoNotMatchTheirHash(@TempDir Path dir){
  var f=new DocumentFiles(dir.toString());
  byte[] b="one".getBytes(StandardCharsets.UTF_8);
  assertEquals("content_digest_mismatch",code(()->f.write(AdminRecordStore.sha256("two".getBytes(StandardCharsets.UTF_8)),b)));
 }

 @Test void aChangedFileIsNeverServed(@TempDir Path dir)throws Exception{
  var f=new DocumentFiles(dir.toString());
  byte[] b="original".getBytes(StandardCharsets.UTF_8);
  String sha=AdminRecordStore.sha256(b);
  f.write(sha,b);
  Files.writeString(f.pathOf(sha),"tampered");
  assertEquals("document_integrity_failed",code(()->f.read(sha)));
  // Storing the right bytes again sets the damaged copy aside (never deleted) and restores the file.
  f.write(sha,b);
  assertArrayEquals(b,f.read(sha));
  try(var s=Files.list(f.pathOf(sha).getParent())){assertEquals(2,s.count());}
 }

 @Test void aMissingFileFailsTheIntegrityCheck(@TempDir Path dir){
  var f=new DocumentFiles(dir.toString());
  assertEquals("document_integrity_failed",code(()->f.read("a".repeat(64))));
 }

 @Test void onlyHashNamesReachTheDisk(@TempDir Path dir){
  var f=new DocumentFiles(dir.toString());
  assertEquals("invalid_document",code(()->f.read("../../etc/passwd")));
  assertEquals("invalid_document",code(()->f.read("A".repeat(64))));
 }

 @Test void ownersSubjectsAndMediaTypeCodes(){
  assertEquals("image/jpeg",DocumentStore.mediaTypeOf("IMAGE_JPEG"));
  assertEquals("application/pdf",DocumentStore.mediaTypeOf("APPLICATION_PDF"));
  assertEquals("application/dicom",DocumentStore.mediaTypeOf("APPLICATION_DICOM"));
  DocumentStore.checkKey("ed-case","case:123");
  DocumentStore.checkKey("portal-message","0b8c1d2e-0000-4000-8000-000000000001");
  assertEquals("invalid_document",code(()->DocumentStore.checkKey("payroll","x")));
  assertEquals("invalid_document",code(()->DocumentStore.checkKey("incident","a/b")));
  assertEquals("invalid_document",code(()->DocumentStore.checkKey("imaging-study","")));
 }
}
