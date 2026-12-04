package org.medicuria.reliability;

import static org.junit.jupiter.api.Assertions.*;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Arrays;
import org.junit.jupiter.api.Test;
import org.medicuria.reliability.domain.Domain.Violation;

/** The streamed archive encryption: round trips at every boundary, and every change, swap, truncation or wrong binding is backup_tampered. */
class ArchiveCipherTest {
 static final int SEG=ArchiveCipher.MIN_SEGMENT;
 final SecureRandom random=new SecureRandom();
 final byte[] key=new byte[32],aad="medicuria-logical-backup/3|facility|k1".getBytes(StandardCharsets.UTF_8);
 ArchiveCipherTest(){random.nextBytes(key);}

 byte[] seal(byte[] plain)throws IOException{
  ByteArrayOutputStream out=new ByteArrayOutputStream();
  try(OutputStream w=new ArchiveCipher.Writer(out,key,aad,random,SEG)){
   for(int i=0;i<plain.length;i+=1000)w.write(plain,i,Math.min(1000,plain.length-i));   // uneven writes across segment edges
  }
  return out.toByteArray();
 }
 static byte[] open(byte[] sealed,byte[] key,byte[] aad)throws IOException{
  try(ArchiveCipher.Reader r=new ArchiveCipher.Reader(new ByteArrayInputStream(sealed),key,aad)){return r.readAllBytes();}
 }
 byte[] plain(int n){byte[] b=new byte[n];random.nextBytes(b);return b;}
 static String code(Executable e){try{e.run();return "NO_ERROR";}catch(Violation v){return v.code();}catch(Exception x){return x.toString();}}
 interface Executable{void run()throws Exception;}

 @Test void roundTripsEmptyExactAndUnevenSizes()throws IOException{
  for(int n:new int[]{0,1,SEG-1,SEG,SEG+1,3*SEG,3*SEG+17}){
   byte[] p=plain(n);byte[] s=seal(p);
   assertArrayEquals(p,open(s,key,aad),"size "+n);
   int segments=Math.max(1,(n+SEG-1)/SEG);
   assertEquals(ArchiveCipher.HEADER+n+segments*ArchiveCipher.TAG,s.length,"one tag per segment, size "+n);
  }
 }
 @Test void noPlaintextAndAFreshNonceEveryTime()throws IOException{
  byte[] p=("manifest.tsv tables/x.copy clinical-api ".repeat(500)).getBytes(StandardCharsets.UTF_8);
  byte[] a=seal(p),b=seal(p);
  assertFalse(new String(a,StandardCharsets.ISO_8859_1).contains("clinical-api"));
  assertFalse(Arrays.equals(a,b));
  assertTrue(new String(a,0,6,StandardCharsets.US_ASCII).equals("MCBK3\n"));
 }
 @Test void everyChangeIsTampered()throws IOException{
  byte[] s=seal(plain(3*SEG+5));
  int[] at={0,6,ArchiveCipher.HEADER-1,ArchiveCipher.HEADER,ArchiveCipher.HEADER+SEG+3,s.length-1};
  for(int i:at){byte[] t=s.clone();t[i]^=1;assertEquals("backup_tampered",code(()->open(t,key,aad)),"byte "+i);}
 }
 @Test void truncationAtASegmentEdgeDroppedOrSwappedSegmentsAreTampered()throws IOException{
  byte[] s=seal(plain(3*SEG));
  int block=SEG+ArchiveCipher.TAG,h=ArchiveCipher.HEADER;
  assertEquals("backup_tampered",code(()->open(Arrays.copyOf(s,h+2*block),key,aad)),"cut after the second of three segments");
  assertEquals("backup_tampered",code(()->open(Arrays.copyOf(s,h),key,aad)),"header only");
  assertEquals("backup_tampered",code(()->open(Arrays.copyOf(s,3),key,aad)),"short header");
  byte[] swapped=s.clone();
  System.arraycopy(s,h,swapped,h+block,block);System.arraycopy(s,h+block,swapped,h,block);
  assertEquals("backup_tampered",code(()->open(swapped,key,aad)));
  byte[] dropped=new byte[s.length-block];
  System.arraycopy(s,0,dropped,0,h);System.arraycopy(s,h+block,dropped,h,s.length-h-block);
  assertEquals("backup_tampered",code(()->open(dropped,key,aad)));
  byte[] extended=Arrays.copyOf(s,s.length+block);System.arraycopy(s,h,extended,s.length,block);
  assertEquals("backup_tampered",code(()->open(extended,key,aad)),"a segment appended after the last one");
 }
 @Test void anotherKeyOrBindingIsTampered()throws IOException{
  byte[] s=seal(plain(SEG+1));
  byte[] other=key.clone();other[0]^=1;
  assertEquals("backup_tampered",code(()->open(s,other,aad)));
  assertEquals("backup_tampered",code(()->open(s,key,"medicuria-logical-backup/3|other-facility|k1".getBytes(StandardCharsets.UTF_8))));
 }
 @Test void aSegmentSizeOutsideTheBoundsIsRefused(){
  assertThrows(IllegalArgumentException.class,()->new ArchiveCipher.Writer(new ByteArrayOutputStream(),key,aad,random,ArchiveCipher.MIN_SEGMENT-1));
  assertThrows(IllegalArgumentException.class,()->new ArchiveCipher.Writer(new ByteArrayOutputStream(),key,aad,random,ArchiveCipher.MAX_SEGMENT+1));
 }
}
