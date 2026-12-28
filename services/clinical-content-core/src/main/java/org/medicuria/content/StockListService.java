package org.medicuria.content;

import static org.medicuria.content.Db.m;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.content.Db.Reply;
import org.medicuria.content.domain.Domain;
import org.medicuria.content.domain.Domain.*;

/**
 * M30-S02 hospital stock list: which medicines from the national (Cameroon) reference this facility holds, chosen by
 * browsing or by uploading the hospital's own list. A selection is never clinical content. It only becomes formulary
 * content through DRAFT formulary entries, which keep independent approval and separate activation.
 */
@Service
public class StockListService {
 private final Db db;
 private volatile List<Map<String,Object>> reference;
 private volatile StockMatcher matcher;
 public StockListService(Db db){this.db=db;}
 /** The hospital's time zone (M02, else the zone of the installation). */
 private FacilityZones zones=FacilityZones.fixed("");
 @org.springframework.beans.factory.annotation.Autowired
 void installZone(@org.springframework.beans.factory.annotation.Value("${medicuria.content.facility-zone:}")String zone){zones(FacilityZones.from(System.getenv(),"MEDICURIA_CONTENT_",zone,db.clock));}
 void zones(FacilityZones z){zones=z;}
 LocalDate today(Actor a){return LocalDate.ofInstant(db.clock.instant(),zones.read(a.cell(),a.facility()).orElse(java.time.ZoneId.of("UTC")));}

 public static final String SYSTEM_URI="urn:medicuria:cm-national-medicines";
 public record LineIn(String name,String strength,String form,String amm){}
 public record MatchRequest(List<LineIn> lines){}
 public record Pick(String refCode,String source,String uploadLine){}
 public record SelectionRequest(List<Pick> add,List<String> remove){}
 public record DraftRequest(int limit){}

 /**
  * The national medicine list, read once and kept in memory with its search text and matcher. It is loaded again only when the service restarts, and so
  * is the "authorisation ended" mark.
  */
 private List<Map<String,Object>> reference(Actor a){
  List<Map<String,Object>> r=reference;
  if(r==null){
   synchronized(this){
    if(reference==null){
     List<Map<String,Object>> rows=db.scoped(a,()->db.rows("SELECT ref_code,release_label,source_kind,inn_fr,inn_en,brand_presentation,strength,form,amm_number,holder,"+
      "facility_tiers,therapeutic_class,authorization_end,source_url,category_key,category_en,category_fr,category_basis FROM medicuria_content.national_drug_reference WHERE active_for_clinical_use=false ORDER BY source_kind DESC,inn_fr,ref_code"));
     LocalDate today=today(a);
     List<StockMatcher.Ref> refs=new ArrayList<>();
     for(Map<String,Object> x:rows){
      Object end=x.get("authorizationEnd");
      boolean expired=end!=null&&LocalDate.parse(end.toString().substring(0,10)).isBefore(today);
      x.put("authorizationExpired",expired);
      x.put("search",StockMatcher.fold(x.get("innFr")+" "+n(x.get("innEn"))+" "+n(x.get("brandPresentation"))+" "+n(x.get("amm_number"))+" "+n(x.get("ammNumber"))+" "+n(x.get("strength"))+" "+n(x.get("form"))));
      refs.add(new StockMatcher.Ref((String)x.get("refCode"),(String)x.get("sourceKind"),(String)x.get("innFr"),(String)x.get("innEn"),(String)x.get("brandPresentation"),
       (String)x.get("strength"),(String)x.get("form"),(String)x.get("ammNumber"),expired));
     }
     matcher=new StockMatcher(refs);
     reference=List.copyOf(rows);
    }
    r=reference;
   }
  }
  return r;
 }
 private static String n(Object o){return o==null?"":o.toString();}
 private static Map<String,Object> pub(Map<String,Object> x){Map<String,Object> o=new LinkedHashMap<>(x);o.remove("search");return o;}

 private Map<String,Map<String,Object>> selections(){
  Map<String,Map<String,Object>> out=new HashMap<>();
  for(Map<String,Object> s:db.rows("SELECT * FROM medicuria_content.facility_stock_selections"))out.put((String)s.get("refCode"),s);
  return out;
 }

 /** Browse/search the national list with this facility's selection state. */
 public Map<String,Object> browse(Actor a,String q,String kind,String tier,String selected,int page,int size){return browse(a,q,kind,tier,selected,null,page,size);}
 /** Searches the national medicine list and marks what the hospital keeps. Every word typed must be found; accents and capitals do not matter. */
 public Map<String,Object> browse(Actor a,String q,String kind,String tier,String selected,String category,int page,int size){
  a.require(Perm.STOCK_MANAGE);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  if(q!=null&&q.length()>100)throw new Violation("invalid_query");
  if(kind!=null&&!kind.matches("LNME|AMM"))throw new Violation("invalid_kind");
  if(tier!=null&&!tier.matches("[A-Z_]{2,20}"))throw new Violation("invalid_tier");
  if(category!=null&&!category.matches("[A-Za-z0-9._-]{1,60}"))throw new Violation("invalid_category");
  if(selected!=null&&!selected.matches("true|false"))throw new Violation("invalid_selected");
  List<Map<String,Object>> ref=reference(a);
  return db.scoped(a,()->{
   Map<String,Map<String,Object>> sel=selections();
   String[] terms=q==null?new String[0]:StockMatcher.fold(q).split(" ");
   List<Map<String,Object>> hits=new ArrayList<>();
   for(Map<String,Object> x:ref){
    if(kind!=null&&!kind.equals(x.get("sourceKind")))continue;
    if(category!=null&&!category.equals(x.get("categoryKey")))continue;
    if(tier!=null&&!(x.get("facilityTiers") instanceof List<?> l&&l.contains(tier)))continue;
    Map<String,Object> s=sel.get(x.get("refCode"));boolean on=s!=null&&"SELECTED".equals(s.get("status"));
    if(selected!=null&&Boolean.parseBoolean(selected)!=on)continue;
    String text=(String)x.get("search");boolean all=true;
    for(String t:terms)if(!t.isBlank()&&!text.contains(t)){all=false;break;}
    if(!all)continue;
    hits.add(x);
   }
   List<Map<String,Object>> items=new ArrayList<>();
   for(Map<String,Object> x:hits.subList(Math.min(hits.size(),page*size),Math.min(hits.size(),page*size+size))){
    Map<String,Object> o=pub(x);Map<String,Object> s=sel.get(x.get("refCode"));
    o.put("selected",s!=null&&"SELECTED".equals(s.get("status")));
    o.put("formularyEntryId",s==null?null:s.get("formularyEntryId"));
    items.add(o);
   }
   Map<String,Object> p=db.pageOf(items,page,size,hits.size());
   long count=sel.values().stream().filter(s->"SELECTED".equals(s.get("status"))).count();
   p.put("selectedCount",count);
   p.put("categories",db.rows("SELECT category_key AS key,min(category_en) AS en,min(category_fr) AS fr FROM medicuria_content.national_drug_reference WHERE category_key IS NOT NULL GROUP BY 1 ORDER BY 1"));
   p.put("draftedCount",sel.values().stream().filter(s->"SELECTED".equals(s.get("status"))&&s.get("formularyEntryId")!=null).count());
   return p;
  });
 }

 /** Cross-match an uploaded hospital list. Read-only: nothing is selected until the person confirms. */
 public Map<String,Object> match(Actor a,MatchRequest r){
  a.require(Perm.STOCK_MANAGE);
  if(r==null||r.lines()==null||r.lines().isEmpty())throw new Violation("empty_upload");
  if(r.lines().size()>3000)throw new Violation("upload_too_large");
  List<Map<String,Object>> ref=reference(a);
  Map<String,Map<String,Object>> byCode=new HashMap<>();
  for(Map<String,Object> x:ref)byCode.put((String)x.get("refCode"),x);
  StockMatcher mt=matcher;
  List<Map<String,Object>> out=new ArrayList<>();int confident=0,ambiguous=0,none=0;
  for(int i=0;i<r.lines().size();i++){
   LineIn l=r.lines().get(i);
   if(l==null){none++;out.add(m("line",i+1,"outcome","NONE","candidates",List.of()));continue;}
   for(String v:new String[]{l.name(),l.strength(),l.form(),l.amm()})if(v!=null&&v.length()>300)throw new Violation("invalid_line");
   StockMatcher.Result res=mt.match(new StockMatcher.Line(l.name(),l.strength(),l.form(),l.amm()));
   switch(res.outcome()){case "CONFIDENT"->confident++;case "AMBIGUOUS"->ambiguous++;default->none++;}
   List<Map<String,Object>> cands=new ArrayList<>();
   for(StockMatcher.Candidate c:res.candidates()){Map<String,Object> o=pub(byCode.get(c.code()));o.put("score",c.score());cands.add(o);}
   out.add(m("line",i+1,"input",l,"outcome",res.outcome(),"candidates",cands));
  }
  return m("lines",out,"confident",confident,"ambiguous",ambiguous,"unmatched",none);
 }

 /** Tick/untick reference medicines for this facility. Audited; never clinical activation. */
 public Reply select(Actor a,UUID cmd,SelectionRequest r){
  a.require(Perm.STOCK_MANAGE);
  List<Map<String,Object>> ref=reference(a);
  return db.command(a,cmd,"STOCK_SELECT",r,()->{
   if(r==null)throw new Violation("malformed_request");
   List<Pick> add=r.add()==null?List.of():r.add();List<String> remove=r.remove()==null?List.of():r.remove();
   if(add.size()+remove.size()==0||add.size()+remove.size()>3000)throw new Violation("invalid_selection");
   Set<String> known=new HashSet<>();for(Map<String,Object> x:ref)known.add((String)x.get("refCode"));
   int added=0,removed=0;
   for(Pick p:add){
    if(p==null||p.refCode()==null||!known.contains(p.refCode()))throw new Violation("unknown_reference");
    String src=p.source()==null?"BROWSE":p.source();
    if(!src.matches("BROWSE|UPLOAD"))throw new Violation("invalid_source");
    String line=p.uploadLine()==null?null:p.uploadLine().strip();
    if(line!=null&&line.length()>300)line=line.substring(0,300);
    int n=db.jdbc.update("INSERT INTO medicuria_content.facility_stock_selections(cell_id,facility_id,ref_code,status,source,upload_line,selected_by,version) "+
     "VALUES (?,?,?,'SELECTED',?,?,?,1) ON CONFLICT (cell_id,facility_id,ref_code) DO UPDATE SET status='SELECTED',source=EXCLUDED.source,upload_line=EXCLUDED.upload_line,"+
     "selected_by=EXCLUDED.selected_by,version=medicuria_content.facility_stock_selections.version+1,updated_at=clock_timestamp() "+
     "WHERE medicuria_content.facility_stock_selections.status<>'SELECTED'",a.cell(),a.facility(),p.refCode(),src,line,a.id());
    added+=n;
   }
   for(String code:remove){
    if(code==null||!known.contains(code))throw new Violation("unknown_reference");
    removed+=db.jdbc.update("UPDATE medicuria_content.facility_stock_selections SET status='REMOVED',version=version+1,updated_at=clock_timestamp() WHERE ref_code=? AND status='SELECTED'",code);
   }
   db.audit(a,cmd,"STOCKLIST",a.facility(),"SELECT",null,"UPDATED",1,m("added",added,"removed",removed));
   return new Reply(200,m("added",added,"removed",removed));
  });
 }

 /**
  * Turn selected, not yet drafted medicines into DRAFT formulary entries. The national reference concepts are published
  * as this facility's code system version (provenance recorded); entries then wait for independent approval.
  */
 public Reply prepareDrafts(Actor a,UUID cmd,DraftRequest r){
  a.require(Perm.STOCK_MANAGE);
  List<Map<String,Object>> ref=reference(a);
  int limit=r==null||r.limit()<=0?200:Math.min(r.limit(),500);
  return db.command(a,cmd,"STOCK_DRAFTS",r==null?m():r,()->{
   Map<String,Map<String,Object>> byCode=new HashMap<>();for(Map<String,Object> x:ref)byCode.put((String)x.get("refCode"),x);
   List<Map<String,Object>> pending=db.rows("SELECT ref_code FROM medicuria_content.facility_stock_selections WHERE status='SELECTED' AND formulary_entry_id IS NULL ORDER BY ref_code LIMIT ?",limit);
   if(pending.isEmpty())return new Reply(200,m("drafted",0,"linked",0));
   // code system: one per facility, national reference concepts for everything selected so far
   List<Map<String,Object>> sys=db.rows("SELECT id FROM medicuria_content.code_systems WHERE system_uri=?",SYSTEM_URI);
   UUID systemId;
   if(sys.isEmpty()){
    systemId=UUID.randomUUID();
    db.jdbc.update("INSERT INTO medicuria_content.code_systems(id,cell_id,facility_id,system_uri,name,licensing_class,created_by) VALUES (?,?,?,?,?,'OPEN',?)",
     systemId,a.cell(),a.facility(),SYSTEM_URI,"Cameroon national medicines reference (DPML/LNME)",a.id());
    db.audit(a,cmd,"CODESYSTEM",systemId,"CREATE",null,"CREATED",1,m("systemUri",SYSTEM_URI));
   }else systemId=(UUID)sys.getFirst().get("id");
   List<Domain.ImportConcept> concepts=new ArrayList<>();
   for(Map<String,Object> s:db.rows("SELECT ref_code FROM medicuria_content.facility_stock_selections WHERE status='SELECTED' ORDER BY ref_code")){
    Map<String,Object> x=byCode.get(s.get("refCode"));if(x==null)continue;
    concepts.add(new Domain.ImportConcept((String)x.get("refCode"),"ACTIVE",cut(display(x,true),500),cut(display(x,false),500),null,null));
   }
   String checksum=Domain.contentChecksum(concepts);
   UUID vid=UUID.randomUUID();
   String label="stock-"+Instant.now().toString().replaceAll("[^0-9]","").substring(0,14);
   db.jdbc.update("INSERT INTO medicuria_content.code_system_versions(id,cell_id,facility_id,code_system_id,version_label,status,content_checksum,declared_checksum,concept_count,"+
    "effective_from,provenance,imported_by) VALUES (?,?,?,?,?,'PUBLISHED',?,?,?,clock_timestamp(),?,?)",vid,a.cell(),a.facility(),systemId,label,checksum,checksum,concepts.size(),
    "Cameroon national reference release "+n(ref.isEmpty()?"":ref.getFirst().get("releaseLabel"))+" (DPML AMM directory, LNME 2022); facility stock selection. Not active for clinical use.",a.id());
   List<Object[]> rows=new ArrayList<>();
   for(Domain.ImportConcept c:concepts)rows.add(new Object[]{UUID.randomUUID(),a.cell(),a.facility(),vid,c.code(),"ACTIVE",c.displayEn(),c.displayFr()});
   db.jdbc.batchUpdate("INSERT INTO medicuria_content.concepts(id,cell_id,facility_id,version_id,code,status,display_en,display_fr) VALUES (?,?,?,?,?,?,?,?)",rows);
   db.audit(a,cmd,"CODESYSTEMVERSION",vid,"IMPORT",null,"PUBLISHED",1,m("concepts",concepts.size(),"checksum",checksum,"source","national_reference"));
   int drafted=0,linked=0;
   for(Map<String,Object> p:pending){
    String code=(String)p.get("refCode");Map<String,Object> x=byCode.get(code);if(x==null)continue;
    List<Map<String,Object>> open=db.rows("SELECT id FROM medicuria_content.formulary_entries WHERE entry_key=? AND status IN ('DRAFT','SUBMITTED','APPROVED') ORDER BY version_no DESC LIMIT 1",code);
    UUID id;
    if(!open.isEmpty()){id=(UUID)open.getFirst().get("id");linked++;}
    else{
     id=UUID.randomUUID();
     int next=db.jdbc.queryForObject("SELECT coalesce(max(version_no),0)+1 FROM medicuria_content.formulary_entries WHERE entry_key=?",Integer.class,code);
     String form=x.get("form")!=null?(String)x.get("form"):formFromPresentation((String)x.get("brandPresentation"));
     db.jdbc.update("INSERT INTO medicuria_content.formulary_entries(id,cell_id,facility_id,entry_key,version_no,product_version_id,product_code,formulation,route,permitted_use,"+
      "restrictions,status,author_id,version) VALUES (?,?,?,?,?,?,?,?,?,?,?,'DRAFT',?,1)",id,a.cell(),a.facility(),code,next,vid,code,
      cut(form==null||form.isBlank()?"To confirm":form.strip(),80),route(form),
      "Stocked by this hospital (national reference "+code+"). Permitted use to be set by the pharmacy and therapeutics committee before approval.",
      new String[]{"Not for clinical use until independently approved and activated"},a.id());
     db.audit(a,cmd,"FORMULARY",id,"CREATE",null,"DRAFT",1,m("entryKey",code,"versionNo",next,"source","stock_list"));
     drafted++;
    }
    db.jdbc.update("UPDATE medicuria_content.facility_stock_selections SET formulary_entry_id=?,version=version+1,updated_at=clock_timestamp() WHERE ref_code=?",id,code);
   }
   return new Reply(200,m("drafted",drafted,"linked",linked,"codeSystemVersionId",vid));
  });
 }
 private static String cut(String s,int n){return s==null?null:s.length()<=n?s:s.substring(0,n);}
 static String display(Map<String,Object> x,boolean en){
  String inn=en&&x.get("innEn")!=null?(String)x.get("innEn"):(String)x.get("innFr");
  if("AMM".equals(x.get("sourceKind"))&&x.get("brandPresentation")!=null)return inn+" — "+x.get("brandPresentation");
  return String.join(" ",List.of(inn,n(x.get("strength")),n(x.get("form")))).strip();
 }
 static String formFromPresentation(String p){
  if(p==null)return null;String[] parts=p.split(",");return parts.length>=3?parts[parts.length-2].strip():null;
 }
 /** Route is a draft suggestion only; the approver confirms it. */
 static String route(String form){
  switch(StockMatcher.formClass(form==null?"":form)){
   case "INJECTION":return "PARENTERAL";
   case "TABLET":case "CAPSULE":case "SYRUP":case "SUSPENSION":case "ORAL_LIQUID":case "POWDER":return "ORAL";
   case "OINTMENT":case "CREAM":case "GEL":return "TOPICAL";
   case "SUPPOSITORY":return "RECTAL";case "VAGINAL":return "VAGINAL";case "INHALATION":return "INHALATION";case "EYE_EAR":return "OPHTHALMIC_OTIC";
   default:return "TO_CONFIRM";
  }
 }

 // ---------------------------------------------------------------- imaging examinations the facility offers
 public record ImagingSelection(List<String> add,List<String> remove){}
 /** Searches the national list of imaging examinations and marks what the hospital offers. */
 public Map<String,Object> imaging(Actor a,String q,String modality,String selected,int page,int size){
  a.require(Perm.STOCK_MANAGE);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  if(q!=null&&q.length()>100)throw new Violation("invalid_query");
  if(modality!=null&&modality.length()>120)throw new Violation("invalid_modality");
  if(selected!=null&&!selected.matches("true|false"))throw new Violation("invalid_selected");
  return db.scoped(a,()->{
   Map<String,String> sel=new HashMap<>();
   for(Map<String,Object> s:db.rows("SELECT ref_code,status FROM medicuria_content.facility_imaging_selections"))sel.put((String)s.get("refCode"),(String)s.get("status"));
   String[] terms=q==null?new String[0]:StockMatcher.fold(q).split(" ");
   List<Map<String,Object>> hits=new ArrayList<>();
   for(Map<String,Object> x:db.rows("SELECT ref_code,exam_en,exam_fr,modality,entry_kind,needs_clarification,source_count,review_note FROM medicuria_content.national_imaging_reference "+
     "WHERE active_for_clinical_use=false ORDER BY modality,exam_en")){
    if(modality!=null&&!modality.equals(x.get("modality")))continue;
    boolean on="SELECTED".equals(sel.get(x.get("refCode")));
    if(selected!=null&&Boolean.parseBoolean(selected)!=on)continue;
    String text=StockMatcher.fold(x.get("examEn")+" "+n(x.get("examFr"))+" "+x.get("modality"));boolean all=true;
    for(String t:terms)if(!t.isBlank()&&!text.contains(t)){all=false;break;}
    if(!all)continue;
    x.put("selected",on);hits.add(x);
   }
   Map<String,Object> p=db.pageOf(new ArrayList<>(hits.subList(Math.min(hits.size(),page*size),Math.min(hits.size(),page*size+size))),page,size,hits.size());
   p.put("selectedCount",sel.values().stream().filter("SELECTED"::equals).count());
   p.put("modalities",db.rows("SELECT DISTINCT modality FROM medicuria_content.national_imaging_reference ORDER BY 1").stream().map(r->r.get("modality")).toList());
   return p;
  });
 }
 /** Adds or removes examinations on the hospital's list, at most 500 at a time. An item is never deleted, only marked as removed. */
 public Reply selectImaging(Actor a,UUID cmd,ImagingSelection r){
  a.require(Perm.STOCK_MANAGE);
  return db.command(a,cmd,"IMAGING_SELECT",r,()->{
   List<String> add=r.add()==null?List.of():r.add(),remove=r.remove()==null?List.of():r.remove();
   if(add.size()+remove.size()==0||add.size()+remove.size()>500)throw new Violation("invalid_selection");
   int added=0,removed=0;
   for(String c:add){
    if(c==null||db.rows("SELECT 1 FROM medicuria_content.national_imaging_reference WHERE ref_code=?",c).isEmpty())throw new Violation("unknown_reference");
    added+=db.jdbc.update("INSERT INTO medicuria_content.facility_imaging_selections(cell_id,facility_id,ref_code,status,selected_by,version) VALUES (?,?,?,'SELECTED',?,1) "+
     "ON CONFLICT (cell_id,facility_id,ref_code) DO UPDATE SET status='SELECTED',selected_by=EXCLUDED.selected_by,version=medicuria_content.facility_imaging_selections.version+1,"+
     "updated_at=clock_timestamp() WHERE medicuria_content.facility_imaging_selections.status<>'SELECTED'",a.cell(),a.facility(),c,a.id());
   }
   for(String c:remove){
    if(c==null)throw new Violation("unknown_reference");
    removed+=db.jdbc.update("UPDATE medicuria_content.facility_imaging_selections SET status='REMOVED',version=version+1,updated_at=clock_timestamp() WHERE ref_code=? AND status='SELECTED'",c);
   }
   db.audit(a,cmd,"IMAGINGLIST",a.facility(),"SELECT",null,"UPDATED",1,m("added",added,"removed",removed));
   return new Reply(200,m("added",added,"removed",removed));
  });
 }

 /** DICOM modality code suggested for an imaging reference modality; the ordering screen only uses it when an ACTIVE protocol exists. */
 static String dicomModality(String m){
  return switch(m==null?"":m){
   case "Radiography"->"DX"; case "Contrast radiography","Fluoroscopy","Urography (technique unspecified)"->"RF";
   case "Ultrasound","Doppler ultrasound","Echocardiography","Elastography"->"US"; case "CT","CT angiography"->"CT"; case "MRI"->"MR";
   case "Mammography"->"MG"; case "Angiography","Interventional radiology"->"XA"; case "Nuclear medicine"->"NM"; case "Dental imaging"->"IO";
   case "Bone densitometry"->"BMD"; case "Ophthalmic imaging"->"OP"; default->"OT";
  };
 }
 /** The imaging examinations this facility offers, for ordering screens. Read-only facility configuration, no patient data. */
 public List<Map<String,Object>> offeredImaging(Actor a){
  if(!a.grants().contains(Perm.CATALOGUE_READ))a.require(Perm.STOCK_MANAGE);
  return db.scoped(a,()->{
   List<Map<String,Object>> out=new ArrayList<>();
   for(Map<String,Object> x:db.rows("SELECT r.ref_code,r.exam_en,r.exam_fr,r.modality FROM medicuria_content.facility_imaging_selections s "+
     "JOIN medicuria_content.national_imaging_reference r ON r.ref_code=s.ref_code WHERE s.status='SELECTED' ORDER BY r.modality,r.exam_en")){
    x.put("modalityCode",dicomModality((String)x.get("modality")));out.add(x);
   }
   return out;
  });
 }

 // ---------------------------------------------------------------- laboratory tests the facility offers
 public Map<String,Object> lab(Actor a,String q,String discipline,String selected,int page,int size){return lab(a,q,discipline,selected,null,page,size);}
 /**
  * Searches the national list of laboratory tests and marks what the hospital offers. The international codes shown are candidates to be reviewed, not
  * confirmed mappings.
  */
 public Map<String,Object> lab(Actor a,String q,String discipline,String selected,String category,int page,int size){
  a.require(Perm.STOCK_MANAGE);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  if(q!=null&&q.length()>100)throw new Violation("invalid_query");
  if(discipline!=null&&discipline.length()>200)throw new Violation("invalid_discipline");
  if(category!=null&&!category.matches("[A-Za-z0-9._-]{1,80}"))throw new Violation("invalid_category");
  if(selected!=null&&!selected.matches("true|false"))throw new Violation("invalid_selected");
  return db.scoped(a,()->{
   Map<String,String> sel=new HashMap<>();
   for(Map<String,Object> s:db.rows("SELECT ref_code,status FROM medicuria_content.facility_lab_selections"))sel.put((String)s.get("refCode"),(String)s.get("status"));
   String[] terms=q==null?new String[0]:StockMatcher.fold(q).split(" ");
   String disc=discipline==null?null:StockMatcher.fold(discipline);
   Map<String,List<Map<String,Object>>> loinc=new HashMap<>();
   for(Map<String,Object> c:db.rows("SELECT lab_ref_code,loinc_code,loinc_version,loinc_display_en,mapping_scope,example_units,mapping_status,loinc_url FROM medicuria_content.national_lab_loinc_candidate ORDER BY loinc_code"))
    loinc.computeIfAbsent((String)c.remove("labRefCode"),k->new ArrayList<>()).add(c);
   List<Map<String,Object>> hits=new ArrayList<>();
   for(Map<String,Object> x:db.rows("SELECT ref_code,test_fr,test_en,discipline_fr,section_fr,specimen_fr,lab_levels,source_kinds,referral_note,needs_clarification,source_count,review_note,"+
     "category_key,category_en,category_fr,subcategory_key,subcategory_en,subcategory_fr "+
     "FROM medicuria_content.national_lab_reference WHERE active_for_clinical_use=false ORDER BY category_key NULLS LAST,subcategory_key,lower(discipline_fr),lower(section_fr) NULLS FIRST,lower(test_fr)")){
    if(category!=null&&!category.equals(x.get("categoryKey"))&&!category.equals(x.get("subcategoryKey")))continue;
    if(disc!=null&&!disc.equals(StockMatcher.fold(n(x.get("disciplineFr")))))continue;
    boolean on="SELECTED".equals(sel.get(x.get("refCode")));
    if(selected!=null&&Boolean.parseBoolean(selected)!=on)continue;
    String text=StockMatcher.fold(x.get("testFr")+" "+n(x.get("testEn"))+" "+n(x.get("subcategoryEn"))+" "+n(x.get("subcategoryFr"))+" "+n(x.get("sectionFr"))+" "+n(x.get("disciplineFr"))+" "+n(x.get("specimenFr")));boolean all=true;
    for(String t:terms)if(!t.isBlank()&&!text.contains(t)){all=false;break;}
    if(!all)continue;
    x.put("labLevels",arr(x.get("labLevels")));
    x.put("loincCandidates",loinc.getOrDefault((String)x.get("refCode"),List.of()));x.put("sourceKinds",arr(x.get("sourceKinds")));
    x.put("selected",on);hits.add(x);
   }
   Map<String,Object> p=db.pageOf(new ArrayList<>(hits.subList(Math.min(hits.size(),page*size),Math.min(hits.size(),page*size+size))),page,size,hits.size());
   p.put("selectedCount",sel.values().stream().filter("SELECTED"::equals).count());
   p.put("categories",db.rows("SELECT category_key AS key,min(category_en) AS en,min(category_fr) AS fr,"+
     "json_agg(DISTINCT jsonb_build_object('key',subcategory_key,'en',subcategory_en,'fr',subcategory_fr))::text AS subcategories "+
     "FROM medicuria_content.national_lab_reference WHERE category_key IS NOT NULL GROUP BY 1 ORDER BY 1"));
   p.put("disciplines",db.rows("SELECT min(discipline_fr) d FROM medicuria_content.national_lab_reference WHERE discipline_fr IS NOT NULL GROUP BY lower(discipline_fr) ORDER BY 1").stream().map(r->r.get("d")).toList());
   return p;
  });
 }
 /** Adds or removes tests on the hospital's list, at most 500 at a time. An item is never deleted, only marked as removed. */
 public Reply selectLab(Actor a,UUID cmd,ImagingSelection r){
  a.require(Perm.STOCK_MANAGE);
  return db.command(a,cmd,"LAB_SELECT",r,()->{
   List<String> add=r.add()==null?List.of():r.add(),remove=r.remove()==null?List.of():r.remove();
   if(add.size()+remove.size()==0||add.size()+remove.size()>500)throw new Violation("invalid_selection");
   int added=0,removed=0;
   for(String c:add){
    if(c==null||db.rows("SELECT 1 FROM medicuria_content.national_lab_reference WHERE ref_code=?",c).isEmpty())throw new Violation("unknown_reference");
    added+=db.jdbc.update("INSERT INTO medicuria_content.facility_lab_selections(cell_id,facility_id,ref_code,status,selected_by,version) VALUES (?,?,?,'SELECTED',?,1) "+
     "ON CONFLICT (cell_id,facility_id,ref_code) DO UPDATE SET status='SELECTED',selected_by=EXCLUDED.selected_by,version=medicuria_content.facility_lab_selections.version+1,"+
     "updated_at=clock_timestamp() WHERE medicuria_content.facility_lab_selections.status<>'SELECTED'",a.cell(),a.facility(),c,a.id());
   }
   for(String c:remove){
    if(c==null)throw new Violation("unknown_reference");
    removed+=db.jdbc.update("UPDATE medicuria_content.facility_lab_selections SET status='REMOVED',version=version+1,updated_at=clock_timestamp() WHERE ref_code=? AND status='SELECTED'",c);
   }
   db.audit(a,cmd,"LABLIST",a.facility(),"SELECT",null,"UPDATED",1,m("added",added,"removed",removed));
   return new Reply(200,m("added",added,"removed",removed));
  });
 }
 /** The laboratory tests this facility offers, for ordering screens. Read-only facility configuration, no patient data. */
 public List<Map<String,Object>> offeredLab(Actor a){
  if(!a.grants().contains(Perm.CATALOGUE_READ))a.require(Perm.STOCK_MANAGE);
  return db.scoped(a,()->db.rows("SELECT r.ref_code,r.test_fr,r.test_en,r.discipline_fr,r.section_fr,r.specimen_fr,r.category_en,r.category_fr,r.subcategory_en,r.subcategory_fr FROM medicuria_content.facility_lab_selections s "+
    "JOIN medicuria_content.national_lab_reference r ON r.ref_code=s.ref_code WHERE s.status='SELECTED' ORDER BY r.category_key,r.subcategory_key,lower(r.test_fr)"));
 }
 private static List<String> arr(Object o){
  if(o instanceof List<?> l)return l.stream().map(String::valueOf).toList();
  return List.of();
 }

 // ---------------------------------------------------------------- hospital operations references (fees, services, staff titles)
 private static final String OPS_KINDS="FEE_LABEL|SERVICE|STAFF_TITLE|HISTORICAL_KEY";
 /** Searches one kind of the national reference lists for operations and marks what the hospital uses. */
 public Map<String,Object> operations(Actor a,String kind,String q,String category,String selected,int page,int size){
  a.require(Perm.STOCK_MANAGE);
  if(kind==null||!kind.matches(OPS_KINDS))throw new Violation("invalid_kind");
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  if(q!=null&&q.length()>100)throw new Violation("invalid_query");
  if(category!=null&&category.length()>200)throw new Violation("invalid_category");
  if(selected!=null&&!selected.matches("true|false"))throw new Violation("invalid_selected");
  return db.scoped(a,()->{
   Map<String,String> sel=new HashMap<>();
   for(Map<String,Object> s:db.rows("SELECT ref_code,status FROM medicuria_content.facility_operations_selections"))sel.put((String)s.get("refCode"),(String)s.get("status"));
   String[] terms=q==null?new String[0]:StockMatcher.fold(q).split(" ");
   List<Map<String,Object>> hits=new ArrayList<>();long kindSelected=0;
   for(Map<String,Object> x:db.rows("SELECT ref_code,ref_kind,label_en,label_fr,category,source_label,organisation,detail,review_note,source_url FROM medicuria_content.national_operations_reference "+
     "WHERE ref_kind=? AND active_for_clinical_use=false ORDER BY category NULLS LAST,label_en",kind)){
    boolean on="SELECTED".equals(sel.get(x.get("refCode")));if(on)kindSelected++;
    if(category!=null&&!category.equals(x.get("category")))continue;
    if(selected!=null&&Boolean.parseBoolean(selected)!=on)continue;
    String text=StockMatcher.fold(x.get("labelEn")+" "+n(x.get("labelFr"))+" "+n(x.get("sourceLabel"))+" "+n(x.get("category"))+" "+n(x.get("organisation")));boolean all=true;
    for(String t:terms)if(!t.isBlank()&&!text.contains(t)){all=false;break;}
    if(!all)continue;
    x.put("selected",on);hits.add(x);
   }
   Map<String,Object> p=db.pageOf(new ArrayList<>(hits.subList(Math.min(hits.size(),page*size),Math.min(hits.size(),page*size+size))),page,size,hits.size());
   p.put("selectedCount",kindSelected);
   p.put("categories",db.rows("SELECT DISTINCT category FROM medicuria_content.national_operations_reference WHERE ref_kind=? AND category IS NOT NULL ORDER BY 1",kind).stream().map(r->r.get("category")).toList());
   return p;
  });
 }
 /** Adds or removes items on the hospital's list, at most 500 at a time. An item is never deleted, only marked as removed. */
 public Reply selectOperations(Actor a,UUID cmd,ImagingSelection r){
  a.require(Perm.STOCK_MANAGE);
  return db.command(a,cmd,"OPERATIONS_SELECT",r,()->{
   List<String> add=r.add()==null?List.of():r.add(),remove=r.remove()==null?List.of():r.remove();
   if(add.size()+remove.size()==0||add.size()+remove.size()>500)throw new Violation("invalid_selection");
   int added=0,removed=0;
   for(String c:add){
    if(c==null||db.rows("SELECT 1 FROM medicuria_content.national_operations_reference WHERE ref_code=?",c).isEmpty())throw new Violation("unknown_reference");
    added+=db.jdbc.update("INSERT INTO medicuria_content.facility_operations_selections(cell_id,facility_id,ref_code,status,selected_by,version) VALUES (?,?,?,'SELECTED',?,1) "+
     "ON CONFLICT (cell_id,facility_id,ref_code) DO UPDATE SET status='SELECTED',selected_by=EXCLUDED.selected_by,version=medicuria_content.facility_operations_selections.version+1,"+
     "updated_at=clock_timestamp() WHERE medicuria_content.facility_operations_selections.status<>'SELECTED'",a.cell(),a.facility(),c,a.id());
   }
   for(String c:remove){
    if(c==null)throw new Violation("unknown_reference");
    removed+=db.jdbc.update("UPDATE medicuria_content.facility_operations_selections SET status='REMOVED',version=version+1,updated_at=clock_timestamp() WHERE ref_code=? AND status='SELECTED'",c);
   }
   db.audit(a,cmd,"OPERATIONSLIST",a.facility(),"SELECT",null,"UPDATED",1,m("added",added,"removed",removed));
   return new Reply(200,m("added",added,"removed",removed));
  });
 }
 /** What this facility uses of one operations kind (services, fee labels, staff titles), for other screens. No patient data. */
 public List<Map<String,Object>> offeredOperations(Actor a,String kind){
  if(!a.grants().contains(Perm.CATALOGUE_READ))a.require(Perm.STOCK_MANAGE);
  if(kind==null||!kind.matches(OPS_KINDS))throw new Violation("invalid_kind");
  return db.scoped(a,()->db.rows("SELECT r.ref_code,r.ref_kind,r.label_en,r.label_fr,r.category FROM medicuria_content.facility_operations_selections s "+
    "JOIN medicuria_content.national_operations_reference r ON r.ref_code=s.ref_code WHERE s.status='SELECTED' AND r.ref_kind=? ORDER BY r.category NULLS LAST,r.label_en",kind));
 }
}
