"use client";
/** When an item is ordered again, how much, and the most to keep. A change applies at once, as the stock service sets it. */
import {useState} from "react";
import {reorderBody,reorderLine,stockItem,type FormField,type Row} from "../../../../lib/facility-configuration/money-lists";
import {words} from "../parts";
import type {FormProps} from "./governed";
import {ListEditor} from "./ListEditor";
import {get,usePages} from "./use-pages";

const BASE="/api/operations/proxy/M22/stores/",PAGE=100;
export function ReorderLevels({locale,onSaved}:FormProps){
 const tr=words(locale),[q,setQ]=useState("");
 const list=usePages(BASE+"reports/reorder?"+new URLSearchParams({limit:String(PAGE),...(q?{q}:{})}),(from,_,read)=>from+"&offset="+read,a=>({rows:a as Row[],next:(a as Row[]).length===PAGE?"more":""}));
 const fields:FormField[]=[{name:"item",label:tr("Item","Article"),type:"find",names:true},{name:"reorderPoint",label:tr("Order again at","Commander à nouveau à"),type:"number",hint:tr("The quantity left that starts an order.","La quantité restante qui déclenche une commande.")},
  {name:"reorderQuantity",label:tr("Quantity to order","Quantité à commander"),type:"number"},{name:"maxLevel",label:tr("Most to keep","Quantité maximale"),type:"number",optional:true,hint:tr("Not below the quantity that starts an order.","Pas en dessous de la quantité qui déclenche une commande.")}];
 return <ListEditor locale={locale} answer={list.answer} retry={()=>void list.load()} lines={list.page.rows.map(r=>reorderLine(r,locale))} show="on" onShow={()=>{}} onSearch={setQ} more={list.more} fields={fields} start={{}}
  make={v=>{const r=reorderBody(v);return "bad" in r?r:{path:BASE+"items/"+r.item+"/reorder-level",body:r.body};}} addLabel={tr("Set a level for an item","Fixer un seuil pour un article")} change={{when:()=>true,label:tr("Change","Modifier")}}
  sent={tr("Saved. The new level is in use.","Enregistré. Le nouveau seuil est en vigueur.")} finder={{label:tr("Find an item","Rechercher un article"),hint:tr("A few letters of its name or code.","Quelques lettres du nom ou du code."),load:async text=>{
   const r=await get<Row[]>(BASE+"office/items-overview?"+new URLSearchParams({limit:"30",...(text?{q:text}:{})}));
   return r.ok?{ok:true,data:r.data.filter(x=>x.retired!==true).map(x=>({value:stockItem(x.itemId,x.reorderVersion),label:((locale==="fr"&&x.titleFr)||x.title)+" · "+x.sku}))}:r;}}} onDone={()=>{void list.load();onSaved();}}/>;
}
