"use client";
/**
 * The four small charts of the drawn nurse home (FINAL-nurse.html, nur_app.js: bars, ring, cols), drawn from the same rows the home already read.
 * The drawing paints them with inline widths and a conic gradient; here the same shapes are SVG attributes (no inline styles, no gradients),
 * and the drawing's palette (PAL) is the data-c index, coloured from tokens in nurse-charts.module.css. Nothing is computed here but sizes.
 */
import type {ReactNode} from "react";
import styles from "./nurse-charts.module.css";

export type ChartRow=[label:string,value:number];
const PALETTE=9;
const pct=(x:number,m:number)=>m>0?Math.round(x/m*100):0;

/** Drawn .cx-bar2: label, a 10px track with the coloured share of the largest value, the figure. format writes the figure in words that fit
 *  its 120px column (a long wait reads "5 d 13 h", not "8021"). */
export function Bars({rows,empty,format}:{rows:ChartRow[];empty:string;format?:(value:number)=>string}){
 if(!rows.length)return <p className="g">{empty}</p>;
 const m=Math.max(1,...rows.map(r=>r[1]));
 return <div>{rows.map(([n,x],k)=><div className={"cx-bar2 "+styles.bar2} key={n+k}>
  <span>{n}</span>
  <i className={styles.barTrack}><svg className={styles.track} aria-hidden="true" focusable="false"><rect className={styles.chartFill} data-c={k%PALETTE} width={pct(x,m)+"%"} height="100%"/></svg></i>
  <em>{format?format(x):x}</em>
 </div>)}</div>;
}

/** Drawn .cx-donut: a 170px ring (108px hole) with the total and its label in the middle, and the legend with count and share.
 *  A kind with no list behind it yet keeps its legend line and says so in place of a figure. */
export function Ring({rows,label,empty,missing=[]}:{rows:ChartRow[];label:string;empty:string;missing?:{label:string;words:ReactNode}[]}){
 const d=rows.filter(r=>r[1]>0),total=d.reduce((s,r)=>s+r[1],0);
 if(!total&&!missing.length)return <p className="g">{empty}</p>;
 let at=0;
 return <div className={"cx-donut "+styles.donut} role="img" aria-label={label+": "+(d.map(([n,x])=>n+" "+x).join(", ")||"0")}>
  <div className={"ring "+styles.ring}>
   <svg viewBox="0 0 170 170" aria-hidden="true" focusable="false">
    <circle className={styles.ringTrack} cx="85" cy="85" r="69.5"/>
    {d.map(([n,x],k)=>{const len=x/total*100,start=at;at+=len;
     return <circle key={n} className={styles.ringPart} data-c={k%PALETTE} cx="85" cy="85" r="69.5" pathLength={100} strokeDasharray={`${len} ${100-len}`} strokeDashoffset={-start} transform="rotate(-90 85 85)"/>;})}
   </svg>
   <div><b>{total}</b><small>{label}</small></div>
  </div>
  <ul className={styles.legend}>
   {d.map(([n,x],k)=><li key={n}><i data-c={k%PALETTE}/><span>{n}</span><b>{x}</b><em>{Math.round(x/total*100)}%</em></li>)}
   {missing.map(m=><li key={m.label} data-missing="true"><i/><span>{m.label}</span><b className={styles.na}>{m.words}</b><em/></li>)}
  </ul>
 </div>;
}

/** Drawn .cx-cols: one column per time, the figure above and the time below; 210px high. Two columns may carry the same words
 *  (the same hour on two days), so a column is keyed by its place. */
export function Cols({rows,label,empty}:{rows:ChartRow[];label:string;empty:string}){
 if(!rows.length)return <p className="g">{empty}</p>;
 const m=Math.max(1,...rows.map(r=>r[1]));
 return <div className={"cx-cols "+styles.cols} role="img" aria-label={label+": "+rows.map(([n,x])=>n+" "+x).join(", ")}>{rows.map(([n,x],k)=>{const p=pct(x,m);
  return <div key={k}><em>{x||""}</em><i>{p>0&&<svg aria-hidden="true" focusable="false"><rect className={styles.colFill} y={(100-p)+"%"} width="100%" height={p+"%"} rx="4"/><rect className={styles.colFill} y="100%" width="100%" height="4" transform="translate(0,-4)"/></svg>}</i><span>{n}</span></div>;})}</div>;
}
