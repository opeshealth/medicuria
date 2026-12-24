package org.medicuria.integrationmanagement;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Optional;
import org.medicuria.integrationmanagement.OutboundAdapter.Outcome;
import org.medicuria.integrationmanagement.OutboundAdapter.Result;

/** Shared fail-closed helpers for the network adapters. */
final class OutboundPayloads{
 private OutboundPayloads(){}
 /** Either verified bytes or the failure to return; never both. */
 record Loaded(byte[] bytes,Result failure){}

 static Result permanent(String code){return new Result(Outcome.PERMANENT_FAILURE,null,code);}
 static Result transientFailure(String code){return new Result(Outcome.TRANSIENT_FAILURE,null,code);}
 static Result delivered(String ack){return new Result(Outcome.DELIVERED,ack,null);}

 /** Loads the content to send and checks its fingerprint. Content that differs from what was approved is never sent. */
 static Loaded load(OutboundPayloadSource source,OutboundAdapter.Request request){
  Optional<byte[]> value;
  try{value=source.load(request);}
  catch(RuntimeException e){return new Loaded(null,transientFailure("PAYLOAD_SOURCE_ERROR"));}
  if(value==null||value.isEmpty())return new Loaded(null,transientFailure("PAYLOAD_UNAVAILABLE"));
  byte[] bytes=value.get();
  if(!sha256(bytes).equals(request.payloadSha256()))
   return new Loaded(null,permanent("PAYLOAD_DIGEST_MISMATCH"));
  return new Loaded(bytes,null);
 }
 static String sha256(byte[] bytes){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));}
  catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 /** Plaintext transport is only ever allowed to a literal loopback destination and only when explicitly enabled. */
 static boolean loopback(String host){
  if(host==null||host.isBlank())return false;
  String h=host.startsWith("[")&&host.endsWith("]")?host.substring(1,host.length()-1):host;
  if(!(h.equals("localhost")||h.matches("[0-9.]+")||h.contains(":")))return false;
  try{return InetAddress.getByName(h).isLoopbackAddress();}
  catch(UnknownHostException e){return false;}
 }
}
