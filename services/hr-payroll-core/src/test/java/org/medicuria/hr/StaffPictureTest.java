package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.medicuria.hr.domain.Domain.Violation;

/** What is kept of a photo of a member of staff: small, upright, and nothing of the original file but the picture. */
class StaffPictureTest {
 /** Left half red, right half blue. */
 static BufferedImage halves(int w,int h){
  var i=new BufferedImage(w,h,BufferedImage.TYPE_INT_RGB);
  for(int y=0;y<h;y++)for(int x=0;x<w;x++)i.setRGB(x,y,(x<w/2?Color.RED:Color.BLUE).getRGB());
  return i;
 }
 static byte[] file(BufferedImage i,String type)throws Exception{var o=new ByteArrayOutputStream();assertTrue(ImageIO.write(i,type,o));return o.toByteArray();}
 /** The JPEG with a note on how the phone was held and a place, as a phone writes them. */
 static byte[] withNote(byte[] jpeg,int how){
  byte[] place="GPS-SYNTHETIC-PLACE".getBytes(StandardCharsets.US_ASCII);
  byte[] tiff=new byte[8+2+12+4+place.length];
  tiff[0]='M';tiff[1]='M';tiff[3]=42;tiff[7]=8;tiff[9]=1;tiff[10]=1;tiff[11]=0x12;tiff[13]=3;tiff[17]=1;tiff[19]=(byte)how;
  System.arraycopy(place,0,tiff,26,place.length);
  int length=2+6+tiff.length;
  var o=new ByteArrayOutputStream();
  o.write(0xFF);o.write(0xD8);o.write(0xFF);o.write(0xE1);o.write(length>>8);o.write(length&255);
  o.writeBytes("Exif\0\0".getBytes(StandardCharsets.US_ASCII));o.writeBytes(tiff);o.write(jpeg,2,jpeg.length-2);
  return o.toByteArray();
 }
 static BufferedImage picture(byte[] b)throws Exception{return ImageIO.read(new ByteArrayInputStream(b));}
 static boolean red(int rgb){return (rgb>>16&255)>150&&(rgb&255)<100;}

 @Test void aLargePhotoBecomesSmallAndKeepsItsShape()throws Exception{
  var k=StaffPicture.of(file(halves(3000,4000),"png"));
  assertEquals(450,k.width());assertEquals(600,k.height());
  assertEquals(450,picture(k.content()).getWidth());
  assertEquals(96,picture(k.thumbnail()).getWidth());assertEquals(96,picture(k.thumbnail()).getHeight());
  assertTrue(FileSignature.matches("image/jpeg",k.content()));
 }
 @Test void thePlaceAndTheCameraAreGoneAndTheSidewaysPhotoStandsUp()throws Exception{
  byte[] sent=withNote(file(halves(400,300),"jpeg"),6);
  assertEquals(6,StaffPicture.orientation(sent));
  assertTrue(new String(sent,StandardCharsets.ISO_8859_1).contains("GPS-SYNTHETIC-PLACE"));
  var k=StaffPicture.of(sent);
  String kept=new String(k.content(),StandardCharsets.ISO_8859_1)+new String(k.thumbnail(),StandardCharsets.ISO_8859_1);
  assertFalse(kept.contains("Exif"));assertFalse(kept.contains("GPS-SYNTHETIC-PLACE"));
  assertEquals(300,k.width());assertEquals(400,k.height());
  // Turned a quarter to the right: what was left is now on top.
  assertTrue(red(picture(k.content()).getRGB(150,40)));assertFalse(red(picture(k.content()).getRGB(150,360)));
 }
 @Test void theContentDecidesAndNotTheName()throws Exception{
  for(byte[] b:new byte[][]{"%PDF-1.7".getBytes(),"<svg xmlns='x'/>".getBytes(),"GIF89a".getBytes(),{}})
   assertEquals("photo_type_refused",assertThrows(Violation.class,()->StaffPicture.of(b)).code());
  byte[] cut=java.util.Arrays.copyOf(file(halves(300,300),"png"),40);
  assertEquals("photo_unreadable",assertThrows(Violation.class,()->StaffPicture.of(cut)).code());
 }
 @Test void aTinyFileThatUnfoldsToAHugePictureIsRefusedBeforeItIsRead()throws Exception{
  byte[] b=file(halves(20,20),"png");
  // Width and height stand in the first block of a PNG, followed by its check number.
  java.nio.ByteBuffer.wrap(b).putInt(16,50000).putInt(20,50000);
  var crc=new java.util.zip.CRC32();crc.update(b,12,17);java.nio.ByteBuffer.wrap(b).putInt(29,(int)crc.getValue());
  assertEquals("photo_too_many_pixels",assertThrows(Violation.class,()->StaffPicture.of(b)).code());
 }
 @Test void aBrokenNoteIsIgnored(){
  assertEquals(1,StaffPicture.orientation(new byte[]{(byte)0xFF,(byte)0xD8,(byte)0xFF,(byte)0xE1,0,(byte)200,'E','x','i','f',0,0,'M','M',0,42,0,0,0,(byte)255}));
  assertEquals(1,StaffPicture.orientation(new byte[]{(byte)0xFF,(byte)0xD8}));
 }
}
