package org.medicuria.operations.billing;

import java.sql.*;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * What would slip past the cashier: active tests, examinations and medicines without a price in force, and prescriptions whose quantity the doctor has not
 * written. Read when asked, with the read-only login of the charge capture, of its own hospital only. Nothing is stored. A list that could not be read
 * is named in "unread": it is never shown as empty.
 */
@Service
public class BillingGaps {
 private static final Logger LOG=LoggerFactory.getLogger(BillingGaps.class);
 private static final String P="medicuria_pharmacy.";
 private static final int MOST=5000;
 /** The active services by billed kind: code and name. Parameters: the two scope ids, once for each part. */
 private record Catalogue(String kind,boolean pharmacy,int parts,String sql){}
 private static final List<Catalogue> CATALOGUES=List.of(
  new Catalogue("LAB_TEST",false,1,"SELECT test_code,min(display) FROM lab_config_versions WHERE tenant_id=? AND facility_id=? AND config_kind='TEST' AND status='ACTIVE' AND test_code IS NOT NULL GROUP BY test_code"),
  // Imaging keeps no list of its examinations: those the doctors have asked for are the ones in use.
  new Catalogue("IMAGING",false,1,"SELECT procedure_code,min(procedure_display) FROM imaging_requests WHERE tenant_id=? AND facility_id=? AND procedure_code IS NOT NULL GROUP BY procedure_code"),
  // The medicines the pharmacy can give (a usable batch) or has been asked for.
  new Catalogue("DISPENSE",true,2,"SELECT product_code,NULL::text FROM "+P+"batches WHERE cell_id=? AND facility_id=? AND status='ACTIVE' AND expiry_date>=current_setting('medicuria.hospital_day')::date UNION SELECT product_code,NULL FROM "+P+"order_feed WHERE cell_id=? AND facility_id=? AND status='ACTIVE'"));
 /** The newest message of a prescription says "no quantity". A week: an older one is no longer waited for at the counter. The pharmacy lists the older ones too, until they are completed or stopped. */
 private static final String WITHOUT_QUANTITY="SELECT d.order_ref,d.patient_ref,d.product_code,d.occurred_at FROM "+P+"feed_deliveries d WHERE d.cell_id=? AND d.facility_id=? AND d.status='SKIPPED' AND d.last_error='NO_DISPENSE_QUANTITY' "+
  "AND d.occurred_at>now()-interval '7 days' AND NOT EXISTS(SELECT 1 FROM "+P+"feed_deliveries n WHERE n.cell_id=d.cell_id AND n.facility_id=d.facility_id AND n.order_ref=d.order_ref AND n.order_version>d.order_version) "+
  "ORDER BY d.occurred_at DESC,d.source_event_id LIMIT 200";
 private final BillingCore core;
 private final ChargeCaptureWorker worker;
 public BillingGaps(BillingCore core,ChargeCaptureWorker worker){this.core=core;this.worker=worker;}

 /** The capture of the caller's own hospital, or null: another hospital's lists are never read. */
 private static ChargeCaptureWorker.Settings settings(OperationWorkflow.Actor a){
  var s=ChargeCaptureWorker.Settings.of(System.getenv());
  return s!=null&&s.cell().equals(a.cell())&&s.facility().equals(a.facility())?s:null;
 }

 /** Per catalogue (tests, examinations, medicines): how many active services exist and which have no price in force. Needs m19:read. */
 public Map<String,Object> withoutPrice(OperationWorkflow.Actor a){
  a.require("m19:read");
  var s=settings(a);
  List<String> unread=new ArrayList<>();
  List<Map<String,Object>> items=new ArrayList<>();
  Map<String,Object> counts=new LinkedHashMap<>();
  // The day of the hospital, not of the database server: whether a batch has expired is asked for the same day as on the pages.
  String day=core.scoped(a,()->core.jdbc.queryForObject("SELECT medicuria_operations.hospital_today()::text",String.class));
  for(var catalogue:CATALOGUES){
   Map<String,String> active;
   try{active=s==null||catalogue.pharmacy()&&s.pharmacyUrl().isBlank()?null:read(s,catalogue,day);}
   catch(SQLException|RuntimeException e){LOG.error("m19 services without a price: {} not read: {}",catalogue.kind(),e.getClass().getSimpleName());active=null;}
   if(active==null){unread.add(catalogue.kind());continue;}
   Set<String> priced=priced(a,catalogue.kind());
   int n=0;
   for(var x:active.entrySet())if(!priced.contains(x.getKey())){n++;items.add(Map.of("sourceKind",catalogue.kind(),"sourceCode",x.getKey(),"name",x.getValue()==null?x.getKey():x.getValue()));}
   counts.put(catalogue.kind(),Map.of("active",active.size(),"withoutPrice",n));
  }
  return Map.of("total",items.size(),"counts",counts,"unread",unread,"items",items);
 }
 /** Code and name of the active services of one catalogue, read from its own database with the read-only capture login. */
 private Map<String,String> read(ChargeCaptureWorker.Settings s,Catalogue catalogue,String day)throws SQLException{
  Map<String,String> out=new TreeMap<>();
  try(Connection c=worker.source(s,catalogue.pharmacy());PreparedStatement d=c.prepareStatement("SELECT set_config('medicuria.hospital_day',?,true)");PreparedStatement p=c.prepareStatement(catalogue.sql()+" LIMIT "+MOST)){
   d.setString(1,day);d.execute();
   p.setQueryTimeout(15);
   for(int i=0;i<catalogue.parts();i++){p.setObject(2*i+1,catalogue.pharmacy()?s.cell():s.tenant());p.setObject(2*i+2,s.facility());}
   try(ResultSet r=p.executeQuery()){while(r.next())out.put(r.getString(1),r.getString(2));}
  }
  return out;
 }
 /** The codes the capture could charge now, by the same rule as {@link ChargeCaptureService}: an approved mapping to an active item with a price in force. */
 private Set<String> priced(OperationWorkflow.Actor a,String kind){
  return core.scoped(a,()->new HashSet<>(core.jdbc.queryForList("SELECT s.source_code FROM medicuria_operations.m19_service_tariffs s JOIN medicuria_operations.m19_charge_codes c ON c.cell_id=s.cell_id AND c.facility_id=s.facility_id AND c.code=s.charge_code AND c.status='ACTIVE' "+
   "WHERE s.cell_id=? AND s.facility_id=? AND s.source_kind=? AND s.status='ACTIVE' AND EXISTS(SELECT 1 FROM medicuria_operations.m19_tariff_prices t WHERE t.cell_id=s.cell_id AND t.facility_id=s.facility_id AND t.charge_code=s.charge_code AND t.status='ACTIVE' "+
   "AND t.effective_from<=clock_timestamp() AND (t.effective_until IS NULL OR t.effective_until>clock_timestamp()))",String.class,a.cell(),a.facility(),kind)));
 }

 /** Prescriptions of patients who are not admitted and that have no quantity to give: they cannot be charged. The prescriber fills it. */
 public Map<String,Object> withoutQuantity(OperationWorkflow.Actor a){
  a.require("m19:read");
  var s=settings(a);
  List<Map<String,Object>> found=new ArrayList<>();
  if(s==null||s.pharmacyUrl().isBlank())return Map.of("read",false,"configured",false,"items",found);
  try(Connection c=worker.source(s,true);PreparedStatement p=c.prepareStatement(WITHOUT_QUANTITY)){
   p.setQueryTimeout(15);p.setObject(1,s.cell());p.setObject(2,s.facility());
   try(ResultSet r=p.executeQuery()){
    while(r.next()){
     UUID patient=r.getObject(2,UUID.class);if(patient==null)continue;
     Map<String,Object> x=new LinkedHashMap<>();
     x.put("prescriptionRef",r.getObject(1,UUID.class).toString());x.put("patientRef",patient.toString());x.put("productCode",r.getString(3));x.put("occurredAt",r.getTimestamp(4).toInstant().toString());
     found.add(x);
    }
   }
  }catch(SQLException e){LOG.error("m19 prescriptions without a quantity not read: {}",e.getClass().getSimpleName());return Map.of("read",false,"items",List.of());}
  if(!found.isEmpty()){
   String[] who=found.stream().map(x->(String)x.get("patientRef")).distinct().toArray(String[]::new);
   Set<String> admitted=new HashSet<>(core.scoped(a,()->core.jdbc.queryForList("SELECT DISTINCT patient_ref::text FROM medicuria_operations.m19_inpatient_stays WHERE cell_id=? AND facility_id=? AND released_at IS NULL AND patient_ref=ANY(?::uuid[])",
    String.class,a.cell(),a.facility(),who)));
   found.removeIf(x->admitted.contains(x.get("patientRef")));
  }
  return Map.of("read",true,"items",found);
 }
}
