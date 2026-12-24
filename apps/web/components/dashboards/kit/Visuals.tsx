"use client";
/** Small figures of the dashboards: ring, trend line, stacked bar and action strip. Presentation only; each value is also written as text, and an
 * unknown value is never drawn as zero. */
import Link from "next/link";
import {ArrowRight} from "lucide-react";
import type {ComponentType,ReactNode} from "react";
import {StateMessage,type StateProps,type Tone} from "./Kit";
import styles from "./visuals.module.css";

type Icon=ComponentType<{"aria-hidden"?:boolean|"true";size?:number}>;
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));

/**
 * Share of a whole as a ring. value is a percentage read from the service (null when not known: pass state instead, never zero).
 * The figure is always written as text in the centre; the ring is a supplement. Flat, one stroke colour from the tone.
 */
export function RadialGauge({label,value,centerText,caption,tone,state,quiet}:{quiet?:boolean;label:string;value?:number|null;centerText?:string;caption?:string;tone?:Tone;state?:StateProps}){
 if(state||value===null||value===undefined)return <figure className={styles.gauge}><figcaption className={quiet?styles.sr:styles.title}>{label}</figcaption>{state?<StateMessage {...state}/>:null}</figure>;
 const pct=clamp(Math.round(value),0,100),r=44,c=2*Math.PI*r;
 return <figure className={styles.gauge} data-tone={tone}>
  <figcaption className={quiet?styles.sr:styles.title}>{label}</figcaption>
  <div className={styles.ring}>
   <svg viewBox="0 0 108 108" aria-hidden="true" focusable="false"><circle className={styles.track} cx="54" cy="54" r={r}/><circle className={styles.arc} cx="54" cy="54" r={r} strokeDasharray={c} strokeDashoffset={c-(pct/100)*c}/></svg>
   <span className={styles.centre}>{centerText??pct+" %"}</span>
  </div>
  {caption&&<p className={styles.caption}>{caption}</p>}
 </figure>;
}

export type TrendPoint={label:string;value:number};
/**
 * A line with a soft flat fill over a short series (for example admissions per day). The same numbers are in a table for screen readers.
 * Needs at least two points; fewer reads as "not enough readings yet", never as a flat line.
 */
export function TrendChart({label,points,unit,minLabel,notEnough,state,quiet}:{quiet?:boolean;label:string;points:TrendPoint[];unit?:string;minLabel?:string;notEnough:string;state?:StateProps}){
 if(state)return <figure className={styles.trend}><figcaption className={quiet?styles.sr:styles.title}>{label}</figcaption><StateMessage {...state}/></figure>;
 if(points.length<2)return <figure className={styles.trend}><figcaption className={quiet?styles.sr:styles.title}>{label}</figcaption><StateMessage kind="empty" message={notEnough}/></figure>;
 const W=320,H=120,PX=8,PY=12;
 const vals=points.map(p=>p.value),max=Math.max(...vals),min=Math.min(0,...vals),span=max-min||1;
 const x=(i:number)=>PX+(i*(W-2*PX))/(points.length-1),y=(v:number)=>H-PY-((v-min)/span)*(H-2*PY);
 const line=points.map((p,i)=>(i?"L":"M")+x(i).toFixed(1)+" "+y(p.value).toFixed(1)).join(" ");
 const area=line+" L"+x(points.length-1).toFixed(1)+" "+(H-PY)+" L"+x(0).toFixed(1)+" "+(H-PY)+" Z";
 const last=points[points.length-1];
 return <figure className={styles.trend}>
  <figcaption className={quiet?styles.sr:styles.title}>{label}</figcaption>
  <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label+": "+points.map(p=>p.label+" "+p.value).join(", ")}>
   <line className={styles.base} x1={PX} x2={W-PX} y1={H-PY} y2={H-PY}/>
   <path className={styles.fill} d={area}/><path className={styles.line} d={line}/>
   {points.map((p,i)=><circle key={p.label+i} className={styles.dot} cx={x(i)} cy={y(p.value)} r="3"/>)}
  </svg>
  <div className={styles.axis} aria-hidden="true"><span>{points[0].label}</span><span>{last.label}</span></div>
  <p className={styles.caption}>{last.label}: <strong>{last.value}{unit?" "+unit:""}</strong>{minLabel?" · "+minLabel:""}</p>
  <table className={styles.sr}><caption>{label}</caption><tbody>{points.map((p,i)=><tr key={p.label+i}><th scope="row">{p.label}</th><td>{p.value}</td></tr>)}</tbody></table>
 </figure>;
}

export type Segment={key:string;label:string;value:number;tone?:Tone};
/** A single stacked bar for parts of a whole, with every figure written in the legend. Zero segments are listed but draw nothing. */
export function DistributionBar({label,segments,state,empty,quiet}:{quiet?:boolean;label:string;segments:Segment[];state?:StateProps;empty:string}){
 if(state)return <figure className={styles.dist}><figcaption className={quiet?styles.sr:styles.title}>{label}</figcaption><StateMessage {...state}/></figure>;
 const total=segments.reduce((s,g)=>s+Math.max(0,g.value),0);
 if(!total)return <figure className={styles.dist}><figcaption className={quiet?styles.sr:styles.title}>{label}</figcaption><StateMessage kind="empty" message={empty}/></figure>;
 return <figure className={styles.dist}>
  <figcaption className={quiet?styles.sr:styles.title}>{label}</figcaption>
  <div className={styles.stack} aria-hidden="true">{segments.filter(g=>g.value>0).map(g=><span key={g.key} data-tone={g.tone??"info"} style={{flexGrow:g.value}}/>)}</div>
  <ul className={styles.legend}>{segments.map(g=><li key={g.key}><i data-tone={g.tone??"info"} aria-hidden="true"/><span>{g.label}</span><strong>{g.value}</strong></li>)}</ul>
 </figure>;
}

export type QuickAction={key:string;label:string;href:string;icon?:Icon};
/** The role's most used starting points as one row of links. Never repeats the sidebar: pass only actions the sidebar does not already show. */
export function QuickActionStrip({label,actions,children}:{label:string;actions:QuickAction[];children?:ReactNode}){
 if(!actions.length)return null;
 return <nav className={styles.strip} aria-label={label}><ul>
  {actions.map(a=>{const I=a.icon;return <li key={a.key}><Link href={a.href}>{I&&<I aria-hidden="true"/>}<span>{a.label}</span><ArrowRight className={styles.go} aria-hidden="true"/></Link></li>;})}
 </ul>{children}</nav>;
}
