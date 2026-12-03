package org.medicuria.integrationmanagement;

import static org.junit.jupiter.api.Assertions.*;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Function;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.medicuria.integrationmanagement.OutboundAdapter.Outcome;
import org.medicuria.integrationmanagement.OutboundAdapter.Request;

/** Conformance of the HL7 v2 MLLP adapter against a local MLLP listener simulator. Synthetic messages only. */
final class Hl7MllpOutboundAdapterConformanceTest{
 private static final String MSG="MSH|^~\\&|SYNQ|FAC|PART|DEST|20261109120000||ADT^A01|CTRL-1|P|2.5\rPID|1||S-1\r";
 private ServerSocket listener;
 private Thread thread;
 private final List<byte[]> frames=new CopyOnWriteArrayList<>();
 private volatile Function<String,byte[]> behaviour=c->frame(ack("AA",c));

 private static String ack(String code,String control){
  return "MSH|^~\\&|PART|DEST|SYNQ|FAC|20261109120001||ACK^A01|PARTNER-ACK-9|P|2.5\rMSA|"+code+"|"+control+"\r";
 }
 private static byte[] frame(String text){
  var out=new ByteArrayOutputStream();
  out.write(0x0B);out.writeBytes(text.getBytes(StandardCharsets.ISO_8859_1));out.write(0x1C);out.write(0x0D);
  return out.toByteArray();
 }
 @BeforeEach void start() throws IOException{
  listener=new ServerSocket(0,16,InetAddress.getLoopbackAddress());
  thread=Thread.ofVirtual().start(()->{
   while(!listener.isClosed()){
    try{
     Socket accepted=listener.accept();
     Thread.ofVirtual().start(()->{
      try(accepted){serve(accepted);}
      catch(IOException e){/* client gone */}
     });
    }catch(IOException e){/* listener closed */}
   }
  });
 }
 private void serve(Socket s) throws IOException{
  InputStream in=s.getInputStream();
  var seen=new ByteArrayOutputStream();
  int b;
  while((b=in.read())>=0){
   seen.write(b);
   byte[] all=seen.toByteArray();
   if(all.length>=2&&all[all.length-2]==0x1C&&all[all.length-1]==0x0D)break;
  }
  byte[] frame=seen.toByteArray();
  frames.add(frame);
  String[] msh=new String(frame,StandardCharsets.ISO_8859_1).substring(1).split("\r")[0].split("\\|",-1);
  byte[] reply=behaviour.apply(msh[9]);
  if(reply==null)return;
  if(reply.length==0){try{Thread.sleep(1500);}catch(InterruptedException e){Thread.currentThread().interrupt();}return;}
  s.getOutputStream().write(reply);s.getOutputStream().flush();
 }
 @AfterEach void stop() throws IOException{listener.close();}
 private Hl7MllpOutboundAdapter adapter(byte[] p){
  return new Hl7MllpOutboundAdapter(Map.of("PARTNER_A",new Hl7MllpOutboundAdapter.Endpoint("127.0.0.1",listener.getLocalPort(),false,500)),
   r->Optional.ofNullable(p),true);
 }
 private static Request request(byte[] p){
  return new Request(UUID.randomUUID(),"PARTNER_A","ADT_A01",OutboundPayloads.sha256(p),"m".repeat(64),1);
 }
 private OutboundAdapter.Result send(String m){
  byte[] p=m.getBytes(StandardCharsets.ISO_8859_1);
  return adapter(p).send(request(p));
 }
 private static void outcome(OutboundAdapter.Result r,Outcome o,String code){
  assertEquals(o,r.outcome());assertEquals(code,r.errorCode());assertNull(r.ackRef());
 }

 @Test void framesExactBytesAndAcceptsMatchingAcknowledgement(){
  var r=send(MSG);
  assertEquals(Outcome.DELIVERED,r.outcome());
  assertEquals("PARTNER-ACK-9",r.ackRef());
  assertArrayEquals(frame(MSG),frames.getFirst());
 }
 @Test void commitAcceptIsDeliveredAndNonAsciiBytesArePreserved(){
  behaviour=c->frame(ack("CA",c));
  assertEquals(Outcome.DELIVERED,send(MSG).outcome());
  String accented=MSG.replace("S-1","S-é");
  assertEquals(Outcome.DELIVERED,send(accented).outcome());
  assertArrayEquals(frame(accented),frames.getLast());
 }
 @Test void negativeAcknowledgementsAreNotDelivery(){
  behaviour=c->frame(ack("AE",c));outcome(send(MSG),Outcome.PERMANENT_FAILURE,"HL7_APPLICATION_ERROR");
  behaviour=c->frame(ack("AR",c));outcome(send(MSG),Outcome.PERMANENT_FAILURE,"HL7_REJECTED");
  behaviour=c->frame(ack("CR",c));outcome(send(MSG),Outcome.PERMANENT_FAILURE,"HL7_REJECTED");
  behaviour=c->frame(ack("CE",c));outcome(send(MSG),Outcome.TRANSIENT_FAILURE,"HL7_COMMIT_ERROR");
  behaviour=c->frame(ack("ZZ",c));outcome(send(MSG),Outcome.PERMANENT_FAILURE,"HL7_ACK_INVALID");
 }
 @Test void acknowledgementForAnotherMessageIsRejected(){
  behaviour=c->frame(ack("AA","OTHER"));
  outcome(send(MSG),Outcome.PERMANENT_FAILURE,"HL7_ACK_CONTROL_ID_MISMATCH");
 }
 @Test void malformedFramesAreRejected(){
  behaviour=c->"garbage".getBytes(StandardCharsets.ISO_8859_1);
  outcome(send(MSG),Outcome.PERMANENT_FAILURE,"HL7_ACK_INVALID");
  behaviour=c->frame("MSH|^~\\&|A\rPID|1\r");
  outcome(send(MSG),Outcome.PERMANENT_FAILURE,"HL7_ACK_INVALID");
  behaviour=c->new byte[]{0x0B,'M',0x1C,'X'};
  outcome(send(MSG),Outcome.PERMANENT_FAILURE,"HL7_ACK_INVALID");
 }
 @Test void silenceTimesOutAndClosedConnectionIsTransient(){
  behaviour=c->new byte[0];
  outcome(send(MSG),Outcome.TRANSIENT_FAILURE,"HL7_ACK_TIMEOUT");
  behaviour=c->null;
  outcome(send(MSG),Outcome.TRANSIENT_FAILURE,"HL7_TRANSPORT_ERROR");
 }
 @Test void connectionRefusedIsTransient() throws IOException{
  byte[] p=MSG.getBytes(StandardCharsets.ISO_8859_1);
  var a=adapter(p);
  listener.close();
  outcome(a.send(request(p)),Outcome.TRANSIENT_FAILURE,"HL7_TRANSPORT_ERROR");
 }
 @Test void invalidMessagesNeverReachThePartner(){
  for(String bad:List.of("PID|1","MSH|^~\\&|A|B|C|D|T||ADT^A01||P|2.5\r","MSH|^~\\&|A|B|C|D|T||ADT^A01|X|P|3.0\r",
    MSG.replace("\rPID","\nPID"),MSG+"\u000b",MSG+"bad segment\r"))
   outcome(send(bad),Outcome.PERMANENT_FAILURE,"HL7_PAYLOAD_INVALID");
  assertTrue(frames.isEmpty());
 }
 @Test void digestMismatchAndUnknownPartnerNeverReachThePartner(){
  byte[] p=MSG.getBytes(StandardCharsets.ISO_8859_1);
  outcome(adapter(p).send(new Request(UUID.randomUUID(),"PARTNER_A","E","0".repeat(64),"m",1)),Outcome.PERMANENT_FAILURE,"PAYLOAD_DIGEST_MISMATCH");
  outcome(adapter(p).send(new Request(UUID.randomUUID(),"NOPE","E",OutboundPayloads.sha256(p),"m",1)),Outcome.PERMANENT_FAILURE,"ENDPOINT_NOT_CONFIGURED");
  assertTrue(frames.isEmpty());
 }
 @Test void plaintextToRemoteHostOrWithoutOptInRefusesToConstruct(){
  OutboundPayloadSource src=r->Optional.empty();
  assertEquals("m35_mllp_endpoint_insecure",assertThrows(IllegalStateException.class,()->new Hl7MllpOutboundAdapter(
   Map.of("P",new Hl7MllpOutboundAdapter.Endpoint("partner.example",2575,false,null)),src,true)).getMessage());
  assertEquals("m35_mllp_endpoint_insecure",assertThrows(IllegalStateException.class,()->new Hl7MllpOutboundAdapter(
   Map.of("P",new Hl7MllpOutboundAdapter.Endpoint("127.0.0.1",2575,false,null)),src,false)).getMessage());
  assertEquals("m35_mllp_endpoint_incomplete",assertThrows(IllegalStateException.class,()->new Hl7MllpOutboundAdapter(
   Map.of("P",new Hl7MllpOutboundAdapter.Endpoint("partner.example",null,true,null)),src,false)).getMessage());
 }
}
