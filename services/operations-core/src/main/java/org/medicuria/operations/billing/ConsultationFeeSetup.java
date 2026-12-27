package org.medicuria.operations.billing;

import java.sql.*;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * What a person needs to say "this price item is the consultation fee": the hospital's consultation points, and the item set or proposed for each
 * point and for every point without its own ({@link ConsultationFeePoints#GENERAL}). Reading only. The choice itself is the ordinary configuration
 * step of {@link BillingConfigService} (service-tariffs, kind {@link ConsultationFeeService#KIND}): one person proposes, another approves.
 */
@Service
public class ConsultationFeeSetup {
 private static final Logger LOG=LoggerFactory.getLogger(ConsultationFeeSetup.class);
 private static final String T="medicuria_operations.";
 /** Read with the capture worker's read-only clinical login, which already reads the code and name of each point. */
 static final String POINTS_SQL="SELECT code,name_en FROM consultation_points WHERE tenant_id=? AND facility_id=? ORDER BY name_en,code LIMIT 500";
 private final BillingCore core;
 private final ChargeCaptureWorker clinical;
 public ConsultationFeeSetup(BillingCore core,ChargeCaptureWorker clinical){this.core=core;this.clinical=clinical;}

 /** The setup screen in one answer: does a missing fee hold the patient, the fees set or proposed, and the consultation points. Needs m19:read. */
 public Map<String,Object> read(OperationWorkflow.Actor a){
  a.require("m19:read");
  Map<String,Object> out=new LinkedHashMap<>();
  core.scoped(a,()->{
   boolean own=BillingConfigService.oneMayDecide(core,a,"service-tariffs");
   out.put("holdsPatient",org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19",PaymentClearance.MISSING_FEE_SETTING)==1);
   out.put("fees",core.jdbc.queryForList("SELECT s.mapping_id,s.source_code,s.charge_code,s.status,s.created_by,c.description,c.description_fr,c.currency,p.unit_price_minor FROM "+T+"m19_service_tariffs s "+
     "LEFT JOIN "+T+"m19_charge_codes c ON c.cell_id=s.cell_id AND c.facility_id=s.facility_id AND c.code=s.charge_code "+
     "LEFT JOIN LATERAL (SELECT t.unit_price_minor FROM "+T+"m19_tariff_prices t WHERE t.cell_id=s.cell_id AND t.facility_id=s.facility_id AND t.charge_code=s.charge_code AND t.currency=c.currency AND t.status='ACTIVE' "+
     "AND t.effective_from<=clock_timestamp() AND (t.effective_until IS NULL OR t.effective_until>clock_timestamp()) ORDER BY t.effective_from DESC LIMIT 1) p ON true "+
     "WHERE s.cell_id=? AND s.facility_id=? AND s.source_kind=? AND s.status IN('ACTIVE','DRAFT') ORDER BY s.source_code,s.status,s.created_at",
     a.cell(),a.facility(),ConsultationFeeService.KIND).stream().map(r->{
      Map<String,Object> m=new LinkedHashMap<>();
      m.put("mappingId",r.get("mapping_id").toString());m.put("sourceCode",r.get("source_code"));m.put("chargeCode",r.get("charge_code"));m.put("status",r.get("status"));
      m.put("description",r.get("description"));m.put("descriptionFr",r.get("description_fr"));
      m.put("currency",r.get("currency")==null?null:r.get("currency").toString().trim());m.put("amountMinor",r.get("unit_price_minor"));
      m.put("proposedByMe",a.actor().equals(r.get("created_by")));m.put("ownDecisionAllowed",own);
      return m;
     }).toList());
   return out;   // never null: scoped() refuses an empty answer
  });
  Optional<List<Map<String,Object>>> points=points(a);
  // Not readable is said, never shown as "this hospital has no consultation point".
  out.put("pointsAvailable",points.isPresent());out.put("points",points.orElse(List.of()));
  return out;
 }

 /** The consultation points of the caller's facility; empty when automatic charging is not connected to the clinical service or it does not answer. */
 private Optional<List<Map<String,Object>>> points(OperationWorkflow.Actor a){
  try{
   ChargeCaptureWorker.Settings s=ChargeCaptureWorker.Settings.of(System.getenv());
   if(s==null||!s.cell().equals(a.cell())||!s.facility().equals(a.facility()))return Optional.empty();
   try(Connection c=clinical.source(s,false);PreparedStatement p=c.prepareStatement(POINTS_SQL)){
    p.setQueryTimeout(10);p.setObject(1,s.tenant());p.setObject(2,s.facility());
    List<Map<String,Object>> out=new ArrayList<>();
    try(ResultSet r=p.executeQuery()){while(r.next()){Map<String,Object> m=new LinkedHashMap<>();m.put("code",r.getString(1));m.put("name",r.getString(2));out.add(m);}}
    return Optional.of(out);
   }
  }catch(SQLException|RuntimeException e){LOG.warn("m19 consultation points not read: {}",e.getClass().getSimpleName());return Optional.empty();}
 }
}
