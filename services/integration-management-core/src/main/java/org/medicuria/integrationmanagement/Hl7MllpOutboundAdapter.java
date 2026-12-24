package org.medicuria.integrationmanagement;

import static org.medicuria.integrationmanagement.OutboundPayloads.delivered;
import static org.medicuria.integrationmanagement.OutboundPayloads.permanent;
import static org.medicuria.integrationmanagement.OutboundPayloads.transientFailure;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.security.NoSuchAlgorithmException;
import java.util.Map;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSocket;

/**
 * Delivers one HL7 v2 message over MLLP (0x0B message 0x1C 0x0D) and waits for its acknowledgement on the same connection.
 * Delivery counts only for an AA or CA whose MSA-2 echoes the sent MSH-10. TLS with hostname verification is mandatory
 * unless plaintext to a literal loopback address was explicitly enabled.
 */
public final class Hl7MllpOutboundAdapter implements OutboundAdapter{
 public static final String CODE="HL7V2_MLLP";
 private static final int START=0x0B,END=0x1C,CR=0x0D,MAX_ACK=1<<20;

 public record Endpoint(String host,Integer port,Boolean tls,Integer timeoutMs){}
 private record Target(String host,int port,boolean tls,int timeout){}
 private static final class BadFrame extends IOException{BadFrame(){super("bad_frame");}}

 private final Map<String,Target> targets;
 private final OutboundPayloadSource source;

 /** Checks every address at start-up. */
 public Hl7MllpOutboundAdapter(Map<String,Endpoint> endpoints,OutboundPayloadSource source,boolean allowLoopbackPlaintext){
  if(source==null)throw new IllegalStateException("m35_payload_source_required");
  if(endpoints==null||endpoints.isEmpty())throw new IllegalStateException("m35_mllp_endpoints_required");
  this.source=source;
  this.targets=endpoints.entrySet().stream().collect(java.util.stream.Collectors.toUnmodifiableMap(
   Map.Entry::getKey,e->target(e.getValue(),allowLoopbackPlaintext)));
 }
 /** One partner's address. The connection is encrypted; a plain one is allowed only on this machine, for tests. */
 private static Target target(Endpoint e,boolean allowLoopbackPlaintext){
  if(e==null||e.host()==null||e.host().isBlank()||e.port()==null||e.port()<1||e.port()>65535)
   throw new IllegalStateException("m35_mllp_endpoint_incomplete");
  boolean tls=e.tls()==null||e.tls();
  if(!tls&&!(allowLoopbackPlaintext&&OutboundPayloads.loopback(e.host())))
   throw new IllegalStateException("m35_mllp_endpoint_insecure");
  int timeout=e.timeoutMs()==null?15000:e.timeoutMs();
  if(timeout<1||timeout>120000)throw new IllegalStateException("m35_mllp_timeout_invalid");
  return new Target(e.host(),e.port(),tls,timeout);
 }

 @Override public String code(){return CODE;}

 /** Sends one HL7 message and waits for its answer. No answer is tried again later; an answer that cannot be read is not. */
 @Override public Result send(Request request){
  Target target=targets.get(request.partnerCode());
  if(target==null)return permanent("ENDPOINT_NOT_CONFIGURED");
  OutboundPayloads.Loaded loaded=OutboundPayloads.load(source,request);
  if(loaded.failure()!=null)return loaded.failure();
  String controlId=controlId(loaded.bytes());
  if(controlId==null)return permanent("HL7_PAYLOAD_INVALID");
  try(Socket socket=open(target)){
   OutputStream out=socket.getOutputStream();
   ByteArrayOutputStream frame=new ByteArrayOutputStream(loaded.bytes().length+3);
   frame.write(START);frame.writeBytes(loaded.bytes());frame.write(END);frame.write(CR);
   out.write(frame.toByteArray());out.flush();
   return interpret(readFrame(new BufferedInputStream(socket.getInputStream())),controlId);
  }catch(SocketTimeoutException e){return transientFailure("HL7_ACK_TIMEOUT");}
  catch(BadFrame e){return permanent("HL7_ACK_INVALID");}
  catch(IOException e){return transientFailure("HL7_TRANSPORT_ERROR");}
 }
 /** Opens the connection and checks that the certificate belongs to the host. */
 private static Socket open(Target t) throws IOException{
  Socket plain=new Socket();
  try{
   plain.connect(new InetSocketAddress(t.host(),t.port()),t.timeout());
   plain.setSoTimeout(t.timeout());
   if(!t.tls())return plain;
   SSLSocket tls=(SSLSocket)SSLContext.getDefault().getSocketFactory().createSocket(plain,t.host(),t.port(),true);
   SSLParameters parameters=tls.getSSLParameters();
   parameters.setEndpointIdentificationAlgorithm("HTTPS");
   tls.setSSLParameters(parameters);
   tls.startHandshake();
   return tls;
  }catch(IOException e){plain.close();throw e;}
  catch(NoSuchAlgorithmException e){plain.close();throw new IOException("tls_unavailable");}
 }
 /** Reads one answer between its start and end marks, up to a size limit. */
 private static byte[] readFrame(InputStream in) throws IOException{
  int first=in.read();
  if(first<0)throw new EOFException();
  if(first!=START)throw new BadFrame();
  ByteArrayOutputStream body=new ByteArrayOutputStream();
  while(true){
   int b=in.read();
   if(b<0)throw new EOFException();
   if(b==END){
    if(in.read()!=CR)throw new BadFrame();
    return body.toByteArray();
   }
   if(b==START||body.size()>=MAX_ACK)throw new BadFrame();
   body.write(b);
  }
 }
 /** Returns MSH-10, or null when the message is not a structurally valid HL7 v2 message. Bytes are never rewritten. */
 static String controlId(byte[] message){
  String text=new String(message,StandardCharsets.ISO_8859_1);
  if(text.length()<9||!text.startsWith("MSH")||text.indexOf('\n')>=0
    ||text.indexOf(START)>=0||text.indexOf(END)>=0)return null;
  String[] segments=text.split("\r");
  for(String segment:segments)if(!segment.matches("[A-Z][A-Z0-9]{2}.*"))return null;
  String[] msh=fields(segments[0]);
  if(msh.length<12||msh[8].isBlank()||msh[9].isBlank()||!msh[11].startsWith("2."))return null;
  return msh[9];
 }
 private static String[] fields(String msh){
  return msh.split(java.util.regex.Pattern.quote(String.valueOf(msh.charAt(3))),-1);
 }
 /** Delivered means the partner accepted this very message: the answer must carry the same message number. */
 private static Result interpret(byte[] frame,String controlId){
  String text=new String(frame,StandardCharsets.ISO_8859_1);
  String[] segments=text.split("\r");
  if(segments.length<2||!segments[0].startsWith("MSH")||segments[0].length()<9)return permanent("HL7_ACK_INVALID");
  String separator=String.valueOf(segments[0].charAt(3));
  for(String segment:segments){
   if(!segment.startsWith("MSA"+separator))continue;
   String[] msa=segment.split(java.util.regex.Pattern.quote(separator),-1);
   if(msa.length<3)return permanent("HL7_ACK_INVALID");
   if(!msa[2].equals(controlId))return permanent("HL7_ACK_CONTROL_ID_MISMATCH");
   return switch(msa[1]){
    case "AA","CA" -> {
     String[] msh=fields(segments[0]);
     yield delivered(msh.length>9&&!msh[9].isBlank()?msh[9]:"ACK:"+controlId);
    }
    case "CE" -> transientFailure("HL7_COMMIT_ERROR");
    case "AE" -> permanent("HL7_APPLICATION_ERROR");
    case "AR","CR" -> permanent("HL7_REJECTED");
    default -> permanent("HL7_ACK_INVALID");
   };
  }
  return permanent("HL7_ACK_INVALID");
 }
}
