"use client";
/** The drawn paper parts (drawing: brand(), itemTable()): the hospital letterhead from the facility settings and the item table. Nothing is a sample.
 * The letterhead follows the universal drawn letterhead (0-letterhead.html) as the screen receipt shows it: seal, hospital name,
 * address, telephone and e-mail, and the tax number (NIU) with the authorisation number beside it when the facility set them.
 * The same values, in the same order, are printed by the billing service's stored copies. */
import type {ReactNode} from "react";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {useBilling} from "../ui";
import {c} from "./Kit";

export function Brand({title,no,at}:{title:string;no:string;at:string}){
 const fp=useFacilityProfile();const v=fp.values;
 const {lang}=useBilling();
 // Tax number and authorisation number are registered facility settings (m29.facilityProfile.*) whose profile fields are not in
 // the display profile type yet; read them generically so they show as soon as the profile carries them, and never otherwise.
 const extra=v as unknown as Record<string,unknown>;
 const text=(x:unknown)=>typeof x==="string"&&x.trim()?x.trim():null;
 const tax=text(extra.taxNumber)??text(extra.issuerTaxId);
 const authorisation=text(extra.authorisationNumber)??text(extra.issuerAuthorisationNo);
 const ids=[tax?"NIU : "+tax:null,authorisation?(lang==="fr"?"Autorisation : ":"Licence : ")+authorisation:null].filter(Boolean).join(" ");
 return <><header className={c["cx-brand"]}>{v.sealBase64&&v.sealMediaType?<img src={`data:${v.sealMediaType};base64,${v.sealBase64}`} width={56} height={56} alt=""/>:null}
  <div><b>{(v.hospitalName??"").toUpperCase()}</b>{ids&&<span>{ids}</span>}{v.address&&<span>{v.address}</span>}{v.phone&&<span>{lang==="fr"?"Tél.":"Tel."} {v.phone}</span>}{v.email&&<span>{v.email}</span>}</div></header>
  <div className={c["cx-doc"]}><b>{title}</b><span>N° {no}<br/>{at}</span></div></>;
}
export type Item={key:string;n:ReactNode;q:ReactNode;p:ReactNode;amt:ReactNode};
export function Items({rows}:{rows:Item[]}){
 return <table className={c["cx-items"]}><thead><tr><th>Désignation · Item</th><th className={c.n}>Qté</th><th className={c.n}>P.U.</th><th className={c.n}>Montant</th></tr></thead>
  <tbody>{rows.map(r=><tr key={r.key}><td>{r.n}</td><td className={c.n}>{r.q}</td><td className={c.n}>{r.p}</td><td className={c.n}>{r.amt}</td></tr>)}</tbody></table>;
}
