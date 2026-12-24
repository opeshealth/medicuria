"use client";
/**
 * Shows an HTML fragment (the "On screen" copy of a stored document, already cleaned by onScreenHtml) as React elements, so no markup
 * string is ever handed to the browser as HTML. Only the text and the layout tags below survive, with class, table spans, language and
 * data-/aria- attributes; any other tag is unwrapped to its children and any other attribute is dropped. The result is the same element
 * tree the .mcv classes already style. Nothing runs on the server: the fragment is parsed in the browser only.
 */
import {createElement,Fragment,type ReactNode} from "react";

const TAGS=new Set(["article","section","div","p","h1","h2","h3","h4","h5","h6","table","thead","tbody","tfoot","tr","th","td","caption","colgroup","col",
 "ul","ol","li","dl","dt","dd","strong","b","em","i","u","s","small","sub","sup","span","br","hr","blockquote","pre","code","mark","abbr","time","figure","figcaption"]);
const VOID=new Set(["br","hr","col"]);
const ATTRS:Record<string,string>={class:"className",colspan:"colSpan",rowspan:"rowSpan",scope:"scope",headers:"headers",lang:"lang",dir:"dir",title:"title",datetime:"dateTime",span:"span"};

function props(el:Element,key:number):Record<string,unknown>{
 const out:Record<string,unknown>={key};
 for(const name of el.getAttributeNames()){
  const n=name.toLowerCase(),v=el.getAttribute(name)??"";
  if(Object.hasOwn(ATTRS,n))out[ATTRS[n]]=v;
  else if(/^(data|aria)-[a-z0-9-]+$/.test(n))out[n]=v;
 }
 return out;
}

/** Turns parsed HTML into React elements one by one, so that no script or handler in it can run. */
function nodes(list:NodeListOf<ChildNode>):ReactNode[]{
 const out:ReactNode[]=[];
 list.forEach((node,i)=>{
  if(node.nodeType===3){out.push(node.textContent);return;}
  if(node.nodeType!==1)return;
  const el=node as Element,tag=el.tagName.toLowerCase();
  if(!TAGS.has(tag)){out.push(createElement(Fragment,{key:i},...nodes(el.childNodes)));return;}
  out.push(VOID.has(tag)?createElement(tag,props(el,i)):createElement(tag,props(el,i),...nodes(el.childNodes)));
 });
 return out;
}

/** html: an already cleaned fragment. className: the wrapper's class (the drawn .mcv). */
export function InertHtml({html,className}:{html:string;className?:string}){
 const body=typeof DOMParser==="undefined"?null:new DOMParser().parseFromString(html,"text/html").body;
 return <div className={className}>{body?nodes(body.childNodes):null}</div>;
}
