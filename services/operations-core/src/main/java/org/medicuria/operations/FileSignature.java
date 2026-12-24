package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * Does a file look like the type it says it is? Its first bytes are compared with the known mark of the type. A type without a known mark is
 * accepted unless the bytes are a program or a web page. This is not a virus scan.
 */
final class FileSignature {
 private FileSignature(){}
 private static boolean at(byte[] b,int from,int... mark){
  if(b.length<from+mark.length)return false;
  for(int i=0;i<mark.length;i++)if((b[from+i]&255)!=mark[i])return false;
  return true;
 }
 private static boolean text(byte[] b,int from,String mark){
  return b.length>=from+mark.length()&&new String(b,from,mark.length(),StandardCharsets.ISO_8859_1).equals(mark);
 }
 /** True when the first bytes fit the media type. An unknown type passes unless it is a program or a web page. */
 static boolean matches(String mediaType,byte[] b){
  if(mediaType==null||b==null||b.length==0)return false;
  return switch(mediaType.toLowerCase(Locale.ROOT)){
   case "image/jpeg"->at(b,0,0xFF,0xD8,0xFF);
   case "image/png"->at(b,0,0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A);
   case "image/webp"->text(b,0,"RIFF")&&text(b,8,"WEBP");
   // Some writers put a few bytes before the mark; readers accept it within the first 1024 bytes.
   case "application/pdf"->new String(b,0,Math.min(b.length,1024),StandardCharsets.ISO_8859_1).contains("%PDF-");
   case "application/dicom"->text(b,128,"DICM");
   case "application/zip","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"->at(b,0,0x50,0x4B);
   default->!programOrPage(b);
  };
 }
 private static boolean programOrPage(byte[] b){
  if(text(b,0,"MZ")||at(b,0,0x7F,0x45,0x4C,0x46)||text(b,0,"#!"))return true;
  String start=new String(b,0,Math.min(b.length,512),StandardCharsets.ISO_8859_1).stripLeading().toLowerCase(Locale.ROOT);
  return start.startsWith("<!doctype")||start.startsWith("<html")||start.startsWith("<script")||start.startsWith("<svg")||start.startsWith("<?xml");
 }
 /** Longest base64 text a file of this many bytes can have: a longer one is refused before it is decoded. */
 static long base64Length(long bytes){return (bytes+2)/3*4;}
}
