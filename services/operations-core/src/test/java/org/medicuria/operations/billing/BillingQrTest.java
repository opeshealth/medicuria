package org.medicuria.operations.billing;

import static org.junit.jupiter.api.Assertions.*;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

/** The QR code printed on billing copies: error correction against the published example, fixed patterns, sizes and the length limit. Pure, no database. */
final class BillingQrTest {
 private static byte[] bytes(int... v){byte[] b=new byte[v.length];for(int i=0;i<v.length;i++)b[i]=(byte)v[i];return b;}

 /** Version 1-M "HELLO WORLD", the worked example of the standard's tutorials. */
 @Test void errorCorrectionMatchesThePublishedExample(){
  byte[] data=bytes(32,91,11,120,209,114,220,77,67,64,236,17,236,17,236,17);
  assertArrayEquals(bytes(196,35,39,119,235,215,231,226,93,23),BillingQr.remainder(data,BillingQr.divisor(10)));
 }
 @Test void theFixedPatternsAreInPlace(){
  boolean[][] q=BillingQr.encode("https://medicuria.hospital:13443/verify?doc=3f2b8c1a-1111-4222-8333-444455556666&sig=A1B2C3D4E5F60708");
  int n=q.length;assertEquals(0,(n-17)%4);
  for(int[] c:new int[][]{{3,3},{3,n-4},{n-4,3}}){
   assertTrue(q[c[0]][c[1]]);assertFalse(q[c[0]][c[1]+2]);assertTrue(q[c[0]][c[1]+3]);
  }
  for(int i=8;i<n-8;i++)assertEquals(i%2==0,q[6][i],"timing row "+i);
  assertTrue(q[n-8][8],"the dark module");
  // level M, mask 0: 101010000010010, most significant bit first along row 8
  String format=IntStream.of(0,1,2,3,4,5,7,8).mapToObj(x->q[8][x]?"1":"0").reduce("",String::concat);
  assertEquals("10101000",format);
 }
 @Test void aTextThatDoesNotFitGivesNoCode(){
  assertNotNull(BillingQr.encode("x".repeat(180)));
  assertNull(BillingQr.encode("x".repeat(181)));
  assertNull(BillingQr.svg("x".repeat(400)));
  assertTrue(BillingQr.svg("abc").startsWith("<svg "));
 }
}
