"use client";
/** The drawn paper parts (drawing: brand(), itemTable()): the hospital letterhead from the facility settings and the item table. Nothing is a sample. */
import type {ReactNode} from "react";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {c} from "./Kit";

export function Brand({title,no,at}:{title:string;no:string;at:string}){
 const fp=useFacilityProfile();const v=fp.values;
 return <><header className={c["cx-brand"]}>{v.sealBase64&&v.sealMediaType?<img src={`data:${v.sealMediaType};base64,${v.sealBase64}`} width={56} height={56} alt=""/>:null}
  <div><b>{(v.hospitalName??"").toUpperCase()}</b>{v.address&&<span>{v.address}</span>}{v.phone&&<span>Tél. {v.phone}</span>}</div></header>
  <div className={c["cx-doc"]}><b>{title}</b><span>N° {no}<br/>{at}</span></div></>;
}
export type Item={key:string;n:ReactNode;q:ReactNode;p:ReactNode;amt:ReactNode};
export function Items({rows}:{rows:Item[]}){
 return <table className={c["cx-items"]}><thead><tr><th>Désignation · Item</th><th className={c.n}>Qté</th><th className={c.n}>P.U.</th><th className={c.n}>Montant</th></tr></thead>
  <tbody>{rows.map(r=><tr key={r.key}><td>{r.n}</td><td className={c.n}>{r.q}</td><td className={c.n}>{r.p}</td><td className={c.n}>{r.amt}</td></tr>)}</tbody></table>;
}
