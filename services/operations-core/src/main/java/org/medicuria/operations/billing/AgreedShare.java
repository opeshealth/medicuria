package org.medicuria.operations.billing;

import java.io.InputStream;
import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.medicuria.operations.api.FacilitySettingValues;
import org.medicuria.operations.domain.OperationWorkflow;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The share an insurer has agreed to pay, held against the share a person types on an invoice (MONEY-14, V1396; setting
 * {@value #SETTING}, on as shipped). The agreement belongs to the insurance service: it is read there with the caller's own insurance token, before the
 * billing transaction opens. Another figure is refused unless the person holds {@value #OVERRIDE} and writes why. When the insurance service cannot be
 * read the cashier is never stopped: the share is kept as NOT_CHECKED and finance sees it ({@link #toCheck}).
 */
@Component
public class AgreedShare {
 static final String SETTING="insurer_share_follows_agreement",OVERRIDE="m19:coverage_approve",T="medicuria_operations.";
 static final int MAX_BODY=1_048_576,PAGE=100;

 /** What the insurance service said. {@code read} false: it could not be asked. {@code agreedBp} null: it answered, and no share is agreed. */
 public record Answer(boolean read,Integer agreedBp){static final Answer UNREAD=new Answer(false,null),NONE=new Answer(true,null);}
 /** The outcome kept with the share: AGREED, DIFFERENT (with who and why), NO_AGREEMENT or NOT_CHECKED. */
 record Check(String outcome,Integer agreedBp,String reason,UUID checkedBy){
  Map<String,Object> asMap(){
   Map<String,Object> m=new TreeMap<>();m.put("outcome",outcome);m.put("checkedBy",checkedBy.toString());
   if(agreedBp!=null)m.put("agreedBp",agreedBp);if(reason!=null)m.put("reason",reason);
   return m;
  }
  static Check of(Map<?,?> m){
   return new Check((String)m.get("outcome"),m.get("agreedBp") instanceof Number n?n.intValue():null,(String)m.get("reason"),UUID.fromString((String)m.get("checkedBy")));
  }
 }

 private final BillingCore core;private final URI base;private final JsonMapper json;private final HttpClient http;private final Duration timeout;
 /** timeoutMs: deployment setting MEDICURIA_OPERATIONS_INSURANCE_TIMEOUT_MS (a network bound, not a hospital choice), 1 to 10000. */
 public AgreedShare(BillingCore core,@Value("${MEDICURIA_OPERATIONS_INSURANCE_BASE_URL:}") String base,JsonMapper json,@Value("${MEDICURIA_OPERATIONS_INSURANCE_TIMEOUT_MS:3000}") long timeoutMs){
  if(timeoutMs<1||timeoutMs>10000)throw new IllegalArgumentException("invalid_timeout");
  this.core=core;this.json=json;this.timeout=Duration.ofMillis(timeoutMs);
  URI b=null;
  if(base!=null&&!base.isBlank()){
   URI u=URI.create(base.strip());
   String scheme=u.getScheme()==null?"":u.getScheme().toLowerCase(Locale.ROOT),host=u.getHost();
   boolean loopback=host!=null&&(host.equals("localhost")||host.equals("127.0.0.1")||host.equals("[::1]"));
   if(host==null||u.getUserInfo()!=null||u.getQuery()!=null||u.getFragment()!=null)throw new IllegalArgumentException("invalid_insurance_base_uri");
   if(!(scheme.equals("https")||(scheme.equals("http")&&loopback)))throw new IllegalArgumentException("https_required");
   b=u;
  }
  this.base=b;
  this.http=HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).connectTimeout(timeout).build();
 }

 /** GET /api/v1/insurance/payers with the caller's own token, which must name the same person. Never throws for a service that does not answer. */
 public Answer read(UUID actor,String payerRef,String token){
  if(base==null||token==null||token.isBlank()||token.length()>16000||!subjectIs(actor,token))return Answer.UNREAD;
  try{
   String root=base.toString().endsWith("/")?base.toString().substring(0,base.toString().length()-1):base.toString();
   HttpResponse<InputStream> r=http.send(HttpRequest.newBuilder(URI.create(root+"/api/v1/insurance/payers?limit="+PAGE)).timeout(timeout).GET()
    .header("Authorization","Bearer "+token.strip()).header("Accept","application/json").build(),HttpResponse.BodyHandlers.ofInputStream());
   try(InputStream in=r.body()){
    if(r.statusCode()!=200||!r.headers().firstValue("Content-Type").orElse("").toLowerCase(Locale.ROOT).startsWith("application/json"))return Answer.UNREAD;
    byte[] body=in.readNBytes(MAX_BODY+1);
    return body.length>MAX_BODY?Answer.UNREAD:agreed(json.readTree(new String(body,StandardCharsets.UTF_8)),payerRef);
   }
  }catch(InterruptedException e){Thread.currentThread().interrupt();return Answer.UNREAD;}
  catch(Exception e){return Answer.UNREAD;}
 }
 /** The insurer pays what is left after the patient's percentage. A full page without this insurer may have cut it off: that is not an answer. */
 static Answer agreed(JsonNode payers,String payerRef){
  if(payers==null||!payers.isArray())return Answer.UNREAD;
  for(JsonNode p:payers)if(payerRef!=null&&payerRef.strip().equalsIgnoreCase(p.path("id").asString(""))){
   if(!"ACTIVE".equals(p.path("status").asString(""))||!p.hasNonNull("patient_share_percent"))return Answer.NONE;
   BigDecimal patient=new BigDecimal(p.path("patient_share_percent").asString());
   return new Answer(true,BigDecimal.valueOf(100).subtract(patient).movePointRight(2).intValueExact());
  }
  return payers.size()>=PAGE?Answer.UNREAD:Answer.NONE;
 }
 /** True when the insurance token names the same person as the billing request, so nobody reads an agreement with another person's token. */
 private boolean subjectIs(UUID actor,String token){
  try{
   String[] part=token.strip().split("\\.");
   return part.length==3&&actor.toString().equalsIgnoreCase(json.readTree(new String(Base64.getUrlDecoder().decode(part[1]),StandardCharsets.UTF_8)).path("sub").asString(""));
  }catch(Exception e){return false;}
 }

 /** The rule itself. {@code already}: what this insurer already pays on the invoice, so that one agreed share is not billed twice. */
 static Check decide(Answer answer,long total,long already,long amount,boolean mayDiffer,String reason,UUID actor){
  if(!answer.read())return new Check("NOT_CHECKED",null,null,actor);
  if(answer.agreedBp()==null)return new Check("NO_AGREEMENT",null,null,actor);
  if(already+amount==Math.multiplyExact(total,answer.agreedBp().longValue())/10000)return new Check("AGREED",answer.agreedBp(),null,actor);
  if(!mayDiffer)throw BillingException.denied("share_not_agreed");
  if(reason==null)throw BillingException.bad("share_reason_required");
  return new Check("DIFFERENT",answer.agreedBp(),reason,actor);
 }
 /** Call inside the transaction that bills the share, so that a retry replays the stored result and is never judged again. Null: the hospital switched the rule off. */
 static Check check(BillingCore core,OperationWorkflow.Actor a,UUID invoice,long total,String payerRef,long amount,Answer answer,String reason){
  if(FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19",SETTING)!=1)return null;
  Long already=core.jdbc.queryForObject("SELECT COALESCE(sum(amount_minor),0) FROM "+T+"m19_payer_allocations WHERE cell_id=? AND facility_id=? AND invoice_id=? AND payer_ref=? AND status IN('ALLOCATED','SETTLED')",
   Long.class,a.cell(),a.facility(),invoice,payerRef);
  return decide(answer,total,already==null?0:already,amount,a.permissions().contains(OVERRIDE),reason,a.actor());
 }
 /** Stores the outcome of the check beside the payer share (m19_payer_share_checks) and audits it, in the transaction that writes the share. */
 static void keep(BillingCore core,BillingCore.Cmd c,UUID allocation,Check k){
  OperationWorkflow.Actor a=c.actor();
  core.jdbc.update("INSERT INTO "+T+"m19_payer_share_checks(cell_id,facility_id,allocation_id,outcome,agreed_bp,reason,checked_by) VALUES(?,?,?,?,?,?,?)",
   a.cell(),a.facility(),allocation,k.outcome(),k.agreedBp(),k.reason(),k.checkedBy());
  core.event(c,"PAYER_ALLOCATION",allocation,"SHARE_"+k.outcome(),null,"ALLOCATED",null,k.asMap());
 }

 /** For finance: shares that nobody compared with the agreement, or that differ from it, while the insurer has not paid. Released or settled ones leave the list. */
 public Map<String,Object> toCheck(OperationWorkflow.Actor a){
  a.require("m19:coverage_approve");
  return core.scoped(a,()->{
   List<Map<String,Object>> r=core.jdbc.queryForList("SELECT k.allocation_id AS \"allocationId\",p.invoice_id AS \"invoiceId\",i.invoice_number AS \"invoiceNumber\",l.display_name AS \"patientName\",p.payer_ref AS \"payerRef\","+
    "p.amount_minor AS \"amountMinor\",i.total_minor AS \"totalMinor\",p.currency,k.outcome,k.agreed_bp AS \"agreedBp\",k.reason,k.checked_by AS \"recordedBy\",k.checked_at AS \"recordedAt\" "+
    "FROM "+T+"m19_payer_share_checks k JOIN "+T+"m19_payer_allocations p ON p.cell_id=k.cell_id AND p.facility_id=k.facility_id AND p.allocation_id=k.allocation_id "+
    "JOIN "+T+"m19_invoices i ON i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.invoice_id=p.invoice_id "+
    "JOIN "+T+"m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id "+
    "LEFT JOIN "+T+"m19_patient_labels l ON l.cell_id=ac.cell_id AND l.facility_id=ac.facility_id AND l.patient_ref=ac.patient_ref "+
    "WHERE k.cell_id=? AND k.facility_id=? AND k.outcome<>'AGREED' AND p.status='ALLOCATED' ORDER BY k.checked_at DESC,k.allocation_id LIMIT 201",a.cell(),a.facility());
   boolean more=r.size()>200;
   return Map.of("items",more?r.subList(0,200):r,"more",more);
  });
 }
}
