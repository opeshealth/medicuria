package org.medicuria.operations.billing;

import java.nio.charset.StandardCharsets;

/**
 * A small QR code writer (ISO/IEC 18004 model 2, byte mode, error correction M, versions 1 to 9) for the address printed on a billing copy.
 * It draws the real code as an SVG path; a text that does not fit gives null, and the copy then prints the address as text only.
 * No QR library is a dependency of this service, and none is added for one address. Mask pattern 0 is always used: every reader accepts any mask.
 */
final class BillingQr {
 private BillingQr(){}
 /** Error correction bytes per block and number of blocks at level M, by version (index 0 is unused). */
 private static final int[] ECC={0,10,16,26,18,24,16,18,22,22},BLOCKS={0,1,1,1,2,2,4,4,4,5};
 private static final int MAX_VERSION=9;

 /** Dark modules [row][column], or null when the text is too long. */
 static boolean[][] encode(String text){
  byte[] data=text.getBytes(StandardCharsets.UTF_8);
  int version=1;
  while(version<=MAX_VERSION&&dataBytes(version)<data.length+2)version++;   // 4 bits of mode and 8 bits of length, rounded up to whole bytes
  if(version>MAX_VERSION)return null;
  Grid g=new Grid(version);
  g.patterns(version);
  g.codewords(interleave(payload(data,dataBytes(version)),version));
  g.mask();
  return g.dark;
 }
 /** The code as an SVG drawing with its white margin; null when the text is too long. */
 static String svg(String text){
  boolean[][] q=encode(text);if(q==null)return null;
  int n=q.length;StringBuilder path=new StringBuilder();
  for(int y=0;y<n;y++)for(int x=0;x<n;x++)if(q[y][x])path.append('M').append(x+4).append(' ').append(y+4).append("h1v1h-1z");
  int size=n+8;
  return "<svg class=\"lh-qr\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 "+size+" "+size+"\" width=\"96\" height=\"96\" shape-rendering=\"crispEdges\" aria-hidden=\"true\">"+
   "<rect width=\""+size+"\" height=\""+size+"\" fill=\"#fff\"/><path fill=\"#000\" d=\""+path+"\"/></svg>";
 }

 private static int rawBytes(int version){
  int bits=(16*version+128)*version+64;
  if(version>=2){int align=version/7+2;bits-=(25*align-10)*align-55;if(version>=7)bits-=36;}
  return bits/8;
 }
 private static int dataBytes(int version){return rawBytes(version)-ECC[version]*BLOCKS[version];}

 /** Byte mode header, the text, the terminator and the standard padding. */
 private static byte[] payload(byte[] data,int capacity){
  byte[] out=new byte[capacity];
  out[0]=(byte)(0x40|data.length>>>4);
  out[1]=(byte)(data.length<<4);
  for(int i=0;i<data.length;i++){
   int b=data[i]&0xFF;
   out[i+1]|=(byte)(b>>>4);
   out[i+2]=(byte)(b<<4);
  }
  for(int i=data.length+2,k=0;i<capacity;i++,k++)out[i]=(byte)(k%2==0?0xEC:0x11);
  return out;
 }
 /** Splits the data into blocks, adds each block's error correction and interleaves them. */
 private static byte[] interleave(byte[] data,int version){
  int blocks=BLOCKS[version],ecc=ECC[version],raw=rawBytes(version),shortBlocks=blocks-raw%blocks,shortData=raw/blocks-ecc;
  byte[] divisor=divisor(ecc);
  byte[][] part=new byte[blocks][],check=new byte[blocks][];
  int at=0;
  for(int b=0;b<blocks;b++){
   int len=shortData+(b<shortBlocks?0:1);
   part[b]=java.util.Arrays.copyOfRange(data,at,at+len);at+=len;
   check[b]=remainder(part[b],divisor);
  }
  byte[] out=new byte[raw];int k=0;
  for(int i=0;i<=shortData;i++)for(int b=0;b<blocks;b++)if(i<part[b].length)out[k++]=part[b][i];
  for(int i=0;i<ecc;i++)for(int b=0;b<blocks;b++)out[k++]=check[b][i];
  return out;
 }

 // Reed-Solomon over GF(2^8) with 0x11D
 private static int multiply(int x,int y){
  int z=0;
  for(int i=7;i>=0;i--){z=(z<<1)^((z>>>7)*0x11D);z^=((y>>>i)&1)*x;}
  return z;
 }
 /** Generator polynomial of the Reed-Solomon code for this many error-correction bytes (without its leading 1). */
 static byte[] divisor(int degree){
  byte[] r=new byte[degree];r[degree-1]=1;int root=1;
  for(int i=0;i<degree;i++){
   for(int j=0;j<degree;j++){
    r[j]=(byte)multiply(r[j]&0xFF,root);
    if(j+1<degree)r[j]^=r[j+1];
   }
   root=multiply(root,2);
  }
  return r;
 }
 /** The error-correction bytes of one block. */
 static byte[] remainder(byte[] data,byte[] divisor){
  byte[] r=new byte[divisor.length];
  for(byte b:data){
   int factor=(b^r[0])&0xFF;
   System.arraycopy(r,1,r,0,r.length-1);r[r.length-1]=0;
   for(int i=0;i<r.length;i++)r[i]^=(byte)multiply(divisor[i]&0xFF,factor);
  }
  return r;
 }

 private static final class Grid {
  final int size;final boolean[][] dark,fixed;
  Grid(int version){size=17+4*version;dark=new boolean[size][size];fixed=new boolean[size][size];}
  private void set(int x,int y,boolean on){dark[y][x]=on;fixed[y][x]=true;}
  private static boolean bit(int v,int i){return (v>>>i&1)!=0;}

  void patterns(int version){
   for(int i=0;i<size;i++){set(6,i,i%2==0);set(i,6,i%2==0);}
   finder(3,3);finder(size-4,3);finder(3,size-4);
   int[] at=alignment(version);
   for(int i=0;i<at.length;i++)for(int j=0;j<at.length;j++){
    boolean corner=i==0&&j==0||i==0&&j==at.length-1||i==at.length-1&&j==0;
    if(!corner)for(int dy=-2;dy<=2;dy++)for(int dx=-2;dx<=2;dx++)set(at[i]+dx,at[j]+dy,Math.max(Math.abs(dx),Math.abs(dy))!=1);
   }
   format();
   if(version>=7){
    int rem=version;
    for(int i=0;i<12;i++)rem=(rem<<1)^((rem>>>11)*0x1F25);
    int bits=version<<12|rem;
    for(int i=0;i<18;i++){int a=size-11+i%3,b=i/3;set(a,b,bit(bits,i));set(b,a,bit(bits,i));}
   }
  }
  private void finder(int cx,int cy){
   for(int dy=-4;dy<=4;dy++)for(int dx=-4;dx<=4;dx++){
    int d=Math.max(Math.abs(dx),Math.abs(dy)),x=cx+dx,y=cy+dy;
    if(x>=0&&x<size&&y>=0&&y<size)set(x,y,d!=2&&d!=4);
   }
  }
  private int[] alignment(int version){
   if(version==1)return new int[0];
   int n=version/7+2,step=(version*4+n*2+1)/(n*2-2)*2;
   int[] r=new int[n];r[0]=6;
   for(int i=n-1,p=size-7;i>=1;i--,p-=step)r[i]=p;
   return r;
  }
  /** Level M (format bits 00) with mask 0, twice, and the dark module. */
  private void format(){
   int data=0,rem=data;
   for(int i=0;i<10;i++)rem=(rem<<1)^((rem>>>9)*0x537);
   int bits=(data<<10|rem)^0x5412;
   for(int i=0;i<=5;i++)set(8,i,bit(bits,i));
   set(8,7,bit(bits,6));set(8,8,bit(bits,7));set(7,8,bit(bits,8));
   for(int i=9;i<15;i++)set(14-i,8,bit(bits,i));
   for(int i=0;i<8;i++)set(size-1-i,8,bit(bits,i));
   for(int i=8;i<15;i++)set(8,size-15+i,bit(bits,i));
   set(8,size-8,true);
  }
  void codewords(byte[] data){
   int i=0;
   for(int right=size-1;right>=1;right-=2){
    if(right==6)right=5;
    for(int v=0;v<size;v++)for(int j=0;j<2;j++){
     int x=right-j,y=((right+1)&2)==0?size-1-v:v;
     if(!fixed[y][x]&&i<data.length*8){dark[y][x]=bit(data[i>>>3],7-(i&7));i++;}
    }
   }
  }
  void mask(){for(int y=0;y<size;y++)for(int x=0;x<size;x++)if(!fixed[y][x]&&(x+y)%2==0)dark[y][x]=!dark[y][x];}
 }
}
