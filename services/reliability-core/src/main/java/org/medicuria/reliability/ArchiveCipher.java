package org.medicuria.reliability;

import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.medicuria.reliability.domain.Domain.Violation;

/**
 * Streaming AES-256-GCM for backup archives, so neither a backup nor a restore holds a whole archive in memory.
 * <p>File: {@code MCBK3\n}, a 7-byte random nonce prefix and the 4-byte segment size, then segments. Each segment is the GCM ciphertext and
 * 16-byte tag of up to one segment of plain bytes. Its nonce is the prefix, the 4-byte segment counter and a last-segment flag, and its
 * associated data is the caller's binding (format, facility, key reference) followed by the header. A changed, swapped, dropped, reordered
 * or truncated segment therefore fails authentication; every failure is {@code backup_tampered} and no unauthenticated byte is ever returned.
 */
final class ArchiveCipher {
 static final byte[] MAGIC="MCBK3\n".getBytes(StandardCharsets.US_ASCII);
 static final int PREFIX=7,TAG=16,HEADER=MAGIC.length+PREFIX+4;
 static final int SEGMENT=1<<20,MIN_SEGMENT=1<<12,MAX_SEGMENT=1<<23;
 private ArchiveCipher(){}

 static byte[] nonce(byte[] prefix,int counter,boolean last){
  return ByteBuffer.allocate(12).put(prefix).putInt(counter).put((byte)(last?1:0)).array();
 }
 static Cipher cipher(int mode,byte[] key,byte[] prefix,int counter,boolean last,byte[] aad,byte[] header)throws GeneralSecurityException{
  Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
  c.init(mode,new SecretKeySpec(key,"AES"),new GCMParameterSpec(TAG*8,nonce(prefix,counter,last)));
  c.updateAAD(aad);c.updateAAD(header);
  return c;
 }

 /** Encrypts everything written to it into {@code out}. {@link #close()} writes the last segment and closes {@code out}. */
 static final class Writer extends OutputStream{
  private final OutputStream out;private final byte[] key,aad,prefix=new byte[PREFIX],header,buf;private int fill,counter;private boolean closed;
  Writer(OutputStream out,byte[] key,byte[] aad,SecureRandom random,int segment)throws IOException{
   if(segment<MIN_SEGMENT||segment>MAX_SEGMENT)throw new IllegalArgumentException("segment");
   this.out=out;this.key=key.clone();this.aad=aad.clone();this.buf=new byte[segment];
   random.nextBytes(prefix);
   header=ByteBuffer.allocate(HEADER).put(MAGIC).put(prefix).putInt(segment).array();
   out.write(header);
  }
  private void seal(boolean last)throws IOException{
   if(counter<0)throw new IOException("backup_too_large");
   try{out.write(cipher(Cipher.ENCRYPT_MODE,key,prefix,counter,last,aad,header).doFinal(buf,0,fill));}
   catch(GeneralSecurityException e){throw new IllegalStateException("backup_encryption_failed",e);}
   counter++;fill=0;
  }
  @Override public void write(int b)throws IOException{write(new byte[]{(byte)b},0,1);}
  @Override public void write(byte[] b,int off,int len)throws IOException{
   if(closed)throw new IOException("closed");
   while(len>0){
    if(fill==buf.length)seal(false);                       // only sealed as not-last once more data is known to follow
    int n=Math.min(len,buf.length-fill);System.arraycopy(b,off,buf,fill,n);fill+=n;off+=n;len-=n;
   }
  }
  @Override public void close()throws IOException{
   if(closed)return;closed=true;
   try{seal(true);}finally{Arrays.fill(buf,(byte)0);out.close();}
  }
 }

 /** Decrypts an archive written by {@link Writer}. Any failure, including a missing last segment, is {@code backup_tampered}. */
 static final class Reader extends InputStream{
  private final InputStream in;private final byte[] key,aad,prefix,header,block;private byte[] plain=new byte[0];private int pos,counter;private boolean done;
  private int pending=-1;                                    // one byte read ahead to know whether a block is the last one
  Reader(InputStream in,byte[] key,byte[] aad)throws IOException{
   this.in=in;this.key=key.clone();this.aad=aad.clone();
   header=in.readNBytes(HEADER);
   if(header.length!=HEADER||!Arrays.equals(Arrays.copyOf(header,MAGIC.length),MAGIC))throw new Violation("backup_tampered");
   prefix=Arrays.copyOfRange(header,MAGIC.length,MAGIC.length+PREFIX);
   int segment=ByteBuffer.wrap(header,MAGIC.length+PREFIX,4).getInt();
   if(segment<MIN_SEGMENT||segment>MAX_SEGMENT)throw new Violation("backup_tampered");
   block=new byte[segment+TAG];
   pending=in.read();
   if(pending<0)throw new Violation("backup_tampered");
  }
  /** Decrypts the next block. The position and the "last block" mark are part of the check, so a cut, reordered or changed archive is refused. */
  private boolean next()throws IOException{
   if(done)return false;
   block[0]=(byte)pending;
   int n=1+in.readNBytes(block,1,block.length-1);
   pending=n==block.length?in.read():-1;
   boolean last=pending<0;
   if(n<TAG||counter<0)throw new Violation("backup_tampered");
   try{plain=cipher(Cipher.DECRYPT_MODE,key,prefix,counter,last,aad,header).doFinal(block,0,n);}
   catch(GeneralSecurityException e){throw new Violation("backup_tampered");}
   counter++;pos=0;done=last;
   return true;
  }
  @Override public int read()throws IOException{byte[] one=new byte[1];int n=read(one,0,1);return n<0?-1:one[0]&0xff;}
  @Override public int read(byte[] b,int off,int len)throws IOException{
   if(len==0)return 0;
   while(pos==plain.length)if(!next())return -1;
   int n=Math.min(len,plain.length-pos);System.arraycopy(plain,pos,b,off,n);pos+=n;return n;
  }
  /** Reads and authenticates everything left, up to and including the last segment. */
  void drain()throws IOException{byte[] b=new byte[65536];while(read(b,0,b.length)>=0){}}
  @Override public void close()throws IOException{in.close();}
 }
}
