/**
 * The universal letterhead and footer of every printed document (owner's drawing 0-letterhead.html, approved 13 December 2026).
 * Each document keeps its own content: only the hospital header, the rule, the title box, the patient table, the signature boxes, the footer
 * and the contact band are shared. There is no national header.
 *
 * Every hospital value comes from the administration settings (M29 hospital profile, M31 print branding); nothing about a hospital is
 * typed here. The tax number (NIU) and the authorisation number come from the facility profile (taxNumber, authorisationNumber). The confidentiality line (confidentialityLine) and the faint seal behind the sheet (sealWatermark, off by default)
 * are facility profile settings too. The copy number and the verification QR come from a recorded print release (M31 print-releases, V960); without one
 * their drawn slots keep their size and show "Not connected" (the copy number on screen only, never on paper); no value is ever invented. Page numbers come from the browser at print time (CSS page counter).
 *
 * The parts are built once as a small node tree, so the same markup is rendered by React (Letterhead.tsx) and as an HTML string for the
 * documents printed from a frame (blood bank slips, consultation print). Pure and dependency-free, so it is unit-tested without a browser.
 */
import qrcode from "qrcode-generator";
import {BRAND,sealSvg,uploadedSealUrl} from "../../lib/brand/marks.mjs";

export type PrintLang="en"|"fr";
/** The four drawn page sizes. */
export const PAPERS=["a4","a4-landscape","a5","receipt-80mm"] as const;
export type Paper=(typeof PAPERS)[number];

export const LETTERHEAD_TEXT={
 en:{noName:"Hospital name not set in the hospital settings",taxNumber:"NIU",licenceNumber:"Licence",address:"Address",phone:"Telephone",email:"Email",hours:"Opening hours",number:"No.",date:"Date",
  scan:"Scan to verify",confidential:"Confidential: protected medical information.",page:"Page",notConnected:"Not available yet",verificationCode:"verification code",copyNumber:"copy number",
  prepared:"Prepared by",stamp:"Signature and stamp",nameSignDate:"Name, signature, date",printedBy:"Printed by",printed:"Printed",patient:"Patient"},
 fr:{taxNumber:"NIU",licenceNumber:"Autorisation",noName:"Nom de l’hôpital non renseigné dans les paramètres",address:"Adresse",phone:"Téléphone",email:"E-mail",hours:"Heures d’ouverture",number:"N°",date:"Date",
  scan:"Scannez pour vérifier",confidential:"Confidentiel : informations médicales protégées.",page:"Page",notConnected:"Pas encore disponible",verificationCode:"code de vérification",copyNumber:"numéro d’exemplaire",
  prepared:"Établi par",stamp:"Signature et cachet",nameSignDate:"Nom, signature, date",printedBy:"Imprimé par",printed:"Imprimé le",patient:"Patient"},
} as const;

/** What the letterhead prints, read from the settings only. null means "not set": the slot stays, the value is never guessed. */
export type LetterheadModel={
 name:string|null;altName:string|null;emblem:string;seal:string;address:string|null;phone:string|null;email:string|null;footer:string|null;
 /** Opening hours line of the drawing (clock icon): M29 profile value openingHours; null when not set. */
 hours:string|null;
 /** Tax number (NIU) and authorisation number (the drawing's "Licence" / "Autorisation"): the facility profile settings; null when not set. */
 taxNumber:string|null;licenceNumber:string|null;
 /** Confidentiality line of the footer: M29 profile value confidentialityLine; null when not set, and then the footer prints the drawn standard line. */
 confidentiality:string|null;
 /** Faint seal behind the sheet: M29 profile value sealWatermark; true (seal shown) by default; hidden only when explicitly false. */
 sealWatermark:boolean;
 /** Drawn slots with no service yet (verification code, print count). Always null: shown as "Not connected". */
 verificationCode:null;copyNumber:null;
};
type Values=Record<string,unknown>;
const obj=(v:unknown)=>(v&&typeof v==="object"&&!Array.isArray(v)?v:{}) as Values;
const str=(v:unknown)=>typeof v==="string"&&v.trim()?v.trim():null;
const svgUri=(svg:string)=>"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);

/**
 * Builds the letterhead of one print from the M29 hospital profile of the signed-in facility and the M31 print branding.
 * Name: the name in the print language (M31 French name for French), with the other language's name under it when it differs.
 * Emblem: the hospital's own logo (PNG or JPEG) when one is saved, else its seal. Watermark: the hospital's uploaded seal, else the
 * Medicuria document seal drawn with the hospital name and city.
 */
export function letterheadModel(profile:{values?:Values}|null|undefined,branding:Values|null|undefined,lang:PrintLang):LetterheadModel{
 const v=obj(profile?.values),b=obj(branding);
 const local=str(v.hospitalName)??str(b.nameEn),french=str(b.nameFr);
 const name=lang==="fr"?french??local:local??french;
 const other=lang==="fr"?local:french;
 const altName=other&&other!==name?other:null;
 const type=str(v.logoMediaType),data=str(v.logoBase64);
 const logo=(type==="image/png"||type==="image/jpeg")&&data&&/^[A-Za-z0-9+/]+=*$/.test(data)?"data:"+type+";base64,"+data:null;
 const seal=uploadedSealUrl(v.sealMediaType,v.sealBase64)??svgUri(sealSvg({hospitalName:local??"",city:str(v.city)??"",color:BRAND.blue,id:"letterhead-seal"}));
 const phone=str(v.phone),email=str(v.email);
 return {name,altName,emblem:logo??seal,seal,address:str(v.address)??str(b.address),phone:phone??(email?null:str(b.contact)),email,
  hours:str(v.openingHours),footer:str(lang==="fr"?b.footerFr:b.footerEn),taxNumber:str(v.taxNumber),licenceNumber:str(v.authorisationNumber),confidentiality:str(v.confidentialityLine),sealWatermark:v.sealWatermark!==false,verificationCode:null,copyNumber:null};
}

/** A node of the shared markup: [tag, attributes, ...children]. Attribute "class" becomes className in React. */
export type LhElement=[string,Record<string,string>,...LhNode[]];
export type LhNode=string|null|LhElement;
const el=(tag:string,attrs:Record<string,string>,...children:LhNode[]):LhElement=>[tag,attrs,...children];
const root=(part:string,paper:Paper)=>"mc-lh mc-lh-"+paper+" mc-lh-"+part;
/** The drawn contact icons (pin, telephone, envelope), outline only; the words beside them are read, the icons are skipped. */
const ICONS:Record<"pin"|"tel"|"mail"|"time",LhNode[]>={
 pin:[el("path",{d:"M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"}),el("circle",{cx:"12",cy:"10",r:"2.5"})],
 tel:[el("path",{d:"M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"})],
 time:[el("circle",{cx:"12",cy:"12",r:"9"}),el("path",{d:"M12 7v5l3 2"})],
 mail:[el("rect",{x:"3",y:"5",width:"18",height:"14",rx:"2"}),el("path",{d:"m3 7 9 6 9-6"})],
};
const icon=(n:keyof typeof ICONS)=>el("svg",{viewBox:"0 0 24 24","aria-hidden":"true",focusable:"false"},...ICONS[n]);
const contact=(n:keyof typeof ICONS,label:string,value:string|null)=>value?el("span",{},icon(n),el("span",{},el("span",{class:"mc-lh-sr"},label+": "),value)):null;

/** Pale seal behind the page. Decorative. Hidden only when the hospital set sealWatermark to false. */
export function watermarkNode(m:LetterheadModel):LhElement{
 if(!m.sealWatermark)return el("div",{class:"mc-lh mc-lh-wm","aria-hidden":"true","data-seal-watermark":"off"});
 return el("div",{class:"mc-lh mc-lh-wm","aria-hidden":"true"},el("img",{src:m.seal,alt:""}));
}
const idsNode=(m:LetterheadModel,t:{taxNumber:string;licenceNumber:string}):LhElement=>{
 const ids=[m.taxNumber?t.taxNumber+" : "+m.taxNumber:null,m.licenceNumber?t.licenceNumber+" : "+m.licenceNumber:null].filter(Boolean).join(" · ");
 return ids?el("p",{class:"mc-lh-ids","data-tax-number":m.taxNumber??"","data-licence-number":m.licenceNumber??""},ids):el("p",{class:"mc-lh-ids","data-awaiting-setting":"tax-number licence-number"});
};
/** Hospital header and the double rule under it. */
export function headNode(m:LetterheadModel,paper:Paper,lang:PrintLang):LhElement{
 const t=LETTERHEAD_TEXT[lang];
 return el("div",{class:root("top",paper)},
  el("header",{class:"mc-lh-head","data-letterhead":"universal"},
   el("img",{class:"mc-lh-emblem",src:m.emblem,alt:""}),
   el("div",{class:"mc-lh-nm"},
    m.name?el("p",{class:"mc-lh-name"},m.name):el("p",{class:"mc-lh-name mc-lh-unset"},"["+t.noName+"]"),
    m.altName?el("p",{class:"mc-lh-alt"},m.altName):null,
    // Tax number (NIU) and authorisation number, as drawn ("NIU : x · Licence : y"). With neither set the slot keeps its height and stays empty.
    idsNode(m,t)),
   el("address",{class:"mc-lh-ct"},contact("pin",t.address,m.address),contact("tel",t.phone,m.phone),contact("mail",t.email,m.email),contact("time",t.hours,m.hours))),
  el("div",{class:"mc-lh-rule","aria-hidden":"true"}));
}
/** The outlined title box: the document's own title, with its number and date when the document has them. */
export type TitleMeta={number?:string|null;date?:string|null;id?:string;level?:"h1"|"h2"|"h3"};
export function titleNode(title:string,paper:Paper,lang:PrintLang,meta:TitleMeta={}):LhElement{
 const t=LETTERHEAD_TEXT[lang];
 const rows:[string,string|null|undefined][]=[[t.number,meta.number],[t.date,meta.date]];
 const shown=rows.filter(([,v])=>v);
 return el("div",{class:root("title",paper)},el(meta.level??"h1",{class:"mc-lh-title-text",...(meta.id?{id:meta.id}:{})},title),
  shown.length?el("dl",{},...shown.map(([k,v])=>el("div",{},el("dt",{},k),el("dd",{},String(v))))):null);
}
/** The two-column patient table. Rows come from the document itself. */
export function patientNode(rows:[string,string][],paper:Paper,lang:PrintLang):LhElement{
 return el("div",{class:root("who",paper),role:"group","aria-label":LETTERHEAD_TEXT[lang].patient},...rows.map(([k,v])=>el("div",{},el("span",{},k),el("b",{},v))));
}
/** The two signature and stamp boxes. Not printed on an 80 mm receipt (as drawn). */
export function signsNode(paper:Paper,lang:PrintLang):LhElement{
 const t=LETTERHEAD_TEXT[lang];
 return el("div",{class:root("signs",paper)},el("div",{},el("b",{},t.prepared),el("span",{},t.nameSignDate)),el("div",{},el("b",{},t.stamp),el("span",{},t.nameSignDate)));
}
/** The QR picture (GIF data address) of a verification address; null when it cannot be drawn. */
export function qrDataUrl(text:string):string|null{
 try{const q=qrcode(0,"M");q.addData(text);q.make();return q.createDataURL(2,0);}catch{return null;}
}
/** The words of the footer drawn on the reception sheets (4-reception.html): "Verification code : …" and "Printed by <name>, <when> · Copy n",
 * already in the sheet's language or languages. */
export type DeskFootWords={code:string;printedBy:string;copy:string;scan:string;confidential:string};
/**
 * The reception sheets' footer: the verification code as text, who printed, when, and the copy number in one line; the QR on every paper except
 * the 80 mm ticket, as drawn. The hospital's own footer text, confidentiality line and contact band stay. The code exists only once the print is
 * recorded: until then the sheet shows a dash and an empty QR frame (print-release.ts stampFooter fills both in the paper that is printed).
 */
export function deskFootNode(m:LetterheadModel,paper:Paper,w:DeskFootWords,o:{printedAt:string;printedBy?:string|null;copyNumber?:number|null;pages?:number|null}):LhElement{
 const band=[m.name,m.address].filter(Boolean).join(" · ");
 return el("div",{class:root("bottom",paper)},
  el("footer",{class:"mc-lh-foot","data-letterfoot":"universal"},
   paper==="receipt-80mm"?null:el("div",{class:"mc-lh-qr","data-scan":w.scan,"data-awaiting-setting":"verification-code"},el("span",{class:"mc-lh-qr-box"})),
   el("div",{class:"mc-lh-m"},
    paper==="receipt-80mm"?null:el("b",{class:"mc-lh-cap"},w.scan),
    m.footer?el("p",{class:"mc-lh-line mc-lh-pre"},m.footer):null,
    el("p",{class:"mc-lh-line mc-lh-conf","data-confidentiality-line":""},m.confidentiality??w.confidential),
    el("p",{class:"mc-lh-line"},w.code+" : ",el("span",{"data-release-code":""},"—")),
    el("p",{class:"mc-lh-line"},w.printedBy+" "+(o.printedBy||"—")+", "+o.printedAt+" · "+w.copy+" ",
     el("span",{"data-release-copy":""},typeof o.copyNumber==="number"?String(o.copyNumber):"—"))),
   // The page number on the paper itself is the browser's (@page below); the preview shows how many pages the sheet fills.
   paper==="receipt-80mm"?null:el("div",{class:"mc-lh-pg"},el("b",{class:"mc-lh-screen mc-lh-pgno"},"Page 1 / "+(o.pages??1)),el("span",{},"Medicuria"))),
  band||m.phone?el("div",{class:"mc-lh-band"},el("span",{},band),el("span",{},m.phone??"")):null);
}
/** Footer and contact band. printedAt and printedBy are given by the document when it knows them. */
/** copyNumber: the copy number the M31 print release recorded (POST M31/documents/{id}/print-releases); checkCode: the identifier of the
 * evidence issued for the record (GET {module}/items/{id}/evidence-requests, state ISSUED). Absent: the slot says "Not connected" on screen. */
export function footNode(m:LetterheadModel,paper:Paper,lang:PrintLang,o:{printedAt?:string|null;printedBy?:string|null;copyNumber?:number|null;checkCode?:string|null;verifyUrl?:string|null;
 /** A paper without any patient that leaves the hospital (an order to a supplier): no line about medical information, and no note about a code or a
  *  copy number it does not have. */
 business?:boolean}={}):LhElement{
 const t=LETTERHEAD_TEXT[lang],coded=!!o.verifyUrl||!!o.checkCode;
 const printed=[o.printedBy?t.printedBy+" "+o.printedBy:null,o.printedAt?(o.printedBy?o.printedAt:t.printed+" "+o.printedAt):null].filter(Boolean).join(" · ");
 const band=[m.name,m.address].filter(Boolean).join(" · ");
 return el("div",{class:root("bottom",paper)},
  el("footer",{class:"mc-lh-foot","data-letterfoot":"universal"},
   // Verification code: the drawn code with "Scan to verify" beside it. Without a recorded print the box says so on screen and is left off the paper.
   // A recorded print release (POST M31/print-releases) gives the public verification address: the QR carries it.
   o.verifyUrl&&qrDataUrl(o.verifyUrl)?el("div",{class:"mc-lh-qr","data-verification-code":o.checkCode??""},
    el("img",{class:"mc-lh-qr-img",src:qrDataUrl(o.verifyUrl)!,alt:t.scan,width:"58",height:"58"}))
   :o.checkCode?el("div",{class:"mc-lh-qr","data-verification-code":o.checkCode},
    el("span",{class:"mc-lh-qr-box"},o.checkCode))
   :o.business?null:el("div",{class:"mc-lh-qr","data-awaiting-setting":"verification-code","data-not-connected":"verification-code"},
    el("span",{class:"mc-lh-qr-box"},t.notConnected+": "+t.verificationCode)),
   el("div",{class:"mc-lh-m"},
    // A code the reader types is named as a code; a QR (or its waiting box) says to scan.
    o.business&&!coded?null:el("b",{class:"mc-lh-cap"},o.checkCode&&!(o.verifyUrl&&qrDataUrl(o.verifyUrl))?t.verificationCode:t.scan),
    m.footer?el("p",{class:"mc-lh-line mc-lh-pre"},m.footer):null,
    o.business?null:el("p",{class:"mc-lh-line mc-lh-conf","data-confidentiality-line":""},m.confidentiality??t.confidential),
    printed?el("p",{class:"mc-lh-line"},printed):null),
   el("div",{class:"mc-lh-pg"},typeof o.copyNumber==="number"?el("b",{class:"mc-lh-pages","data-copy-number":String(o.copyNumber)},t.copyNumber+" "+o.copyNumber)
    :o.business?null:el("b",{class:"mc-lh-pages","data-awaiting-setting":"copy-number"},el("span",{class:"mc-lh-screen","data-not-connected":"copy-number"},t.notConnected+": "+t.copyNumber)),el("span",{},"Medicuria"))),
  band||m.phone?el("div",{class:"mc-lh-band"},el("span",{},band),el("span",{},m.phone??"")):null);
}

const esc=(v:string)=>v.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]!);
const VOID=new Set(["img"]);
/** The node tree as HTML. Every text and attribute value is escaped. */
export function renderHtml(n:LhNode):string{
 if(!n)return "";
 if(typeof n==="string")return esc(n);
 const [tag,attrs,...kids]=n;
 const a=Object.entries(attrs).map(([k,v])=>" "+k+"=\""+esc(v)+"\"").join("");
 return VOID.has(tag)?"<"+tag+a+">":"<"+tag+a+">"+kids.map(renderHtml).join("")+"</"+tag+">";
}

/**
 * The drawing's styles, classes renamed mc-lh-*. Colours are the shared tokens of apps/web/app/globals.css (--navy, --border, --paper and
 * the drawn --print-ink and --print-muted); the value after each comma is that same token's value, for print frames that do not load
 * globals.css. Element rules of a host print frame (header, footer, dl) are reset on the letterhead classes. Sizes: A4 and A4 landscape as drawn; A5 and the 80 mm receipt use the drawing's own smaller scale. Nothing is under 11px.
 */
export const LETTERHEAD_CSS=[
 ".mc-lh{--lh-f0:21px;--lh-f1:23px;--lh-f2:13px;--lh-f3:12px;--lh-f4:11px;font-family:var(--font-ui,Inter,sans-serif);color:var(--print-ink,#17202A);font-size:var(--lh-f3);line-height:1.5;font-variant-numeric:tabular-nums;box-sizing:border-box}",
 ".mc-lh *{box-sizing:border-box}",
 ".mc-lh-a5{--lh-f0:19px;--lh-f1:21px;--lh-f2:12px;--lh-f3:12px;--lh-f4:11px}",
 ".mc-lh-receipt-80mm{--lh-f0:15px;--lh-f1:18px;--lh-f2:12px;--lh-f3:12px;--lh-f4:11px}",
 ".mc-lh-paper{position:relative;isolation:isolate}",
 ".mc-lh-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}",
 ".mc-lh-wm{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;opacity:.06;z-index:-1;pointer-events:none;-webkit-print-color-adjust:exact;print-color-adjust:exact}.mc-lh-wm img{width:62%;max-width:520px;height:auto}",
 ".mc-lh-head{display:flex;gap:18px;align-items:center;padding:0 0 12px;margin:0;border:0}.mc-lh-emblem{width:92px;height:92px;flex:none;object-fit:contain}",
 ".mc-lh-nm{display:block;flex:1;min-width:0}.mc-lh-name{margin:0;font-size:var(--lh-f1);line-height:1.3;font-weight:700;color:var(--navy,#073656);text-transform:uppercase}",
 ".mc-lh-name.mc-lh-unset{text-transform:none;font-style:italic}.mc-lh-alt{margin:0 0 4px;font-size:var(--lh-f2);font-weight:600;color:var(--navy,#073656)}",
 ".mc-lh-ids{margin:4px 0 0;font-size:var(--lh-f4);color:var(--print-muted,#52606D);min-height:1.5em}",
 ".mc-lh-ct{font-style:normal;font-size:var(--lh-f4);color:var(--print-ink,#17202A);display:flex;flex-direction:column;gap:3px;align-items:flex-end;text-align:right}",
 ".mc-lh-ct span{display:flex;gap:6px;align-items:center;flex-direction:row-reverse}.mc-lh-ct span span{display:inline}",
 ".mc-lh-ct svg{width:13px;height:13px;flex:none;fill:none;stroke:var(--navy,#073656);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}",
 ".mc-lh-rule{height:3px;background:var(--navy,#073656);position:relative;margin-bottom:5px;-webkit-print-color-adjust:exact;print-color-adjust:exact}",
 ".mc-lh-rule::after{content:\"\";position:absolute;left:0;right:0;top:4px;height:1px;background:var(--navy,#073656)}",
 ".mc-lh-title{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:14px 0 10px;color:var(--navy,#073656);border:1px solid var(--navy,#073656);padding:8px 14px}",
 ".mc-lh-title-text{margin:0!important;font-size:var(--lh-f0)!important;line-height:1.28!important;letter-spacing:.02em;font-weight:700!important;color:var(--navy,#073656)!important}",
 ".mc-lh-title dl{display:block;margin:0;font-size:var(--lh-f4);color:var(--print-ink,#17202A)}.mc-lh-title dl div{display:flex;gap:8px;justify-content:flex-end}",
 ".mc-lh-title dt{color:var(--print-muted,#52606D)}.mc-lh-title dd{margin:0;font-weight:600;min-width:100px;text-align:right}",
 ".mc-lh-who{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--border,#D9E0E7)}",
 ".mc-lh-who div{display:grid;grid-template-columns:40% 1fr;gap:8px;padding:5px 12px;border-bottom:1px solid var(--border,#D9E0E7)}",
 ".mc-lh-who div:nth-child(odd){border-right:1px solid var(--border,#D9E0E7)}.mc-lh-who div:nth-last-child(-n+2){border-bottom:0}",
 ".mc-lh-who span{color:var(--print-muted,#52606D)}.mc-lh-who b{font-weight:600;text-align:left}",
 ".mc-lh-signs{display:flex;gap:20px;margin:18px 0}",
 ".mc-lh-signs div{flex:1;border:1px solid var(--border,#D9E0E7);text-align:left;padding:8px 12px;height:92px;display:flex;flex-direction:column;justify-content:space-between;font-size:var(--lh-f4)}",
 ".mc-lh-signs b{color:var(--navy,#073656);font-weight:600;font-size:var(--lh-f4)}.mc-lh-signs span{color:var(--print-muted,#52606D);border-top:1px solid var(--border,#D9E0E7);padding-top:4px}",
 ".mc-lh-bottom{margin-top:18px;break-inside:avoid}",
 ".mc-lh-foot{border:0;border-top:1px solid var(--navy,#073656);margin:0;padding:9px 0 0;display:flex;justify-content:flex-start;gap:12px;align-items:center;font-size:var(--lh-f4);color:var(--print-muted,#52606D)}",
 ".mc-lh-qr{width:58px;flex:none;display:flex;flex-direction:column;align-items:center;gap:2px;text-align:center}.mc-lh-qr-box{width:58px;height:58px;border:1px dashed var(--border,#D9E0E7);display:flex;align-items:center;justify-content:center;font-size:11px;line-height:1.2;color:var(--print-muted,#52606D);padding:2px;overflow-wrap:anywhere}.mc-lh-cap{display:block}.mc-lh-qr-img{width:58px;height:58px;image-rendering:pixelated}",
 ".mc-lh-screen{font-size:11px;font-weight:400;color:var(--print-muted,#52606D)}",
 ".mc-lh-m{flex:1;min-width:0}.mc-lh-line{margin:0;min-height:1.5em}.mc-lh-pre{white-space:pre-wrap}",
 ".mc-lh-foot b{color:var(--navy,#073656);font-weight:600}.mc-lh-pg{text-align:right;white-space:nowrap;display:flex;flex-direction:column}.mc-lh-pg b{font-size:var(--lh-f3);min-height:1.5em}",
 ".mc-lh-band{display:flex;justify-content:space-between;gap:12px;background:var(--navy,#073656);color:var(--paper,#FFFFFF);font-size:var(--lh-f4);padding:5px 12px;margin-top:9px;-webkit-print-color-adjust:exact;print-color-adjust:exact}",
 ".mc-lh-receipt-80mm .mc-lh-head{flex-direction:column;text-align:center;gap:6px}.mc-lh-receipt-80mm .mc-lh-emblem{width:56px;height:56px}",
 ".mc-lh-receipt-80mm .mc-lh-ct{align-items:center;text-align:center}.mc-lh-receipt-80mm .mc-lh-ct span{flex-direction:row}",
 ".mc-lh-receipt-80mm.mc-lh-title{flex-direction:column;text-align:center;gap:2px}.mc-lh-receipt-80mm.mc-lh-title dl div{justify-content:center}",
 ".mc-lh-receipt-80mm.mc-lh-who{grid-template-columns:1fr}.mc-lh-receipt-80mm.mc-lh-who div{border-right:0;border-bottom:1px solid var(--border,#D9E0E7)}.mc-lh-receipt-80mm.mc-lh-who div:last-child{border-bottom:0}",
 ".mc-lh-receipt-80mm.mc-lh-signs{display:none}",
 ".mc-lh-receipt-80mm .mc-lh-foot{flex-direction:column;text-align:center}.mc-lh-receipt-80mm .mc-lh-pg{text-align:center}",
 ".mc-lh-receipt-80mm .mc-lh-band{flex-direction:column;align-items:center;gap:0}",
 "@media print{.mc-lh-wm{position:fixed}.mc-lh-screen{display:none}}",
 // A print the service could not record carries no code: the waiting box stays on the screen and is left off the paper.
 "@media print{.mc-lh-qr[data-not-connected]{display:none}}",
 // On the screen (never in print): a sheet shown on a page is an A4, landscape, A5 or 80 mm page on white with its margins, not a wide card (its
 // light colours in the dark theme are in globals.css); and the code the print fills in is an empty code box, not a sentence squeezed into it (its words stay for screen readers).
 "@media screen{.mc-lh-paper .mc-lh-qr[data-not-connected] .mc-lh-qr-box{font-size:0}.mc-lh-paper .mc-lh-qr[data-not-connected] .mc-lh-qr-box::after{content:\"QR\";font-size:13px;font-weight:600;color:var(--navy,#073656)}",
 "article.mc-lh-paper:has(>.mc-lh-top):not(.pl-paper){box-sizing:border-box;width:100%;max-width:794px;min-height:1123px;margin-inline:auto;padding:40px 48px;background:var(--paper,#FFFFFF);color:var(--print-ink,#17202A);border:1px solid var(--border-strong,#CBD2D5);border-radius:0}",
 "article.mc-lh-paper:has(>.mc-lh-a4-landscape){max-width:1123px;min-height:794px}article.mc-lh-paper:has(>.mc-lh-a5){max-width:559px;min-height:794px;padding:28px 30px}article.mc-lh-paper:has(>.mc-lh-receipt-80mm){max-width:302px;min-height:0;padding:14px}}",
 "@media screen and (max-width:600px){article.mc-lh-paper:has(>.mc-lh-top):not(.paper-sheet,.pl-paper){min-height:0;padding:16px}article.mc-lh-paper:not(.paper-sheet,.pl-paper)>.mc-lh :is(.mc-lh-head,.mc-lh-foot){flex-wrap:wrap}article.mc-lh-paper:not(.paper-sheet,.pl-paper)>.mc-lh .mc-lh-ct{align-items:flex-start;text-align:left}article.mc-lh-paper:not(.paper-sheet,.pl-paper)>.mc-lh .mc-lh-ct span{flex-direction:row}article.mc-lh-paper:not(.paper-sheet,.pl-paper)>.mc-lh-title{flex-wrap:wrap}}",
 // Page numbers: the browser numbers each printed page ("Page" is the same word in French). The rule exists only while a document with the
 // letterhead is on the screen, because these styles travel with the letterhead; the document keeps its own page size and margins.
 "@page{@bottom-right{content:\"Page \" counter(page) \" / \" counter(pages);font-family:Inter,sans-serif;font-size:12px;font-weight:600;color:var(--navy,#073656)}}",
].join("\n");

/** Map from the paper names other print code already uses to the four drawn sizes. Anything else prints as A4. */
export function paperOf(media:string|null|undefined):Paper{
 const m=String(media??"").toLowerCase();
 return m.includes("landscape")?"a4-landscape":m.startsWith("a5")?"a5":m.includes("receipt")||m.includes("80mm")||m.includes("thermal")?"receipt-80mm":"a4";
}

/** The letterhead parts of a document printed from a frame (HTML string). The caller puts the document's own content between head and foot. */
export function letterheadHtml(m:LetterheadModel,paper:Paper,lang:PrintLang){
 return {css:LETTERHEAD_CSS,head:renderHtml(headNode(m,paper,lang)),watermark:renderHtml(watermarkNode(m)),
  foot:(o?:{printedAt?:string|null;printedBy?:string|null;copyNumber?:number|null;checkCode?:string|null})=>renderHtml(footNode(m,paper,lang,o)),
  title:(title:string,meta?:TitleMeta)=>renderHtml(titleNode(title,paper,lang,meta))};
}
