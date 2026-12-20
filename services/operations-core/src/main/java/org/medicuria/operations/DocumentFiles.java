package org.medicuria.operations;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * The files of the document store (owner decision 19 Dec 2026), on the hospital's backup server or backup drive. The root is the setting
 * MEDICURIA_DOCUMENT_STORE_ROOT (medicuria.ops.document-store.root), chosen at installation: a mounted local backup drive or a network
 * backup share. There is no default path: with no root, uploads and downloads answer 503 document_store_not_configured.
 * A file lives at {@code <root>/sha256/<aa>/<bb>/<sha256>}: the same bytes are kept once. It is written to a temporary file in the same
 * folder, fsynced, then moved into place atomically, and the folder is fsynced too. Nothing here ever deletes or overwrites a stored file.
 * Reading re-computes the SHA-256 and refuses the file (document_integrity_failed) when it no longer matches.
 */
@Component
public class DocumentFiles {
 private final Path root;
 public DocumentFiles(@Value("${medicuria.ops.document-store.root:}")String root){
  this.root=root==null||root.isBlank()?null:Path.of(root.strip()).toAbsolutePath().normalize();
 }
 /** True when the root is set, exists and is a writable folder. */
 public boolean ready(){return root!=null&&Files.isDirectory(root)&&Files.isWritable(root);}
 private Path root(){
  if(root==null)throw new WorkflowViolation("document_store_not_configured");
  if(!Files.isDirectory(root))throw new WorkflowViolation("document_store_unavailable");
  return root;
 }
 static void checkSha(String sha){if(sha==null||!sha.matches("[a-f0-9]{64}"))throw new WorkflowViolation("invalid_document");}
 Path pathOf(String sha){
  checkSha(sha);
  Path p=root().resolve("sha256").resolve(sha.substring(0,2)).resolve(sha.substring(2,4)).resolve(sha).normalize();
  if(!p.startsWith(root))throw new WorkflowViolation("invalid_document");
  return p;
 }
 /** Keeps the bytes under their SHA-256. A file already there with the right content is kept as it is (same bytes, same name). */
 public void write(String sha,byte[] bytes){
  if(!sha.equals(AdminRecordStore.sha256(bytes)))throw new WorkflowViolation("content_digest_mismatch");
  Path target=pathOf(sha);
  try{
   Path dir=Files.createDirectories(target.getParent());
   if(Files.isRegularFile(target)){
    if(sha.equals(AdminRecordStore.sha256(Files.readAllBytes(target))))return;
    // A damaged copy is never overwritten in place: it is set aside under a new name for the administrator, then rewritten.
    Files.move(target,dir.resolve(sha+".damaged-"+UUID.randomUUID()),StandardCopyOption.ATOMIC_MOVE);
   }
   Path tmp=dir.resolve("."+sha+"."+UUID.randomUUID()+".tmp");
   try(FileChannel ch=FileChannel.open(tmp,StandardOpenOption.CREATE_NEW,StandardOpenOption.WRITE)){
    ByteBuffer buf=ByteBuffer.wrap(bytes);
    while(buf.hasRemaining())ch.write(buf);
    ch.force(true);
   }
   try{Files.move(tmp,target,StandardCopyOption.ATOMIC_MOVE);}
   catch(IOException e){Files.deleteIfExists(tmp);throw e;}
   syncFolder(dir);
  }catch(IOException e){throw new WorkflowViolation("document_store_unavailable");}
 }
 private static void syncFolder(Path dir){
  // Not every file system lets a folder be opened for fsync (Windows, some network shares); the file itself is already forced.
  try(FileChannel ch=FileChannel.open(dir,StandardOpenOption.READ)){ch.force(true);}catch(IOException|UnsupportedOperationException ignored){}
 }
 /** The stored bytes, only when their SHA-256 still matches. */
 public byte[] read(String sha){
  Path p=pathOf(sha);
  byte[] b;
  try{b=Files.readAllBytes(p);}
  catch(NoSuchFileException e){throw new WorkflowViolation("document_integrity_failed");}
  catch(IOException e){throw new WorkflowViolation("document_store_unavailable");}
  if(!sha.equals(AdminRecordStore.sha256(b)))throw new WorkflowViolation("document_integrity_failed");
  return b;
 }
}
