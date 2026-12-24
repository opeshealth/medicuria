package org.medicuria.hr.gate;

import com.sun.net.httpserver.*;
import javax.net.ssl.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.cert.X509Certificate;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.Pattern;

/** Hospital-LAN HTTPS listener. It receives opaque challenges and never receives staff identifiers or workforce tokens. */
public final class GateWitness {
 private static final Pattern CHALLENGE=Pattern.compile("[a-f0-9]{64}");
 private static final String GATE_PREFIX="Medicuria:GATE:1:";
 private static final Pattern GATE_ID=Pattern.compile("[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}");
 private static final int MAX_BODY=64+1+GATE_PREFIX.length()+36;
 private GateWitness(){}
 private record Network(byte[] address,int bits){
  static Network parse(String value)throws IOException{
   String[] parts=value.trim().split("/",-1);
   if(parts.length!=2||!parts[0].matches("[0-9a-fA-F:.]+"))throw new IOException("Invalid site network");
   byte[] address=InetAddress.getByName(parts[0]).getAddress();
   int bits=Integer.parseInt(parts[1]);
   if(bits<1||bits>address.length*8)throw new IOException("Invalid site prefix");
   return new Network(address,bits);
  }
  boolean includes(InetAddress peer){
   byte[] remote=peer.getAddress();
   if(remote.length!=address.length)return false;
   for(int bit=0;bit<bits;bit++){
    int mask=1<<(7-bit%8);
    if(((address[bit/8]^remote[bit/8])&mask)!=0)return false;
   }
   return true;
  }
 }
 private static String required(Properties p,String name){
  String value=p.getProperty(name);
  if(value==null||value.isBlank())throw new IllegalArgumentException("Missing "+name);
  return value.trim();
 }
 private static KeyStore store(Path path,char[] password)throws Exception{
  KeyStore keys=KeyStore.getInstance("PKCS12");
  try(var input=Files.newInputStream(path)){keys.load(input,password);}
  return keys;
 }
 private static void reply(HttpExchange x,int status,String body)throws IOException{
  byte[] bytes=body.getBytes(StandardCharsets.US_ASCII);
  x.getResponseHeaders().set("Cache-Control","no-store");
  x.getResponseHeaders().set("Content-Type","text/plain; charset=us-ascii");
  x.getResponseHeaders().set("X-Content-Type-Options","nosniff");
  x.sendResponseHeaders(status,bytes.length==0?-1:bytes.length);
  if(bytes.length>0)x.getResponseBody().write(bytes);
 }
 /** Signs a challenge for a known gate: an enrolled scanning station (its client certificate) or a known gate poster. "T_" marks a station. */
 private static void attest(HttpsExchange x,String body,Set<String> posters,Map<String,String> stations,PrivateKey signing)throws IOException{
  int delimiter=body.indexOf('.');
  String challenge=delimiter<0?body:body.substring(0,delimiter);
  if(!CHALLENGE.matcher(challenge).matches()){reply(x,400,"");return;}
  try{
   String proofGate;
   if(delimiter<0){
    var leaf=(X509Certificate)x.getSSLSession().getPeerCertificates()[0];
    leaf.checkValidity();
    String fingerprint=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(leaf.getEncoded()));
    String gate=stations.get(fingerprint);
    if(gate==null){reply(x,403,"");return;}
    proofGate="T_"+gate;
   }else{
    String scan=body.substring(delimiter+1);
    if(!scan.startsWith(GATE_PREFIX)){reply(x,400,"");return;}
    String gateId=scan.substring(GATE_PREFIX.length());
    if(!GATE_ID.matcher(gateId).matches()){reply(x,400,"");return;}
    if(!posters.contains(gateId)){reply(x,403,"");return;}
    proofGate=gateId;
   }
   reply(x,200,GateProof.sign(signing,challenge,proofGate,Instant.now()));
  }catch(GeneralSecurityException|SSLPeerUnverifiedException denied){reply(x,403,"");}
 }
 public static void main(String[] args)throws Exception{
  if(args.length!=1)throw new IllegalArgumentException("Supply a gate witness configuration file");
  Properties p=new Properties();
  try(var reader=Files.newBufferedReader(Path.of(args[0]))){p.load(reader);}
  String origin=required(p,"webOrigin");
  URI web=URI.create(origin);
  if(!"https".equals(web.getScheme())||web.getHost()==null||web.getRawUserInfo()!=null||
     web.getRawQuery()!=null||web.getRawFragment()!=null||!web.getPath().isEmpty())throw new IllegalArgumentException("Invalid webOrigin");
  List<Network> networks=new ArrayList<>();
  for(String subnet:required(p,"allowedClientNetworks").split(","))networks.add(Network.parse(subnet));
  Map<String,String> stations=new HashMap<>();
  Set<String> posters=new HashSet<>();
  for(String field:p.stringPropertyNames()){
   if(field.startsWith("terminal.")){
    String fingerprint=field.substring("terminal.".length()),gate=required(p,field);
    if(!CHALLENGE.matcher(fingerprint).matches()||!gate.matches("[A-Za-z0-9_-]{1,46}"))throw new IllegalArgumentException("Invalid terminal enrollment");
    stations.put(fingerprint,gate);
   }else if(field.startsWith("gate.")){
    String gateId=field.substring("gate.".length());
    if(!GATE_ID.matcher(gateId).matches()||!required(p,field).matches("[A-Za-z0-9_-]{1,46}"))throw new IllegalArgumentException("Invalid gate poster enrollment");
    posters.add(gateId);
   }
  }
  PrivateKey signing=KeyFactory.getInstance("Ed25519").generatePrivate(new PKCS8EncodedKeySpec(
   Files.readAllBytes(Path.of(required(p,"signingKeyDer")))));
  char[] password=Objects.requireNonNull(System.getenv("MEDICURIA_GATE_STORE_PASSWORD"),"Missing PKCS12 password").toCharArray();
  var keys=KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
  var trusts=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
  try{
   keys.init(store(Path.of(required(p,"tlsKeyStore")),password),password);
   trusts.init(store(Path.of(required(p,"terminalTrustStore")),password));
  }finally{Arrays.fill(password,'\0');}
  var tls=SSLContext.getInstance("TLSv1.3");tls.init(keys.getKeyManagers(),trusts.getTrustManagers(),null);
  var server=HttpsServer.create(new InetSocketAddress(InetAddress.getByName(required(p,"bindAddress")),Integer.parseInt(required(p,"port"))),32);
  server.setHttpsConfigurator(new HttpsConfigurator(tls){
   @Override public void configure(HttpsParameters parameters){
    var options=tls.getDefaultSSLParameters();options.setWantClientAuth(true);parameters.setSSLParameters(options);
   }
  });
  server.createContext("/",exchange->{
   try(var x=(HttpsExchange)exchange){
    List<String> origins=x.getRequestHeaders().get("Origin");
    if(!networks.stream().anyMatch(n->n.includes(x.getRemoteAddress().getAddress()))||
       (origins!=null&&!List.of(origin).equals(origins))){reply(x,403,"");return;}
    var headers=x.getResponseHeaders();
    headers.set("Access-Control-Allow-Origin",origin);headers.set("Access-Control-Allow-Credentials","true");headers.set("Vary","Origin");
    String path=x.getRequestURI().getRawPath();
    if(!Set.of("/network","/attest").contains(path)||x.getRequestURI().getRawQuery()!=null){reply(x,404,"");return;}
    if("OPTIONS".equals(x.getRequestMethod())){
     headers.set("Access-Control-Allow-Methods","POST");headers.set("Access-Control-Allow-Headers","content-type");
     headers.set("Access-Control-Allow-Private-Network","true");reply(x,204,"");return;
    }
    if(!"POST".equals(x.getRequestMethod())){reply(x,405,"");return;}
    String body=new String(x.getRequestBody().readNBytes(MAX_BODY+1),StandardCharsets.US_ASCII);
    if(body.length()>MAX_BODY){reply(x,400,"");return;}
    if(path.equals("/network")){
     if(CHALLENGE.matcher(body).matches())reply(x,200,body);else reply(x,400,"");
    }else attest(x,body,posters,stations,signing);
   }
  });
  var pool=new ThreadPoolExecutor(2,12,60,TimeUnit.SECONDS,new ArrayBlockingQueue<>(48),new ThreadPoolExecutor.AbortPolicy());
  server.setExecutor(pool);Runtime.getRuntime().addShutdownHook(new Thread(()->{server.stop(1);pool.shutdownNow();}));
  server.start();
 }
}
