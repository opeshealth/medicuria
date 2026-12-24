package org.medicuria.operations.billing;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.api.ProcurementBatchCosts;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Cost and margin of one pharmacy batch (contract medicuria-operations-m19-batch-cost-v1; drawing 5-pharmacy.html batch page and
 * medicine "Price" tab). Cost: the goods-received line that delivered the batch, read through the M21 published read
 * (ProcurementBatchCosts). Price: the ACTIVE M19 tariff of the medicine (DISPENSE mapping on the product code). Margin is given only
 * when both exist in the same currency and the batch number names one delivery cost. Read only; m19:read (head of pharmacy, finance).
 */
@Service
public final class PharmacyBatchCostService {
 private static final java.util.regex.Pattern LOT=java.util.regex.Pattern.compile("^[A-Za-z0-9_.:/ -]{1,160}$");
 private static final java.util.regex.Pattern PRODUCT=java.util.regex.Pattern.compile("^[A-Za-z0-9_.:-]{1,80}$");
 private final BillingCore core;
 public PharmacyBatchCostService(BillingCore core){this.core=Objects.requireNonNull(core);}

 /** Cost, price and margin of one batch, all in minor units. Deliveries at different costs that cannot be told apart give "ambiguous" and no cost. */
 public Map<String,Object> read(OperationWorkflow.Actor actor,String lot,String productCode){
  actor.require("m19:read");
  if(lot==null||!LOT.matcher(lot.strip()).matches())throw BillingException.bad("invalid_batch");
  if(productCode!=null&&!productCode.isBlank()&&!PRODUCT.matcher(productCode.strip()).matches())throw BillingException.bad("invalid_product");
  String batch=lot.strip(),product=productCode==null?"":productCode.strip();
  return core.scoped(actor,()->{
   List<ProcurementBatchCosts.Delivery> rows=ProcurementBatchCosts.deliveries(core.jdbc,actor.cell(),actor.facility(),batch,product);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("batchNo",batch);out.put("productCode",product.isEmpty()?null:product);
   boolean named=!product.isEmpty()&&!rows.isEmpty()&&String.valueOf(rows.getFirst().description()).toUpperCase(Locale.ROOT).contains(product.toUpperCase(Locale.ROOT));
   long distinctCosts=rows.stream().map(r->r.unitCostMinor()+"|"+r.currency()).distinct().count();
   boolean ambiguous=!named&&distinctCosts>1;
   out.put("received",!rows.isEmpty());out.put("ambiguous",ambiguous);
   Long cost=null;String currency=null;
   if(!rows.isEmpty()){
    var r=rows.getFirst();
    out.put("supplierRef",r.supplierRef());out.put("receiptRef",r.receiptRef());out.put("receivedAt",r.receivedAt());out.put("unit",r.unit());
    if(!ambiguous){cost=r.unitCostMinor();currency=r.currency();}
   }
   out.put("unitCostMinor",cost);out.put("currency",currency);
   // What procurement accepted of this batch, so the pharmacy can compare it with what it took in. Left empty when the deliveries are not
   // plainly one medicine in one unit, or when there may be more of them than were read: a doubtful sum would accuse somebody.
   boolean oneThing=!rows.isEmpty()&&rows.size()<50&&rows.stream().map(r->r.description()+"|"+r.unit()).distinct().count()==1;
   out.put("quantityAccepted",oneThing?rows.stream().mapToLong(ProcurementBatchCosts.Delivery::accepted).sum():null);
   Long price=null;String priceCurrency=null,chargeCode=null;
   if(!product.isEmpty()){
    List<Map<String,Object>> t=core.jdbc.queryForList(
     "SELECT tp.charge_code,tp.currency,tp.unit_price_minor FROM medicuria_operations.m19_service_tariffs s "
     +"JOIN medicuria_operations.m19_tariff_prices tp ON tp.cell_id=s.cell_id AND tp.facility_id=s.facility_id AND tp.charge_code=s.charge_code "
     +"WHERE s.cell_id=? AND s.facility_id=? AND s.source_kind='DISPENSE' AND upper(s.source_code)=upper(?) AND s.status='ACTIVE' "
     +"AND tp.status='ACTIVE' AND tp.effective_from<=clock_timestamp() AND (tp.effective_until IS NULL OR tp.effective_until>clock_timestamp()) "
     +"ORDER BY tp.effective_from DESC LIMIT 1",actor.cell(),actor.facility(),product);
    if(!t.isEmpty()){
     chargeCode=String.valueOf(t.getFirst().get("charge_code"));
     priceCurrency=String.valueOf(t.getFirst().get("currency")).trim();
     price=((Number)t.getFirst().get("unit_price_minor")).longValue();
    }
   }
   out.put("chargeCode",chargeCode);out.put("tariffPriceMinor",price);out.put("tariffCurrency",priceCurrency);
   if(cost!=null&&price!=null&&Objects.equals(currency,priceCurrency)){
    out.put("marginMinor",price-cost);
    out.put("marginPercent",price==0?null:BigDecimal.valueOf(price-cost).multiply(BigDecimal.valueOf(100)).divide(BigDecimal.valueOf(price),1,RoundingMode.HALF_UP));
   }else{out.put("marginMinor",null);out.put("marginPercent",null);}
   return out;
  });
 }
}
