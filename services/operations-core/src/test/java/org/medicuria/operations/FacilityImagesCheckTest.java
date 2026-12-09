package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.WorkflowViolation;

/** The pure checks of the hospital print images: magic bytes, size cap, kinds and reasons. Synthetic bytes only. */
final class FacilityImagesCheckTest {
 static final byte[] PNG={(byte)0x89,'P','N','G',13,10,26,10,0,0,0,13,'I','H','D','R'};
 static final byte[] JPEG={(byte)0xFF,(byte)0xD8,(byte)0xFF,(byte)0xE0,0,16,'J','F','I','F',0};
 static String b64(byte[] b){return Base64.getEncoder().encodeToString(b);}
 static void refused(String code,Runnable r){assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());}

 @Test void magicBytesDecideTheTypeNotTheDeclaredName(){
  assertEquals("image/png",FacilityImages.sniff(PNG));
  assertEquals("image/jpeg",FacilityImages.sniff(JPEG));
  assertNull(FacilityImages.sniff("<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>".getBytes(StandardCharsets.UTF_8)));
  assertNull(FacilityImages.sniff("GIF89a......".getBytes(StandardCharsets.UTF_8)));
  assertNull(FacilityImages.sniff(new byte[]{(byte)0x89,'P','N','G'}));
  assertArrayEquals(PNG,FacilityImages.check("logo","image/png",b64(PNG)));
  assertArrayEquals(JPEG,FacilityImages.check("watermark","image/jpeg",b64(JPEG)));
  // a JPEG declared as PNG, or an SVG declared as PNG, is refused
  refused("invalid_setting_value",()->FacilityImages.check("seal","image/png",b64(JPEG)));
  refused("invalid_setting_value",()->FacilityImages.check("seal","image/png",b64("<svg onload=x></svg>".getBytes(StandardCharsets.UTF_8))));
  refused("invalid_setting_value",()->FacilityImages.check("seal","image/svg+xml",b64(PNG)));
  refused("invalid_setting_value",()->FacilityImages.check("seal","image/png","not base64!"));
  refused("invalid_setting_value",()->FacilityImages.check("seal","image/png",null));
 }
 @Test void oneMebibyteAtMost(){
  byte[] max=new byte[FacilityImages.MAX_BYTES];System.arraycopy(PNG,0,max,0,PNG.length);
  assertEquals(FacilityImages.MAX_BYTES,FacilityImages.check("logo","image/png",b64(max)).length);
  byte[] over=new byte[FacilityImages.MAX_BYTES+1];System.arraycopy(PNG,0,over,0,PNG.length);
  refused("invalid_setting_value",()->FacilityImages.check("logo","image/png",b64(over)));
 }
 @Test void onlyTheThreeKindsAndAReason(){
  assertEquals(java.util.List.of("logo","seal","watermark"),FacilityImages.KINDS);
  refused("not_found",()->FacilityImages.check("favicon","image/png",b64(PNG)));
  refused("not_found",()->FacilityImages.kind("../profile"));
  refused("invalid_setting_value",()->FacilityImages.reason("abc"));
  refused("invalid_setting_value",()->FacilityImages.reason("new\tlogo"));
  assertEquals("New logo from the board",FacilityImages.reason("  New logo from the board "));
  assertEquals(64,FacilityImages.sha256(PNG).length());
 }
}
