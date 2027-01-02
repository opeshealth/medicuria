package org.medicuria.hr;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Iterator;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.MemoryCacheImageInputStream;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import org.medicuria.hr.domain.Domain.Violation;

/**
 * Turns the file somebody sent into the two small JPEG pictures that are kept: the portrait and the one for lists. The type is told by the content,
 * never by the name. The pixels are drawn again on an empty picture, so the place, the camera and everything else the file carried is gone. A phone
 * notes how it was held instead of turning the picture: that note is read first, and the picture is turned.
 */
final class StaffPicture {
 private StaffPicture(){}
 /** Largest portrait kept: about three times the frame of the identity card, sharp on paper. */
 static final int WIDTH=480,HEIGHT=600,SMALL=96;
 /** A tiny file can unfold to a picture that fills the memory: the size is read before anything is decoded. */
 private static final long MOST_PIXELS=60_000_000L;
 record Kept(byte[] content,byte[] thumbnail,int width,int height){}

 static Kept of(byte[] file){
  String type=FileSignature.matches("image/jpeg",file)?"jpeg":FileSignature.matches("image/png",file)?"png":null;
  if(type==null)throw new Violation("photo_type_refused");
  try{
   BufferedImage read=upright(read(type,file),type.equals("jpeg")?orientation(file):1);
   double k=Math.min(1,Math.min((double)WIDTH/read.getWidth(),(double)HEIGHT/read.getHeight()));
   BufferedImage portrait=draw(read,0,0,read.getWidth(),read.getHeight(),Math.max(1,(int)Math.round(read.getWidth()*k)),Math.max(1,(int)Math.round(read.getHeight()*k)));
   // The square of a list is cut from the upper part: a face stands above the middle of a portrait.
   int side=Math.min(portrait.getWidth(),portrait.getHeight());
   BufferedImage small=draw(portrait,(portrait.getWidth()-side)/2,(portrait.getHeight()-side)/4,side,side,SMALL,SMALL);
   return new Kept(jpeg(portrait,.86f),jpeg(small,.8f),portrait.getWidth(),portrait.getHeight());
  }catch(IOException|IndexOutOfBoundsException|IllegalArgumentException|NegativeArraySizeException e){throw new Violation("photo_unreadable");}
 }
 private static BufferedImage read(String type,byte[] file)throws IOException{
  Iterator<ImageReader> readers=ImageIO.getImageReadersByFormatName(type);
  if(!readers.hasNext())throw new IOException("no reader");
  ImageReader reader=readers.next();
  try(var in=new MemoryCacheImageInputStream(new ByteArrayInputStream(file))){
   reader.setInput(in,true,true);
   int w=reader.getWidth(0),h=reader.getHeight(0);
   if((long)w*h>MOST_PIXELS)throw new Violation("photo_too_many_pixels");
   ImageReadParam p=reader.getDefaultReadParam();
   int step=Math.max(1,Math.min(w,h)/(2*HEIGHT));   // a large photo is read at a fraction, still twice the size kept
   p.setSourceSubsampling(step,step,0,0);
   BufferedImage image=reader.read(0,p);
   if(image==null)throw new IOException("no picture");
   return image;
  }finally{reader.dispose();}
 }
 /** A part of the picture on a new white one of the given size; halved step by step, or a strong reduction looks jagged. */
 private static BufferedImage draw(BufferedImage from,int x,int y,int w,int h,int toW,int toH){
  BufferedImage now=from;int cx=x,cy=y,cw=w,ch=h;
  while(true){
   int nw=Math.max(toW,(cw+1)/2),nh=Math.max(toH,(ch+1)/2);
   BufferedImage next=new BufferedImage(nw,nh,BufferedImage.TYPE_INT_RGB);
   Graphics2D g=next.createGraphics();
   g.setColor(Color.WHITE);g.fillRect(0,0,nw,nh);
   g.setRenderingHint(RenderingHints.KEY_INTERPOLATION,RenderingHints.VALUE_INTERPOLATION_BILINEAR);
   g.drawImage(now,0,0,nw,nh,cx,cy,cx+cw,cy+ch,null);g.dispose();
   if(nw==toW&&nh==toH)return next;
   now=next;cx=0;cy=0;cw=nw;ch=nh;
  }
 }
 private static byte[] jpeg(BufferedImage image,float quality)throws IOException{
  ImageWriter writer=ImageIO.getImageWritersByFormatName("jpeg").next();
  ByteArrayOutputStream bytes=new ByteArrayOutputStream();
  try(var out=new MemoryCacheImageOutputStream(bytes)){
   writer.setOutput(out);
   ImageWriteParam p=writer.getDefaultWriteParam();
   p.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);p.setCompressionQuality(quality);
   writer.write(null,new IIOImage(image,null,null),p);
  }finally{writer.dispose();}
  return bytes.toByteArray();
 }
 /** The eight ways of the Exif standard: 3 is upside down, 6 and 8 are on the side, the even ones 2, 4, 5 and 7 are mirrored too. */
 static BufferedImage upright(BufferedImage in,int how){
  if(how<2||how>8)return in;
  int w=in.getWidth(),h=in.getHeight();boolean side=how>=5;
  BufferedImage out=new BufferedImage(side?h:w,side?w:h,BufferedImage.TYPE_INT_RGB);
  for(int y=0;y<h;y++)for(int x=0;x<w;x++){
   int tx,ty;
   switch(how){
    case 2->{tx=w-1-x;ty=y;}
    case 3->{tx=w-1-x;ty=h-1-y;}
    case 4->{tx=x;ty=h-1-y;}
    case 5->{tx=y;ty=x;}
    case 6->{tx=h-1-y;ty=x;}
    case 7->{tx=h-1-y;ty=w-1-x;}
    default->{tx=y;ty=w-1-x;}
   }
   out.setRGB(tx,ty,in.getRGB(x,y));
  }
  return out;
 }
 /** The note of a JPEG on how the phone was held (Exif tag 0x0112); 1, upright, when there is none or it cannot be read. */
 static int orientation(byte[] b){
  int at=2;
  while(at+4<=b.length&&(b[at]&255)==0xFF){
   int mark=b[at+1]&255,length=(b[at+2]&255)<<8|(b[at+3]&255);
   if(mark==0xDA||length<2)return 1;
   int start=at+4,end=Math.min(b.length,at+2+length);
   if(mark==0xE1&&end-start>=14&&b[start]=='E'&&b[start+1]=='x'&&b[start+2]=='i'&&b[start+3]=='f'){
    int tiff=start+6;boolean little=b[tiff]=='I';
    long first=number(b,tiff+4,4,little,end);
    if(first<8||tiff+first+2>end)return 1;
    int dir=(int)(tiff+first),count=(int)number(b,dir,2,little,end);
    for(int i=0;i<count;i++){
     int entry=dir+2+i*12;
     if(entry+12>end)return 1;
     if(number(b,entry,2,little,end)==0x0112){int v=(int)number(b,entry+8,2,little,end);return v>=1&&v<=8?v:1;}
    }
    return 1;
   }
   at+=2+length;
  }
  return 1;
 }
 private static long number(byte[] b,int at,int size,boolean little,int end){
  if(at<0||at+size>end)return -1;
  long v=0;
  for(int i=0;i<size;i++)v=v<<8|(b[at+(little?size-1-i:i)]&255);
  return v;
 }
}
