package org.medicuria.testdeployment;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.registration.PatientAttributeService;
import org.medicuria.security.TrustedAccessContext;

/**
 * Operator command, no route: gives already registered patients the numbers, phones and addresses of the hospital's former system, sealed with this
 * deployment's own keys. Every line goes through {@link PatientAttributeService#add}, so the checks, the audit event and the outbox row are those of
 * the desk, and a line given twice changes nothing (same command id). It can only add: it holds the single right to write attributes, and it names the
 * import as the actor, never a member of staff.
 * <pre>
 *   java -cp ... org.medicuria.testdeployment.PatientAttributeImport &lt;tenant&gt; &lt;facility&gt; &lt;actor&gt; [pause in milliseconds after each line] &lt; attributes.tsv
 * </pre>
 * One line: command id, patient id, kind, code (may be empty), then field and value in turn, separated by tabs. The output has line numbers and codes
 * only, never a value. Exit 0: every line is in the record. Exit 1: some were refused and are listed. Exit 2: stopped; give the same file again.
 */
public final class PatientAttributeImport {
 private PatientAttributeImport(){}
 record Line(UUID command,UUID patient,String kind,String code,Map<String,String> fields){}
 /** Throws IllegalArgumentException for a line that is not in the form above. */
 static Line parse(String text){
  String[] p=text.split("\t",-1);
  if(p.length<6||p.length%2!=0)throw new IllegalArgumentException("line_invalid");
  Map<String,String> fields=new LinkedHashMap<>();
  for(int i=4;i<p.length;i+=2)if(p[i].isBlank()||fields.put(p[i],p[i+1])!=null)throw new IllegalArgumentException("line_invalid");
  return new Line(UUID.fromString(p[0]),UUID.fromString(p[1]),p[2],p[3].isEmpty()?null:p[3],fields);
 }
 /** The one connection of this command: the service closes it after each line, and it stays open for the next. */
 private static Connection kept(Connection real){
  return (Connection)Proxy.newProxyInstance(Connection.class.getClassLoader(),new Class<?>[]{Connection.class},(x,m,args)->{
   if(m.getName().equals("close"))return null;
   try{return m.invoke(real,args);}catch(InvocationTargetException e){throw e.getCause();}
  });
 }
 public static void main(String[] args)throws Exception{
  if(args.length<3||args.length>4){System.err.println("usage: PatientAttributeImport <tenant> <facility> <actor> [pause ms] < attributes.tsv");System.exit(64);return;}
  long pause=args.length==4?Long.parseLong(args[3]):0;
  var who=new TrustedAccessContext(UUID.fromString(args[0]),UUID.fromString(args[1]),UUID.fromString(args[2]),Set.of("patient:attribute-write"),Set.of());
  SyntheticDeploymentConfig cfg;
  try{cfg=SyntheticDeploymentConfig.fromEnvironment(System.getenv());}catch(SyntheticDeploymentRefused r){System.err.println(r.getMessage());System.exit(78);return;}
  var ds=SyntheticTestCompositionRoot.driverManager(cfg);
  SyntheticTestCompositionRoot.verifyDatabase(ds,cfg);
  var keys=new SyntheticKeyResolver(cfg);byte[] token=SyntheticTestCompositionRoot.syntheticLookupKey(cfg.dataKey());
  var store=new org.medicuria.registration.PatientAttributeKeys(){
   @Override public org.medicuria.longitudinal.LongitudinalEnvelopeCrypto.KeyResolver envelope(){return keys;}
   @Override public byte[] hmacKey(){return token.clone();}};
  // PostgreSQL keeps microseconds (see SyntheticTestCompositionRoot).
  Clock clock=Clock.tick(Clock.systemUTC(),Duration.ofNanos(1000));
  long line=0,added=0,before=0,refused=0;
  try(Connection real=ds.getConnection();var in=new BufferedReader(new InputStreamReader(System.in,StandardCharsets.UTF_8))){
   real.setAutoCommit(false);Connection one=kept(real);
   var service=new PatientAttributeService(()->{ScopedDbTransaction.bind(one,who);return one;},store);
   for(String text;(text=in.readLine())!=null;){
    line++;
    if(text.isEmpty())continue;
    try{
     Line l=parse(text);
     if(service.add(who,l.command(),l.patient(),l.kind(),l.code(),null,l.fields(),clock.instant()).replayed())before++;else added++;
    }catch(RuntimeException e){
     // The codes of the service and of parse() carry no value; anything else is named by its class only.
     String code=e.getMessage()!=null&&e.getMessage().matches("[a-z_]{3,60}")?e.getMessage():e.getClass().getSimpleName();
     if(code.equals("unavailable")||code.equals("attributes_not_configured")){System.err.println("stopped at line "+line+": "+code);report(line,added,before,refused);System.exit(2);return;}
     refused++;System.err.println("line "+line+" refused: "+code);
    }
    if(line%5000==0)report(line,added,before,refused);
    if(pause>0)Thread.sleep(pause);
   }
  }
  report(line,added,before,refused);System.exit(refused==0?0:1);
 }
 private static void report(long line,long added,long before,long refused){System.out.println("lines "+line+", added "+added+", already there "+before+", refused "+refused);}
}
