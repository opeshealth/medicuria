package org.medicuria.content;

import java.text.Normalizer;
import java.util.*;
import java.util.regex.*;

/**
 * Pure matcher: one hospital stock-list line against the national medicine reference. Scores name (INN in French or
 * its English alias, or brand), strength and dosage form. Only a clear, unique top match is CONFIDENT; anything else is
 * left for a person to resolve. It never decides what is clinically equivalent.
 */
public final class StockMatcher {
 public record Ref(String code,String kind,String innFr,String innEn,String brand,String strength,String form,String amm,boolean expired){}
 public record Line(String name,String strength,String form,String amm){}
 public record Candidate(String code,int score){}
 public record Result(String outcome,List<Candidate> candidates){}

 public static final int CONFIDENT=85, PLAUSIBLE=45, MAX_CANDIDATES=5;
 private record Ix(Ref ref,String inn,String innEn,String brand,Set<String> strengths,String formClass,String text){}
 private final List<Ix> index=new ArrayList<>();
 private final Map<String,List<Ix>> byAmm=new HashMap<>();

 /** Prepares every national line once: names without accents, brand, strengths and form. This keeps the matching of long lists fast. */
 public StockMatcher(Collection<Ref> refs){
  for(Ref r:refs){
   String brandText=r.brand()==null?"":r.brand();
   Matcher bm=BRAND.matcher(brandText);
   String brand=bm.find()?fold(bm.group(1)).replaceAll("\\s*\\d.*$","").strip():"";
   String strengthSrc=r.strength()!=null?r.strength():brandText;
   String formSrc=r.form()!=null?r.form():brandText;
   Ix ix=new Ix(r,fold(r.innFr()),r.innEn()==null?"":fold(r.innEn()),brand,strengths(strengthSrc),formClass(formSrc),
    fold(r.innFr()+" "+(r.innEn()==null?"":r.innEn())+" "+brandText+" "+(r.strength()==null?"":r.strength())+" "+(r.form()==null?"":r.form())));
   index.add(ix);
   if(r.amm()!=null&&!r.amm().isBlank())byAmm.computeIfAbsent(r.amm().strip(),k->new ArrayList<>()).add(ix);
  }
 }

 private static final Pattern BRAND=Pattern.compile("^\\s*\\(([^)]{2,60})\\)");
 private static final Pattern DOSE=Pattern.compile("(\\d+(?:[.,]\\d+)?)\\s*(mg|g|mcg|µg|ug|ml|ui|iu|%|mmol|meq)(?:\\s*/\\s*(\\d+(?:[.,]\\d+)?)?\\s*(ml|g|dose|l))?");

 public static String fold(String s){
  if(s==null)return "";
  String n=Normalizer.normalize(s,Normalizer.Form.NFD).replaceAll("\\p{M}+","").toLowerCase(Locale.ROOT);
  return n.replaceAll("[^a-z0-9%.,/ ]+"," ").replaceAll("\\s+"," ").strip();
 }
 /** Finds the strengths in a text in one common form (1 g becomes 1000 mg), so different spellings compare equal. */
 static Set<String> strengths(String s){
  Set<String> out=new TreeSet<>();
  if(s==null)return out;
  Matcher m=DOSE.matcher(fold(s).replace("µ","u"));
  while(m.find()){
   String v=m.group(1).replace(',','.').replaceAll("\\.0+$","");
   String u=m.group(2).replace("mcg","ug").replace("iu","ui");
   if(u.equals("g")&&m.group(4)==null){ // 1 g == 1000 mg
    try{v=new java.math.BigDecimal(v).multiply(java.math.BigDecimal.valueOf(1000)).stripTrailingZeros().toPlainString();u="mg";}catch(NumberFormatException e){/*keep*/}
   }
   String per=m.group(4)==null?"":"/"+(m.group(3)==null?"":m.group(3).replace(',','.'))+m.group(4);
   out.add(v+u+per);
  }
  return out;
 }
 /** The kind of form (tablet, injection and so on) from French or English words. The order of the list matters: the first hit wins. */
 static String formClass(String s){
  String f=fold(s);
  if(f.isEmpty())return "";
  String[][] map={{"inject","perfusion","inj","ampoule","flacon","vial","iv "},{"suppositoire","suppository","supp"},{"collyre","eye drop","ophtalm","auriculaire","ear drop"},
   {"comprime","tablet","tab","cp","dragee"},{"gelule","capsule","caps","cap"},{"sirop","syrup"},{"suspension","susp"},{"pommade","ointment","onguent"},
   {"creme","cream"},{"gel"},{"aerosol","inhal","spray","nebul"},{"ovule","pessary","vaginal"},{"poudre","powder","sachet","granule"},{"goutte","drop"},{"solution buvable","oral solution","buvable","oral"},{"solution","sol "}};
  String[] names={"INJECTION","SUPPOSITORY","EYE_EAR","TABLET","CAPSULE","SYRUP","SUSPENSION","OINTMENT","CREAM","GEL","INHALATION","VAGINAL","POWDER","DROPS","ORAL_LIQUID","SOLUTION"};
  String padded=" "+f+" ";
  for(int i=0;i<map.length;i++)for(String k:map[i])if(k.length()<=4?padded.contains(" "+k.strip()+" ")||padded.contains(" "+k.strip()+"s "):f.contains(k))return names[i];
  return "";
 }

 /**
  * Finds the national line for one line of the hospital's stock. An authorisation number decides first; otherwise name, strength and form give a score.
  * "CONFIDENT" needs a high score well ahead of the next one; anything else is left to a person.
  */
 public Result match(Line line){
  String amm=line.amm()==null?"":line.amm().strip();
  if(!amm.isEmpty()&&byAmm.containsKey(amm)){
   List<Ix> hits=byAmm.get(amm);
   List<Candidate> c=hits.stream().map(x->new Candidate(x.ref().code(),100)).limit(MAX_CANDIDATES).toList();
   return new Result(hits.size()==1?"CONFIDENT":"AMBIGUOUS",c);
  }
  String name=synonyms(fold(line.name()));
  if(name.length()<3)return new Result("NONE",List.of());
  Set<String> ls=strengths(line.name()+" "+(line.strength()==null?"":line.strength()));
  String lf=formClass(line.form()==null||line.form().isBlank()?line.name():line.form());
  String nameOnly=name.replaceAll("\\d.*$","").strip();
  if(nameOnly.length()<3)nameOnly=name;
  List<Candidate> scored=new ArrayList<>();
  for(Ix x:index){
   int s=0;String[] w=nameOnly.split(" ");
   for(int k=w.length;k>=1&&s==0;k--)s=nameScore(String.join(" ",Arrays.copyOf(w,k)),x);
   if(s==0)continue;
   if(!ls.isEmpty()&&!x.strengths().isEmpty())s+=x.strengths().containsAll(ls)?30:-35;
   if(!lf.isEmpty()&&!x.formClass().isEmpty())s+=lf.equals(x.formClass())?20:-20;
   if("LNME".equals(x.ref().kind()))s+=10;     // a generic line is first a national essential-list line
   if(x.ref().expired())s-=10;                  // a lapsed authorisation is never preferred
   if(s>=PLAUSIBLE)scored.add(new Candidate(x.ref().code(),s));
  }
  scored.sort(Comparator.comparingInt(Candidate::score).reversed().thenComparing(Candidate::code));
  if(scored.isEmpty())return new Result("NONE",List.of());
  List<Candidate> top=scored.subList(0,Math.min(MAX_CANDIDATES,scored.size()));
  boolean unique=scored.size()==1||scored.get(1).score()<=scored.get(0).score()-8;
  List<Candidate> shown=top.stream().map(c->new Candidate(c.code(),Math.min(c.score(),100))).toList();
  return new Result(scored.get(0).score()>=CONFIDENT&&unique?"CONFIDENT":"AMBIGUOUS",shown);
 }
 /** How well a name fits: an exact name first, then the brand, then the start of the name, then a part of it. */
 private static int nameScore(String n,Ix x){
  if(n.equals(x.inn())||(!x.innEn().isEmpty()&&n.equals(x.innEn())))return 55;
  if(!x.brand().isEmpty()&&x.brand().length()>=3&&(n.equals(x.brand())||n.startsWith(x.brand()+" ")))return 50;
  if(n.length()>=4&&(x.inn().startsWith(n+" ")||(!x.innEn().isEmpty()&&x.innEn().startsWith(n+" "))))return 35;
  if(n.length()>=5&&(x.inn().contains(n)||x.innEn().contains(n)))return 25;
  String sn=stem(n),si=stem(x.inn());
  if(sn.length()>=4&&sn.equals(si))return 50;           // rosuvastatin / rosuvastatine, acide X / X acid
  if(sn.length()>=5&&si.startsWith(sn+" "))return 30;
  return 0;
 }
 /** Common names used on hospital lists, rewritten to the national (LNME/AMM) wording. Whole words on folded text only. */
 private static final String[][] SYNONYMS={
  {"co trimoxazole","sulfamethoxazole trimetoprime"},{"cotrimoxazole","sulfamethoxazole trimetoprime"},{"cotrimoxazol","sulfamethoxazole trimetoprime"},
  {"oral rehydration salts","sel de rehydratation orale"},{"oral rehydration salt","sel de rehydratation orale"},{"sels de rehydratation orale","sel de rehydratation orale"},
  {"ors","sel de rehydratation orale"},{"sro","sel de rehydratation orale"},
  {"acetaminophene","paracetamol"},{"acetaminophen","paracetamol"},
  {"aspirine","acide acetylsalicylique"},{"aspirin","acide acetylsalicylique"},
  {"co amoxiclav","amoxicilline acide clavulanique"},{"amoxicillin clavulanate","amoxicilline acide clavulanique"},
  {"albuterol","salbutamol"},{"frusemide","furosemide"},{"lignocaine","lidocaine"},
  {"ferrous sulfate","sels ferreux"},{"ferrous sulphate","sels ferreux"},{"sulfate ferreux","sels ferreux"},
  {"fer acide folique","sels ferreux acide folique"},{"iron folic acid","sels ferreux acide folique"}};
 static String synonyms(String folded){
  String p=" "+folded+" ";
  for(String[] s:SYNONYMS)p=p.replace(" "+s[0]+" "," "+s[1]+" ");
  return p.strip();
 }
 /** French/English spelling bridge: drop "acide/acid", trailing e, sort words. */
 static String stem(String s){
  List<String> w=new ArrayList<>();
  for(String t:s.split(" ")){if(t.equals("acide")||t.equals("acid")||t.isEmpty())continue;w.add(t.replaceAll("e$","").replace("ph","f").replace("th","t").replace("y","i"));}
  Collections.sort(w);return String.join(" ",w);
 }
}
