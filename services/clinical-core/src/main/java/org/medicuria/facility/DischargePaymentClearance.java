package org.medicuria.facility;

import java.time.Clock;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.safety.ServiceReader;
import org.medicuria.security.TrustedAccessContext;

/**
 * Billing's (M19) live answer for one admission: may the bed of this patient be freed? Billing alone decides what settles a bill, so its cleared flag is
 * taken as it is. An outage, a missing setting or a malformed answer is {@link Answer#SILENT}: never "unpaid" and never a clearance.
 */
@FunctionalInterface public interface DischargePaymentClearance {
 /** {@code state} is billing's own word (PAID, UNPAID, RELEASED ...); null means that billing did not answer. */
 record Answer(String state,boolean cleared,String reference,Night night){
  public Answer(String state,boolean cleared,String reference){this(state,cleared,reference,null);}
  private static final Pattern STATE=Pattern.compile("[A-Z][A-Z_]{1,39}");
  public static final Answer SILENT=new Answer(null,false,null);
  public Answer{
   if(state==null?cleared||reference!=null:!STATE.matcher(state).matches()||cleared&&reference==null||reference!=null&&(reference.isBlank()||reference.length()>120))
    throw new IllegalArgumentException("discharge payment answer");
  }
  public boolean answered(){return state!=null;}
  /** It is night by billing's own settings, so the ward may let an unpaid patient leave with a reason. */
  public boolean wardMayRelease(){return night!=null;}
 }
 /** The hour at the hospital and the hours of billing's night rule, which billing sends only while the rule is on. They are stamped on the release (V1397). */
 record Night(int hour,int fromHour,int untilHour){
  public Night{for(int h:new int[]{hour,fromHour,untilHour})if(h<0||h>23)throw new IllegalArgumentException("night hours");}
  private static Night of(Object raw){
   return raw instanceof Map<?,?> m&&m.get("hour") instanceof Number h&&m.get("fromHour") instanceof Number f&&m.get("untilHour") instanceof Number u?new Night(h.intValue(),f.intValue(),u.intValue()):null;
  }
 }
 Answer current(TrustedAccessContext actor,UUID patient,UUID encounter);

 DischargePaymentClearance UNCONFIGURED=(a,p,e)->Answer.SILENT;
 /** The clinical service already has one identity at billing that may only read clearances (m19:clearance_read); this read uses it too. */
 String PREFIX="MEDICURIA_M03_CLEARANCE_";

 /** Without an address for billing the answer is always SILENT. */
 static DischargePaymentClearance configured(Map<String,String> env,UUID cell,UUID tenant,Clock clock){
  String origin=env.get(PREFIX+"ORIGIN");
  if(origin==null||origin.isBlank())return UNCONFIGURED;
  return over(new ServiceReader.Https(env,PREFIX,Set.of("m19:clearance_read"),cell,tenant,clock));
 }
 /** An answer about another visit, or one that cannot be read, is SILENT. */
 static DischargePaymentClearance over(ServiceReader m19){
  return (actor,patient,encounter)->{
   try{
    if(!(m19.get(actor,"/api/v1/operations/M19/billing/clearance/encounters/"+encounter+"?patientRef="+patient).orElse(null) instanceof Map<?,?> m)
      ||!encounter.toString().equals(m.get("encounterRef"))||!(m.get("state") instanceof String state)||!(m.get("cleared") instanceof Boolean cleared))return Answer.SILENT;
    return new Answer(state,cleared,m.get("decisionRef") instanceof String r?r:null,!cleared&&Boolean.TRUE.equals(m.get("wardMayRelease"))?Night.of(m.get("night")):null);
   }catch(RuntimeException refused){System.getLogger("m04.discharge").log(System.Logger.Level.WARNING,"discharge payment read refused: "+refused.getClass().getSimpleName());return Answer.SILENT;}
  };
 }
}
