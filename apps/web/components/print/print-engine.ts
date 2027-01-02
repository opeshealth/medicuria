/**
 * The one engine that lays out every paper: it takes a PrintDoc (print-doc.ts) and the hospital's choices (print-settings.ts) and fills a page of its own
 * with real sheets. The sheets on the screen are the sheets that are printed: the same markup, the same styles, the same page breaks.
 *
 * Why the pages are cut here and not by the browser: only then does the preview know its pages, does every sheet carry its footer with "Page 2 / 3", are the
 * column widths the same on every sheet, and is a row never cut in two. The browser is given sheets without a margin of its own, so it adds no address or
 * date line either.
 *
 * Layout: every part is measured once at its real width, then placed by its height. Look: docs/drawings/0-letterhead.html.
 */
import {LETTERHEAD_CSS,headNode,qrDataUrl,renderHtml,watermarkNode,type LetterheadModel,type Paper} from "./letterhead-model.ts";
import {figure,toned,words,type Cell,type Column,type Orientation,type PaperLang,type PaperSize,type PrintDoc,type Say,type Section,type Sign} from "./print-doc.ts";
import {paperFor,type PrintSettings} from "./print-settings.ts";
import {chartHtml} from "./print-chart.ts";
import {belowZero,colourVars,isMoney,meaningOf,namesCurrency,STANDARD_COLOURS} from "./print-colours.ts";
import {escapeText as esc,marked,own} from "./print-text.ts";
import {LIST_CSS} from "./print-list-css.ts";
import {markupElement as element,markupNodes} from "./print-markup.ts";

export type PrintJob={doc:PrintDoc;lang:PaperLang;settings:PrintSettings;hospital:LetterheadModel;
 /** Already in hospital time. */printedAt:string;printedBy?:string|null;
 /** The reader's choice in the preview; it wins over the paper's own and over the hospital's. */paper?:PaperSize;orientation?:Orientation};
export type Laid={pages:number;paper:PaperSize;orientation:Orientation;/** Width of a sheet in CSS pixels. */width:number};

const MM=96/25.4;
const SIZES:Record<PaperSize,[number,number]>={A4:[210,297],A5:[148,210],"80mm":[80,0],"58mm":[58,0]};
/** Space around the content, top and side, in pixels. NORMAL is the drawing's own. */
const MARGINS={A4:{NARROW:[26,30],NORMAL:[40,48],WIDE:[56,68]},A5:{NARROW:[20,22],NORMAL:[28,30],WIDE:[38,42]}} as const;
const isRoll=(p:PaperSize)=>p==="80mm"||p==="58mm";

/* ------------------------------------------------ styles ------------------------------------------------ */
const MEANINGS=["critical","urgent","attention","done","info","off"] as const;
const varsCss=(v:Record<string,string>)=>Object.entries(v).map(([k,x])=>k+":"+x).join(";");
export const PRINT_CSS=LETTERHEAD_CSS+"\n"+[
 ".mp-root{"+varsCss(colourVars(STANDARD_COLOURS))+";--border:#D9E0E7;--print-ink:#17202A;--print-muted:#52606D;--paper:#FFFFFF;--fs:12px;--small:11px;color:var(--print-ink);font-family:Inter,system-ui,Arial,sans-serif;font-size:var(--fs);line-height:1.45;font-variant-numeric:tabular-nums;text-align:left;-webkit-print-color-adjust:exact;print-color-adjust:exact}",
 ".mp-root *,.mp-root *::before,.mp-root *::after{box-sizing:border-box}:where(.mp-root) :where(p,h1,h2,ul,dl,dd,table,figure){margin:0;padding:0}.mp-root [hidden]{display:none!important}",
 ".mp-root[data-text=SMALL]{--fs:11px}.mp-root[data-text=LARGE]{--fs:13.5px;--small:12px}",
 // Black and white: no colour and no filled band, so a laser printer shows no grey raster.
 ".mp-root[data-colour=BLACK]{"+varsCss(Object.fromEntries(Object.keys(colourVars(STANDARD_COLOURS)).map(k=>[k,k.endsWith("-bg")?"transparent":"#000"])))+";--navy:#000;--border:#8C8C8C;--print-ink:#000;--print-muted:#333;--second:#B5B5B5}.mp-root[data-colour=BLACK] img:not(.mc-lh-qr-img){filter:grayscale(1)}.mp-root[data-colour=BLACK] .mc-lh-band{background:none;color:#000;border-top:1px solid #000}",
 // One sheet.
 ".mp-page{position:relative;isolation:isolate;overflow:hidden;background:var(--paper);display:flex;flex-direction:column}.mp-page+.mp-page{break-before:page}",
 ".mp-page .mc-lh-wm{position:absolute!important}.mp-body{flex:1;min-height:0}.mp-foot{flex:none;padding-top:12px}",
 ".mp-page .mc-lh-title{margin:12px 0 8px}.mp-page .mc-lh-title-text{font-size:19px!important;text-wrap:balance}.mp-page .mc-lh-title dl{flex:none}.mp-page .mc-lh-head{padding-bottom:10px}.mp-page .mc-lh-emblem{width:80px;height:80px}",
 ".mp-page .mc-lh-ct>span{white-space:pre-line;max-width:300px}.mp-page .mc-lh-ct svg{align-self:flex-start;margin-top:2px}",
 ".mp-mark{position:absolute;top:44%;left:0;right:0;z-index:0;text-align:center;transform:rotate(-24deg);font-size:44px;font-weight:700;line-height:1.2;color:color-mix(in srgb,var(--c-off) 20%,transparent);pointer-events:none}.mp-root[data-colour=BLACK] .mp-mark{color:rgba(0,0,0,.13)}",
 // The same words once more in the foot, upright and in full ink: the slanted ones are faint and a table can stand over them.
 ".mp-void{border:1px solid currentColor;margin-bottom:6px;padding:2px 8px;text-align:center;font-size:var(--small);font-weight:700;line-height:1.3;color:var(--print-ink)}",
 // Head of the following sheets.
 ".mp-run{display:flex;justify-content:space-between;align-items:baseline;gap:16px;border-bottom:1px solid var(--navy);padding-bottom:5px;margin-bottom:12px;font-size:var(--small);color:var(--print-muted)}.mp-run b{color:var(--navy);font-weight:600}.mp-run span:last-child{text-align:right}",
 ".mp-unit{display:flow-root}.mp-h{padding:12px 0 5px;color:var(--navy);font-size:calc(var(--fs) + 1.5px);font-weight:700;line-height:1.3}.mp-gap{padding-bottom:10px}",
 ".mp-about{padding:0 0 8px;color:var(--print-muted)}.mp-about b{color:var(--print-ink);font-weight:600}.mp-about span+span::before{content:\"·\";margin:0 7px}",
 ".mp-warn{border:1.5px solid currentColor;padding:6px 10px;margin:0 0 8px!important;font-weight:700}.mp-status{padding:0 0 8px!important;font-weight:600;color:var(--print-muted)}",
 // Tables: lines between the rows only, unless the hospital chose otherwise.
 ".mp-t{width:100%;border-collapse:separate;border-spacing:0;font-size:var(--fs);line-height:1.4}.mp-t :is(th,td){padding:5px 8px;text-align:left;vertical-align:top;overflow-wrap:break-word;font-weight:400;border:0;border-bottom:1px solid var(--border)}.mp-t :is(th,td):first-child{padding-left:4px}.mp-t :is(th,td):last-child{padding-right:4px}",
 ".mp-t thead th{border-bottom:1.5px solid var(--navy);color:var(--navy);font-weight:600;font-size:var(--small);vertical-align:bottom;line-height:1.3}.mp-t .n{text-align:right;white-space:nowrap}.mp-t .c{text-align:center}.mp-t thead .n{white-space:normal}",
 ".mp-t .v{white-space:pre-line;display:block}.mp-t .n .v,.mp-t .k,.mp-t .w .v{white-space:nowrap}.mp-t b,.mp-t .s{font-weight:600}.mp-t small,.mp-fig small{display:block;font-size:var(--small);color:var(--print-muted);font-weight:400}.mp-alert{font-weight:700;color:var(--c-attention)}.mp-alert::after{content:\" !\"}",
 ".mp-t tr.t td{font-weight:700;border-bottom:0;border-top:1.5px solid var(--navy)}.mp-t tr.t~tr.t td{border-top:0;padding-top:0}",
 ".mp-root[data-lines=GRID] .mp-t{border-top:1px solid var(--border);border-left:1px solid var(--border)}.mp-root[data-lines=GRID] .mp-t :is(th,td){border-right:1px solid var(--border);padding-left:6px;padding-right:6px}.mp-root[data-lines=NONE] .mp-t tbody tr:not(.t) td{border-bottom-color:transparent}",
 ".mp-t.tight :is(th,td){padding:4px 4px;font-size:11px}.mp-t.crush :is(th,td),.mp-t.crush .v{overflow-wrap:anywhere;white-space:pre-line}.mp-blank{display:block;min-width:48px;height:1.35em;border-bottom:1px dotted var(--print-muted)}",
 ".mp-t tr.g td{background:var(--c-main-bg);color:var(--navy);font-weight:700;border-bottom:1px solid var(--navy);padding-top:6px}.mp-root[data-colour=BLACK] .mp-t tr.g td{background:none;border-top:1px solid #000}.mp-t.hand{border-top:1px solid var(--border);border-left:1px solid var(--border)}.mp-t.hand :is(th,td){border-right:1px solid var(--border);padding-left:6px;padding-right:6px}.mp-t.hand tbody tr:not(.g) td{height:34px}",
 ".mp-tone{display:inline-block;padding:0 6px;border:1px solid currentColor;border-radius:4px;font-weight:600}"+MEANINGS.map(m=>`.mp-is-${m}{color:var(--c-${m});background:var(--c-${m}-bg)}`).join("")+".mp-legend{display:flex;flex-wrap:wrap;gap:4px 10px;padding:0 0 8px;font-size:var(--small)}",
 // Critical: white on solid red, with a mark of its own. A box stands before the page, so the faint seal never shows through it.
 ".mp-is-critical{color:#FFF;background:var(--c-critical);border-color:var(--c-critical);font-weight:700}.mp-is-critical::before{content:\"!\";display:inline-block;min-width:1.2em;margin-right:5px;border-radius:2px;background:#FFF;color:var(--c-critical);text-align:center;font-weight:700;line-height:1.2}.mp-is-urgent{font-weight:700}.mp-neg{color:var(--c-negative);font-weight:700;white-space:nowrap}",
 ".mp-root[data-colour=BLACK] :is(.mp-tone,.mp-warn){color:#000;background:none;border-color:#000}.mp-root[data-colour=BLACK] .mp-is-critical{border:3px solid #000}.mp-root[data-colour=BLACK] .mp-warn.mp-is-critical{border-width:4px}.mp-root[data-colour=BLACK] .mp-is-critical::before{background:#000;color:#FFF}.mp-root[data-colour=BLACK] .mp-is-urgent{border-width:1.5px}.mp-root[data-colour=BLACK] .mp-is-off{border-style:dashed;font-weight:400}",
 ".mp-none{padding:4px 4px 8px;color:var(--print-muted)}.mp-under{padding:5px 4px 0;font-size:var(--small);color:var(--print-muted)}",
 // Names and values. The subject stands in the drawn box, other facts between plain lines.
 ".mp-kv{table-layout:fixed;border-bottom:0}.mp-kv :is(th,td){padding:4px 8px}.mp-kv th{color:var(--print-muted)}.mp-kv td{font-weight:600}.mp-kv small{font-weight:400}",
 ".mp-box{border:1px solid var(--border)}.mp-box :is(th,td):is(:first-child,:last-child),.mp-box :is(th,td){padding:5px 12px}.mp-box tr:last-child>*{border-bottom:0}.mp-box td:nth-child(2):not(:last-child){border-right:1px solid var(--border)}",
 ".mp-p{white-space:pre-line;padding-bottom:6px;overflow-wrap:break-word;text-wrap:pretty}.mp-li{display:flex;gap:8px;padding:0 0 3px;overflow-wrap:break-word}.mp-li::before{content:\"•\";color:var(--navy);flex:none}.mp-li span{min-width:0}",
 ".mp-figs{display:grid;border-top:1px solid var(--navy);border-bottom:1px solid var(--border);margin-bottom:10px}.mp-fig{padding:9px 12px;border-left:1px solid var(--border);min-width:0;overflow-wrap:break-word}.mp-fig:first-child{border-left:0;padding-left:4px}.mp-fig>span{display:block;font-size:var(--small);color:var(--print-muted);line-height:1.3}.mp-fig b{display:block;font-size:20px;line-height:1.35;font-weight:700;color:var(--navy)}.mp-fig b .mp-tone{padding:0 8px;font-size:18px}",
 ".mp-sum{display:flex;justify-content:flex-end;padding:8px 0 10px}.mp-sum dl{width:46%;min-width:min(100%,250px)}.mp-sum dl>div{display:flex;justify-content:space-between;gap:16px;padding:3px 4px}.mp-sum dt{min-width:0}.mp-sum dd{text-align:right;white-space:nowrap;font-weight:600}.mp-sum .g{border-top:1.5px solid var(--navy);margin-top:3px;padding-top:6px;color:var(--navy);font-weight:700;font-size:calc(var(--fs) + 2px)}.mp-sum .g dd{font-weight:700}",
 ".mp-signs{display:grid;gap:16px;padding:16px 0 4px}.mp-sign{border:1px solid var(--border);padding:8px 12px;min-height:100px;display:flex;flex-direction:column;justify-content:space-between;gap:6px;font-size:var(--small)}.mp-sign b{color:var(--navy);font-weight:600}.mp-sign strong{display:block;font-size:var(--fs);font-weight:600}.mp-sign span{color:var(--print-muted);border-top:1px solid var(--border);padding-top:4px}.mp-sign div{color:var(--print-muted)}",
 // Charts.
 ".mp-chart{padding:0 0 12px}.mp-key{display:flex;gap:18px;padding:0 0 6px!important;font-size:var(--small)}.mp-key i{display:inline-block;width:12px;height:8px;margin-right:6px}.mp-chart i.a{background:var(--navy)}.mp-chart i.b{background:var(--second)}",
 ".mp-bars{border-left:0}.mp-bars>div{display:grid;grid-template-columns:28% 1fr;gap:10px;align-items:center;padding:2.5px 0;line-height:1.25}.mp-bl{text-align:right;overflow-wrap:break-word;min-width:0}.mp-bars>div>span:last-child{border-left:1px solid var(--print-muted)}.mp-bar{display:flex;align-items:center;gap:6px;min-height:15px}.mp-bar i{display:block;height:11px;border-radius:0 3px 3px 0}.mp-bar em{font-style:normal;white-space:nowrap}",
 ".mp-line{display:block;width:100%;max-width:760px;height:auto;font:11px Inter,system-ui,sans-serif}.mp-line text{fill:var(--print-muted)}.mp-line .v{fill:var(--print-ink);font-weight:600}.mp-line .g{stroke:var(--border);stroke-width:1}.mp-line path{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.mp-line path.a{stroke:var(--navy)}.mp-line path.b{stroke:var(--second)}.mp-line circle.a{fill:var(--navy)}",
 [...MEANINGS,"negative"].map(m=>`.mp-chart i.t-${m}{background:var(--c-${m})}.mp-line circle.t-${m},.mp-line .v.t-${m}{fill:var(--c-${m})}`).join("")+".mp-chart i.less{background:var(--paper)!important;border:2px solid var(--navy)}.mp-chart i.less.t-negative{border-color:var(--c-negative)}",
 // A5: the same head, one step smaller, so that half a sheet still holds a prescription.
 ".mc-lh-paper[data-size=A5] .mc-lh-emblem{width:60px;height:60px}.mc-lh-paper[data-size=A5] .mc-lh-name{font-size:17px;line-height:1.25}.mc-lh-paper[data-size=A5] .mc-lh-head{gap:12px;padding-bottom:8px}.mc-lh-paper[data-size=A5] .mc-lh-ct{font-size:10px}.mc-lh-paper[data-size=A5] .mc-lh-title{margin:8px 0;padding:8px 12px}.mc-lh-paper[data-size=A5] .mc-lh-title-text{font-size:16px!important}.mc-lh-paper[data-size=A5] .mp-sign{min-height:68px}.mc-lh-paper[data-size=A5] .mp-t :is(th,td){padding-top:4px;padding-bottom:4px}.mc-lh-paper[data-size=A5] .mc-lh-foot{font-size:10px}",
 // Footer.
 ".mp-page .mc-lh-foot{padding-top:7px;gap:12px}.mp-page .mc-lh-band{margin-top:7px;padding:4px 12px}.mp-page .mc-lh-line{min-height:0}.mp-page .mc-lh-pg{align-self:center}.mp-page .mc-lh-band span:last-child{flex:none}.mp-off .mc-lh-qr,.mp-off .mp-scan,.mp-off [data-release-slot]{display:none!important}.mp-foot [data-unstamped]{visibility:hidden}.mp-foot .mc-lh-qr-box{border-style:solid;font-weight:600}",
 // Rolls and labels.
 ".mp-roll{--fs:11.5px;overflow:visible}.mp-roll .mp-body{flex:none}.mp-roll .mc-lh-emblem{width:52px!important;height:52px!important}.mp-roll .mc-lh-name{font-size:15px;line-height:1.25}.mp-roll .mc-lh-ids{min-height:0}.mp-roll .mc-lh-title{border-left:0;border-right:0;padding:5px 0;margin:8px 0}.mp-roll .mc-lh-title-text{font-size:14px!important}.mp-roll .mc-lh-ct>span{max-width:none;justify-content:center}.mp-roll .mc-lh-ct svg{display:none}",
 ".mp-roll .mp-t :is(th,td){padding:3px 2px!important}.mp-roll .mp-box{border-left:0;border-right:0;border-top:0}.mp-roll .mp-kv td{text-align:right}.mp-roll .mp-sum dl{width:100%}.mp-roll .mp-h{padding:8px 0 3px}.mp-roll .mp-t tr.o td{border-bottom:0;padding-bottom:0!important;font-weight:600}.mp-roll .mc-lh-foot{flex-direction:column;text-align:center;gap:5px}.mp-roll .mc-lh-pg{align-self:auto;text-align:center}.mp-roll .mc-lh-band{flex-direction:column;align-items:center;gap:0;padding:0;text-align:center;background:none;color:var(--print-ink)}.mp-roll .mp-signs{grid-template-columns:1fr!important;gap:8px}.mp-roll .mp-sign{min-height:64px;border-left:0;border-right:0;padding:6px 0}",
 ".mp-label{--fs:11px;line-height:1.25}.mp-label .mp-name{font-weight:700;font-size:13px}.mp-label .mp-org{font-size:9px;color:var(--print-muted)}.mp-label .mp-org.big{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;color:var(--print-ink);border-bottom:1px solid var(--border);padding-bottom:4px;margin-bottom:4px}.mp-label .mp-org img{width:38px;height:38px;object-fit:contain}.mp-label .mp-t :is(th,td){border:0;padding:1px 4px 1px 0!important}.mp-label :is(svg,img){max-width:100%}",
 // A little closer, only when that saves a last sheet with a few lines on it.
 ".mp-root[data-close] .mp-t:not(.hand) :is(th,td){padding-top:3px;padding-bottom:3px}.mp-root[data-close] .mp-t{line-height:1.3}.mp-root[data-close] .mp-h{padding-top:8px}.mp-root[data-close] .mp-sum{padding:4px 0 5px}.mp-root[data-close] .mp-sum dl>div{padding-top:2px;padding-bottom:2px}.mp-root[data-close] .mp-signs{padding-top:8px}.mp-root[data-close] .mp-sign{min-height:76px}.mp-root[data-close] .mp-chart{padding-bottom:6px}",
 LIST_CSS,
 // The department the paper comes from: under the title, or under the hospital on a label.
 ".mp-dept{display:block;margin-top:2px;font-size:var(--small);font-weight:600;line-height:1.3;color:var(--print-muted)}.mp-label .mp-dept{font-size:10px;margin:0}",
 // Reading on the screen: the same words without the sheet. Never printed.
 ".mp-read{display:none}",
 "@media screen{.mp-root{min-height:100%;background:#E9EEF3;padding:16px 0}.mp-sheets{zoom:var(--zoom,1);width:max-content;margin:0 auto}.mp-page{outline:1px solid #CBD2D5;margin:0 auto 16px}.mp-page:last-child{margin-bottom:0}.mp-copy{display:none}",
 ".mp-root[data-view=read]{background:var(--paper)}.mp-root[data-view=read] .mp-sheets{display:none}.mp-root[data-view=read] .mp-read{display:block;max-width:760px;margin:0 auto;padding:4px 16px 32px;--fs:15px;--small:13px;font-size:15px}.mp-read .mc-lh-title{border:0;padding:0;margin:0 0 10px;flex-wrap:wrap}.mp-read .mp-wide{overflow-x:auto}",
 // Read on a phone: figures under each other and no word cut in two; a wide table is moved sideways.
 ".mp-read .mp-t:not(.mp-kv){width:auto;min-width:100%}.mp-read .mp-kv{table-layout:auto}.mp-read .mp-figs{grid-template-columns:repeat(auto-fit,minmax(150px,1fr))!important}.mp-read .mp-bars>div{grid-template-columns:minmax(0,38%) 1fr}.mp-read .mp-signs{grid-template-columns:repeat(auto-fit,minmax(180px,1fr))!important}}",
 "@media print{.mp-root{background:none;padding:0}.mp-read{display:none!important}.mp-sheets{zoom:1}.mp-page{outline:0;margin:0}}",
 ".mp-measure{position:absolute;left:0;top:0;visibility:hidden}",
].join("\n");
/** The letterhead styles number the pages in the browser's own margin; here every sheet writes its number itself. */
const noBrowserPages="@page{@bottom-right{content:none}}";
/** The page's own typeface, for a frame that does not load the page's styles. */
export const fontCss=(origin:string)=>`@font-face{font-family:Inter;src:url("${origin}/fonts/inter/InterVariable.woff2") format("woff2");font-weight:100 900}`;

/* ------------------------------------------------ parts ------------------------------------------------ */
type Shape={text:string;html:string;/** The value alone, for a place that is not a table. */say:string;number:boolean;strong:boolean};
/** Figures written by the areas themselves: "5 000", "5,000 FCFA", "37.5", "12 %". A record number, a date or a telephone number is not one. */
const FIGURE=/^(?:[-+−–] ?|\()?\d{1,3}(?:(?:[\s\u00a0\u202f.,]\d{3})+|\d{0,3})(?:[.,]\d{1,2})?\)?(?:[\s\u00a0\u202f]?(?:%|[A-Z]{3,4}|[€$]))?$/;
/** A record number, a date or a time stays on one line; a long code may still be folded. */
const WHOLE=/^(?=.*\d)[^\s]{2,20}(?: \d{2}:\d{2})?$/;
function shape(cell:Cell,lang:PaperLang,money?:boolean):Shape{
 const o=cell!==null&&typeof cell==="object"&&!("en" in cell)?cell:{text:cell};
 // A space that does not break is a place left empty on purpose, for a sheet filled in by hand.
 if("text" in o&&o.text==="\u00a0")return {text:" ",html:"",say:"",number:false,strong:false};
 if("box" in o)return {text:" ",html:`<span class="mp-square"></span>`,say:`<span class="mp-square"></span>`,number:false,strong:false};
 if("blank" in o)return {text:" ",html:`<span class="mp-blank"></span>`,say:`<span class="mp-blank"></span>`,number:false,strong:false};
 const isNumber=typeof o.text==="number",text=isNumber?(Number.isFinite(o.text)?figure(o.text as number,lang):""):words(o.text as Say|null|undefined,lang).trim();
 const strong=!!("strong" in o&&o.strong),tone="tone" in o&&text?o.tone:undefined,alert="alert" in o&&!!o.alert&&!!text&&!tone,less=!!text&&("negative" in o&&o.negative!==undefined?o.negative:belowZero(text,money)),note="note" in o&&o.note?words(o.note,lang):"",said="old" in o&&o.old&&text?`<s>${esc(text)}</s>`:esc(text||"—");
 const say=marked(said,tone,less);
 return {text,strong,say:alert?`<span class="mp-alert">${say}</span>`:strong&&!tone?`<b>${say}</b>`:say,number:isNumber||FIGURE.test(text)&&!/^0\d/.test(text),html:`<span class="v${alert?" mp-alert":strong?" s":""}${WHOLE.test(text)?" k":""}">${say}</span>${note?`<small>${esc(note)}</small>`:""}`};
}
/** The word over a narrow column ("No.") is never folded. */
const short=(word:string)=>word.length>4?esc(word):`<span class="k">${esc(word)}</span>`;
const heading=(title:Say|null|undefined,lang:PaperLang)=>title?`<h2 class="mp-h">${esc(words(title,lang," · "))}</h2>`:"";
/** Names and values as rows, two pairs beside each other or one. */
function factRows(rows:[Say,Cell][],pairs:1|2,lang:PaperLang):string{
 let out="";
 for(let i=0;i<rows.length;i+=pairs){
  out+="<tr>";
  for(let k=0;k<pairs;k++){const r=rows[i+k];out+=r?`<th scope="row">${esc(words(r[0],lang))}</th><td>${shape(r[1],lang).html}</td>`:"<th></th><td></td>";}
  out+="</tr>";
 }
 return out;
}
const factsTable=(rows:[Say,Cell][],pairs:1|2,lang:PaperLang,cls="")=>
 `<table class="mp-t mp-kv ${cls}"><colgroup>${(pairs===2?[19,31,19,31]:[38,62]).map(w=>`<col style="width:${w}%">`).join("")}</colgroup><tbody>${factRows(rows,pairs,lang)}</tbody></table>`;
const columnOf=(c:Say|Column):Column=>typeof c==="object"&&"label" in c?c:{label:c};
function table(s:Extract<Section,{type:"table"}>,lang:PaperLang,stacked:boolean):string{
 const cols=s.columns.map(columnOf),money=cols.map((c,i)=>c.money??(namesCurrency(words(c.label,lang))||[...s.rows,...(s.totals??[])].some(r=>isMoney(shape(r[i],lang).text))||undefined));
 const body=s.rows.map(r=>cols.map((_,i)=>shape(r[i],lang,money[i]))),sums=(s.totals??[]).map(r=>cols.map((_,i)=>shape(r[i],lang,money[i])));
 // A column of figures stands right: every value it has is a figure, and it has one.
 const at=cols.map((c,i)=>{if(c.align)return c.align==="right"?"n":c.align==="center"?"c":"";const own=body.map(r=>r[i]).filter(x=>x.text&&x.text!=="—"&&x.text!=="-");return own.length&&own.every(x=>x.number)?"n":"";});
 const cls=(i:number)=>at[i]||cols[i].nowrap?` class="${[at[i],cols[i].nowrap?"w":""].filter(Boolean).join(" ")}"`:"";
 const groups=new Map((s.groups??[]).map(g=>[g.before,g.label])),group=(i:number,span:number)=>groups.has(i)?`<tr class="g"><td colspan="${span}">${esc(words(groups.get(i),lang," · "))}</td></tr>`:"";
 const cells=(r:Shape[],tag="td")=>r.map((x,i)=>`<${tag}${cls(i)}>${x.html}</${tag}>`).join("");
 if(stacked){
  // A narrow roll: the name on a line of its own, the other values under it.
  const rest=cols.slice(1),line=(r:Shape[],c="")=>`<tr class="o ${c}"><td colspan="${rest.length}">${r[0].html}</td></tr><tr>${r.slice(1).map((x,i)=>`<td class="${i===rest.length-1?"n":at[i+1]}">${x.html}</td>`).join("")}</tr>`;
  return `<table class="mp-t"><thead><tr class="o"><th colspan="${rest.length}">${esc(words(cols[0].label,lang))}</th></tr><tr>${rest.map((c,i)=>`<th scope="col" class="${i===rest.length-1?"n":at[i+1]}">${esc(words(c.label,lang))}</th>`).join("")}</tr></thead><tbody data-pairs="2">${body.map((r,i)=>group(i,rest.length)+line(r)).join("")}${sums.map(r=>`<tr class="t"><td colspan="${rest.length-1}">${r[0].html}</td><td class="n">${r[r.length-1].html}</td></tr>`).join("")}</tbody></table>`;
 }
 return `<table class="mp-t${s.byHand?" hand":""}${s.check?" check":""}">${cols.some(c=>c.width)?`<colgroup>${cols.map(c=>`<col${c.width?` style="width:${c.width}%"`:""}>`).join("")}</colgroup>`:""}<thead><tr>${cols.map((c,i)=>`<th scope="col"${cls(i)}>${short(words(c.label,lang))}</th>`).join("")}</tr></thead><tbody>${body.map((r,i)=>group(i,cols.length)+`<tr>${cells(r)}</tr>`).join("")}${sums.map(r=>`<tr class="t">${r.map((x,i)=>`<td${cls(i)}>${x.text?x.html:""}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}
/** A line of the sums under a table. The lines before the result are parts added and taken off (a discount, the insurance part): only the result is a debt when it
 *  is below zero, or a line that says so itself. */
const sumOf=(r:{value:Cell;strong?:boolean},last:boolean,lang:PaperLang)=>shape(r.value,lang,!!r.strong||last).say||"—";
/** What a section is made of. `rows`: a table that may go on over the page. `block`: stays whole. `text`: may be cut between two words when it is long. */
type Part={kind:"rows"|"block"|"text";html:string};
function parts(s:Section,job:PrintJob,roll:boolean,columns:1|2):{title?:Say;parts:Part[]}{
 const {lang}=job,block=(html:string):Part=>({kind:"block",html});
 switch(s.type){
  case "facts":return {title:s.title,parts:s.rows.length?[{kind:"rows",html:factsTable(s.rows,roll?1:s.columns??(s.rows.some(([k,v])=>words(k,lang).length>40||shape(v,lang).text.length>60)?1:columns),lang)},block(`<div class="mp-unit" style="height:6px"></div>`)]:[]};
  case "table":return {title:s.title,parts:[...(s.legend?.length?[block(`<p class="mp-legend">${s.legend.map(x=>`${marked(esc(words(x.text,lang)),x.tone)}`).join("")}</p>`)]:[]),s.rows.length||s.totals?.length?{kind:"rows",html:table(s,lang,roll&&s.columns.length>(paperOf(job)==="58mm"?2:3))}:block(`<p class="mp-none">${esc(s.empty?words(s.empty,lang):own("none",lang))}</p>`),
   ...(s.note?[block(`<p class="mp-under">${esc(words(s.note,lang))}</p>`)]:[]),block(`<div class="mp-unit" style="height:8px"></div>`)]};
  case "text":return {title:s.title,parts:words(s.text,lang,"\n").split(/\n+/).filter(x=>x.trim()).map(x=>({kind:"text",html:`<p class="mp-p">${esc(x)}</p>`}))};
  case "figures":{
   const each=roll?1:Math.min(s.items.length,4)||1,rows:Part[]=[];
   if(roll)return {title:s.title,parts:[{kind:"rows",html:factsTable(s.items.map(x=>[x.label,x.value]),1,lang)}]};
   for(let i=0;i<s.items.length;i+=each)rows.push(block(`<div class="mp-figs" style="grid-template-columns:repeat(${each},minmax(0,1fr))">${s.items.slice(i,i+each).map(x=>{const v=shape(x.value,lang);return `<div class="mp-fig"><span>${esc(words(x.label,lang))}</span><b>${v.say||"—"}</b>${x.note?`<small>${esc(words(x.note,lang))}</small>`:""}</div>`;}).join("")}</div>`));
   return {title:s.title,parts:rows};
  }
  case "chart":{const html=chartHtml(s,lang);return {title:html?s.title:undefined,parts:html?[block(`<div class="mp-chart">${html}</div>`)]:[]};}
  case "totals":return {title:s.title,parts:[block(`<div class="mp-sum"><dl>${s.rows.map((r,i)=>`<div${r.strong?` class="g"`:""}><dt>${esc(words(r.label,lang))}</dt><dd>${sumOf(r,i===s.rows.length-1,lang)}</dd></div>`).join("")}</dl></div>`)]};
  case "notes":return {title:s.title,parts:s.items.map(x=>({kind:"text",html:`<p class="mp-li"><span>${esc(words(x,lang))}</span></p>`}))};
  case "drawing":return {title:s.title,parts:[block(typeof s.html==="string"?s.html:s.html[lang])]};
  case "signs":{const html=signBoxes(s.signs,job.settings,lang);return {parts:html?[block(html)]:[]};}
  case "sheet":return {parts:[]};
 }
}
function signsHtml(doc:PrintDoc,s:PrintSettings,lang:PaperLang):string{
 const all=doc.signs==="standard"?[{label:own("prepared",lang)},{label:own("stamp",lang)}] as Sign[]:doc.signs??[];
 return signBoxes(all,s,lang);
}
function signBoxes(all:Sign[],s:PrintSettings,lang:PaperLang):string{
 // A signature that was given always prints, and so does a box that is there to be filled in; only the other empty lines are the hospital's choice.
 const shown=all.filter(x=>s.signatureLines||x.name||x.lines?.length);
 return shown.length?`<div class="mp-signs" style="grid-template-columns:repeat(${Math.min(shown.length,3)},minmax(0,1fr))">${shown.map(x=>`<div class="mp-sign"><b>${esc(words(x.label,lang))}</b>${x.lines?.length?`<div class="mp-lines">${x.lines.map(l=>`<p><i>${esc(words(l,lang))}</i><u></u></p>`).join("")}</div>`:x.name?`<div><strong>${esc(x.name)}</strong>${esc(words(x.at,lang))}</div>`:`<span>${esc(x.hint?words(x.hint,lang):own("hint",lang))}</span>`}</div>`).join("")}</div>`:"";
}
export const paperOf=(job:PrintJob):PaperSize=>job.paper??job.doc.paper??paperFor(job.doc.kind,job.settings);

/** The title box: title at the left, number, date and other lines at the right. */
function titleHtml({doc,lang}:PrintJob,letter:Paper):string{
 const rows:[string,string][]=[...(doc.number?[[own("number",lang),esc(doc.number)] as [string,string]]:[]),...(doc.date?[[own("date",lang),esc(doc.date)] as [string,string]]:[]),...(doc.meta??[]).map(([k,v]):[string,string]=>[words(k,lang),shape(v,lang).say||"—"])];
 return `<div class="mc-lh mc-lh-${letter} mc-lh-title"><h1 class="mc-lh-title-text">${esc(words(doc.title,lang," · "))}${doc.department?`<small class="mp-dept">${esc(words(doc.department,lang," · "))}</small>`:""}</h1>${rows.length?`<dl>${rows.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join("")}</dl>`:""}</div>`;
}
/** What stands between the title and the content: warnings, state, period and filters, and the subject. */
function openingHtml(job:PrintJob,roll:boolean):string{
 const {doc,lang}=job,about=[doc.period?`<span>${esc(own("period",lang))}: <b>${esc(words(doc.period,lang))}</b></span>`:"",doc.filters?.length?`<span>${esc(own("filters",lang))}: <b>${esc(doc.filters.map(f=>words(f,lang)).join(", "))}</b></span>`:""].filter(Boolean).join("");
 return (doc.warnings??[]).map(toned).map(w=>`<p class="mp-warn mp-is-${meaningOf(w.tone??"attention")}">${esc(words(w.text,lang," · "))}</p>`).join("")+(doc.status?`<p class="mp-status">${marked(esc(words(toned(doc.status).text,lang," · ")),toned(doc.status).tone)}</p>`:"")+(about?`<p class="mp-about">${about}</p>`:"")+
  (doc.subject?.length?factsTable(doc.subject,roll?1:2,lang,"mp-box"):"");
}
function footHtml(job:PrintJob,letter:Paper):string{
 const {doc,lang,settings:s,hospital:h}=job,m=(html:string)=>`<p class="mc-lh-line">${html}</p>`;
 const stored=typeof doc.record==="string",qr=doc.verifyUrl?qrDataUrl(doc.verifyUrl):null;
 const code=!s.checkCode||stored&&!qr&&!doc.checkCode?"":qr?`<div class="mc-lh-qr" data-verification-code="${esc(doc.checkCode??"")}"><img class="mc-lh-qr-img" src="${qr}" alt="${esc(own("scan",lang))}" width="58" height="58"></div>`:
  `<div class="mc-lh-qr" data-scan="${esc(own("scan",lang))}"${doc.checkCode?"":" data-unstamped"}><span class="mc-lh-qr-box">${doc.checkCode?esc(doc.checkCode):""}</span></div>`;
 const by=doc.printedBy??job.printedBy,copy=typeof doc.copyNumber==="number"?" · "+esc(own("copy",lang))+" "+doc.copyNumber:stored?"":`<span data-release-slot> · ${esc(own("copy",lang))} <span data-release-copy>—</span></span>`;
 const footer=h.footer?`<p class="mc-lh-line mc-lh-pre">${esc(h.footer)}</p>`:"",band=[h.name,h.address].filter(Boolean).join(" · ");
 const page=s.pageNumbers&&!letter.startsWith("receipt")?`<b><span data-page></span></b>`:"";
 return `<div class="mc-lh mc-lh-${letter} mp-foot">${doc.mark?`<div class="mp-void">${esc(doc.mark)}</div>`:""}<footer class="mc-lh-foot">${code}<div class="mc-lh-m">${code?`<b class="mp-scan"${qr||doc.checkCode?"":" data-unstamped"}>${esc(own(doc.checkCode&&!qr?"code":"scan",lang))}<span data-release-code>${qr&&doc.checkCode&&!(doc.footLines??[]).some(x=>x.includes(doc.checkCode!))?" · "+esc(doc.checkCode):""}</span></b>`:""}${footer}${doc.business||doc.record==="stored"?"":m(esc(h.confidentiality??own("confidential",lang)))}${(doc.footLines??[]).map(x=>m(esc(x))).join("")}${s.printedBy?m(esc(by?own("printedBy",lang)+" "+by+" · ":own("printed",lang)+" ")+esc(job.printedAt)+copy):copy?m(copy.replace(" · ","")):""}</div><div class="mc-lh-pg">${page}<span>Medicuria</span></div></footer>${doc.plain||!(band||h.phone)?"":`<div class="mc-lh-band"><span>${esc(band)}</span><span>${esc(h.phone??"")}</span></div>`}</div>`;
}
/** Head of the second and following sheets: whose hospital, which paper, which patient. */
function runningHtml({doc,lang,hospital:h}:PrintJob,letter:Paper,withName:boolean):string{
 const about=(doc.subject??[]).slice(0,2).map(([k,v])=>`${esc(words(k,lang))}: <b>${esc(shape(v,lang).text||"—")}</b>`).join(" · ")||(doc.period?esc(words(doc.period,lang)):"");
 return `<div class="mc-lh mc-lh-${letter} mp-run"><span>${withName&&h.name?`<b>${esc(h.name)}</b>${about?" · ":""}`:""}${about}</span><span><b>${esc(words(doc.title,lang," · "))}</b>${doc.number?" · "+esc(doc.number):""}</span></div>`;
}

/* ------------------------------------------------ layout ------------------------------------------------ */
const high=(e:Element)=>e.getBoundingClientRect().height;

/**
 * Lays the paper out in `root`, an element of the page `d` that is on the screen or off it but never display:none, because every part is measured.
 * The styles (PRINT_CSS) must stand in that page already, and its typeface be loaded.
 */
export function layOut(d:Document,root:HTMLElement,job:PrintJob):Laid{
 delete root.dataset.close;
 const first=layOnce(d,root,job);
 if(first.pages<2||first.pages>8||!first.bare)return first;
 // The last sheet holds a few lines only: the paper is laid out once more, a little closer, and stays so when that saves the sheet.
 root.dataset.close="";
 const close=layOnce(d,root,job);
 if(close.pages<first.pages)return close;
 delete root.dataset.close;
 return layOnce(d,root,job);
}
/** bare: the last sheet is nearly empty. */
function layOnce(d:Document,root:HTMLElement,asked:PrintJob):Laid&{bare?:boolean}{
 // A stored copy carries its own lines (doc.footLines): what the hospital wrote in its settings later never stands on it.
 const job=asked.doc.record==="stored"?{...asked,hospital:{...asked.hospital,hours:null,footer:null}}:asked;
 const {doc,settings:s,lang}=job,paper=paperOf(job),roll=isRoll(paper),label=doc.kind==="label";
 // A list prints plain: no seal behind the text, no filled or outlined box round a value (print-list-css.ts).
 const list=doc.kind==="list";
 root.className="mp-root"+(list?" mp-list":"");root.lang=lang==="both"?"fr":lang;
 Object.assign(root.dataset,{text:s.textSize,colour:s.colour,lines:s.tableLines,view:root.dataset.view??"paper"});
 root.style.setProperty("--zoom","1");
 // The hospital's colours; "Black only" keeps the ones of the styles.
 for(const [k,v] of Object.entries(colourVars(s)))if(s.colour==="BLACK")root.style.removeProperty(k);else root.style.setProperty(k,v);
 root.replaceChildren();
 for(const x of doc.sections)if(x.type==="drawing"&&x.css){const own=d.createElement("style");own.textContent=x.css;root.append(own);}
 const pageRule=root.appendChild(d.createElement("style")),sheets=root.appendChild(element(d,`<div class="mp-sheets"></div>`));
 if(label)return layOutLabel(d,root,sheets,pageRule,job);

 let orientation:Orientation=roll?"portrait":job.orientation??doc.orientation??(doc.kind==="report"&&s.orientationReports!=="AUTO"?s.orientationReports==="LANDSCAPE"?"landscape":"portrait":"portrait");
 const free=!roll&&!job.orientation&&!doc.orientation&&(doc.kind==="list"||doc.kind==="report"&&s.orientationReports==="AUTO");
 const [top,side]=roll?[14,paper==="58mm"?10:14]:MARGINS[paper as "A4"|"A5"][s.margins];
 const widthMm=()=>orientation==="landscape"?SIZES[paper][1]:SIZES[paper][0],inner=()=>widthMm()*MM-2*side;
 const letterOf=():Paper=>roll?"receipt-80mm":paper==="A5"?"a5":orientation==="landscape"?"a4-landscape":"a4";

 // Every part is made once in a column as wide as the page's content, and measured there.
 const measure=root.appendChild(element(d,`<div class="mp-measure mc-lh-paper${roll?" mp-roll":""}" data-size="${paper}"></div>`));
 const put=(html:string)=>{const u=element(d,`<div class="mp-unit"></div>`);u.append(...markupNodes(d,html));measure.append(u);return u;};
 measure.style.width=inner()+"px";
 const made=doc.sections.map(x=>{const p=parts(x,job,roll,paper==="A5"?1:2);return {title:p.title?put(heading(p.title,lang)):null,parts:p.parts.map(q=>({kind:q.kind,node:put(q.html)})),isSum:x.type==="totals"||x.type==="signs",type:x.type,sheet:x.type==="sheet"?x:null};});
 const lists=made.flatMap(m=>m.parts.filter(p=>p.kind==="rows").map(p=>p.node.querySelector<HTMLTableElement>("table.mp-t:not(.mp-kv)")).filter((t):t is HTMLTableElement=>!!t));
 if(free&&lists.some(t=>tooWide(t,inner()))){orientation="landscape";measure.style.width=inner()+"px";}
 lists.forEach(t=>fixColumns(d,t,inner()));

 // Head and foot of the first sheet and of the others.
 const letter=letterOf(),hospital=doc.plain?"":renderHtml(headNode(s.logo?job.hospital:{...job.hospital,emblem:""},letter,lang==="both"?"fr":lang)).replace(s.logo?"\u0000":/<img[^>]*mc-lh-emblem[^>]*>/,"");
 const headsOf=(j:PrintJob)=>[put(hospital+titleHtml(j,letter)+openingHtml(j,roll)),put((s.letterheadPages==="EVERY"?hospital+`<div style="height:8px"></div>`:"")+runningHtml(j,letter,s.letterheadPages!=="EVERY"&&!doc.plain))];
 let [first,next]=headsOf(job);const foot=put(footHtml(job,letter));
 const height=roll?Infinity:(orientation==="landscape"?SIZES[paper][0]:SIZES[paper][1])*MM;
 const capOf=(head:HTMLElement)=>height-2*top-high(head)-high(foot)-1;
 const signs=signsHtml(doc,s,lang),signNode=signs?put(signs):null;

 const pages:HTMLElement[]=[];
 let body!:HTMLElement,room=0,empty=true;
 const turn=(whole=!pages.length)=>{
  const head=whole?first:next,page=element(d,`<section class="mp-page mc-lh-paper${roll?" mp-roll":""}" data-size="${paper}" style="width:${widthMm()}mm;${roll?"":`height:calc(${height/MM}mm - .4px);`}padding:${top}px ${side}px"></section>`);
  if(job.hospital.sealWatermark&&!doc.plain&&!roll&&!list)page.append(...markupNodes(d,renderHtml(watermarkNode(job.hospital))));
  if(doc.mark&&!list)page.append(element(d,`<div class="mp-mark" aria-hidden="true">${esc(doc.mark).replace(doc.mark.includes(" / ")?" / ":" · ","<br>")}</div>`));
  page.append(head.cloneNode(true));
  body=page.appendChild(element(d,`<div class="mp-body"></div>`));
  page.append(...[...foot.cloneNode(true).childNodes]);
  pages.push(page);room=capOf(head);empty=true;
 };
 const place=(node:HTMLElement,h:number)=>{body.append(node);room-=h;empty=false;};
 turn();
 made.forEach((m,at)=>{
  if(m.type==="sheet"){
   const own=m.sheet;
   if(own?.title)[first,next]=headsOf({...job,doc:{...doc,title:own.title,number:own.number??doc.number,status:own.status,warnings:own.warnings,period:undefined,filters:undefined,subject:undefined,meta:undefined}});
   if(!empty||own?.title)turn(true);
   return;
  }
  let title=m.title;
  const open=(need:number)=>{if(!empty&&room<need+(title?high(title):0))turn();if(title){place(title.cloneNode(true) as HTMLElement,high(title));title=null;}};
  // The sums under a table keep its last two rows with them.
  // Boxes to sign stay with them too, over what stands between the two.
  const tail=made[at+1]?.isSum?[...made[at+1].parts,...(made[at+1].type==="signs"?m.parts.slice(m.parts.findIndex(p=>p.kind==="rows")+1):[])].reduce((n,p)=>n+high(p.node),0):0;
  // A chart stands on the same sheet as the table of its own figures, unless that would leave a third of a sheet empty: the table then
  // begins under the chart when there is room for some of its rows. A table that starts on the next sheet takes the title of its chart with it.
  const table=made[at+1];
  if(m.type==="chart"&&m.parts.length&&table?.type==="table"&&!table.title){const both=[...m.parts,...table.parts].reduce((n,p)=>n+high(p.node),0);if(both+(title?high(title):0)<=capOf(next)&&room<capOf(next)/3)open(both);}
  if(m.type==="table"&&!title&&made[at-1]?.type==="chart"&&made[at-1].title&&m.parts.length&&room<Math.min(high(m.parts[0].node),capOf(next)/4)){turn();title=made[at-1].title;}
  m.parts.forEach((p,i)=>{
   const h=high(p.node);
   if(p.kind==="rows")placeRows(p.node.firstElementChild as HTMLTableElement,p.node,tail);
   else if(p.kind==="text")placeText(p.node,h);
   else{
    // An empty distance at the end of a sheet is not carried to the next one.
    if(!p.node.textContent?.trim()&&!p.node.querySelector("svg,img,canvas")&&i===m.parts.length-1&&(room<h||empty))return;
    const drawn=p.node.children.length>1?[...p.node.children] as HTMLElement[]:null;
    if(drawn&&h>room){for(const c of drawn){const own=high(c);open(own);place(c.cloneNode(true) as HTMLElement,own);}return;}
    open(h);place(p.node,h);
   }
  });
  function placeRows(t:HTMLTableElement,unit:HTMLElement,below:number){
   const rows=[...t.tBodies[0].rows],pair=Number(t.tBodies[0].dataset.pairs??1),h=rows.map(high),n=rows.length;
   const fixed=high(unit)-h.reduce((a,b)=>a+b,0);   // column headings and outer lines
   const after=(i:number)=>h.slice(i).reduce((a,b)=>a+b,0)+below;
   const shell=t.cloneNode(true) as HTMLTableElement;shell.tBodies[0].replaceChildren();
   const is=(i:number,c:string)=>rows[i].classList.contains(c);
   // A stacked row, the total rows, and a heading with the row under it stay together.
   const step=(i:number)=>{let k=0,own=0;do{if(!is(i+k,"g"))own++;k++;}while(i+k<n&&(!own||own%pair!==0||is(i+k,"t")));return k;};
   for(let i=0;i<n;){
    let k=step(i);const need=h.slice(i,i+Math.max(k,i===0?Math.min(2*pair,n):k)).reduce((a,b)=>a+b,0);
    open(fixed+Math.min(need,capOf(next)-fixed));
    const chunk=shell.cloneNode(true) as HTMLTableElement;let used=fixed,count=0;
    while(i<n){
     k=step(i);const mine=h.slice(i,i+k).reduce((a,b)=>a+b,0),last=n-i<=2*pair&&after(i)+fixed<=capOf(next)?after(i):mine;
     if(used+(count||!empty?last:mine)>room)break;
     chunk.tBodies[0].append(...rows.slice(i,i+k));used+=mine;i+=k;count++;
    }
    if(!count){
     // Only a row higher than a whole sheet is ever cut: between two words, never inside a line.
     if(!empty){turn();continue;}
     const rest=cutRow(t,rows[i],room-fixed);
     chunk.tBodies[0].append(rows[i]);used+=h[i]=Math.min(h[i],room-fixed);
     if(rest){t.tBodies[0].append(rest);rows[i]=rest;h[i]=high(rest);}else i++;
    }
    place(chunk,used);
    if(i<n)turn();
   }
  }
  function placeText(node:HTMLElement,h:number){
   let rest:HTMLElement|null=node;
   while(rest){
    const own=rest===node?h:high(rest),line=18;
    if(own+(title?high(title):0)<=room){open(own);place(rest,own);return;}
    if(room<4*line+(title?high(title):0)||own<=4*line){open(Math.min(own,capOf(next)));if(own<=room){place(rest,own);return;}}
    else open(0);
    const more=cutText(rest,room);
    place(rest,high(rest));
    if(more)measure.append(more);
    rest=more;if(rest)turn();
   }
  }
 });
 if(signNode){
  const h=high(signNode);
  if(!empty&&room<h){
   // Signatures never stand alone on a sheet when short words end the sheet before: those words, with their title, come along.
   const last=body.lastElementChild as HTMLElement|null,along:[HTMLElement,number][]=[];
   if(last&&body.children.length>3&&!last.querySelector("table")&&high(last)<=capOf(next)/3){
    along.push([last,high(last)]);
    const before=last.previousElementSibling as HTMLElement|null;if(before?.querySelector(".mp-h")&&before.children.length===1)along.unshift([before,high(before)]);
   }
   turn();along.forEach(([n,own])=>place(n,own));
  }
  place(signNode,h);
 }

 pages.forEach((p,i)=>p.querySelectorAll("[data-page]").forEach(x=>{x.textContent=`${own("page",lang)} ${i+1} / ${pages.length}`;}));
 const bare=!roll&&pages.length>1&&room>capOf(next)*.78;
 sheets.append(...pages);measure.remove();
 // A roll is as long as what is printed on it.
 const mm=roll?Math.ceil(high(pages[0])/MM)+2:height/MM;
 pageRule.textContent=`@page{size:${widthMm()}mm ${Math.round(mm*10)/10}mm;margin:0}${noBrowserPages}`;
 root.append(readView(d,job));
 return {pages:pages.length,paper,orientation,width:widthMm()*MM,bare};
}
/** Does this table need the wide page: a word that does not fit, or text that would be folded into narrow columns. */
function tooWide(t:HTMLTableElement,room:number):boolean{
 if(t.offsetWidth>room+1)return true;
 const keep=t.style.width;t.style.width="max-content";const natural=t.offsetWidth;t.style.width=keep;
 const n=t.tHead!.rows[0].cells.length;
 // Eight columns or more turn as soon as they are folded; fewer only when most rows would be three lines high.
 const body=t.tBodies[0];
 // A list to verify keeps room to write: it turns before its words are folded much.
 if(t.classList.contains("check")&&(n>=8||natural>room*1.3))return true;
 return n>=8&&natural>room*1.1||n>=5&&high(body)/body.rows.length>62;
}
/** Reads the widths the browser chose for the whole table and fixes them, so that the columns stand at the same place on every sheet. */
function fixColumns(d:Document,t:HTMLTableElement,room:number){
 if(t.offsetWidth>room+1)t.classList.add("tight");
 if(t.offsetWidth>room+1)t.classList.add("crush");
 const heads=[...t.tHead!.rows[t.tHead!.rows.length-1].cells].map(c=>c.getBoundingClientRect().width),sum=heads.reduce((a,b)=>a+b,0);
 t.querySelector("colgroup")?.remove();
 const group=d.createElement("colgroup");
 for(const w of heads){const c=d.createElement("col");c.style.width=(w/sum*100).toFixed(3)+"%";group.append(c);}
 t.prepend(group);t.style.tableLayout="fixed";t.style.width="100%";
}
/** Leaves in `e` the words that fit in `room` and returns the others in a copy, or null when all fit. */
function cutText(e:HTMLElement,room:number,measured:HTMLElement=e):HTMLElement|null{
 const deepest=(x:HTMLElement):HTMLElement=>x.firstElementChild?deepest(x.firstElementChild as HTMLElement):x,own=deepest(e),all=own.textContent!.split(/(?<=\s)/);
 if(high(measured)<=room||all.length<2)return null;
 let low=1,top=all.length;
 while(low<top){const mid=Math.ceil((low+top)/2);own.textContent=all.slice(0,mid).join("");if(high(measured)<=room)low=mid;else top=mid-1;}
 own.textContent=all.slice(0,low).join("");
 const rest=e.cloneNode(true) as HTMLElement;deepest(rest).textContent=all.slice(low).join("");
 return low<all.length?rest:null;
}
/** Cuts one table row to a height; the words left over come back as another row. */
function cutRow(t:HTMLTableElement,row:HTMLTableRowElement,room:number):HTMLTableRowElement|null{
 if(row.parentElement!==t.tBodies[0])t.tBodies[0].append(row);
 const texts=[...row.cells].map(c=>c.querySelector<HTMLElement>(".v")),full=texts.map(x=>x?.textContent??"");
 texts.forEach(x=>{if(x)x.textContent="";});
 const left=texts.map((x,i)=>{if(!x)return "";x.textContent=full[i];const more=cutText(x,room,row),kept=x.textContent;x.textContent="";full[i]=kept??"";return more?.textContent??"";});
 texts.forEach((x,i)=>{if(x)x.textContent=full[i];});
 if(!left.some(x=>x.trim()))return null;
 const rest=row.cloneNode(true) as HTMLTableRowElement;
 [...rest.cells].forEach((c,i)=>{c.querySelector("small")?.remove();const v=c.querySelector(".v");if(v)v.textContent=left[i];});
 return rest;
}
/** A label for a tube, a wristband or a shelf: one small sheet, made smaller as a whole until everything fits. A "sheet" section starts another label,
 *  for several tubes in one print. A label as high as a medicine box carries the seal of the hospital too. */
function layOutLabel(d:Document,root:HTMLElement,sheets:HTMLElement,rule:HTMLStyleElement,job:PrintJob):Laid{
 const {doc,lang}=job,{width,height}=doc.label??{width:62,height:29};
 const labels=doc.sections.reduce<Section[][]>((all,x)=>{if(x.type==="sheet")all.push([]);else all[all.length-1].push(x);return all;},[[]]).filter((x,i)=>!i||x.length);
 const seal=height>=60&&job.settings.logo&&job.hospital.emblem,org=doc.plain||!job.hospital.name?"":`<p class="mp-org${seal?" big":""}">${seal?`<img src="${esc(seal)}" alt="">`:""}<span>${esc(job.hospital.name)}</span></p>`;
 for(const own of labels){
 const page=element(d,`<section class="mp-page mp-label" style="width:${width}mm;height:calc(${height}mm - .4px);padding:${doc.bare?"0":"1.6mm 2mm"}"><div class="mp-fit">${doc.bare?"":`${org}${doc.department?`<p class="mp-dept">${esc(words(doc.department,lang," · "))}</p>`:""}<p class="mp-name">${esc(words(doc.title,lang))}</p>${doc.number?`<p>${esc(doc.number)}</p>`:""}${doc.subject?.length?factsTable(doc.subject,1,lang):""}`}${own.flatMap(x=>{const p=parts(x,job,true,1);return [heading(p.title,lang),...p.parts.map(q=>q.html)];}).join("")}</div></section>`);
 sheets.append(page);
 const fit=page.firstElementChild as HTMLElement,room=height*MM-(doc.bare?0:2*1.6*MM)-.4;
 for(let z=1;z>.45&&(high(fit)>room||fit.scrollWidth>fit.clientWidth+1);z-=.05)fit.style.zoom=String(z);
 }
 rule.textContent=`@page{size:${width}mm ${height}mm;margin:0}${noBrowserPages}`;
 // "On screen" shows the words of a label too; without this it was an empty window.
 root.append(readView(d,job));
 return {pages:labels.length,paper:"A4",orientation:width>height?"landscape":"portrait",width:width*MM};
}
/** The same words to read on a small screen: no letterhead, no marks, no footer, no page breaks. */
function readView(d:Document,job:PrintJob):HTMLElement{
 const view=element(d,`<div class="mp-read"></div>`);
 view.append(...markupNodes(d,titleHtml(job,"a4")+openingHtml(job,true)+job.doc.sections.map(x=>{const p=parts(x,job,false,1);return (x.type==="sheet"&&x.title?`<h2 class="mp-h">${esc(words(x.title,job.lang," · "))}</h2>`+(x.warnings??[]).map(toned).map(w=>`<p class="mp-warn mp-is-${meaningOf(w.tone??"attention")}">${esc(words(w.text,job.lang," · "))}</p>`).join(""):heading(p.title,job.lang))+p.parts.map(q=>`<div class="mp-wide">${q.html}</div>`).join("");}).join("")+signsHtml(job.doc,job.settings,job.lang)));
 return view;
}

/* ------------------------------------------------ the recorded print ------------------------------------------------ */
/** Writes the copy number and the check code of the recorded print into every sheet; without a record both are left off the paper. */
export function stampSheets(root:HTMLElement,rel:{copyNumber:number;verificationCode:string}|null,verifyUrl:string|null,scan:string,duplicate:string|null){
 root.classList.toggle("mp-off",!rel);
 root.querySelectorAll(".mp-mark[data-second]").forEach(x=>x.remove());
 if(!rel)return;
 // The code box and its words are kept out of sight until this record exists (R19: no empty "QR" box in the preview).
 root.querySelectorAll("[data-unstamped]").forEach(x=>x.removeAttribute("data-unstamped"));
 const src=verifyUrl?qrDataUrl(verifyUrl):null,d=root.ownerDocument;
 root.querySelectorAll("[data-release-copy]").forEach(x=>{x.textContent=String(rel.copyNumber);});
 // Beside the QR the code stands in letters too, for a reader without a phone; without a QR it stands in the box.
 if(src)root.querySelectorAll("[data-release-code]").forEach(x=>{x.textContent=" · "+rel.verificationCode;});
 root.querySelectorAll<HTMLElement>(".mc-lh-qr[data-scan]").forEach(q=>{
  q.dataset.verificationCode=rel.verificationCode;
  if(src){const img=d.createElement("img");img.className="mc-lh-qr-img";img.src=src;img.alt=scan;img.width=58;img.height=58;q.replaceChildren(img);}
  else{const box=d.createElement("span");box.className="mc-lh-qr-box";box.textContent=rel.verificationCode;q.replaceChildren(box);}
 });
 if(duplicate&&rel.copyNumber>1&&!root.classList.contains("mp-list"))root.querySelectorAll(".mp-page").forEach(p=>{if(p.querySelector(".mp-mark"))return;const x=element(d,`<div class="mp-mark" data-second="" aria-hidden="true"></div>`);x.append(...duplicate.split(" · ").flatMap((w,i)=>i?[d.createElement("br"),w]:[w]));p.prepend(x);});
}
/** As many sets of sheets as the hospital prints at once. The further sets are on the paper only, never in the preview. */
export function withCopies(root:HTMLElement,copies:number):()=>void{
 const sheets=root.querySelector(".mp-sheets");
 if(!sheets)return ()=>{};
 const extra=Array.from({length:Math.max(0,copies-1)},()=>[...sheets.querySelectorAll(".mp-page:not(.mp-copy)")].map(p=>{const c=p.cloneNode(true) as HTMLElement;c.classList.add("mp-copy");return c;})).flat();
 sheets.append(...extra);
 return ()=>extra.forEach(x=>x.remove());
}
