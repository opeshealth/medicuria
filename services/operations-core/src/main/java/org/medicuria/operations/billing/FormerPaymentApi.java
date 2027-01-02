package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow;
import tools.jackson.databind.json.JsonMapper;

/**
 * What one patient paid in the hospital's former system (V1992): payments and deposits, newest first. Reading only, by the right that opens every
 * bill (m19:read), and each page given leaves the same line of who opened it. Nothing here is part of an account, a total or a debt of today.
 */
@RestController
public final class FormerPaymentApi {
 static final int MAX_LIMIT=100;
 private final BillingAdmission admission;private final BillingCore core;private final JsonMapper json;
 public FormerPaymentApi(BillingAdmission admission,BillingCore core,JsonMapper json){this.admission=admission;this.core=core;this.json=json;}

 @GetMapping("/api/v1/operations/M19/billing/former-payments/{patientRef}")
 public ResponseEntity<Map<String,Object>> payments(@PathVariable UUID patientRef,@RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="50") int limit,@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(of(admission.requireAuthoritativeGrant(jwt),patientRef,offset,limit));
 }
 Map<String,Object> of(OperationWorkflow.Actor a,UUID patient,int offset,int limit){
  a.require("m19:read");
  if(offset<0||limit<1||limit>MAX_LIMIT)throw BillingException.bad("invalid_page");
  return core.scoped(a,()->{
   Long total=core.jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m19_former_payments WHERE cell_id=? AND facility_id=? AND patient_ref=?",Long.class,a.cell(),a.facility(),patient);
   List<Map<String,Object>> rows=core.jdbc.query("SELECT payment_id,kind,former_number,recorded_at,currency,amount_minor,discount_minor,cashier_name,source_code,lines::text AS lines "+
    "FROM medicuria_operations.m19_former_payments WHERE cell_id=? AND facility_id=? AND patient_ref=? ORDER BY recorded_at DESC,payment_id LIMIT ? OFFSET ?",(r,i)->{
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("paymentId",r.getString("payment_id"));m.put("kind",r.getString("kind"));m.put("number",r.getString("former_number"));m.put("at",r.getTimestamp("recorded_at").toInstant().toString());
     m.put("currency",r.getString("currency"));m.put("amountMinor",r.getLong("amount_minor"));m.put("discountMinor",r.getLong("discount_minor"));
     m.put("cashier",r.getString("cashier_name"));m.put("sourceCode",r.getString("source_code"));
     List<Map<String,Object>> lines=new ArrayList<>();
     for(Object o:json.readValue(r.getString("lines"),List.class))if(o instanceof List<?> l&&l.size()==4){
      Map<String,Object> x=new LinkedHashMap<>();x.put("kind",l.get(0));x.put("name",l.get(1));x.put("quantity",l.get(2));x.put("priceMinor",l.get(3));lines.add(x);
     }
     m.put("lines",lines);return m;
    },a.cell(),a.facility(),patient,limit,offset);
   core.opened(a,"FORMER_PAYMENTS",patient,patient);
   Map<String,Object> out=new LinkedHashMap<>();out.put("total",total);out.put("offset",offset);out.put("payments",rows);return out;
  });
 }
}
