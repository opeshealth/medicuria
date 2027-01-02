"use client";
/**
 * One stock item chosen by typing its name or its code (the shared search box, shared-pickers/LiveBox), instead of a list of every item of the
 * hospital. The items are those the page has already read; nothing is read or saved here. Changing the words takes the choice away, so a form
 * never keeps an item the person no longer sees.
 */
import {useState} from "react";
import {LiveBox} from "../shared-pickers/LiveBox";
import {itemName,itemSub,itemsFound} from "./stock-item-search";

type Row=Record<string,unknown>;
export function StockItemPicker({id,items,value,onChange,lang,className,label,placeholder,disabled}:{id:string;items:Row[];/** The chosen item's id; "" when none. */value:string;
 /** The chosen id and its row; "" and null when the choice is taken away. */onChange:(itemId:string,row:Row|null)=>void;lang:"en"|"fr";className?:string;/** The name of the box when no label holds it. */label?:string;placeholder?:string;disabled?:boolean}){
 const fr=lang==="fr";
 /** What the person is typing; null while the box shows the chosen item. */
 const [typed,setTyped]=useState<string|null>(null);
 const chosen=value?items.find(r=>String(r.itemId??"")===value):undefined;
 const words=typed??(chosen?itemName(chosen,fr):"");
 const found=itemsFound(items,typed??"",fr);
 return <>
  <LiveBox id={id} className={className} label={label} listLabel={fr?"Articles":"Items"} value={words} chosen={value} disabled={disabled}
   placeholder={placeholder??(fr?"Nom ou code de l’article":"Item name or code")}
   options={found.rows.map(r=>({v:String(r.itemId),l:itemName(r,fr),sub:itemSub(r)}))}
   onType={w=>{setTyped(w);if(value)onChange("",null);}} onAsk={()=>undefined}
   onPick={v=>{setTyped(null);onChange(v,items.find(r=>String(r.itemId??"")===v)??null);}}/>
  {typed!==null&&typed.trim()!==""&&found.rows.length===0&&<small role="status">{fr?"Aucun article ne correspond.":"No item matches."}</small>}
  {typed!==null&&found.more&&<small role="status">{fr?"D’autres articles correspondent : écrivez plus de lettres.":"More items match: type more letters."}</small>}
 </>;
}
