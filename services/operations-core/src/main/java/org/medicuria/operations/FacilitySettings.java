package org.medicuria.operations;

import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Per-facility settings of M19 (V441: statistics only), M21, M22, M23, M25 and M27 (V200). No row means the shipped default, which is the value that was fixed in code before.
 * A change is versioned, audited with its reason and previous value in the same transaction, and used by the next request. Authorization,
 * facility isolation, second-person rules and security ceilings are not settings and are not listed here.
 */
@Service
public final class FacilitySettings {
 static final Map<String,List<SettingSpec>> SPECS=specs();
 private static Map<String,List<SettingSpec>> specs(){
  Map<String,List<SettingSpec>> m=new LinkedHashMap<>();
  // M19 statistics: read by OperationsStatisticsService. The payer mapping ships empty, so the figure stays "needs hospital definition" until set.
  m.put("M19",List.of(
   SettingSpec.payerCategories("statistics_payer_categories","Statistics category of each third-party payer","Catégorie statistique de chaque tiers payant"),
   SettingSpec.wholeNumbers("statistics_ageing_days","Upper limits, in days since issue, of the age bands of what is still owed",
    "Limites supérieures, en jours depuis l'émission, des tranches d'ancienneté des montants dus",List.of(30,60,90),1,3650),
   // Cash counting at the cashier: the notes and coins of the hospital's currency, in minor units. No default: until set, nothing is assumed.
   SettingSpec.amounts("cash_denominations","Notes and coins counted at the cash desk, in the smallest currency unit",
    "Billets et pièces comptés à la caisse, dans la plus petite unité monétaire",1,1_000_000_000_000L),
   // The name shown for a currency on screens and printouts. Ships with the CFA franc names used in Cameroon and the CEMAC/UEMOA zones
   // (XAF and XOF shown as FCFA, as drawn); any other currency with no entry is shown by its code. Administrators change it in Billing setup.
   SettingSpec.codes("currency_display_names","Name shown for each currency code on screens and printouts",
    "Nom affiché pour chaque code de devise à l'écran et sur les impressions",3,Set.of(),
    "XAF","FCFA","FCFA","XOF","FCFA","FCFA"),
   // Charge capture (ChargeCaptureWorker): each run re-reads this many minutes of already-read clinical and pharmacy activity, so a service
   // recorded late is still billed. Capture is idempotent, so a longer window only re-reads; the floor is the value fixed in code before,
   // so a hospital can widen it but never make capture miss more.
   SettingSpec.number("charge_capture_overlap_minutes","Minutes of earlier activity re-read by each charge capture run, so a service recorded late is still billed",
    "Minutes d'activité antérieure relues à chaque capture des prestations, pour facturer une prestation enregistrée en retard",15,15,1440),
   // Patient names on the cashier work lists are copied from registration and read again after this many minutes.
   SettingSpec.number("patient_name_refresh_minutes","Minutes before a patient name shown on the cashier work lists is read again from registration",
    "Minutes avant qu'un nom de patient affiché sur les listes de la caisse soit relu depuis l'enregistrement",15,1,1440),
   // Consultation fee before triage (ConsultationFeeService): how far back the cashier's list of arriving patients reaches.
   SettingSpec.number("consultation_fee_worklist_hours","Hours of patient arrivals shown on the cashier's consultation fee list",
    "Heures d'arrivées de patients affichées sur la liste des frais de consultation de la caisse",24,1,168),
   // Inpatient folios (FolioService, V499). Bed days: one per patient per hospital day whose census time (local hour of the facility) the stay
   // covers; the usual midnight census ships. A stay that never crosses a census (day case) is charged one day when the hospital keeps the minimum.
   SettingSpec.number("bed_day_census_hour","Hour of the day (facility time, 0 = midnight) at which admitted patients are counted for the bed-day charge",
    "Heure de la journée (heure de l'établissement, 0 = minuit) à laquelle les patients hospitalisés sont comptés pour la journée d'hospitalisation",0,0,23),
   // Deposits (DepositService, V511): a folio is closed only once what the patient left on deposit is applied to a bill or given back.
   SettingSpec.number("account_close_requires_deposits_settled","Refuse to close a patient account while a deposit still holds money (1 = yes, 0 = no)",
    "Refuser de clôturer un compte patient tant qu'un dépôt détient encore de l'argent (1 = oui, 0 = non)",1,0,1),
   // Supplier bills (ExpenseService, V512): an approved bill is recognised in the books at approval (Dr expense / Cr supplier
   // payable SYSCOHADA 4011); paying then settles the payable. 0 keeps the legacy single posting at payment.
   SettingSpec.number("expense_accrual_on_approve","Recognise a supplier bill in the books when it is approved, not only when paid (1 = yes, 0 = no)",
    "Constater une facture fournisseur dans les livres dès son approbation, et pas seulement au paiement (1 = oui, 0 = non)",1,0,1),
   SettingSpec.number("bed_day_minimum_one","Charge one bed day for a stay that ends before the first census (1 = yes, 0 = no)",
    "Facturer une journée pour un séjour terminé avant le premier comptage (1 = oui, 0 = non)",1,0,1),
   // Medicines are charged at pharmacy dispense (shipped). A hospital that charges at the bedside instead turns eMAR dose billing on, and maps
   // only one of the two, so a medicine is never charged twice.
   SettingSpec.number("emar_dose_billing","Charge each medicine dose given on the ward (eMAR) (1 = yes, 0 = no: medicines are charged at pharmacy dispense)",
    "Facturer chaque dose administrée dans le service (eMAR) (1 = oui, 0 = non : les médicaments sont facturés à la délivrance)",0,0,1),
   // Which recorded ward rounds are a billable visit. Ships with the physician round; nursing safety rounds are not billed unless the hospital adds them.
   SettingSpec.codes("billable_ward_round_types","Ward round types that are charged as a visit","Types de visites de service facturées",20,Set.of(),
    "PHYSICIAN_ROUND","Physician round","Visite médicale")));
  m.put("M21",List.of(
   SettingSpec.codes("return_reasons","Reasons for a return to supplier","Motifs de retour au fournisseur",16,Set.of(),
    "DAMAGED","Damaged","Endommagé","WRONG_ITEM","Wrong item","Article erroné","EXCESS","Excess","Excédent","QUALITY","Quality","Qualité","OTHER","Other","Autre"),
   SettingSpec.codes("supplier_document_kinds","Supplier document types","Types de documents fournisseur",24,Set.of(),
    "REGISTRATION","Registration","Immatriculation","TAX","Tax","Fiscalité","QUALIFICATION","Qualification","Qualification",
    "INSURANCE","Insurance","Assurance","CONTACT","Contact","Contact","OTHER","Other","Autre"),
   // Three-way match tolerance (drawn stock office: order, goods received and invoice must agree within this percent).
   SettingSpec.number("match_tolerance_percent","Three-way match tolerance (percent of the order value)","Tolérance du rapprochement à trois (pour cent de la commande)",2,0,50)));
  m.put("M22",List.of(
   SettingSpec.number("expiry_warning_days","Days before expiry when a lot is listed as expiring","Jours avant péremption où un lot est signalé",30,0,3650),
   SettingSpec.codes("adjustment_reasons","Stock adjustment reasons","Motifs d'ajustement de stock",24,Set.of("COUNT_VARIANCE"),
    "DAMAGED","Damaged","Endommagé","EXPIRED_WRITE_OFF","Expired write-off","Sortie pour péremption","LOST","Lost","Perdu","FOUND","Found","Retrouvé",
    "DATA_CORRECTION","Data correction","Correction de données","COUNT_VARIANCE","Count variance","Écart de comptage"),
   // Cold chain (WHO TRS 1025 Annex 7): refrigerated 2-8 °C, frozen -20 °C or colder; each hospital confirms its units.
   SettingSpec.number("cold_chain_min_celsius","Cold room lowest permitted temperature (°C)","Température la plus basse admise en chambre froide (°C)",2,-10,10),
   SettingSpec.number("cold_chain_max_celsius","Cold room highest permitted temperature (°C)","Température la plus haute admise en chambre froide (°C)",8,0,15),
   SettingSpec.number("cold_chain_freezer_celsius","Freezer must be at or below this temperature (°C)","Le congélateur doit être à cette température ou en dessous (°C)",-20,-40,0),
   SettingSpec.number("donation_min_shelf_life_days","Minimum shelf life left when a donation is accepted (days)","Durée de vie restante minimale pour accepter un don (jours)",365,0,3650),
   // Receiving (drawn stock office): goods go to intake quarantine until inspected when the hospital keeps the check;
   // short-dated deliveries inside the minimum shelf life need a reason and a second person's approval.
   SettingSpec.number("receipt_quarantine_on_receipt","Received goods wait in intake quarantine until inspected (1 = yes, 0 = no: accepted lots go straight to their bin)","Les marchandises reçues attendent en quarantaine d'entrée jusqu'à inspection (1 = oui, 0 = non)",1,0,1),
   SettingSpec.number("receipt_min_shelf_life_days","Minimum shelf life left a delivery may arrive with without a reason and a second approval (days)","Durée de vie restante minimale à la livraison sans motif ni seconde approbation (jours)",90,0,3650),
   // Cycle counting (drawn stock office): how often each ABC class is counted, and the variance that orders a recount.
   SettingSpec.number("count_frequency_a_days","Count A-class items at least every this many days","Compter les articles de classe A au moins tous les 30 jours par défaut",30,1,366),
   SettingSpec.number("count_frequency_b_days","Count B-class items at least every this many days","Compter les articles de classe B au moins tous les 90 jours par défaut",90,1,366),
   SettingSpec.number("count_frequency_c_days","Count C-class items at least every this many days","Compter les articles de classe C au moins tous les 180 jours par défaut",180,1,730),
   SettingSpec.number("recount_variance_percent","Count variance (percent) above which a recount is ordered","Écart de comptage (pour cent) au-delà duquel un recomptage est ordonné",2,0,100),
    // Department stock requests (drawn stock office rules): whether the head of department approves a
    // request before the stock office sees it, whether the stock office approves it at all, and whether
    // the person who issued the stock may also confirm its receipt. Stamped on each request at submit.
    SettingSpec.number("request_head_approval_required","Department head approves a stock request before the stock office sees it (1 = yes, 0 = no)",
     "Le chef de service approuve une demande de stock avant le magasin (1 = oui, 0 = non)",0,0,1),
    SettingSpec.number("request_office_approval_required","Stock office approves a department stock request before picking (1 = yes, 0 = no: a submitted request goes straight to picking)",
     "Le magasin approuve une demande de stock avant la préparation (1 = oui, 0 = non : la demande part directement en préparation)",1,0,1),
    SettingSpec.number("request_receipt_by_other_required","The person who issued stock cannot confirm its receipt (1 = yes, 0 = no)",
     "La personne qui a servi le stock ne peut pas confirmer sa réception (1 = oui, 0 = non)",1,0,1)));
  m.put("M23",List.of(
   SettingSpec.codes("facility_categories","Facility request categories","Catégories de demande d'installation",32,Set.of(),
    "ELECTRICAL","Electrical","Électricité","PLUMBING","Plumbing","Plomberie","HVAC","Heating, ventilation and cooling","Chauffage, ventilation et climatisation",
    "MEDICAL_GAS","Medical gas","Gaz médicaux","STRUCTURAL","Structural","Bâtiment","CLEANING","Cleaning","Nettoyage","OTHER","Other","Autre"),
   SettingSpec.codes("disposal_methods","Asset disposal methods","Modes d'élimination des équipements",32,Set.of(),
    "SCRAP","Scrap","Mise au rebut","RECYCLE","Recycle","Recyclage","DONATE","Donate","Don","RETURN_TO_SUPPLIER","Return to supplier","Retour au fournisseur",
    "TRANSFER","Transfer","Transfert"),
   SettingSpec.codes("hold_reasons","Reasons for an equipment hold","Motifs de retrait d'un équipement",32,Set.of(),
    "MANUFACTURER_RECALL","Manufacturer recall","Rappel du fabricant","REGULATOR_NOTICE","Regulator notice","Avis de l'autorité",
    "INTERNAL_SAFETY_CONCERN","Internal safety concern","Problème de sécurité interne","FAILED_SAFETY_TEST","Failed safety test","Échec au test de sécurité",
    "SUSPECTED_FAULT","Suspected fault","Défaut suspecté"),
   SettingSpec.codes("service_document_kinds","Service document types","Types de documents d'intervention",24,Set.of(),
    "SUPPLIER_REPORT","Supplier report","Rapport du fournisseur","ENGINEER_CERTIFICATE","Engineer certificate","Certificat de l'ingénieur",
    "MANUFACTURER_BULLETIN","Manufacturer bulletin","Bulletin du fabricant"),
   SettingSpec.number("planner_horizon_days","Days ahead that maintenance is planned","Jours de planification de la maintenance",30,1,365),
   SettingSpec.number("planner_stale_minutes","Minutes without a planner run before it is shown as stale","Minutes sans planification avant l'état périmé",120,1,1440)));
  m.put("M25",List.of(
   SettingSpec.number("position_stale_minutes","Minutes before a vehicle position is shown as stale","Minutes avant qu'une position soit signalée périmée",15,1,1440),
   SettingSpec.number("position_max_age_minutes","Oldest vehicle position accepted from the tracker, in minutes","Âge maximal d'une position acceptée, en minutes",1440,5,1440),
   SettingSpec.codes("exception_kinds","Trip exception types","Types d'incident de trajet",24,Set.of("DELAY","CANCELLATION_REQUEST","ESCALATION"),
    "DELAY","Delay","Retard","VEHICLE_ISSUE","Vehicle issue","Problème de véhicule","CANCELLATION_REQUEST","Cancellation request","Demande d'annulation",
    "ESCALATION","Escalation","Escalade","OTHER","Other","Autre")));
  // M14 theatre sterilisation (M14CssdService, V538). Programmes of the hospital's sterilisers, the shelf life it gives a wrapped set after a
  // released cycle (stamped on the cycle at release) and whether a steriliser needs today's passing daily (Bowie-Dick) test before a cycle.
  // Release by a second person and a passing chemical indicator are safety rules of the database, never settings.
  m.put("M14",List.of(
   SettingSpec.codes("cssd_programmes","Steriliser programmes offered when a cycle is started","Programmes de stérilisateur proposés au lancement d'un cycle",40,Set.of(),
    "PREVAC_134","Prevacuum 134 °C","Prévide 134 °C","PREVAC_121","Prevacuum 121 °C (heat-sensitive)","Prévide 121 °C (thermosensible)",
    "GRAVITY_121","Gravity 121 °C","Gravité 121 °C"),
   SettingSpec.number("cssd_sterile_shelf_life_days","Days a wrapped set stays usable after its cycle is released","Jours pendant lesquels une boîte emballée reste utilisable après la libération de son cycle",30,1,365),
   SettingSpec.number("cssd_daily_test_required","A steriliser needs today's passing daily test before a cycle starts (1 = yes, 0 = no)",
    "Un stérilisateur doit avoir réussi le test du jour avant le lancement d'un cycle (1 = oui, 0 = non)",1,0,1),
   // Theatre case incidents (M14CaseRecordsService, V539): the kinds offered in "Report an incident". OTHER stays so any event can be reported.
   SettingSpec.codes("theatre_incident_kinds","Kinds of incident offered when one is reported on a theatre case","Types d'incident proposés lors d'un signalement sur une intervention",40,Set.of("OTHER"),
    "WRONG_COUNT","Wrong count","Comptage erroné","EQUIPMENT_FAILURE","Equipment failure","Panne d'équipement",
    "BURN_OR_PRESSURE_INJURY","Burn or pressure injury","Brûlure ou lésion de pression","MEDICINE_ERROR","Medicine error","Erreur médicamenteuse",
    "WRONG_SITE_NEAR_MISS","Wrong site near miss","Erreur de site évitée","OTHER","Other","Autre")));
  // Blood donor eligibility (BloodDonorStore, V621). Defaults: WHO Blood donor selection guidelines (2012): age 18-65, haemoglobin at least
  // 130 g/L for men and 120 g/L for women. The limits applied are stamped on the donor row and checked again by the database.
  m.put("M15",List.of(
   SettingSpec.number("donor_min_age_years","Youngest age at which a blood donor may give","Âge minimal pour donner du sang",18,16,25),
   SettingSpec.number("donor_max_age_years","Oldest age at which a blood donor may give","Âge maximal pour donner du sang",65,50,75),
   SettingSpec.number("donor_min_haemoglobin_male_g_l","Lowest haemoglobin (g/L) for a male donor","Hémoglobine minimale (g/L) d'un donneur",130,110,150),
   SettingSpec.number("donor_min_haemoglobin_female_g_l","Lowest haemoglobin (g/L) for a female donor","Hémoglobine minimale (g/L) d'une donneuse",120,110,150)));
  m.put("M27",List.of(
   SettingSpec.number("identity_max_age_seconds","Seconds an identity check stays valid for a release step","Secondes de validité du contrôle d'identité pour une remise",15,5,120)));
  return Collections.unmodifiableMap(m);
 }
 public record Change(Object value,Long expectedVersion,String reason,UUID commandId){}
 private final OperationsStore store;private final JdbcTemplate jdbc;private final JsonMapper json;private final long identitySeconds;
 public FacilitySettings(OperationsStore store,JdbcTemplate jdbc,JsonMapper json,
   @Value("${medicuria.ops.mortuary.patient-gate.max-age-seconds:15}")int identitySeconds){
  this.store=store;this.jdbc=jdbc;this.json=json;this.identitySeconds=identitySeconds;
 }
 private static SettingSpec spec(String module,String key){
  return SPECS.getOrDefault(module==null?"":module,List.of()).stream().filter(s->s.key().equals(key)).findFirst().orElseThrow(()->new WorkflowViolation("not_found"));
 }
 private static final JsonMapper READER=JsonMapper.builder().build();
 /** The stored value, or null when this facility never changed it. Call inside the scoped transaction that uses it. */
 public static Object stored(JdbcTemplate jdbc,UUID cell,UUID facility,String module,String key){
  SettingSpec s=spec(module,key);
  var rows=jdbc.queryForList("SELECT value::text FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=?",
   String.class,cell,facility,module,key);
  return rows.isEmpty()?null:s.check(READER.readValue(rows.getFirst(),Object.class));
 }
 /** The stored whole number, or the shipped default. Call inside the scoped transaction that uses it. */
 public static long number(JdbcTemplate jdbc,UUID cell,UUID facility,String module,String key){
  Object v=stored(jdbc,cell,facility,module,key);
  return ((Number)(v==null?spec(module,key).fallback():v)).longValue();
 }
 /** The codes of a pick-list setting (stored, or the shipped default). Call inside the scoped transaction that uses it. */
 public static Set<String> codes(JdbcTemplate jdbc,UUID cell,UUID facility,String module,String key){
  Object v=stored(jdbc,cell,facility,module,key);
  return SettingSpec.codesOf(v==null?spec(module,key).fallback():v);
 }
 static void requireCode(JdbcTemplate jdbc,UUID cell,UUID facility,String module,String key,String code,String refusal){
  Object v=stored(jdbc,cell,facility,module,key);
  if(code==null||!SettingSpec.codesOf(v==null?spec(module,key).fallback():v).contains(code))throw new WorkflowViolation(refusal);
 }
 /** For a caller that is not yet in a transaction. The caller checks the permission of the operation itself. */
 int number(OperationWorkflow.Actor a,String module,String key){
  return (int)(long)store.scoped(a,()->number(jdbc,a.cell(),a.facility(),module,key));
 }
 private static String lower(String module){return module.toLowerCase(Locale.ROOT);}
 /** Edit permission per module where it is not {@code <module>:configure}: billing configuration is {@code m19:config} throughout M19. */
 private static final Map<String,String> EDIT_PERMISSION=Map.of("M19","m19:config");
 static String readPermission(String module){return lower(module)+":read";}
 static String editPermission(String module){return EDIT_PERMISSION.getOrDefault(module,lower(module)+":configure");}
 public Map<String,Object> view(OperationWorkflow.Actor a,String module){
  if(module==null||!SPECS.containsKey(module))throw new WorkflowViolation("not_found");
  a.require(readPermission(module));
  return store.scoped(a,()->viewOf(a,module));
 }
 private Map<String,Object> viewOf(OperationWorkflow.Actor a,String module){
  Map<String,Map<String,Object>> rows=new HashMap<>();
  for(var r:jdbc.queryForList("SELECT setting_key,value::text AS value,version FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND module_id=?",
    a.cell(),a.facility(),module))rows.put((String)r.get("setting_key"),r);
  List<Map<String,Object>> out=new ArrayList<>();
  for(SettingSpec s:SPECS.get(module)){
   Object shipped="identity_max_age_seconds".equals(s.key())?(Object)identitySeconds:s.fallback();
   var r=rows.get(s.key());
   out.add(s.view(r==null?shipped:json.readValue((String)r.get("value"),Object.class),shipped,r==null?0:((Number)r.get("version")).longValue()));
  }
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("module",module);m.put("settings",out);m.put("canEdit",a.permissions().contains(editPermission(module)));
  return m;
 }
 public Map<String,Object> change(OperationWorkflow.Actor a,String module,String key,Change c){
  SettingSpec s=spec(module,key);
  a.require(editPermission(module));
  if(c==null||c.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  String reason=c.reason()==null?"":c.reason().strip();
  if(c.expectedVersion()==null||c.expectedVersion()<0||reason.length()<5||reason.length()>300||reason.chars().anyMatch(x->x<32))
   throw new WorkflowViolation("invalid_setting_value");
  Object value;
  try{value=s.check(c.value());}catch(IllegalArgumentException e){throw new WorkflowViolation("invalid_setting_value");}
  String encoded=json.writeValueAsString(value);
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,200))::text","facility-settings|"+a.cell()+"|"+a.facility()+"|"+module);
   var replay=jdbc.queryForList("SELECT 1 FROM medicuria_operations.facility_setting_history WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    a.cell(),a.facility(),a.actor(),c.commandId());
   if(!replay.isEmpty()){
    Long same=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.facility_setting_history WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? "+
     "AND module_id=? AND setting_key=? AND version=? AND value=?::jsonb AND reason=?",Long.class,a.cell(),a.facility(),a.actor(),c.commandId(),module,key,c.expectedVersion()+1,encoded,reason);
    if(same==null||same!=1)throw new WorkflowViolation("idempotency_collision");
    return viewOf(a,module);
   }
   var now=jdbc.queryForList("SELECT value::text AS value,version FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=? FOR UPDATE",
    a.cell(),a.facility(),module,key);
   long version=now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();
   if(version!=c.expectedVersion())throw new WorkflowViolation("stale_version");
   if(now.isEmpty())jdbc.update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,?,?,?::jsonb,?)",
     a.cell(),a.facility(),module,key,encoded,a.actor());
   else jdbc.update("UPDATE medicuria_operations.facility_settings SET value=?::jsonb,version=version+1,updated_by=?,updated_at=clock_timestamp() "+
     "WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=?",encoded,a.actor(),a.cell(),a.facility(),module,key);
   jdbc.update("INSERT INTO medicuria_operations.facility_setting_history(change_id,cell_id,facility_id,module_id,setting_key,version,previous_value,value,reason,actor_id,command_id) "+
    "VALUES(?,?,?,?,?,?,?::jsonb,?::jsonb,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),module,key,version+1,now.isEmpty()?null:now.getFirst().get("value"),encoded,reason,a.actor(),c.commandId());
   return viewOf(a,module);
  });
 }
}
