package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.api.FacilitySettingValues;
import org.medicuria.operations.billing.BillingCore.Cmd;

/**
 * M19 facility configuration with independent maker-checker: DRAFT (maker, m19:config) -> ACTIVE (a DIFFERENT actor with
 * m19:config_approve) -> RETIRED. Nothing is seeded: currencies, chart of accounts, posting accounts, tax rates, charge
 * codes, tariff prices and tender types are facility data and every billing workflow fails closed until they are ACTIVE.
 */
@Service
public class BillingConfigService {
 record Kind(String table,String keyCol,boolean uuidKey){}
 static final Map<String,Kind> KINDS=Map.of(
  "currencies",new Kind("m19_currencies","code",false),
  "ledger-accounts",new Kind("m19_ledger_accounts","code",false),
  "system-accounts",new Kind("m19_system_accounts","role",false),
  "tax-rates",new Kind("m19_tax_rates","code",false),
  "charge-codes",new Kind("m19_charge_codes","code",false),
  "tariff-prices",new Kind("m19_tariff_prices","price_id",true),
  "clearance-policies",new Kind("m19_clearance_policies","policy_id",true),
  "tender-types",new Kind("m19_tender_types","code",false),
  "service-tariffs",new Kind("m19_service_tariffs","mapping_id",true));
 private final BillingCore core;
 public BillingConfigService(BillingCore core){this.core=core;}

 private static Kind kind(String k){
  Kind r=KINDS.get(k);if(r==null)throw BillingException.notFound("unknown_config_kind");return r;
 }
 private boolean active(OperationWorkflow.Actor a,String table,String keyCol,Object key){
  return Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations."+table+
   " WHERE cell_id=? AND facility_id=? AND "+keyCol+"=? AND status='ACTIVE')",Boolean.class,a.cell(),a.facility(),key));
 }
 private static String oneOf(String v,Collection<String> allowed,String error){
  if(v!=null&&!allowed.contains(v))throw BillingException.bad(error);
  return v;
 }
 /**
  * The plain lists answer every row: a price list has about 1,800 lines, and a reader of a cut list would believe an item does not exist.
  * Past this many rows they refuse and say to read by page (/config/{kind}/page, /price-list); they never cut in silence.
  */
 static final int WHOLE_LIST=10_000;
 private static List<Map<String,Object>> whole(List<Map<String,Object>> rows){
  if(rows.size()>WHOLE_LIST)throw BillingException.conflict("list_too_long_use_paging");
  return rows;
 }
 /** The hospital's own names of its currencies by code, the shipped ones while it chose none. Call inside the scoped transaction. */
 static Map<String,String> currencyNames(BillingCore core,OperationWorkflow.Actor a,String loc){
  return BillingPrintService.PrintRender.currencyNames(org.medicuria.operations.FacilitySettings.storedOrDefault(core.jdbc,a.cell(),a.facility(),"M19","currency_display_names"),loc);
 }
 /** Each row with the hospital's own name of its currency (setting currency_display_names), for the jobs that may not read the billing settings. */
 private List<Map<String,Object>> named(OperationWorkflow.Actor a,List<Map<String,Object>> rows){
  if(rows.isEmpty())return rows;
  var en=currencyNames(core,a,"en");var fr=currencyNames(core,a,"fr");
  return rows.stream().map(r->{
   Map<String,Object> m=new LinkedHashMap<>(r);String c=String.valueOf(r.get("currency")).trim();
   m.put("currencyNameEn",en.getOrDefault(c,c));m.put("currencyNameFr",fr.getOrDefault(c,c));return m;
  }).toList();
 }
 private void requireActive(OperationWorkflow.Actor a,String table,String keyCol,Object key,String err){
  if(!active(a,table,keyCol,key))throw BillingException.notConfigured(err);
 }

 /**
  * A refused proposal (RETIRED, never approved) may be proposed again under the same name, with new content and its new proposer (V1324). Any other
  * entry of that name stays as it is, and the proposal is refused.
  */
 private static String again(String table,String key,String...columns){
  StringBuilder s=new StringBuilder(" ON CONFLICT(cell_id,facility_id,"+key+") DO UPDATE SET status='DRAFT',retired_at=NULL,created_by=EXCLUDED.created_by,created_at=clock_timestamp()");
  for(String c:columns)s.append(',').append(c).append("=EXCLUDED.").append(c);
  return s.append(" WHERE ").append(table).append(".status='RETIRED' AND ").append(table).append(".approved_by IS NULL").toString();
 }
 private void propose(String sql,Object...values){
  if(core.jdbc.update(sql,values)==0)throw BillingException.conflict("config_name_in_use");
 }

 /** Create a DRAFT configuration entry. */
 public Map<String,Object> create(Cmd c,String kindName,Map<String,Object> raw){
  Kind k=kind(kindName);
  OperationWorkflow.Actor a=c.actor();a.require("m19:config");
  Body b=switch(kindName){
   case "currencies"->Body.of(raw,"code","minorDigits");
   case "ledger-accounts"->Body.of(raw,"code","name","accountType","normalSide");
   case "system-accounts"->Body.of(raw,"role","accountCode");
   case "tax-rates"->Body.of(raw,"code","rateBp","basisRef");
   case "charge-codes"->Body.of(raw,"code","description","currency","taxCode","revenueAccountCode","codeSystem","descriptionFr","category","unit");
   case "tariff-prices"->Body.of(raw,"chargeCode","currency","unitPriceMinor","effectiveFrom","effectiveUntil","basisRef");
   case "clearance-policies"->Body.of(raw,"routineCheck","acceptInsurance","acceptCredit","acceptExemption","maxCoverageDays","creditCurrency","maxCreditMinor","basisRef");
   case "service-tariffs"->Body.of(raw,"sourceKind","sourceCode","chargeCode");
   default->Body.of(raw,"code","kind","requiresGateway","ledgerAccountCode");
  };
  String req=BillingCore.fingerprint("config.create:"+kindName,"body",new TreeMap<>(raw));
  Object sentBasis=raw.get("basisRef");
  boolean noBasis=PRICES.equals(kindName)&&(sentBasis==null||sentBasis instanceof String s&&(s.isBlank()||NO_BASIS.equals(s.strip())));
  return core.command(c,req,()->{
   // Owner decision 21 December 2026: the finance manager proposes (Propose new) only while finance_manager_may_propose_price is 1.
   // Approval stays with another person: approve() refuses the creator (maker_checker_violation), except for a price when price_needs_second_person is 0.
   if(org.medicuria.operations.FacilitySettings.financeManagerRightOff(core.jdbc,a,"finance_manager_may_propose_price"))throw BillingException.denied("finance_manager_propose_off");
   Object key;
   switch(kindName){
    case "currencies"->{
     key=b.currency("code");
     propose("INSERT INTO medicuria_operations.m19_currencies(cell_id,facility_id,code,minor_digits,created_by) VALUES(?,?,?,?,?)"+again("m19_currencies","code","minor_digits"),
      a.cell(),a.facility(),key,b.integer("minorDigits",0,4),a.actor());
    }
    case "ledger-accounts"->{
     key=b.code("code");
     propose("INSERT INTO medicuria_operations.m19_ledger_accounts(cell_id,facility_id,code,name,account_type,normal_side,created_by) VALUES(?,?,?,?,?,?,?)"+again("m19_ledger_accounts","code","name","account_type","normal_side"),
      a.cell(),a.facility(),key,b.text("name",160),b.text("accountType",10),b.text("normalSide",6),a.actor());
    }
    case "system-accounts"->{
     key=b.text("role",32);
     propose("INSERT INTO medicuria_operations.m19_system_accounts(cell_id,facility_id,role,account_code,created_by) VALUES(?,?,?,?,?)"+again("m19_system_accounts","role","account_code"),
      a.cell(),a.facility(),key,b.code("accountCode"),a.actor());
    }
    case "tax-rates"->{
     key=b.code("code");
     propose("INSERT INTO medicuria_operations.m19_tax_rates(cell_id,facility_id,code,rate_bp,basis_ref,created_by) VALUES(?,?,?,?,?,?)"+again("m19_tax_rates","code","rate_bp","basis_ref"),
      a.cell(),a.facility(),key,b.integer("rateBp",0,100000),b.text("basisRef",160),a.actor());
    }
    case "charge-codes"->{
     key=b.code("code");
     propose("INSERT INTO medicuria_operations.m19_charge_codes(cell_id,facility_id,code,description,currency,tax_code,revenue_account_code,created_by,code_system,description_fr,category,unit) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)"+again("m19_charge_codes","code","description","currency","tax_code","revenue_account_code","code_system","description_fr","category","unit"),
      a.cell(),a.facility(),key,b.text("description",240),b.currency("currency"),b.optCode("taxCode"),b.code("revenueAccountCode"),a.actor(),b.optText("codeSystem",60),
      b.optText("descriptionFr",240),oneOf(b.optText("category",16),PriceListSql.GROUPS,"invalid_category"),oneOf(b.optText("unit",16),PriceListSql.UNITS,"invalid_unit"));
    }
    case "tariff-prices"->{
     UUID id=UUID.randomUUID();key=id;
     core.jdbc.update("INSERT INTO medicuria_operations.m19_tariff_prices(cell_id,facility_id,price_id,charge_code,currency,unit_price_minor,effective_from,effective_until,basis_ref,created_by) "+
      "VALUES(?,?,?,?,?,?,?,?,?,?)",a.cell(),a.facility(),id,b.code("chargeCode"),b.currency("currency"),b.minor("unitPriceMinor"),
      java.sql.Timestamp.from(b.instant("effectiveFrom")),b.optInstant("effectiveUntil")==null?null:java.sql.Timestamp.from(b.optInstant("effectiveUntil")),
      noBasis?NO_BASIS:b.text("basisRef",160),a.actor());
    }
    case "clearance-policies"->{
     UUID id=UUID.randomUUID();key=id;
     String cur=b.optText("creditCurrency",3);Long max=b.optMinor("maxCreditMinor");
     if((cur==null)!=(max==null)||max!=null&&(max==0||!cur.matches("[A-Z]{3}")))throw BillingException.bad("invalid_maxCreditMinor");
     core.jdbc.update("INSERT INTO medicuria_operations.m19_clearance_policies(cell_id,facility_id,policy_id,routine_check,accept_insurance,accept_credit,accept_exemption,max_coverage_days,credit_currency,max_credit_minor,basis_ref,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
      a.cell(),a.facility(),id,b.optBool("routineCheck",true),b.optBool("acceptInsurance",true),b.optBool("acceptCredit",true),b.optBool("acceptExemption",true),b.integer("maxCoverageDays",1,366),cur,max,b.text("basisRef",160),a.actor());
    }
    case "service-tariffs"->{
     UUID id=UUID.randomUUID();key=id;
     core.jdbc.update("INSERT INTO medicuria_operations.m19_service_tariffs(cell_id,facility_id,mapping_id,source_kind,source_code,charge_code,created_by) VALUES(?,?,?,?,?,?,?)",
      a.cell(),a.facility(),id,b.text("sourceKind",16),b.text("sourceCode",80),b.code("chargeCode"),a.actor());
    }
    default->{
     key=b.code("code");
     propose("INSERT INTO medicuria_operations.m19_tender_types(cell_id,facility_id,code,kind,requires_gateway,ledger_account_code,created_by) VALUES(?,?,?,?,?,?,?)"+again("m19_tender_types","code","kind","requires_gateway","ledger_account_code"),
      a.cell(),a.facility(),key,b.text("kind",16),b.optBool("requiresGateway",false),b.code("ledgerAccountCode"),a.actor());
    }
   }
   UUID entity=key instanceof UUID u?u:UUID.nameUUIDFromBytes((kindName+"|"+key).getBytes());
   core.event(c,"CONFIG_"+k.table(),entity,"CREATED",null,"DRAFT",null,Map.of("kind",kindName,"key",String.valueOf(key)));
   // The proposal is kept, because another person still decides it; the answer says that the hospital asks for the reference (tariff_basis_reference_required).
   if(noBasis&&FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19","tariff_basis_reference_required")==1)
    return Map.<String,Object>of("kind",kindName,"key",String.valueOf(key),"status","DRAFT","warning","tariff_basis_missing");
   return Map.of("kind",kindName,"key",String.valueOf(key),"status","DRAFT");
  });
 }

 /** Activate (independent checker) after verifying the entry's dependencies are themselves ACTIVE. */
 public Map<String,Object> approve(Cmd c,String kindName,String key){return approve(c,kindName,key,null);}
 /**
  * {@code raw} may hold replacesCurrent=true for a tariff price: the price in force then ends on the moment the new one starts, in the same step.
  * Without it an overlap is refused, as before. A price may also be approved by the narrow right m19:price_approve (the director's approvals page).
  */
 public Map<String,Object> approve(Cmd c,String kindName,String key,Map<String,Object> raw){
  Kind k=kind(kindName);OperationWorkflow.Actor a=c.actor();requireDecider(a,kindName);
  boolean replaces=Body.of(raw==null?Map.of():raw,"replacesCurrent").optBool("replacesCurrent",false);
  if(replaces&&!PRICES.equals(kindName))throw BillingException.bad("invalid_replacesCurrent");
  // A command sent without the new field keeps the fingerprint it always had, so a retry across the update is still a replay.
  String print=replaces?BillingCore.fingerprint("config.approve:"+kindName,"key",key,"replaces",true):BillingCore.fingerprint("config.approve:"+kindName,"key",key);
  return core.command(c,print,()->{
   Object keyVal=k.uuidKey()?uuid(key):key;
   Map<String,Object> row=load(a,k,keyVal);
   if(!"DRAFT".equals(row.get("status")))throw BillingException.conflict("invalid_state");
   boolean alone=a.actor().equals(row.get("created_by"));
   if(alone&&!oneMayDecide(core,a,kindName))throw BillingException.denied("maker_checker_violation");
   switch(kindName){
    case "ledger-accounts","currencies","tax-rates"->{}
    // one policy applies at a time: the approved one replaces its predecessor in the same transaction
    case "clearance-policies"->core.jdbc.update("UPDATE medicuria_operations.m19_clearance_policies SET status='RETIRED',retired_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND status='ACTIVE'",a.cell(),a.facility());
    case "system-accounts"->requireActive(a,"m19_ledger_accounts","code",row.get("account_code"),"ledger_account_not_active");
    case "charge-codes"->{
     requireActive(a,"m19_currencies","code",row.get("currency"),"currency_not_active");
     requireActive(a,"m19_ledger_accounts","code",row.get("revenue_account_code"),"ledger_account_not_active");
     if(row.get("tax_code")!=null)requireActive(a,"m19_tax_rates","code",row.get("tax_code"),"tax_rate_not_active");
    }
    case "tariff-prices"->{
     requireActive(a,"m19_charge_codes","code",row.get("charge_code"),"charge_code_not_active");
     requireActive(a,"m19_currencies","code",row.get("currency"),"currency_not_active");
     if(replaces)endCurrentPrices(c,row);
    }
    // the approved mapping of a service replaces its predecessor in the same transaction
    case "service-tariffs"->{
     requireActive(a,"m19_charge_codes","code",row.get("charge_code"),"charge_code_not_active");
     core.jdbc.update("UPDATE medicuria_operations.m19_service_tariffs SET status='RETIRED',retired_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_code=? AND status='ACTIVE'",a.cell(),a.facility(),row.get("source_kind"),row.get("source_code"));
    }
    default->requireActive(a,"m19_ledger_accounts","code",row.get("ledger_account_code"),"ledger_account_not_active");
   }
   core.jdbc.update("UPDATE medicuria_operations."+k.table()+" SET status='ACTIVE',approved_by=?,approved_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND "+k.keyCol()+"=? AND status='DRAFT'",
    a.actor(),a.cell(),a.facility(),keyVal);
   UUID entity=keyVal instanceof UUID u?u:UUID.nameUUIDFromBytes((kindName+"|"+key).getBytes());
   core.event(c,"CONFIG_"+k.table(),entity,"APPROVED","DRAFT","ACTIVE",null,Map.of("kind",kindName,"key",key));
   if(alone)core.event(c,"CONFIG_"+k.table(),entity,PRICES.equals(kindName)?"PRICE_DECIDED_WITHOUT_SECOND_PERSON":"BILLING_SETUP_DECIDED_WITHOUT_SECOND_PERSON","DRAFT","ACTIVE",null,Map.of("kind",kindName,"key",key));
   tellProposer(c,kindName,row,true,null);
   return Map.of("kind",kindName,"key",key,"status","ACTIVE");
  });
 }

 /** Ends an entry in use, or refuses a proposal: a refused one was never in force and carries no approver (V1324). The audit row says which. */
 public Map<String,Object> retire(Cmd c,String kindName,String key){return retire(c,kindName,key,null);}
 /** {@code raw} may hold the reason a proposed price is refused; whoever holds only m19:price_approve must give one and ends no price in use. */
 public Map<String,Object> retire(Cmd c,String kindName,String key,Map<String,Object> raw){
  Kind k=kind(kindName);OperationWorkflow.Actor a=c.actor();requireDecider(a,kindName);
  boolean pricesOnly=!a.permissions().contains("m19:config_approve");
  String reason=Body.of(raw==null?Map.of():raw,"reason").optText("reason",240);
  if(reason!=null&&!PRICES.equals(kindName))throw BillingException.bad("invalid_reason");
  if(reason==null&&pricesOnly)throw BillingException.bad("reason_required");
  String print=reason==null?BillingCore.fingerprint("config.retire:"+kindName,"key",key):BillingCore.fingerprint("config.retire:"+kindName,"key",key,"reason",reason);
  return core.command(c,print,()->{
   Object keyVal=k.uuidKey()?uuid(key):key;
   Map<String,Object> row=load(a,k,keyVal);
   String from=String.valueOf(row.get("status"));boolean refused="DRAFT".equals(from);
   if(!refused&&!"ACTIVE".equals(from))throw BillingException.conflict("invalid_state");
   if(!refused&&(pricesOnly||reason!=null))throw BillingException.conflict("invalid_state");
   boolean ownPrice=refused&&PRICES.equals(kindName)&&a.actor().equals(row.get("created_by"));
   if(ownPrice&&pricesOnly&&!oneMayDecide(core,a,kindName))throw BillingException.denied("maker_checker_violation");
   // A colleague may have decided in the meantime: the change applies only to the state that was read.
   if(core.jdbc.update("UPDATE medicuria_operations."+k.table()+" SET status='RETIRED',retired_at=clock_timestamp()"+(reason==null?"":",refusal_reason=?")+" WHERE cell_id=? AND facility_id=? AND "+k.keyCol()+"=? AND status=?",
    args(reason,a,keyVal,from))!=1)throw BillingException.conflict("invalid_state");
   UUID entity=keyVal instanceof UUID u?u:UUID.nameUUIDFromBytes((kindName+"|"+key).getBytes());
   core.event(c,"CONFIG_"+k.table(),entity,refused?"REFUSED":"RETIRED",from,"RETIRED",null,Map.of("kind",kindName,"key",key));
   if(ownPrice)core.event(c,"CONFIG_"+k.table(),entity,"PRICE_DECIDED_WITHOUT_SECOND_PERSON",from,"RETIRED",null,Map.of("kind",kindName,"key",key));
   if(refused)tellProposer(c,kindName,row,false,reason);
   return Map.of("kind",kindName,"key",key,"status","RETIRED");
  });
 }
 /** Recorded as the basis of a price proposed without an approved tariff reference (the web page sends the same words). */
 private static final String NO_BASIS="New item";
 private static final String PRICES="tariff-prices";
 /** The everyday lists whose second person is the hospital's choice (V1665), with the wording of the papers. Accounts, currencies, taxes and the payment rules with
  *  the credit limit are not here: they always need another person. */
 private static final Set<String> EVERYDAY=Set.of("charge-codes","tender-types","service-tariffs","print-templates");
 /** Whether a list has a second-person setting at all; the answers of the others do not speak of one. */
 static boolean hasChoice(String kindName){return PRICES.equals(kindName)||EVERYDAY.contains(kindName);}
 /** The hospital's choice: the person who proposed may also decide, for a price (price_needs_second_person = 0, V1661) or for an everyday list
  *  (billing_setup_needs_second_person = 0, V1665). PostgreSQL reads the same settings. Call inside the scoped transaction. */
 static boolean oneMayDecide(BillingCore core,OperationWorkflow.Actor a,String kindName){
  if(!hasChoice(kindName))return false;
  return org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19",PRICES.equals(kindName)?"price_needs_second_person":"billing_setup_needs_second_person")==0;
 }
 /** Billing setup is decided with m19:config_approve; a price also with m19:price_approve, which opens nothing else. */
 private static void requireDecider(OperationWorkflow.Actor a,String kindName){
  if(!PRICES.equals(kindName)){a.require("m19:config_approve");return;}
  if(!a.permissions().contains("m19:price_approve"))a.require("m19:config_approve");
 }
 private static Object[] args(String reason,OperationWorkflow.Actor a,Object key,String from){
  return reason==null?new Object[]{a.cell(),a.facility(),key,from}:new Object[]{reason,a.cell(),a.facility(),key,from};
 }
 /**
  * The proposer of a price is told when the decision came from the approvals page (m19:price_approve). Whoever approves the whole price list works
  * through hundreds of lines; a message for each would bury the ones that matter.
  */
 private void tellProposer(Cmd c,String kindName,Map<String,Object> row,boolean approved,String note){
  OperationWorkflow.Actor a=c.actor();
  if(!PRICES.equals(kindName)||!a.permissions().contains("m19:price_approve"))return;
  String service=core.jdbc.queryForObject("SELECT description FROM medicuria_operations.m19_charge_codes WHERE cell_id=? AND facility_id=? AND code=?",String.class,a.cell(),a.facility(),row.get("charge_code"));
  AskerNotice.tell(core,c,row.get("created_by"),AskerNotice.Subject.PRICE_CHANGE,approved,service,row.get("unit_price_minor"),row.get("currency"),note);
 }
 /**
  * The price in force ends when the new one starts; one with the same start gives way entirely. An approved price that starts later, or that outlives a new
  * price with an end, is left alone: the database then refuses the overlap, and a person decides which of the two is meant.
  */
 private void endCurrentPrices(Cmd c,Map<String,Object> next){
  OperationWorkflow.Actor a=c.actor();
  for(Map<String,Object> old:core.jdbc.queryForList("SELECT price_id,effective_from<?::timestamptz AS earlier FROM medicuria_operations.m19_tariff_prices WHERE cell_id=? AND facility_id=? AND charge_code=? AND status='ACTIVE' "+
    "AND effective_from<=?::timestamptz AND (effective_until IS NULL OR effective_until>?::timestamptz) AND (?::timestamptz IS NULL OR effective_until<=?::timestamptz) FOR UPDATE",
    next.get("effective_from"),a.cell(),a.facility(),next.get("charge_code"),next.get("effective_from"),next.get("effective_from"),next.get("effective_until"),next.get("effective_until"))){
   UUID id=(UUID)old.get("price_id");boolean earlier=Boolean.TRUE.equals(old.get("earlier"));
   if(earlier)core.jdbc.update("UPDATE medicuria_operations.m19_tariff_prices SET effective_until=?::timestamptz WHERE cell_id=? AND facility_id=? AND price_id=?",next.get("effective_from"),a.cell(),a.facility(),id);
   else core.jdbc.update("UPDATE medicuria_operations.m19_tariff_prices SET status='RETIRED',retired_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND price_id=?",a.cell(),a.facility(),id);
   core.event(c,"CONFIG_m19_tariff_prices",id,earlier?"REPLACED":"RETIRED","ACTIVE",earlier?"ACTIVE":"RETIRED",null,Map.of("replacedBy",next.get("price_id").toString()));
  }
 }

 // ------------------------------------------------------------------ the words of an item in use (V1890)
 /**
  * POST price-list/items/{key}/change: proposes new words for a price list item in use: its name, its French name, its group and its unit. Needs
  * m19:config, as a proposed price does (and the finance manager's setting of it). Nothing changes yet: another person decides
  * ({@link #decideItemChange}). One change per item waits at a time (409 item_change_waiting); the same words as now are 409 nothing_changed.
  */
 public Map<String,Object> proposeItemChange(Cmd c,String code,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:config");
  Body b=Body.of(raw,"description","descriptionFr","category","unit");
  String name=b.text("description",240),fr=b.optText("descriptionFr",240);
  String cat=oneOf(b.optText("category",16),PriceListSql.GROUPS,"invalid_category"),unit=oneOf(b.optText("unit",16),PriceListSql.UNITS,"invalid_unit");
  return core.command(c,BillingCore.fingerprint("charge-code.change","code",code,"body",new TreeMap<>(raw)),()->{
   if(org.medicuria.operations.FacilitySettings.financeManagerRightOff(core.jdbc,a,"finance_manager_may_propose_price"))throw BillingException.denied("finance_manager_propose_off");
   List<Map<String,Object>> now=core.jdbc.queryForList("SELECT description,description_fr,category,unit,status FROM medicuria_operations.m19_charge_codes WHERE cell_id=? AND facility_id=? AND code=? FOR UPDATE",a.cell(),a.facility(),code);
   if(now.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> cur=now.getFirst();
   if(!"ACTIVE".equals(cur.get("status")))throw BillingException.conflict("invalid_state");
   if(name.equals(cur.get("description"))&&Objects.equals(fr,cur.get("description_fr"))&&Objects.equals(cat,cur.get("category"))&&Objects.equals(unit,cur.get("unit")))throw BillingException.conflict("nothing_changed");
   if(Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_charge_code_changes WHERE cell_id=? AND facility_id=? AND code=? AND status='PROPOSED')",Boolean.class,a.cell(),a.facility(),code)))
    throw BillingException.conflict("item_change_waiting");
   UUID id=UUID.randomUUID();
   core.jdbc.update("INSERT INTO medicuria_operations.m19_charge_code_changes(cell_id,facility_id,change_id,code,description,description_fr,category,unit,created_by) VALUES(?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,code,name,fr,cat,unit,a.actor());
   core.event(c,"CONFIG_m19_charge_code_changes",id,"PROPOSED",null,"PROPOSED",null,Map.of("code",code));
   return Map.of("changeId",id.toString(),"chargeCode",code,"status","PROPOSED");
  });
 }
 /**
  * POST price-list/item-changes/{id}/decision: decision APPROVE or REFUSE (REFUSE with a reason). Decided with the rights of a price (m19:config_approve
  * or m19:price_approve) and by another person than the proposer, unless the hospital lets one person decide a price (price_needs_second_person = 0;
  * PostgreSQL stamps and checks the same rule, V1890). On approval the charge code takes the new words in the same transaction.
  */
 public Map<String,Object> decideItemChange(Cmd c,UUID id,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();requireDecider(a,PRICES);
  Body b=Body.of(raw,"decision","reason");
  String decision=b.text("decision",8),reason=b.optText("reason",240);
  if(!List.of("APPROVE","REFUSE").contains(decision))throw BillingException.bad("invalid_decision");
  boolean approve="APPROVE".equals(decision);
  if(approve&&reason!=null)throw BillingException.bad("invalid_reason");
  if(!approve&&reason==null)throw BillingException.bad("reason_required");
  return core.command(c,BillingCore.fingerprint("charge-code.change.decide","id",id,"body",new TreeMap<>(raw)),()->{
   List<Map<String,Object>> rows=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_charge_code_changes WHERE cell_id=? AND facility_id=? AND change_id=? FOR UPDATE",a.cell(),a.facility(),id);
   if(rows.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> row=rows.getFirst();String code=String.valueOf(row.get("code"));
   if(!"PROPOSED".equals(row.get("status")))throw BillingException.conflict("invalid_state");
   // The proposer approves only where the hospital lets one person decide a price; refusing one's own proposal follows the rule of a refused price.
   boolean alone=a.actor().equals(row.get("created_by"));
   if(alone&&(approve||!a.permissions().contains("m19:config_approve"))&&!oneMayDecide(core,a,PRICES))throw BillingException.denied("maker_checker_violation");
   String to=approve?"APPROVED":"REFUSED";
   if(core.jdbc.update("UPDATE medicuria_operations.m19_charge_code_changes SET status=?,decided_by=?,decided_at=clock_timestamp(),refusal_reason=? WHERE cell_id=? AND facility_id=? AND change_id=? AND status='PROPOSED'",
    to,a.actor(),reason,a.cell(),a.facility(),id)!=1)throw BillingException.conflict("invalid_state");
   if(approve){
    if(core.jdbc.update("UPDATE medicuria_operations.m19_charge_codes SET description=?,description_fr=?,category=?,unit=? WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE'",
     row.get("description"),row.get("description_fr"),row.get("category"),row.get("unit"),a.cell(),a.facility(),code)!=1)throw BillingException.conflict("charge_code_not_active");
    core.jdbc.update("UPDATE medicuria_operations.m19_charge_code_changes SET applied_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND change_id=?",a.cell(),a.facility(),id);
   }
   core.event(c,"CONFIG_m19_charge_code_changes",id,to,"PROPOSED",to,null,Map.of("code",code));
   if(alone)core.event(c,"CONFIG_m19_charge_code_changes",id,"PRICE_DECIDED_WITHOUT_SECOND_PERSON","PROPOSED",to,null,Map.of("code",code));
   return Map.of("changeId",id.toString(),"chargeCode",code,"status",to);
  });
 }
 /** GET price-list/item-changes: every item change that waits for a decision (one an item at most, so never cut), each with the words in use now and whether the reader proposed it. Needs m19:read. */
 public List<Map<String,Object>> itemChanges(OperationWorkflow.Actor a){
  a.require("m19:read");
  return core.scoped(a,()->{boolean own=oneMayDecide(core,a,PRICES);return core.jdbc.queryForList("SELECT g.change_id AS \"changeId\",g.code AS \"chargeCode\",g.description,g.description_fr AS \"descriptionFr\","+
   "g.category,g.unit,g.status,g.created_by AS \"proposedBy\",to_char(g.created_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS \"proposedAt\",cc.description AS \"currentDescription\",cc.description_fr AS \"currentDescriptionFr\","+
   "cc.category AS \"currentCategory\",cc.unit AS \"currentUnit\" FROM medicuria_operations.m19_charge_code_changes g JOIN medicuria_operations.m19_charge_codes cc ON cc.cell_id=g.cell_id AND cc.facility_id=g.facility_id AND cc.code=g.code "+
   "WHERE g.cell_id=? AND g.facility_id=? AND g.status='PROPOSED' ORDER BY g.created_at,g.change_id",a.cell(),a.facility())
   .stream().map(r->{Map<String,Object> m=new LinkedHashMap<>(r);m.put("proposedByMe",a.actor().equals(r.get("proposedBy")));m.put("ownDecisionAllowed",own);return m;}).toList();});
 }

 /** Every entry of one kind of configuration, drafts and retired ones included, with whether the caller proposed it. Needs m19:read. */
 public List<Map<String,Object>> list(OperationWorkflow.Actor a,String kindName){
  Kind k=kind(kindName);a.require("m19:read");
  return core.scoped(a,()->{boolean own=oneMayDecide(core,a,kindName);return whole(core.jdbc.queryForList("SELECT * FROM medicuria_operations."+k.table()+" WHERE cell_id=? AND facility_id=? ORDER BY "+k.keyCol()+" LIMIT "+(WHOLE_LIST+1),
   a.cell(),a.facility())).stream().map(r->{Map<String,Object> m=clean(r);m.put("proposedByMe",a.actor().equals(r.get("created_by")));if(hasChoice(kindName))m.put("ownDecisionAllowed",own);return m;}).toList();});
 }
 /**
  * The price list in force (active charge codes with their current active price), read-only. For m19:config_read (a configuration
  * viewer such as the hospital director, who sees fees but changes nothing) or m19:read. Contract medicuria-operations-m19-billing-v1.json.
  */
 public List<Map<String,Object>> tariffPrices(OperationWorkflow.Actor a){
  if(!a.permissions().contains("m19:config_read"))a.require("m19:read");
  return core.scoped(a,()->tariffPricesIn(a));
 }
 /** The price in force now for each active charge code: the newest one already started and not ended. */
 private List<Map<String,Object>> tariffPricesIn(OperationWorkflow.Actor a){
  return whole(core.jdbc.queryForList(
   "SELECT DISTINCT ON (cc.code) cc.code AS \"chargeCode\",cc.description,tp.unit_price_minor AS \"amountMinor\",tp.currency,tp.effective_from AS \"effectiveFrom\" "+
   "FROM medicuria_operations.m19_charge_codes cc JOIN medicuria_operations.m19_tariff_prices tp "+
   "ON tp.cell_id=cc.cell_id AND tp.facility_id=cc.facility_id AND tp.charge_code=cc.code AND tp.status='ACTIVE' "+
   "AND tp.effective_from<=clock_timestamp() AND (tp.effective_until IS NULL OR tp.effective_until>clock_timestamp()) "+
   "WHERE cc.cell_id=? AND cc.facility_id=? AND cc.status='ACTIVE' ORDER BY cc.code,tp.effective_from DESC LIMIT "+(WHOLE_LIST+1),
   a.cell(),a.facility()));
 }
 /**
  * The director's three drawn fee rows (GENERAL_CONSULTATION, SPECIALIST_CONSULTATION, DELIVERY): the charge code each one is set to
  * (M19 settings director_fee_*, empty by default) and its price in force. chargeCode null = not set; amountMinor null = set but no active price.
  * For m19:config_read or m19:read.
  */
 public List<Map<String,Object>> directorFees(OperationWorkflow.Actor a){
  if(!a.permissions().contains("m19:config_read"))a.require("m19:read");
  return core.scoped(a,()->{
   var prices=tariffPricesIn(a);
   List<Map<String,Object>> out=new ArrayList<>();
   for(String[] row:new String[][]{{"GENERAL_CONSULTATION","director_fee_general_consultation"},{"SPECIALIST_CONSULTATION","director_fee_specialist_consultation"},{"DELIVERY","director_fee_delivery"}}){
    var codes=org.medicuria.operations.FacilitySettings.codes(core.jdbc,a.cell(),a.facility(),"M19",row[1]);
    String code=codes.isEmpty()?null:codes.iterator().next();
    Map<String,Object> m=new LinkedHashMap<>();m.put("row",row[0]);m.put("chargeCode",null);m.put("description",null);m.put("amountMinor",null);m.put("currency",null);
    if(code!=null){
     m.put("chargeCode",code);
     for(var p:prices)if(code.equals(String.valueOf(p.get("chargeCode")).toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9_]","_"))){
      m.put("chargeCode",p.get("chargeCode"));m.put("description",p.get("description"));m.put("amountMinor",p.get("amountMinor"));m.put("currency",p.get("currency"));break;
     }
    }
    out.add(m);
   }
   return out;
  });
 }
 /** Prices of laboratory tests only (no other billing data): for lab:read or m19:read. */
 public List<Map<String,Object>> labTestPrices(OperationWorkflow.Actor a){
  // Billing admission keeps only m19:* grants, so the laboratory needs its own narrow billing grant (m19:lab_price_read); m19:read also reads.
  if(!a.permissions().contains("m19:lab_price_read"))a.require("m19:read");
  return core.scoped(a,()->named(a,whole(core.jdbc.queryForList(
   "SELECT st.source_code AS \"testCode\", tp.unit_price_minor AS \"amountMinor\", tp.currency AS \"currency\", tp.charge_code AS \"chargeCode\" "+
   "FROM medicuria_operations.m19_service_tariffs st JOIN medicuria_operations.m19_tariff_prices tp "+
   "ON tp.cell_id=st.cell_id AND tp.facility_id=st.facility_id AND tp.charge_code=st.charge_code AND tp.status='ACTIVE' "+
   "AND tp.effective_from<=clock_timestamp() AND (tp.effective_until IS NULL OR tp.effective_until>clock_timestamp()) "+
   "WHERE st.cell_id=? AND st.facility_id=? AND st.source_kind='LAB_TEST' AND st.status='ACTIVE' ORDER BY st.source_code, tp.effective_from DESC LIMIT "+(WHOLE_LIST+1),
   a.cell(),a.facility()))));
 }
 /** Selling prices of medicines only (no cost, margin or other billing data): the ACTIVE DISPENSE mapping joined to its price in force. The product
  * code is the one the pharmacy dispenses by. The pharmacy has its own narrow grant, as the laboratory has; m19:read also reads. */
 public List<Map<String,Object>> medicinePrices(OperationWorkflow.Actor a){
  if(!a.permissions().contains("m19:medicine_price_read"))a.require("m19:read");
  return core.scoped(a,()->named(a,whole(core.jdbc.queryForList(
   "SELECT st.source_code AS \"productCode\", tp.unit_price_minor AS \"amountMinor\", tp.currency AS \"currency\", tp.charge_code AS \"chargeCode\" "+
   "FROM medicuria_operations.m19_service_tariffs st JOIN medicuria_operations.m19_tariff_prices tp "+
   "ON tp.cell_id=st.cell_id AND tp.facility_id=st.facility_id AND tp.charge_code=st.charge_code AND tp.status='ACTIVE' "+
   "AND tp.effective_from<=clock_timestamp() AND (tp.effective_until IS NULL OR tp.effective_until>clock_timestamp()) "+
   "WHERE st.cell_id=? AND st.facility_id=? AND st.source_kind='DISPENSE' AND st.status='ACTIVE' ORDER BY st.source_code, tp.effective_from DESC LIMIT "+(WHOLE_LIST+1),
   a.cell(),a.facility()))));
 }
 /** Laboratory money report (drawing 6-laboratory.html, Reports > Money: Tests billed, Paid, Free programmes) for one window: per charge code
  * of LAB_TEST charges not reversed, the tests billed and their net amount, the amount on SETTLED invoices (paid), and the tests charged at
  * zero (exempted or free programme). Same narrow grant as the price read; nothing else of billing is returned. */
 public List<Map<String,Object>> labMoney(OperationWorkflow.Actor a,java.time.Instant from,java.time.Instant to){
  if(!a.permissions().contains("m19:lab_price_read"))a.require("m19:read");
  if(from==null||to==null||!from.isBefore(to)||java.time.Duration.between(from,to).toDays()>366)throw BillingException.bad("invalid_window");
  return core.scoped(a,()->named(a,whole(core.jdbc.queryForList(
   "SELECT c.charge_code AS \"chargeCode\", max(c.description) AS \"description\", c.currency AS \"currency\", sum(c.quantity) AS \"testsBilled\", "+
   "sum(c.net_minor+c.tax_minor) AS \"billedMinor\", coalesce(sum(c.net_minor+c.tax_minor) FILTER (WHERE i.status='SETTLED'),0) AS \"paidMinor\", "+
   "coalesce(sum(c.quantity) FILTER (WHERE c.net_minor=0),0) AS \"freeTests\" "+
   "FROM medicuria_operations.m19_charges c LEFT JOIN medicuria_operations.m19_invoices i ON i.cell_id=c.cell_id AND i.facility_id=c.facility_id AND i.invoice_id=c.invoice_id "+
   "WHERE c.cell_id=? AND c.facility_id=? AND c.source_kind='LAB_TEST' AND c.status<>'REVERSED' AND c.created_at>=? AND c.created_at<? "+
   "GROUP BY c.charge_code, c.currency ORDER BY c.charge_code LIMIT "+(WHOLE_LIST+1),
   a.cell(),a.facility(),java.sql.Timestamp.from(from),java.sql.Timestamp.from(to)))));
 }
 static Map<String,Object> clean(Map<String,Object> row){
  Map<String,Object> m=new LinkedHashMap<>(row);m.remove("cell_id");m.remove("facility_id");return m;
 }
 private Map<String,Object> load(OperationWorkflow.Actor a,Kind k,Object key){
  try{return core.jdbc.queryForMap("SELECT * FROM medicuria_operations."+k.table()+" WHERE cell_id=? AND facility_id=? AND "+k.keyCol()+"=? FOR UPDATE",a.cell(),a.facility(),key);}
  catch(EmptyResultDataAccessException e){throw BillingException.notFound("not_found");}
 }
 private static UUID uuid(String s){
  try{return UUID.fromString(s);}catch(IllegalArgumentException e){throw BillingException.bad("invalid_key");}
 }
}
