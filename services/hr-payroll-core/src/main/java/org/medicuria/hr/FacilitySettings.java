package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.util.*;
import java.util.stream.Stream;
import org.springframework.stereotype.Service;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;
import org.medicuria.hr.domain.StaffIds;

/**
 * Per-facility settings. No row means the shipped default, which is the value that was fixed in code before. Audited with the previous value and reason.
 * A governed setting ({@link SettingSpec#twoPerson()}) has no shipped value: a change is only a proposal until a second, independent person approves it.
 * Until then the deployment value, when one is set, stands in as a seed; with neither, the action that needs it is refused with setting_not_approved.
 */
@Service
public class FacilitySettings {
 /** This list and the settings of people who leave ({@link LeavingSettings}). */
 static final List<SettingSpec> SPECS=java.util.stream.Stream.concat(List.of(
  SettingSpec.number("shift_template_minutes","Length suggested for a new shift template, in minutes","Durée proposée pour un nouveau modèle de poste, en minutes",480,30,960),
  SettingSpec.governed("min_rest_hours","Minimum rest between two shifts of one person, in hours","Repos minimal entre deux postes d’une même personne, en heures",0,24),
  // Owner decision, 22 and 23 December 2026: a staff ID starts with the letters of the person's department (NUR-000127-5).
  SettingSpec.text("staff_id_department_letters","Letters of each department at the start of a new staff ID: department code=letters, separated by commas; a department not listed uses the first three letters of its code. HOSPITAL gives everybody the hospital's letters","Lettres de chaque service au début d’un nouvel identifiant : code du service=lettres, séparés par des virgules ; un service absent de la liste prend les trois premières lettres de son code. HOSPITAL donne à tous les lettres de l’hôpital",
   StaffIds.DEPARTMENT_LETTERS,4,4000,StaffIds.DEPARTMENT_LETTERS_PATTERN),
  SettingSpec.text("staff_id_prefix","Hospital letters at the start of a new staff ID when the department has none (2 to 6 capital letters)","Lettres de l’hôpital au début d’un nouvel identifiant quand le service n’en a pas (2 à 6 majuscules)","STF",2,6,"[A-Z]{2,6}"),
  // Pay calendar (drawn payroll settings). Industry defaults for Cameroon: salaries paid at month end (day 28 is safe in every month),
  // changes for the month accepted until the 20th, and no 13th month unless the employer's agreement grants one. Each hospital sets its own.
  SettingSpec.number("pay_day_of_month","Day of the month salaries are paid (not in use yet)","Jour du mois où les salaires sont payés (pas encore utilisé)",28,1,31),
  SettingSpec.number("payroll_cutoff_day","Last day of the month on which changes are taken into that month's pay (not in use yet)","Dernier jour du mois où les changements entrent dans la paie du mois (pas encore utilisé)",20,1,31),
  // Look-ahead of the HR home's "expiring soon" card: contracts ending and licences expiring within this many days. 90 days is usual HR notice practice.
  SettingSpec.number("hr_expiry_warning_days","Days ahead the HR home warns of contracts ending and licences expiring","Nombre de jours d’avance pour signaler les contrats et autorisations qui arrivent à échéance",90,1,3650),
  // Drawing 9 Leave settings (Entitlement and notice; Cover on duty). Defaults follow the drawing and Cameroon practice:
  // 18 working days earned a year (1.5 a month, Labour Code art. 89), 15 days' notice before planned leave, at least 1 person on duty per shift.
  SettingSpec.number("leave_days_earned_per_year","Days earned a year","Jours acquis par an",18,0,60),
  SettingSpec.number("leave_notice_days","Notice before leave (days)","Préavis (jours)",15,0,180),
  SettingSpec.number("leave_min_on_duty_per_shift","Minimum on duty per shift (the roster warns below this)","Effectif minimum par poste (le planning alerte en dessous)",1,0,500),
  SettingSpec.number("thirteenth_month_enabled","Pay a 13th month (1 = yes, 0 = no) (not in use yet)","Verser un 13e mois (1 = oui, 0 = non) (pas encore utilisé)",0,0,1),
  // Payroll registers (V525-V529): advances and court deductions, part-month pay, final settlement. Cameroon-standard defaults; each hospital sets its own.
  SettingSpec.number("advance_max_months","Longest repayment of an advance or deduction, in months","Durée maximale de remboursement d’une avance ou retenue, en mois",12,1,120),
  SettingSpec.number("advance_max_percent_of_base","Most that may be taken each month, as a percentage of the monthly base salary","Retenue mensuelle maximale, en pourcentage du salaire de base",33,1,100),
  SettingSpec.number("pay_register_rounding_scale","Decimals kept in part-month and settlement amounts (0 for whole francs)","Décimales conservées pour le prorata et le solde (0 pour des francs entiers)",0,0,4),
  SettingSpec.number("settlement_day_divisor","Days a monthly salary is divided by for one day's pay","Nombre de jours par lequel le salaire mensuel est divisé pour un jour",30,20,31),
  SettingSpec.number("settlement_notice_months","Notice pay owed on dismissal when notice is not worked, in months","Préavis dû en cas de licenciement sans préavis effectué, en mois",1,0,12),
  SettingSpec.number("severance_min_years","Years of service before end-of-service pay is owed on dismissal","Années d’ancienneté avant l’indemnité de licenciement",2,0,10),
  // Owner decision 2026-12-19: severance percentages are the hospital's own (collective agreement); no shipped value, two-person approval.
  // Until set, a settlement that owes end-of-service pay is refused with setting_not_approved naming the missing keys.
  SettingSpec.governed("severance_percent_years_1_5","End-of-service pay per year, years 1 to 5, % of monthly salary (to be set by the hospital)","Indemnité par année, années 1 à 5, % du salaire mensuel (à fixer par l’hôpital)",0,100),
  SettingSpec.governed("severance_percent_years_6_10","End-of-service pay per year, years 6 to 10, % of monthly salary (to be set by the hospital)","Indemnité par année, années 6 à 10, % du salaire mensuel (à fixer par l’hôpital)",0,100),
  SettingSpec.governed("severance_percent_years_over_10","End-of-service pay per year beyond 10 years, % of monthly salary (to be set by the hospital)","Indemnité par année au-delà de 10 ans, % du salaire mensuel (à fixer par l’hôpital)",0,100),
  // Payroll registers (V520-V522). Defaults: a bank file layout is used only after a test file was accepted by the bank (usual bank
  // onboarding practice); cash pay is allowed (common for casual staff in Cameroon); grades have steps 0 to 12 (the drawn grid).
  SettingSpec.number("bank_layout_requires_bank_test","A bank file layout can be put into use only after it was tested with the bank (1 = yes, 0 = no)","Un format de fichier bancaire n’est mis en service qu’après un test avec la banque (1 = oui, 0 = non)",1,0,1),
  SettingSpec.number("cash_payment_allowed","Staff may be paid in cash (1 = yes, 0 = no)","Le personnel peut être payé en espèces (1 = oui, 0 = non)",1,0,1),
  // Owner decision 2026-12-19: HR sees everything on the staff file, occupational-health details included (each read is audited).
  SettingSpec.number("hr_occupational_health_visible_to_hr","HR staff readers also see confidential staff files and occupational-health details (1 = yes, 0 = no); every read is audited","Les lecteurs RH voient aussi les dossiers confidentiels et la santé au travail (1 = oui, 0 = non) ; chaque lecture est tracée",1,0,1),
  // Staff directory (2-doctor.html Team & roster "Phone"): the WORK phone of each person is shown to signed-in staff. Default on (owner 2026-12-19);
  // a hospital may switch it off. Personal numbers are never in the directory.
  SettingSpec.number("staff_work_phone_in_directory","Show each person's work phone in the staff directory to signed-in staff (1 = yes, 0 = no); personal numbers are never shown","Afficher le téléphone professionnel de chacun dans l’annuaire du personnel (1 = oui, 0 = non) ; les numéros personnels ne sont jamais affichés",1,0,1),
  SettingSpec.number("pay_grade_max_step","Highest step in a salary grade","Échelon le plus élevé d’un grade",12,0,40),
  // V830 overtime bands (Cameroon practice: night 22:00-06:00, weekly bands of 8 hours); the band rates are in the overtime-rates register
  SettingSpec.number("overtime_night_start_hour","Hour night overtime starts (0-23, hospital time)","Heure de début des heures supplémentaires de nuit (0-23)",22,0,23),
  SettingSpec.number("overtime_night_end_hour","Hour night overtime ends (0-23, hospital time)","Heure de fin des heures supplémentaires de nuit (0-23)",6,0,23),
  SettingSpec.number("overtime_first_band_hours","Overtime hours a week paid at the first band rate","Heures supplémentaires par semaine au taux de la première tranche",8,0,60),
  SettingSpec.number("overtime_next_band_hours","Overtime hours a week paid at the next band rate","Heures supplémentaires par semaine au taux de la tranche suivante",8,0,60),
  // V761+ drawing 11 settings page, declarations and printouts (registers/facility-settings.d/payroll-printouts.json)
  // V1520: a change of head of department needs a second, different person (1) or is applied by the person who names the head (0, default).
  SettingSpec.number("department_head_two_person","A second person must approve a new head of department or assistant (1 = yes, 0 = no)","Une seconde personne doit approuver un nouveau chef de service ou adjoint (1 = oui, 0 = non)",0,0,1),
  // V1538 department rosters (owner request, 22 December 2026): the head prepares, the hospital director approves (registers/facility-settings.d/hr-department-roster.json).
  SettingSpec.text("department_roster_approver","Who approves a department roster: DIRECTOR (hospital director), REVIEWER (roster reviewer in human resources) or EITHER","Qui approuve le planning d’un service : DIRECTOR (directeur de l’hôpital), REVIEWER (vérificateur des plannings aux ressources humaines) ou EITHER (l’un ou l’autre)","DIRECTOR",6,8,"DIRECTOR|REVIEWER|EITHER"),
  SettingSpec.number("department_assistant_prepares_roster","The assistant head may prepare and submit the department roster (1 = yes, 0 = no)","L’adjoint du chef de service peut préparer et soumettre le planning du service (1 = oui, 0 = non)",1,0,1),
  SettingSpec.number("department_assistant_acts_for_head","The assistant acts as head while the head is on approved leave or marked absent (1 = yes, 0 = no)","L’adjoint remplace le chef de service pendant son congé approuvé ou son absence signalée (1 = oui, 0 = non)",1,0,1),
  SettingSpec.number("department_roster_needs_assistant","A department must have an assistant head before its roster can be submitted (1 = yes, 0 = no)","Un service doit avoir un adjoint avant de pouvoir soumettre son planning (1 = oui, 0 = non)",0,0,1),
  SettingSpec.number("department_head_decides_swaps","The head may approve shift swaps in the own department after publication, never their own swap (1 = yes, 0 = no)","Le chef de service peut approuver les échanges de poste de son service après publication, jamais le sien (1 = oui, 0 = non)",1,0,1),
  SettingSpec.number("declaration_filing_two_person","A second person must record the filing of a CNPS or tax declaration (1 = yes, 0 = no)","Une seconde personne doit noter le dépôt d’une déclaration CNPS ou fiscale (1 = oui, 0 = non)",0,0,1),
  SettingSpec.number("pay_run_approval_steps","Approval steps for a payroll run (2 = officer and director, 3 = officer, accountant and director)","Étapes d’approbation d’une paie (2 = gestionnaire et directeur, 3 = gestionnaire, comptable et directeur)",3,2,3),
  SettingSpec.number("pay_bank_transfer_enabled","Pay by bank transfer file (1 = yes, 0 = no)","Payer par fichier de virement (1 = oui, 0 = non)",1,0,1),
  SettingSpec.number("pay_mobile_money_enabled","Pay by mobile money file (1 = yes, 0 = no); a file only, no live link","Payer par fichier mobile money (1 = oui, 0 = non) ; fichier seulement",1,0,1),
  SettingSpec.number("pay_hours_per_month","Hours in a working month (not in use yet)","Heures dans un mois de travail (pas encore utilisé)",173,1,744),
  // V1500 drawing 11 ACT.r_attach: largest file attached to a pay record (registers/facility-settings.d/hr-pay-attachments.json)
  SettingSpec.number("pay_attachment_max_bytes","Largest file attached to a pay record, in bytes","Taille maximale d’un fichier joint à un dossier de paie, en octets",5242880,1024,52428800),
  // The kinds of file a pay record accepts, one code per kind (PayAttachmentService.KINDS); ANY accepts every kind.
  SettingSpec.text("pay_attachment_kinds","Kinds of file accepted on a pay record: JPEG, PNG, WEBP, HEIC, PDF, XLSX, DOCX, CSV (comma separated), or ANY","Types de fichier acceptés sur un dossier de paie : JPEG, PNG, WEBP, HEIC, PDF, XLSX, DOCX, CSV (séparés par des virgules), ou ANY","JPEG,PNG,WEBP,HEIC,PDF,XLSX,DOCX,CSV",3,60,"ANY|(JPEG|PNG|WEBP|HEIC|PDF|XLSX|DOCX|CSV)(,(JPEG|PNG|WEBP|HEIC|PDF|XLSX|DOCX|CSV)){0,7}"),
  // CNPS rates: Cameroonian law defaults (pension 4.2 % + 4.2 %, family 7 %, work injury 1.75 %), to confirm with the accountant.
  // CAC is not a setting: payroll takes it, like every tax on salaries, from the pay rules two people approve (rule_sets). A value stored under the former key cac_rate_bp stays in the table and is not read.
  SettingSpec.number("cnps_pension_employee_bp","CNPS pension, employee share, in hundredths of a percent (confirm with your accountant)","Pension CNPS, part salariale, en centièmes de pour cent (à confirmer avec votre comptable)",420,0,10000),
  SettingSpec.number("cnps_pension_employer_bp","CNPS pension, employer share, in hundredths of a percent (confirm with your accountant)","Pension CNPS, part patronale, en centièmes de pour cent (à confirmer avec votre comptable)",420,0,10000),
  SettingSpec.number("cnps_family_employer_bp","CNPS family allowances, employer, in hundredths of a percent (confirm with your accountant)","Prestations familiales CNPS, employeur, en centièmes de pour cent (à confirmer avec votre comptable)",700,0,10000),
  SettingSpec.number("cnps_accident_employer_bp","CNPS work accident risk, employer, in hundredths of a percent (confirm with your accountant)","Risques professionnels CNPS, employeur, en centièmes de pour cent (à confirmer avec votre comptable)",175,0,10000),
  SettingSpec.number("cnps_ceiling","Monthly salary ceiling for CNPS pension contributions","Plafond mensuel de salaire pour la pension CNPS",750000,0,100000000),
  SettingSpec.text("pay_currency","Payroll currency (ISO code) (not in use yet)","Devise de la paie (code ISO) (pas encore utilisé)","XAF",3,3,"[A-Z]{3}"),
  SettingSpec.text("payslip_language","Payslip language: EN, FR or BOTH","Langue du bulletin : EN, FR ou BOTH","BOTH",2,4,"EN|FR|BOTH"),
  SettingSpec.text("acct_salaries","Account for gross salaries (SYSCOHADA)","Compte des rémunérations brutes (SYSCOHADA)","661",2,10,"[0-9]{2,10}"),
  SettingSpec.text("acct_employer_charges","Account for employer social charges (SYSCOHADA)","Compte des charges sociales patronales (SYSCOHADA)","664",2,10,"[0-9]{2,10}"),
  SettingSpec.text("acct_staff_payable","Account for net pay owed to staff (SYSCOHADA)","Compte du net dû au personnel (SYSCOHADA)","422",2,10,"[0-9]{2,10}"),
  SettingSpec.text("acct_social_bodies","Account for CNPS owed (SYSCOHADA)","Compte de la CNPS due (SYSCOHADA)","431",2,10,"[0-9]{2,10}"),
  SettingSpec.text("acct_tax_withheld","Account for taxes withheld on pay (SYSCOHADA)","Compte des impôts retenus sur salaires (SYSCOHADA)","447",2,10,"[0-9]{2,10}"),
  SettingSpec.text("cnps_component_codes","Payslip codes counted on the CNPS return (comma separated)","Codes du bulletin comptés dans la déclaration CNPS (séparés par des virgules)","CNPS,CNPS_PV,CNPS_EMP,CNPS_PF,CNPS_AT",2,200,"[A-Z0-9_]{1,32}(,[A-Z0-9_]{1,32})*"),
  SettingSpec.text("tax_component_codes","Payslip codes counted on the tax return, DIPE (comma separated)","Codes du bulletin comptés dans la DIPE (séparés par des virgules)","IRPP,CAC,CFC,FNE,RAV,TDL",2,200,"[A-Z0-9_]{1,32}(,[A-Z0-9_]{1,32})*")).stream(),Stream.concat(LeavingSettings.SPECS.stream(),DecisionRules.SPECS.stream())).toList();
 public record Change(Object value,Long expectedVersion,String reason){}
 public record Decision(UUID proposalId,String decision,String note){}
 private final Db db;
 public FacilitySettings(Db db){this.db=db;}
 private static SettingSpec spec(String key){return SPECS.stream().filter(s->s.key().equals(key)).findFirst().orElseThrow(()->new Violation("not_found"));}
 /** Values in force. Call inside the scoped transaction that uses them; row level security limits the rows to the facility. A governed value without approval is the seed or null. */
 static Map<String,Object> current(Db db){
  Map<String,Object> out=new HashMap<>();
  for(SettingSpec s:SPECS){
   Object seed=s.twoPerson()?db.settingSeed(s.key()):null;
   out.put(s.key(),seed!=null?seed:s.fallback());
  }
  for(var r:db.rows("SELECT setting_key,value::text AS value FROM medicuria_hr.facility_settings"))
   if(out.containsKey((String)r.get("settingKey")))out.put((String)r.get("settingKey"),spec((String)r.get("settingKey")).check(db.decode((String)r.get("value"))));
  return out;
 }
 static String text(Map<String,Object> current,String key){return (String)current.get(key);}
 static long number(Map<String,Object> current,String key){return ((Number)current.get(key)).longValue();}
 /** A governed number in force, or setting_not_approved naming the key when nobody has approved one and the deployment gave no seed. */
 static long governed(Db db,String key){
  Object v=current(db).get(key);
  if(v==null)throw new Violation("setting_not_approved",List.of(key));
  return ((Number)v).longValue();
 }
 public Map<String,Object> view(Actor a){a.require(Perm.ROSTER_READ);return db.scoped(a,()->viewOf(a));}
 /** Every setting with its value, version and default. A governed one also says where its value comes from and shows the proposal that waits. */
 private Map<String,Object> viewOf(Actor a){
  Map<String,Map<String,Object>> rows=new HashMap<>();
  for(var r:db.rows("SELECT setting_key,value::text AS value,version FROM medicuria_hr.facility_settings"))rows.put((String)r.get("settingKey"),r);
  Map<String,Map<String,Object>> open=new HashMap<>();
  for(var r:db.rows("SELECT proposal_id,setting_key,value::text AS value,base_version,reason,proposed_by,proposed_at FROM medicuria_hr.facility_setting_proposals WHERE status='PROPOSED'"))
   open.put((String)r.get("settingKey"),r);
  List<Map<String,Object>> out=new ArrayList<>();
  for(SettingSpec s:SPECS){
   var r=rows.get(s.key());
   Object seed=s.twoPerson()?db.settingSeed(s.key()):null;
   Map<String,Object> v=new LinkedHashMap<>(s.view(r!=null?db.decode((String)r.get("value")):seed!=null?seed:s.fallback(),s.fallback(),r==null?0:((Number)r.get("version")).longValue()));
   if(s.twoPerson()){
    v.put("source",r!=null?"approved":seed!=null?"deployment_seed":s.fallback()!=null?"default":"not_set");
    var p=open.get(s.key());
    if(p!=null){
     Map<String,Object> pm=new LinkedHashMap<>();
     pm.put("proposalId",p.get("proposalId"));pm.put("value",db.decode((String)p.get("value")));pm.put("baseVersion",p.get("baseVersion"));
     pm.put("reason",p.get("reason"));pm.put("proposedBy",p.get("proposedBy"));pm.put("proposedAt",p.get("proposedAt"));
     pm.put("canDecide",a.has(Perm.ROSTER_MANAGE)&&!a.id().equals(p.get("proposedBy")));
     v.put("proposal",pm);
    }else v.put("proposal",null);
   }
   out.add(v);
  }
  return m("settings",out,"canEdit",a.has(Perm.ROSTER_MANAGE));
 }
 private static String reason(String raw){
  String reason=raw==null?"":raw.strip();
  if(reason.length()<5||reason.length()>300||reason.chars().anyMatch(x->x<32))throw new Violation("invalid_setting_value");
  return reason;
 }
 /**
  * Changes one setting with a reason. A governed setting only gets a proposal (202) and keeps its value until a second person approves. Refuses a
  * stale version.
  */
 public Reply change(Actor a,UUID cmd,String key,Change c){
  a.require(Perm.ROSTER_MANAGE);
  SettingSpec s=spec(key);
  if(c.expectedVersion()==null||c.expectedVersion()<0)throw new Violation("invalid_setting_value");
  String reason=reason(c.reason());
  Object value;
  try{value=s.check(c.value());}catch(IllegalArgumentException e){throw new Violation("invalid_setting_value");}
  return db.command(a,cmd,"FACILITY_SETTING|"+key,c,()->{
   lock(a);
   var now=db.rows("SELECT value::text AS value,version FROM medicuria_hr.facility_settings WHERE setting_key=? FOR UPDATE",key);
   long version=now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();
   if(version!=c.expectedVersion())throw new Violation("stale_version");
   DecisionRules.noOwnGain(db,a,s,value);
   String encoded=db.encode(value);
   if(s.twoPerson()){
    // A newer proposal replaces the open one; nothing takes force until an independent person approves.
    db.jdbc.update("UPDATE medicuria_hr.facility_setting_proposals SET status='SUPERSEDED',decided_at=clock_timestamp() WHERE setting_key=? AND status='PROPOSED'",key);
    UUID id=UUID.randomUUID();
    db.jdbc.update("INSERT INTO medicuria_hr.facility_setting_proposals(proposal_id,cell_id,facility_id,setting_key,value,base_version,reason,proposed_by,command_id) VALUES(?,?,?,?,?::jsonb,?,?,?,?)",
     id,a.cell(),a.facility(),key,encoded,version,reason,a.id(),cmd);
    db.audit(a,cmd,"SETTING",id,"PROPOSE",null,"PROPOSED",1,m("key",key));
    return new Reply(202,viewOf(a));
   }
   write(a,cmd,key,now,version,encoded,reason);
   return new Reply(200,viewOf(a));
  });
 }
 /** The second person approves or rejects the open proposal. The proposer can never decide it (also enforced by a database constraint). */
 public Reply decide(Actor a,UUID cmd,String key,Decision d){
  a.require(Perm.ROSTER_MANAGE);
  SettingSpec s=spec(key);
  if(!s.twoPerson()||d.proposalId()==null||!("APPROVE".equals(d.decision())||"REJECT".equals(d.decision())))throw new Violation("invalid_setting_value");
  String note=d.note()==null||d.note().isBlank()?null:reason(d.note());
  if("REJECT".equals(d.decision())&&note==null)throw new Violation("invalid_setting_value");
  return db.command(a,cmd,"FACILITY_SETTING_DECISION|"+key,d,()->{
   lock(a);
   var p=db.rows("SELECT value::text AS value,base_version,reason,proposed_by FROM medicuria_hr.facility_setting_proposals WHERE proposal_id=? AND setting_key=? AND status='PROPOSED' FOR UPDATE",d.proposalId(),key);
   if(p.isEmpty())throw new Violation("not_found");
   if(a.id().equals(p.getFirst().get("proposedBy")))throw new Violation("approver_must_be_independent");
   var now=db.rows("SELECT value::text AS value,version FROM medicuria_hr.facility_settings WHERE setting_key=? FOR UPDATE",key);
   long version=now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();
   boolean approve="APPROVE".equals(d.decision());
   if(approve&&version!=((Number)p.getFirst().get("baseVersion")).longValue())throw new Violation("stale_version");
   if(approve)DecisionRules.noOwnGain(db,a,s,s.check(db.decode((String)p.getFirst().get("value"))));
   db.jdbc.update("UPDATE medicuria_hr.facility_setting_proposals SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=? WHERE proposal_id=?",
    approve?"APPROVED":"REJECTED",a.id(),note,d.proposalId());
   db.audit(a,cmd,"SETTING",d.proposalId(),approve?"APPROVE":"REJECT","PROPOSED",approve?"APPROVED":"REJECTED",2,m("key",key));
   if(approve){
    Object value=s.check(db.decode((String)p.getFirst().get("value")));
    write(a,cmd,key,now,version,db.encode(value),(String)p.getFirst().get("reason"));
   }
   return new Reply(200,viewOf(a));
  });
 }
 private void lock(Actor a){db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,24))::text","facility-settings|"+a.cell()+"|"+a.facility());}
 /** Writes the value, its history row and its audit row together. */
 private void write(Actor a,UUID cmd,String key,List<Map<String,Object>> now,long version,String encoded,String reason){
  if(now.isEmpty())db.jdbc.update("INSERT INTO medicuria_hr.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,?,?::jsonb,?)",a.cell(),a.facility(),key,encoded,a.id());
  else db.jdbc.update("UPDATE medicuria_hr.facility_settings SET value=?::jsonb,version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE setting_key=?",encoded,a.id(),key);
  db.jdbc.update("INSERT INTO medicuria_hr.facility_setting_history(change_id,cell_id,facility_id,setting_key,version,previous_value,value,reason,actor_id,command_id) VALUES(?,?,?,?,?,?::jsonb,?::jsonb,?,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),key,version+1,now.isEmpty()?null:now.getFirst().get("value"),encoded,reason,a.id(),cmd);
  db.audit(a,cmd,"SETTING",UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+key).getBytes(java.nio.charset.StandardCharsets.UTF_8)),"CHANGE",null,"IN_FORCE",version+1,m("key",key));
 }
}
