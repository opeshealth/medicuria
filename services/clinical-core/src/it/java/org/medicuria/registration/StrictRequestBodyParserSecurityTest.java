package org.medicuria.registration;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

/** ASVS 5.1.3 / 5.2.x / CWE-176: the shared closed-body parser used by the registry, diagnosis, bed, ADT, attachment,
 *  observation-governance and emergency-intake handlers must refuse malformed UTF-8 instead of silently substituting U+FFFD. */
class StrictRequestBodyParserSecurityTest {
 private static byte[] bytes(int... b){byte[] r=new byte[b.length];for(int i=0;i<b.length;i++)r[i]=(byte)b[i];return r;}
 private static byte[] withValue(byte[] value){
  byte[] pre="{\"display\":\"".getBytes(StandardCharsets.UTF_8),post="\"}".getBytes(StandardCharsets.UTF_8);
  byte[] out=new byte[pre.length+value.length+post.length];
  System.arraycopy(pre,0,out,0,pre.length);System.arraycopy(value,0,out,pre.length,value.length);System.arraycopy(post,0,out,pre.length+value.length,post.length);
  return out;
 }
 @Test void validMultibyteUtf8StillParses(){
  var m=PatientRegistryHttpHandler.parse(withValue("Aké Étienne 中".getBytes(StandardCharsets.UTF_8)));
  assertEquals("Aké Étienne 中",m.get("display"));
 }
 @Test void invalidUtf8IsRefusedNotReplaced(){
  assertThrows(IllegalArgumentException.class,()->PatientRegistryHttpHandler.parse(withValue(bytes(0xFF))));            // never valid
  assertThrows(IllegalArgumentException.class,()->PatientRegistryHttpHandler.parse(withValue(bytes(0xC0,0x80))));      // overlong NUL
  assertThrows(IllegalArgumentException.class,()->PatientRegistryHttpHandler.parse(withValue(bytes(0xC3))));            // truncated sequence
  assertThrows(IllegalArgumentException.class,()->PatientRegistryHttpHandler.parse(withValue(bytes(0x80))));            // lone continuation
  assertThrows(IllegalArgumentException.class,()->PatientRegistryHttpHandler.parse(withValue(bytes(0xED,0xA0,0x80)))); // encoded surrogate
 }
 @Test void structuralAbuseStaysRefused(){
  assertThrows(IllegalArgumentException.class,()->PatientRegistryHttpHandler.parse("{\"a\":1,\"a\":2}".getBytes(StandardCharsets.UTF_8)));
  assertThrows(RuntimeException.class,()->PatientRegistryHttpHandler.parse("{\"a\":{\"b\":1}}".getBytes(StandardCharsets.UTF_8)));
  assertThrows(IllegalArgumentException.class,()->PatientRegistryHttpHandler.parse("{\"a\":1} x".getBytes(StandardCharsets.UTF_8)));
 }
}
