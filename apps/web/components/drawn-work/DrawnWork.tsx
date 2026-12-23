"use client";
/**
 * Building blocks of the list pages the owner drew for the stock office (7-stock-office.html), theatre (13), wards (14) and imaging (8-imaging.html).
 * They emit the drawings' own markup and class names (stock: .cx-head, .cx-kpis, .cx-card, .cx-chips, .cx-tb; imaging: .ph, .tiles, .card, .tabs, .scroll),
 * styled by the verbatim scoped drawing sheet that the Dw wrappers load. The variant ("stock" for drawings 7, 13 and 14, "imaging" for 8) comes from the
 * shell around the screen. Nothing here reads or decides anything. A drawn block whose data no service gives yet keeps its drawn place and shows one honest line;
 * a drawn button whose step has no service yet keeps its place, cannot be pressed and says why. No number is ever made up.
 */
import Link from "next/link";
import {createContext,useContext,type ComponentType,type ReactNode,type SVGProps} from "react";
import {CircleCheck,Search} from "lucide-react";
import ov from "./drawn-work.module.css";

export type Icon=ComponentType<SVGProps<SVGSVGElement>>;
export type Lang="en"|"fr";
export type Tone="rou"|"ok"|"warn"|"urg"|"info";
export type Variant="stock"|"imaging";
export const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");

const VariantContext=createContext<Variant>("stock");
export const VariantProvider=VariantContext.Provider;
export const useVariant=()=>useContext(VariantContext);
/** The class of the shell that carries the screen-level overrides (AGENTS section 6) after the drawing sheet. */
export const shellClass=ov.root;
/** The seal and flat-glass cards behind a workspace home (SHARED-STYLE .mc-glass). */
export const glassClass=ov.glass;
/** The white sheet a document preview sits on, outside the drawing shell (the paper keeps the letterhead styles). */
export const paperClass=ov.paper;
/** Grid for the .cx-tile bed and link tiles. */
export const tileGridClass=ov.tileGrid;

/**
 * The old module-class names the pages used, answered with the drawings' own class names.
 * An empty string means the drawing styles the element by its tag inside its parent.
 */
type CssMap=Record<"page"|"sub"|"rowBtn"|"btn"|"select"|"card"|"flush"|"filter"|"bar"|"line"|"crit"|"cardTitle"|"cardHead"|"actions"|"link"|"grid"|"grid2"|"fields"|"field"|"kv"|"count"|"pages"|"big"|"homeTop"|"welcome"|"pills"|"split"|"side"|"search"|"tools"|"col"|"timeline"|"opill"|"ok"|"warn"|"urg"|"info"|"head"|"table",string>;
const common={page:"",sub:"",rowBtn:"b",btn:"b",select:"",cardTitle:"",link:"lnk",line:"fnote",crit:"crit",pills:ov.pills,opill:"pill",ok:"ok",warn:"warn",urg:"urg",info:"info",head:"",table:"list-rows"};
export const stockCss:CssMap={...common,card:"cx-card",flush:"cx-list",filter:"fsel",bar:"cx-bar fil",cardHead:"ch",actions:"cx-row",grid:"grid2",grid2:"cx-grid2",fields:"cx-fields",field:"ff",kv:"cx-kv",count:"cx-count",pages:"cx-pages",
  big:"b",homeTop:"hero",welcome:"greet",split:"home2",side:"cx-card",search:"cx-search",tools:"cx-bar fil",col:ov.col,timeline:ov.timeline};
export const imagingCss:CssMap={...common,card:"card",flush:"flush",filter:"inl",bar:"tools",cardHead:"",actions:"row",grid:"grid",grid2:"grid",fields:"cx-form",field:"",kv:"kv",count:ov.count,pages:ov.pages,
  big:"b",homeTop:"hero",welcome:"greet",split:"split",side:"card side",search:"search",tools:"tools",col:"row col",timeline:"tl",line:ov.line};
/** Back-compat name: the stock office, theatre and wards vocabulary. */
export const drawnCss=stockCss;
/** The stock request pages (department and office) in the drawing's own classes: 7-stock-office.html Request, New request, My requests. */
export const requestCss={page:"",head:"cx-head",title:"cx-title",mark:"cx-mark",acts:"cx-acts",bar:"cx-row",barEnd:"cx-row end",btn:"b",rowBtn:"b",card:"cx-card",cardHead:"ch",cardLead:"fnote",list:"cx-list",
  form:"cx-form",toolbar:"cx-bar fil",search:"cx-search",count:"cx-count",select:ov.input,tabs:"cx-chips bare tabs",tab:"",chips:"cx-chips",chip:"",cellSub:ov.cellSub,num:"n",recLink:"lnk",pickCell:ov.pickCell,
  pages:ov.pages,empty:"cx-empty",pill:"pill",pillOffice:"pill",toneInfo:"info",toneWarning:"warn",toneGood:"ok",toneUrgent:"urg",pills:ov.pills,two:ov.two,field:"ff",input:ov.input,textarea:ov.textarea,qty:ov.qty,
  fields:"cx-fields",wide:"w",items:ov.items,item:ov.item,itemMain:ov.itemMain,hint:"fnote",facts:ov.facts,note:"cx-note",noteOk:"ok",alerts:"alerts",steps:"steps",step:"",stepOn:"on",kv:"cx-kv",kvRow:"",
  split:"cx-grid3",timeline:ov.timeline,sheet:ov.sheet,sheetBar:"cx-row",sheetFacts:ov.sheetFacts,sheetTable:ov.sheetTable,signs:ov.signs};
/** The imaging side forms (8-imaging.html .cx-form: labels over controls in a grid, notes across the row). */
export const imagingFormCss={form:"cx-form",field:"",input:ov.input,check:ov.check,row2:ov.contents,notice:cx("full",ov.notice),err:ov.err,wait:ov.wait,hint:cx("full",ov.hint),attempts:cx("full",ov.attempts)};
export function useCss():CssMap{return useVariant()==="imaging"?imagingCss:stockCss;}

/** Pill classes by the meaning of the colour (docs/drawings/COLOURS.md): critical solid red, urgent outlined red, waiting amber, done green, info blue, idle grey. */
export type PillTone="critical"|"urgent"|"waiting"|"done"|"info"|"idle";
export const pillClass=(tone:PillTone)=>cx("pill",tone==="critical"?cx("urg",ov.critical):tone==="urgent"?"urg":tone==="waiting"?"warn":tone==="done"?"ok":tone==="info"?"info":cx("rou",ov.idle));
export function Pill({tone,children}:{tone:PillTone;children:ReactNode}){return <span className={pillClass(tone)}>{children}</span>;}

/** Drawn page head: stock .cx-head with the icon in a tile, imaging .ph with the icon before the title. */
export function Head({icon:I,title,sub,actions,variant}:{icon:Icon;title:ReactNode;sub?:ReactNode;actions?:ReactNode;variant?:Variant}){
  const ctx=useVariant();const v=variant??ctx;
  if(v==="imaging")return <div className="ph" data-drawn-head=""><div><h1><I aria-hidden="true"/>{title}</h1>{sub&&<p>{sub}</p>}</div>{actions&&<div className="acts">{actions}</div>}</div>;
  return <div className="cx-head" data-drawn-head=""><div className="cx-title"><span className="cx-mark" aria-hidden="true"><I/></span><div><h1>{title}</h1>{sub&&<p>{sub}</p>}</div></div>{actions&&<div className="cx-acts">{actions}</div>}</div>;
}

/** A drawn button whose step has no service yet: it keeps its drawn place, cannot be pressed and says why. */
export function NotBuilt({icon:I,label,why,primary}:{icon?:Icon;label:string;why:string;primary?:boolean;row?:boolean}){
  return <button type="button" className={cx(primary?"button-primary":"button-secondary","b")} disabled title={why} aria-description={why}>{I&&<I aria-hidden="true"/>}<span>{label}</span></button>;
}
/** A drawn button that opens a page. */
export function GoButton({href,icon:I,label,primary,onClick}:{href:string;icon?:Icon;label:string;primary?:boolean;row?:boolean;onClick?:()=>void}){
  return <Link href={href} onClick={onClick} className={cx(primary?"button-primary":"button-secondary","b")}>{I&&<I aria-hidden="true"/>}<span>{label}</span></Link>;
}

export type Kpi={key:string;icon:Icon;label:string;value:ReactNode;sub?:ReactNode;tone?:"ok"|"warn"|"urg";href?:string};
/** Drawn .cx-kpis: icon circle, label, figure, line. A figure that was not read shows "—". */
export function Kpis({items,label}:{items:Kpi[];label:string}){
  return <div className="cx-kpis" role="group" aria-label={label}>{items.map(k=>{const body=<><span aria-hidden="true"><k.icon/></span><div><small>{k.label}</small><b>{k.value}</b>{k.sub&&<small>{k.sub}</small>}</div></>;
   const cls=cx("cx-kpi",k.tone);
   return k.href?<Link key={k.key} className={cls} href={k.href}>{body}</Link>:<div key={k.key} className={cls}>{body}</div>;})}</div>;
}
/** Drawn imaging .tiles: icon, figure, label. */
export function Tiles({items,label}:{items:Kpi[];label:string}){
  return <div className="tiles" role="group" aria-label={label}>{items.map(k=>{const body=<><k.icon aria-hidden="true"/><b>{k.value}</b><span>{k.label}</span></>;
   return k.href?<Link key={k.key} href={k.href}>{body}</Link>:<div key={k.key}>{body}</div>;})}</div>;
}

/** Drawn card with its h2 (and icon on the imaging drawing): stock .cx-card > .ch, imaging .card > header. */
export function Card({title,icon:I,id,actions,flush,children}:{title:ReactNode;icon?:Icon;id:string;actions?:ReactNode;flush?:boolean;children:ReactNode}){
  if(useVariant()==="imaging")return <section className={cx("card",flush&&"flush")} aria-labelledby={id}><header><h2 id={id}>{I&&<I aria-hidden="true"/>}{title}</h2>{actions}</header>{children}</section>;
  return <section className={cx("cx-card",flush&&"cx-list")} aria-labelledby={id}><div className="ch"><h2 id={id}>{I&&<I aria-hidden="true"/>}{title}</h2>{actions}</div>{children}</section>;
}

/** The one honest line where the drawing shows rows or figures that no service gives yet. */
export function Empty({children,icon=true}:{children:ReactNode;icon?:boolean}){
  return <div className="cx-empty" role="status">{icon&&<CircleCheck aria-hidden="true"/>}<b>{children}</b></div>;
}
export function Line({children}:{children:ReactNode}){return <p className={cx("fnote",useVariant()==="imaging"&&ov.line)} role="status">{children}</p>;}

export type Chip={key:string;label:string;count?:number;icon?:Icon};
/** Stock office chips (.cx-chips): label with its count; Urgent and Back-order are views of the same rows. */
export function Chips({items,active,onChange,label,disabled}:{items:Chip[];active:string;onChange:(k:string)=>void;label:string;disabled?:boolean}){
  return <div className="cx-chips" role="group" aria-label={label}>{items.map(c=><button key={c.key} type="button" aria-pressed={active===c.key} disabled={disabled} onClick={()=>onChange(c.key)}>{c.icon&&<c.icon aria-hidden="true"/>}{c.label}{c.count!==undefined&&<em>{c.count}</em>}</button>)}</div>;
}
/** Status tabs: imaging .tabs ("Label n", .on), the stock office draws them as .cx-chips.tabs. */
export function Tabs({items,active,onChange,label,disabled}:{items:Chip[];active:string;onChange:(k:string)=>void;label:string;disabled?:boolean}){
  if(useVariant()==="stock")return <div className="cx-chips tabs" role="group" aria-label={label}>{items.map(c=><button key={c.key} type="button" aria-pressed={active===c.key} disabled={disabled} onClick={()=>onChange(c.key)}>{c.icon&&<c.icon aria-hidden="true"/>}{c.label}{c.count!==undefined&&<em>{c.count}</em>}</button>)}</div>;
  return <div className="tabs" role="group" aria-label={label}>{items.map(c=><button key={c.key} type="button" className={active===c.key?"on":undefined} aria-pressed={active===c.key} disabled={disabled} onClick={()=>onChange(c.key)}>{c.label}{c.count!==undefined&&<> <b>{c.count}</b></>}</button>)}</div>;
}

/** Drawn search box ("Search this list"): stock .cx-search, imaging .search. */
export function SearchBox({value,onChange,label,disabled}:{value:string;onChange:(v:string)=>void;label:string;disabled?:boolean}){
  return <label className={useVariant()==="imaging"?"search":"cx-search"}><Search aria-hidden="true"/><input type="search" value={value} onChange={e=>onChange(e.target.value)} placeholder={label} aria-label={label} disabled={disabled}/></label>;
}

export type TableRow={key:string;cells:ReactNode[];urgent?:boolean;selected?:boolean};
/** A drawn table: stock .cx-tb > table.list-rows with each cell's content in a div and data-l for the phone cards; imaging .scroll > table.list-rows. */
export function Table({caption,cols,rows,numeric=[]}:{caption:string;cols:string[];rows:TableRow[];numeric?:number[]}){
  const imaging=useVariant()==="imaging";
  const table=<table className="list-rows">
   <caption className="visually-hidden">{caption}</caption>
   <thead><tr>{cols.map((c,i)=><th key={i} scope="col" className={numeric.includes(i)?"n":undefined}>{c||<span className="visually-hidden">{caption}</span>}</th>)}</tr></thead>
   <tbody>{rows.map(r=><tr key={r.key} data-urgent={r.urgent?"true":undefined} className={r.selected?"sel on":undefined}>{r.cells.map((c,i)=><td key={i} data-l={cols[i]||undefined} data-action={cols[i]?undefined:""} className={numeric.includes(i)?"n":undefined}>{imaging?c:<div>{c}</div>}</td>)}</tr>)}</tbody>
  </table>;
  return imaging?<div className="scroll">{table}</div>:<div className="cx-tb">{table}</div>;
}

/** Imaging pager: "Showing a–b of n" and numbered pages. */
export function Pager({page,pages,shown,total,onPage,lang}:{page:number;pages:number;shown:[number,number];total:number;onPage:(n:number)=>void;lang:Lang}){
  return <div className="pager"><span>{total?(lang==="fr"?`Affichage ${shown[0]}–${shown[1]} sur ${total}`:`Showing ${shown[0]}–${shown[1]} of ${total}`):(lang==="fr"?"0 enregistrement":"0 records")}</span>
   <span>{Array.from({length:pages},(_,i)=><button key={i} type="button" className={page===i+1?"on":undefined} aria-current={page===i+1?"page":undefined} aria-label={"Page "+(i+1)} onClick={()=>onPage(i+1)}>{i+1}</button>)}</span></div>;
}

/** Drawn flat bars (label, bar, figure). Only figures that were read. */
export function Bars({data,label,show=String}:{data:[string,number][];label:string;show?:(n:number)=>string}){
  const max=Math.max(1,...data.map(d=>d[1]));const imaging=useVariant()==="imaging";
  return <div className="bars" role="list" aria-label={label}>{data.map(([k,n])=>{const w=Math.round(n/max*100)+"%";
   return imaging?<div key={k} role="listitem"><span>{k}</span><i style={{width:w}} aria-hidden="true"/><b>{show(n)}</b></div>
    :<div key={k} role="listitem"><span>{k}</span><i aria-hidden="true"><b style={{width:w}}/></i><em>{show(n)}</em></div>;})}</div>;
}
/** Drawn flat columns (figure, column, label). */
export function Cols({data,label,show=String}:{data:[string,number][];label:string;show?:(n:number)=>string}){
  const max=Math.max(1,...data.map(d=>d[1]));const imaging=useVariant()==="imaging";
  return <div className={imaging?"cols":"cx-cols"} role="list" aria-label={label}>{data.map(([k,n])=>imaging
   ?<div key={k} role="listitem"><b>{show(n)}</b><i style={{height:Math.round(n/max*110)+2+"px"}} aria-hidden="true"/><span>{k}</span></div>
   :<div key={k} role="listitem"><em>{show(n)}</em><i aria-hidden="true"><b style={{height:Math.round(n/max*100)+"%"}}/></i><span>{k}</span></div>)}</div>;
}

export type PageText={title:string;sub:string;actions?:string[];kpis?:string[];chips?:string[];tabs?:string[];filters?:string[];lists?:{title?:string;cols:string[]}[];cards?:string[];empty?:string;missing:string};
export type PageSpec={icon:Icon;actionIcons?:Icon[];kpiIcons?:Icon[];en:PageText;fr:PageText};

/**
 * A drawn page whose data no service gives yet: the drawn head and actions, count tiles, chips, list cards with their drawn columns and the
 * drawn cards, each with one honest line. The chips have no counts because nothing was read.
 */
export function SpecPage({spec,lang,variant,notBuilt,extra}:{spec:PageSpec;lang:Lang;variant:Variant;notBuilt:string;extra?:ReactNode}){
  const t=spec[lang];const imaging=variant==="imaging";
  const missing=(lang==="fr"?"Pas encore disponible : ":"Not available yet: ")+t.missing;
  const searchLabel=lang==="fr"?"Rechercher dans cette liste":"Search this list";
  return <VariantProvider value={variant}><div data-drawn-page="">
   <Head variant={variant} icon={spec.icon} title={t.title} sub={t.sub} actions={t.actions?.length?t.actions.map((a,i)=><NotBuilt key={a} icon={spec.actionIcons?.[i]} label={a} why={notBuilt} primary={i===t.actions!.length-1}/>):undefined}/>
   {t.kpis&&(imaging?<Tiles label={t.title} items={t.kpis.map((k,i)=>({key:k,icon:spec.kpiIcons?.[i]??spec.icon,label:k,value:"—"}))}/>:<Kpis label={t.title} items={t.kpis.map((k,i)=>({key:k,icon:spec.kpiIcons?.[i]??spec.icon,label:k,value:"—"}))}/>)}
   {extra}
   {t.tabs&&<Tabs label={t.title} items={t.tabs.map(c=>({key:c,label:c}))} active={t.tabs[0]} disabled onChange={()=>undefined}/>}
   {imaging&&(t.chips||t.filters)&&<div className="tools">
    {t.chips&&<SearchBox disabled value="" onChange={()=>undefined} label={searchLabel}/>}
    {t.filters?.map(f=><label key={f} className="inl">{f}<select disabled title={missing} value=""><option value="">{lang==="fr"?"Tout":"All"}</option></select></label>)}
   </div>}
   {(t.lists??[{cols:[]}]).map((l,i)=><section key={i} className={imaging?"card flush":"cx-card cx-list"} aria-label={l.title??t.title}>
    {l.title&&(imaging?<header><h2>{l.title}</h2></header>:<div className="cx-bar"><h2>{l.title}</h2></div>)}
    {!imaging&&i===0&&(t.chips||t.filters)&&<div className="cx-bar fil">
     {t.chips&&<SearchBox disabled value="" onChange={()=>undefined} label={searchLabel}/>}
     {t.filters?.map(f=><label key={f} className="fsel">{f}<select disabled title={missing} value=""><option value="">{lang==="fr"?"Tout":"All"}</option></select></label>)}
    </div>}
    {!imaging&&i===0&&t.chips&&<Chips label={t.title} items={t.chips.map(c=>({key:c,label:c}))} active={t.chips[0]} disabled onChange={()=>undefined}/>}
    {l.cols.length>0&&<Table caption={l.title??t.title} cols={l.cols} rows={[]}/>}
    <Empty>{i===0&&t.empty?t.empty+". ":""}{missing}</Empty>
   </section>)}
   {t.cards?.length?<div className={imaging?"grid":"cx-grid2"}>{t.cards.map((c,i)=><Card key={c} id={"drawn-card-"+i} title={c}><Line>{missing}</Line></Card>)}</div>:null}
  </div></VariantProvider>;
}
