// Phone numbers of the staff forms (owner, 28 December 2026): one field shows the country dialling code before the number. The code comes from the
// hospital setting m29.phone.countryCode (237, Cameroon, until the hospital saves another). A new number is kept as "+237 677112233": the code, a
// space, the national number. A number saved before, without a code, is shown as a national number and is rewritten only when somebody edits it.
// Pure functions: no page, no hospital value besides the code handed in.

/** The code used until the hospital profile is read (the shipped default of the setting). */
export const DEFAULT_DIALLING_CODE="237";
/** National numbering plans we know: length of the national number and its allowed first digits. ITU-T E.164 facts of a country, not hospital choices.
 * Cameroon (237): nine digits, 6 for a mobile and 2 for a fixed line. A code that is not here gets no national check. */
export const NATIONAL_PLANS={"237":{length:9,first:"62"}};
/** ITU-T E.164: at most 15 digits with the country code; fewer than 6 is not a subscriber number anywhere. */
export const INTERNATIONAL_MIN=6;
export const INTERNATIONAL_MAX=15;

const SEPARATOR=/[/,;]/;
const isCode=c=>/^[1-9]\d{0,2}$/.test(String(c??""));
/** The code to use: the hospital's when it is one to three digits, else the shipped default. */
export function diallingCode(code){return isCode(code)?String(code):DEFAULT_DIALLING_CODE;}
const parts=text=>String(text??"").split(SEPARATOR).map(x=>x.trim()).filter(Boolean);
/** "+…" or "00…": a number written with its country code. Gives what follows the mark, or null. */
function international(one){
 const m=/^(?:\+|00)\s*(.*)$/.exec(one);
 return m?m[1]:null;
}
/** What follows `code` at the start of `rest` (spaces, dots and dashes between its digits allowed), or null when `rest` starts with another code. */
function afterCode(rest,code){
 let i=0,n=0;
 while(i<rest.length&&n<code.length){
  const ch=rest[i];
  if(/\d/.test(ch)){if(ch!==code[n])return null;n++;}
  else if(!/[\s().-]/.test(ch))return null;
  i++;
 }
 return n===code.length?rest.slice(i).replace(/^[\s().-]+/,""):null;
}

/**
 * A saved value as the field shows it. `other:false`: the hospital's code stands before the box and `national` is what the box holds.
 * `other:true`: the number belongs to another country and the box holds the whole value as it was saved.
 * A value without "+" is a national number (saved before the code existed). Several numbers (/ , ;) stay together.
 */
export function splitPhone(stored,code){
 const c=diallingCode(code),text=String(stored??"").trim();
 if(!text)return {other:false,national:""};
 const out=[];
 for(const one of parts(text)){
  const rest=international(one);
  if(rest===null){out.push(one);continue;}
  const own=afterCode(rest,c);
  if(own===null)return {other:true,national:text};
  out.push(own);
 }
 return {other:false,national:out.join(" / ")};
}

const bare=one=>one.replace(/[\s().-]+/g,"");
/**
 * What is saved for what the box holds. With the hospital's code: "+237 677112233" (several numbers: each with the code, " / " between them).
 * A number typed with its own "+" or "00" keeps that code. Under Other the value is kept as typed, with "+" for "00", and "+" added to one lone number.
 * Letters and other signs are left in place, so that the form's own check still refuses them.
 */
export function joinPhone(other,typed,code){
 const c=diallingCode(code),text=String(typed??"").trim();
 if(!text)return "";
 const list=parts(text);
 if(other){
  if(list.length!==1)return text;
  const rest=international(list[0]);
  return rest!==null?"+"+rest:/^\d/.test(list[0])?"+"+list[0]:list[0];
 }
 return list.map(one=>{
  const rest=international(one);
  if(rest===null)return "+"+c+" "+bare(one);
  const own=afterCode(rest,c);
  return own===null?"+"+rest:"+"+c+" "+bare(own);
 }).join(" / ");
}

/**
 * What typing or pasting into the box means while the hospital's code stands before it. A full number of the hospital's country ("+237 677…",
 * "00237677…") loses its code; a full number of another country moves the field to Other. While only the start of a code is typed ("+2"), nothing is decided.
 */
export function typedPhone(typed,code){
 const c=diallingCode(code),text=String(typed??"");
 const list=parts(text);
 if(list.length!==1)return {other:false,national:text};
 const rest=international(list[0]);
 if(rest===null)return {other:false,national:text};
 const own=afterCode(rest,c);
 if(own!==null)return {other:false,national:own};
 const digits=rest.replace(/\D/g,"");
 if(c.startsWith(digits))return {other:false,national:text}; // "+", "+2", "+23": still being typed
 return {other:true,national:"+"+rest};
}

/**
 * A gentle remark for the person typing, never a refusal: "" when nothing is wrong or the box is empty; "national" when a number of the hospital's
 * country has not the length or the first digit of that country's plan; "international" when a number of another country has not 6 to 15 digits.
 */
export function phoneRemark(other,typed,code){
 const c=diallingCode(code),list=parts(typed);
 if(!list.length)return "";
 if(other){
  for(const one of list){const n=one.replace(/\D/g,"").replace(/^00/,"").length;if(n<INTERNATIONAL_MIN||n>INTERNATIONAL_MAX)return "international";}
  return "";
 }
 const plan=NATIONAL_PLANS[c];
 for(const one of list){
  const rest=international(one),own=rest===null?one:afterCode(rest,c);
  if(own===null){const n=rest.replace(/\D/g,"").length;if(n<INTERNATIONAL_MIN||n>INTERNATIONAL_MAX)return "international";continue;}
  const digits=own.replace(/\D/g,"");
  if(plan){if(digits.length!==plan.length||!plan.first.includes(digits[0]))return "national";}
  else if(digits.length+c.length<INTERNATIONAL_MIN||digits.length+c.length>INTERNATIONAL_MAX)return "international";
 }
 return "";
}
