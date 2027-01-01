import {useId} from "react";
import styles from "./donut-chart.module.css";

/** One slice: its name, its figure, and the figure as the page writes it (money, a count). */
export type DonutRow={name:string;value:number;text:string};

/**
 * The one ring chart of the staff pages: flat SVG arcs (stroke-dasharray), the total in the middle, a legend with figure and share.
 * The markup keeps the drawn class names (.cx-donut, .ring) so the drawn sheets size it: a 170px ring with a 108px hole.
 * Colours are tokens given by the page (palette); the words carry the values, never the colour alone.
 */
export function DonutChart({rows,palette,label,centre,unit}:{rows:DonutRow[];palette:string[];label:string;centre:string;unit:string}){
 const titleId=useId(),descId=useId();
 const total=rows.reduce((sum,row)=>sum+row.value,0)||1,colour=(k:number)=>palette[k%palette.length];
 let at=0;
 return <div className={"cx-donut "+styles.donut}>
  <div className={"ring "+styles.ring}>
   <svg viewBox="0 0 170 170" role="img" aria-labelledby={titleId+" "+descId} focusable="false">
    <title id={titleId}>{label}</title>
    <desc id={descId}>{rows.map(row=>row.name+" "+row.text).join(", ")}</desc>
    <circle className={styles.track} cx="85" cy="85" r="69.5"/>
    {rows.map((row,k)=>{const share=row.value/total*100,start=at;at+=share;
     return share>0?<circle key={row.name} className={styles.arc} style={{stroke:colour(k)}} cx="85" cy="85" r="69.5" pathLength={100} strokeDasharray={`${share} ${100-share}`} strokeDashoffset={-start} transform="rotate(-90 85 85)"/>:null;})}
   </svg>
   <div><b>{centre}</b><small>{unit}</small></div>
  </div>
  <ul>{rows.map((row,k)=><li key={row.name}><i style={{background:colour(k)}} aria-hidden="true"/><span>{row.name}</span><b>{row.text}</b><em>{Math.round(row.value/total*100)}%</em></li>)}</ul>
 </div>;
}
